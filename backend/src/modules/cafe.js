const db = require("../database/db");
const { getBill } = require("./billing");
const { getActiveShiftId } = require("./shifts");

function listProducts({ includeCost = true } = {}) {
  const products = db.prepare(`
    SELECT p.*, pc.name AS category_name, p.stock_count < p.low_stock_threshold AS is_low_stock
    FROM products p
    LEFT JOIN product_categories pc ON pc.id = p.category_id
    WHERE p.active = 1
    ORDER BY COALESCE(pc.name, 'Uncategorized'), p.name
  `).all();
  if (includeCost) return products;
  return products.map(({ cost_price, ...product }) => product);
}

function listInventoryMovements(limit = 60) {
  return db.prepare(`
    SELECT im.*, p.name AS product_name, p.sku, pc.name AS category_name
    FROM inventory_movements im
    JOIN products p ON p.id = im.product_id
    LEFT JOIN product_categories pc ON pc.id = p.category_id
    ORDER BY im.created_at DESC, im.id DESC
    LIMIT ?
  `).all(Math.max(1, Math.min(Number(limit) || 60, 200)));
}

function removeInventoryMovement(movementId) {
  const movement = db.prepare("SELECT id FROM inventory_movements WHERE id = ?").get(movementId);
  if (!movement) throw Object.assign(new Error("Inventory movement not found"), { statusCode: 404 });
  db.prepare("DELETE FROM inventory_movements WHERE id = ?").run(movementId);
  return { removed: true, id: movementId };
}

function listCategories() {
  return db.prepare("SELECT * FROM product_categories WHERE active = 1 ORDER BY name").all();
}

function createCategory({ name }) {
  const normalizedName = normalizeName(name);
  if (!normalizedName) throw Object.assign(new Error("Category name is required"), { statusCode: 400 });

  const result = db.prepare("INSERT INTO product_categories (name) VALUES (?)").run(normalizedName);
  return db.prepare("SELECT * FROM product_categories WHERE id = ?").get(result.lastInsertRowid);
}

function updateCategory(categoryId, { name }) {
  const normalizedName = normalizeName(name);
  if (!normalizedName) throw Object.assign(new Error("Category name is required"), { statusCode: 400 });

  const result = db.prepare("UPDATE product_categories SET name = ? WHERE id = ? AND active = 1").run(normalizedName, categoryId);
  if (result.changes === 0) throw Object.assign(new Error("Category not found"), { statusCode: 404 });
  return db.prepare("SELECT * FROM product_categories WHERE id = ?").get(categoryId);
}

function removeCategory(categoryId) {
  const existing = db.prepare("SELECT * FROM product_categories WHERE id = ? AND active = 1").get(categoryId);
  if (!existing) throw Object.assign(new Error("Category not found"), { statusCode: 404 });

  const tx = db.transaction(() => {
    db.prepare("UPDATE products SET category_id = NULL WHERE category_id = ?").run(categoryId);
    db.prepare("UPDATE product_categories SET active = 0 WHERE id = ?").run(categoryId);
  });
  tx();
  return { removed: true, id: categoryId };
}

function createProduct({ name, categoryId, costPrice, sellingPrice, price, sku, stockCount, lowStockThreshold, inventoryScope }) {
  const normalized = normalizeProductPayload({ name, categoryId, costPrice, sellingPrice, price, sku, stockCount, lowStockThreshold, inventoryScope });
  if (!Number.isInteger(normalized.stockCount) || normalized.stockCount < 0) {
    throw Object.assign(new Error("Invalid product payload"), { statusCode: 400 });
  }

  validateCategory(normalized.categoryId);

  const result = db.prepare(`
    INSERT INTO products (category_id, name, cost_price, price, sku, stock_count, low_stock_threshold, inventory_scope)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    normalized.categoryId,
    normalized.name,
    normalized.costPrice,
    normalized.sellingPrice,
    normalized.sku,
    normalized.stockCount,
    normalized.lowStockThreshold,
    normalized.inventoryScope
  );
  const activeShiftId = getActiveShiftId();
  if (activeShiftId) {
    db.prepare(`
      INSERT INTO shift_inventory_counts (shift_id, product_id, opening_quantity)
      VALUES (?, ?, 0)
    `).run(activeShiftId, result.lastInsertRowid);
  }
  if (normalized.stockCount > 0) {
    db.prepare(`
      INSERT INTO inventory_movements (product_id, shift_id, quantity, reason)
      VALUES (?, ?, ?, 'opening_stock')
    `).run(result.lastInsertRowid, activeShiftId, normalized.stockCount);
  }
  return getProduct(result.lastInsertRowid);
}

function updateProduct(productId, payload) {
  const existing = db.prepare("SELECT * FROM products WHERE id = ? AND active = 1").get(productId);
  if (!existing) throw Object.assign(new Error("Product not found"), { statusCode: 404 });

  const normalized = normalizeProductPayload({
    name: payload.name,
    categoryId: payload.categoryId,
    costPrice: payload.costPrice,
    sellingPrice: payload.sellingPrice,
    price: payload.price,
    sku: payload.sku,
    stockCount: existing.stock_count,
    lowStockThreshold: payload.lowStockThreshold,
    inventoryScope: payload.inventoryScope
  });
  validateCategory(normalized.categoryId);

  db.prepare(`
    UPDATE products
    SET category_id = ?, name = ?, cost_price = ?, price = ?, sku = ?, low_stock_threshold = ?, inventory_scope = ?
    WHERE id = ?
  `).run(
    normalized.categoryId,
    normalized.name,
    normalized.costPrice,
    normalized.sellingPrice,
    normalized.sku,
    normalized.lowStockThreshold,
    normalized.inventoryScope,
    productId
  );

  return getProduct(productId);
}

function removeProduct(productId) {
  const existing = db.prepare("SELECT * FROM products WHERE id = ? AND active = 1").get(productId);
  if (!existing) throw Object.assign(new Error("Product not found"), { statusCode: 404 });

  db.prepare("UPDATE products SET active = 0 WHERE id = ?").run(productId);
  return { removed: true, id: productId };
}

function adjustStock(productId, { quantity, reason }) {
  if (!Number.isInteger(quantity) || quantity === 0) {
    throw Object.assign(new Error("Stock adjustment quantity must be a non-zero integer"), { statusCode: 400 });
  }

  const product = db.prepare("SELECT * FROM products WHERE id = ?").get(productId);
  if (!product) throw Object.assign(new Error("Product not found"), { statusCode: 404 });
  if (product.stock_count + quantity < 0) {
    throw Object.assign(new Error("Insufficient stock"), { statusCode: 409 });
  }

  const tx = db.transaction(() => {
    db.prepare("UPDATE products SET stock_count = stock_count + ? WHERE id = ?").run(quantity, productId);
    db.prepare(`
      INSERT INTO inventory_movements (product_id, shift_id, quantity, reason)
      VALUES (?, ?, ?, ?)
    `).run(productId, getActiveShiftId(), quantity, reason || "manual_adjustment");
    return getProduct(productId);
  });

  return tx();
}

function createOrder({ sessionId, items }) {
  requireActiveShift();
  if (!Number.isInteger(sessionId) || !Array.isArray(items) || items.length === 0) {
    throw Object.assign(new Error("Invalid order payload"), { statusCode: 400 });
  }

  const session = db.prepare("SELECT * FROM sessions WHERE id = ? AND status = 'active'").get(sessionId);
  if (!session) throw Object.assign(new Error("Active session not found"), { statusCode: 404 });

  const tx = db.transaction(() => {
    const orderResult = db.prepare("INSERT INTO cafe_orders (session_id) VALUES (?)").run(sessionId);
    const orderId = orderResult.lastInsertRowid;

    for (const item of items) {
      const quantity = item.quantity || 1;
      if (!Number.isInteger(item.productId) || !Number.isInteger(quantity) || quantity <= 0) {
        throw Object.assign(new Error("Invalid order item"), { statusCode: 400 });
      }

      const product = db.prepare("SELECT * FROM products WHERE id = ? AND active = 1").get(item.productId);
      if (!product) throw Object.assign(new Error("Product not found"), { statusCode: 404 });
      if (product.inventory_scope !== "coffee") {
        throw Object.assign(new Error(`${product.name} is not a Coffee Inventory item`), { statusCode: 400 });
      }
      if (product.stock_count < quantity) {
        throw Object.assign(new Error(`${product.name} is out of stock`), { statusCode: 409 });
      }

      const lineTotal = product.price * quantity;
      db.prepare("UPDATE products SET stock_count = stock_count - ? WHERE id = ?").run(quantity, product.id);
      db.prepare(`
        INSERT INTO inventory_movements (product_id, shift_id, quantity, reason, reference_type, reference_id)
        VALUES (?, ?, ?, 'sale', 'cafe_order', ?)
      `).run(product.id, getActiveShiftId(), -quantity, orderId);
      db.prepare(`
        INSERT INTO cafe_order_items (order_id, product_id, name, quantity, unit_price, line_total)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(orderId, product.id, product.name, quantity, product.price, lineTotal);
    }

    return getOrder(orderId);
  });

  return tx();
}

function createSale({ saleType, sessionId, paymentMethod, items }) {
  if (saleType === "room") {
    if (!Number.isInteger(sessionId)) {
      throw Object.assign(new Error("Active room session is required"), { statusCode: 400 });
    }
    return {
      saleType: "room",
      order: createOrder({ sessionId, items })
    };
  }

  if (saleType !== "cash") {
    throw Object.assign(new Error("Invalid sale type"), { statusCode: 400 });
  }

  return {
    saleType: "cash",
    sale: createCashSale({ paymentMethod, items })
  };
}

function createCashSale({ paymentMethod, items }) {
  requireActiveShift();
  if (!Array.isArray(items) || items.length === 0) {
    throw Object.assign(new Error("Sale requires at least one item"), { statusCode: 400 });
  }

  const tx = db.transaction(() => {
    const saleResult = db.prepare("INSERT INTO cash_sales (total, payment_method) VALUES (0, ?)").run(paymentMethod || "cash");
    const saleId = saleResult.lastInsertRowid;
    let total = 0;

    for (const item of items) {
      const quantity = item.quantity || 1;
      if (!Number.isInteger(item.productId) || !Number.isInteger(quantity) || quantity <= 0) {
        throw Object.assign(new Error("Invalid sale item"), { statusCode: 400 });
      }

      const product = db.prepare("SELECT * FROM products WHERE id = ? AND active = 1").get(item.productId);
      if (!product) throw Object.assign(new Error("Product not found"), { statusCode: 404 });
      if (product.inventory_scope !== "coffee") {
        throw Object.assign(new Error(`${product.name} is not a Coffee Inventory item`), { statusCode: 400 });
      }
      if (product.stock_count < quantity) {
        throw Object.assign(new Error(`${product.name} is out of stock`), { statusCode: 409 });
      }

      const lineTotal = product.price * quantity;
      total += lineTotal;
      db.prepare("UPDATE products SET stock_count = stock_count - ? WHERE id = ?").run(quantity, product.id);
      db.prepare(`
        INSERT INTO inventory_movements (product_id, shift_id, quantity, reason, reference_type, reference_id)
        VALUES (?, ?, ?, 'cash_sale', 'cash_sale', ?)
      `).run(product.id, getActiveShiftId(), -quantity, saleId);
      db.prepare(`
        INSERT INTO cash_sale_items (sale_id, product_id, name, quantity, unit_price, line_total)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(saleId, product.id, product.name, quantity, product.price, lineTotal);
    }

    db.prepare("UPDATE cash_sales SET total = ? WHERE id = ?").run(total, saleId);
    return getCashSale(saleId);
  });

  return tx();
}

function getCashSale(saleId) {
  const sale = db.prepare("SELECT * FROM cash_sales WHERE id = ?").get(saleId);
  if (!sale) return null;
  sale.items = db.prepare("SELECT * FROM cash_sale_items WHERE sale_id = ? ORDER BY id").all(saleId);
  return sale;
}

function getOrder(orderId) {
  const order = db.prepare("SELECT * FROM cafe_orders WHERE id = ?").get(orderId);
  if (!order) return null;
  order.items = db.prepare("SELECT * FROM cafe_order_items WHERE order_id = ? ORDER BY id").all(orderId);
  order.bill = getBill(order.session_id);
  return order;
}

function listOrders() {
  return db.prepare(`
    SELECT co.*, d.name AS device_name
    FROM cafe_orders co
    JOIN sessions s ON s.id = co.session_id
    JOIN devices d ON d.id = s.device_id
    WHERE co.status IN ('new', 'preparing')
    ORDER BY co.created_at DESC
  `).all().map((order) => ({ ...order, items: db.prepare("SELECT * FROM cafe_order_items WHERE order_id = ?").all(order.id) }));
}

function updateOrderStatus(orderId, status, { allowHistorical = false } = {}) {
  const allowed = new Set(["new", "preparing", "served", "cancelled"]);
  if (!allowed.has(status)) throw Object.assign(new Error("Invalid order status"), { statusCode: 400 });

  const existing = getOrder(orderId);
  if (!existing) throw Object.assign(new Error("Order not found"), { statusCode: 404 });
  if (!allowHistorical && !["new", "preparing"].includes(existing.status)) {
    throw Object.assign(new Error("Past orders cannot be changed"), { statusCode: 403 });
  }

  db.prepare("UPDATE cafe_orders SET status = ? WHERE id = ?").run(status, orderId);
  return getOrder(orderId);
}

function getProduct(productId) {
  return db.prepare(`
    SELECT p.*, pc.name AS category_name, p.stock_count < p.low_stock_threshold AS is_low_stock
    FROM products p
    LEFT JOIN product_categories pc ON pc.id = p.category_id
    WHERE p.id = ?
  `).get(productId);
}

function normalizeProductPayload({ name, categoryId, costPrice, sellingPrice, price, sku, stockCount, lowStockThreshold, inventoryScope }) {
  const normalizedName = normalizeName(name);
  const normalizedCategoryId = categoryId === null || categoryId === "" || categoryId === undefined ? null : Number(categoryId);
  const normalizedCostPrice = Number(costPrice ?? 0);
  const normalizedSellingPrice = Number(sellingPrice ?? price);
  const normalizedStockCount = Number(stockCount);
  const normalizedLowStockThreshold = Number(lowStockThreshold ?? 5);
  const normalizedSku = sku ? String(sku).trim() : null;
  const normalizedInventoryScope = inventoryScope === "store" ? "store" : "coffee";

  if (
    !normalizedName ||
    (normalizedCategoryId !== null && !Number.isInteger(normalizedCategoryId)) ||
    !Number.isInteger(normalizedCostPrice) ||
    normalizedCostPrice < 0 ||
    !Number.isInteger(normalizedSellingPrice) ||
    normalizedSellingPrice < 0 ||
    !Number.isInteger(normalizedLowStockThreshold) ||
    normalizedLowStockThreshold < 0
  ) {
    throw Object.assign(new Error("Invalid product payload"), { statusCode: 400 });
  }

  return {
    name: normalizedName,
    categoryId: normalizedCategoryId,
    costPrice: normalizedCostPrice,
    sellingPrice: normalizedSellingPrice,
    sku: normalizedSku,
    stockCount: Number.isInteger(normalizedStockCount) ? normalizedStockCount : 0,
    lowStockThreshold: normalizedLowStockThreshold,
    inventoryScope: normalizedInventoryScope
  };
}

function normalizeName(name) {
  return name ? String(name).trim() : "";
}

function validateCategory(categoryId) {
  if (categoryId === null) return;
  const category = db.prepare("SELECT id FROM product_categories WHERE id = ? AND active = 1").get(categoryId);
  if (!category) throw Object.assign(new Error("Category not found"), { statusCode: 404 });
}

function requireActiveShift() {
  if (!getActiveShiftId()) {
    throw Object.assign(new Error("Start a shift before processing inventory sales"), { statusCode: 409 });
  }
}

module.exports = {
  adjustStock,
  createCategory,
  createOrder,
  createProduct,
  createSale,
  listInventoryMovements,
  listCategories,
  listOrders,
  listProducts,
  removeCategory,
  removeInventoryMovement,
  removeProduct,
  updateCategory,
  updateProduct,
  updateOrderStatus
};
