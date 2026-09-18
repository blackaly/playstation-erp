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

function listInventoryMovements({ from, to, reason, productId, limit = 60 } = {}) {
  const conditions = [];
  const params = [];

  if (from) {
    conditions.push("date(im.created_at) >= date(?)");
    params.push(from);
  }
  if (to) {
    conditions.push("date(im.created_at) <= date(?)");
    params.push(to);
  }
  if (reason && reason !== "all") {
    conditions.push("im.reason = ?");
    params.push(reason);
  }
  if (productId) {
    conditions.push("im.product_id = ?");
    params.push(Number(productId));
  }

  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

  return db.prepare(`
    SELECT im.*, p.name AS product_name, p.sku, pc.name AS category_name
    FROM inventory_movements im
    JOIN products p ON p.id = im.product_id
    LEFT JOIN product_categories pc ON pc.id = p.category_id
    ${where}
    ORDER BY im.created_at DESC, im.id DESC
    LIMIT ?
  `).all(...params, Math.max(1, Math.min(Number(limit) || 60, 5000)));
}

function removeInventoryMovement(movementId) {
  const movement = db.prepare("SELECT * FROM inventory_movements WHERE id = ?").get(movementId);
  if (!movement) throw Object.assign(new Error("Inventory movement not found"), { statusCode: 404 });

  const tx = db.transaction(() => {
    // Reverse the stock effect this movement caused, so deleting a ledger
    // entry can never leave stock_count out of sync with the ledger itself.
    db.prepare("UPDATE products SET stock_count = stock_count - ? WHERE id = ?")
      .run(movement.quantity, movement.product_id);
    db.prepare("DELETE FROM inventory_movements WHERE id = ?").run(movementId);
  });
  tx();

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

function createProduct({ name, categoryId, costPrice, sellingPrice, price, sku, stockCount, lowStockThreshold, shiftInventoryGroup }) {
  const normalized = normalizeProductPayload({ name, categoryId, costPrice, sellingPrice, price, sku, stockCount, lowStockThreshold, shiftInventoryGroup });
  if (!Number.isInteger(normalized.stockCount) || normalized.stockCount < 0) {
    throw Object.assign(new Error("Invalid product payload"), { statusCode: 400 });
  }

  validateCategory(normalized.categoryId);

  const result = db.prepare(`
    INSERT INTO products (category_id, name, cost_price, price, sku, stock_count, low_stock_threshold, shift_inventory_group)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    normalized.categoryId,
    normalized.name,
    normalized.costPrice,
    normalized.sellingPrice,
    normalized.sku,
    normalized.stockCount,
    normalized.lowStockThreshold,
    normalized.shiftInventoryGroup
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
    shiftInventoryGroup: payload.shiftInventoryGroup
  });
  validateCategory(normalized.categoryId);

  db.prepare(`
    UPDATE products
    SET category_id = ?, name = ?, cost_price = ?, price = ?, sku = ?, low_stock_threshold = ?, shift_inventory_group = ?
    WHERE id = ?
  `).run(
    normalized.categoryId,
    normalized.name,
    normalized.costPrice,
    normalized.sellingPrice,
    normalized.sku,
    normalized.lowStockThreshold,
    normalized.shiftInventoryGroup,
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
  const normalizedItems = consolidateItems(items, "Invalid order item");

  const session = db.prepare("SELECT * FROM sessions WHERE id = ? AND status = 'active'").get(sessionId);
  if (!session) throw Object.assign(new Error("Active session not found"), { statusCode: 404 });

  const tx = db.transaction(() => {
    const orderResult = db.prepare("INSERT INTO cafe_orders (session_id) VALUES (?)").run(sessionId);
    const orderId = orderResult.lastInsertRowid;

    for (const item of normalizedItems) {
      const quantity = item.quantity;
      const product = db.prepare("SELECT * FROM products WHERE id = ? AND active = 1").get(item.productId);
      if (!product) throw Object.assign(new Error("Product not found"), { statusCode: 404 });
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
        INSERT INTO cafe_order_items (order_id, product_id, name, quantity, unit_price, line_total, cost_price)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(orderId, product.id, product.name, quantity, product.price, lineTotal, product.cost_price);
    }

    return getOrder(orderId);
  });

  return tx();
}

function returnSessionItem({ sessionId, productId, quantity = 1, unitPrice, itemName }) {
  const normalizedSessionId = Number(sessionId);
  const normalizedProductId = Number(productId);
  const normalizedQuantity = Number(quantity);
  const normalizedUnitPrice = Number(unitPrice);
  const normalizedItemName = normalizeName(itemName);
  if (
    !Number.isInteger(normalizedSessionId) ||
    !Number.isInteger(normalizedProductId) ||
    !Number.isInteger(normalizedQuantity) ||
    normalizedQuantity <= 0 ||
    !Number.isInteger(normalizedUnitPrice) ||
    normalizedUnitPrice < 0 ||
    !normalizedItemName
  ) {
    throw Object.assign(new Error("Invalid returned item payload"), { statusCode: 400 });
  }

  const session = db.prepare("SELECT id FROM sessions WHERE id = ? AND status = 'active'").get(normalizedSessionId);
  if (!session) throw Object.assign(new Error("Active session not found"), { statusCode: 404 });

  const tx = db.transaction(() => {
    const orderItems = db.prepare(`
      SELECT coi.*
      FROM cafe_order_items coi
      JOIN cafe_orders co ON co.id = coi.order_id
      WHERE co.session_id = ?
        AND coi.product_id = ?
        AND coi.unit_price = ?
        AND coi.name = ?
        AND co.status != 'cancelled'
      ORDER BY coi.id DESC
    `).all(normalizedSessionId, normalizedProductId, normalizedUnitPrice, normalizedItemName);
    const availableQuantity = orderItems.reduce((sum, item) => sum + item.quantity, 0);
    if (availableQuantity < normalizedQuantity) {
      throw Object.assign(new Error("Returned quantity exceeds the quantity on the active bill"), { statusCode: 409 });
    }

    let remaining = normalizedQuantity;
    const affectedOrderIds = new Set();
    for (const item of orderItems) {
      if (remaining === 0) break;
      const returnedFromLine = Math.min(remaining, item.quantity);
      const nextQuantity = item.quantity - returnedFromLine;
      affectedOrderIds.add(item.order_id);
      if (nextQuantity === 0) {
        db.prepare("DELETE FROM cafe_order_items WHERE id = ?").run(item.id);
      } else {
        db.prepare("UPDATE cafe_order_items SET quantity = ?, line_total = unit_price * ? WHERE id = ?")
          .run(nextQuantity, nextQuantity, item.id);
      }
      remaining -= returnedFromLine;
    }

    for (const orderId of affectedOrderIds) {
      const remainingItems = db.prepare("SELECT COUNT(*) AS count FROM cafe_order_items WHERE order_id = ?").get(orderId).count;
      if (remainingItems === 0) db.prepare("UPDATE cafe_orders SET status = 'cancelled' WHERE id = ?").run(orderId);
    }

    db.prepare("UPDATE products SET stock_count = stock_count + ? WHERE id = ?")
      .run(normalizedQuantity, normalizedProductId);
    db.prepare(`
      INSERT INTO inventory_movements (product_id, shift_id, quantity, reason, reference_type, reference_id)
      VALUES (?, ?, ?, 'customer_return', 'session', ?)
    `).run(normalizedProductId, getActiveShiftId(), normalizedQuantity, normalizedSessionId);

    return {
      sessionId: normalizedSessionId,
      productId: normalizedProductId,
      quantity: normalizedQuantity,
      bill: getBill(normalizedSessionId)
    };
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
  const normalizedItems = consolidateItems(items, "Invalid sale item");

  const tx = db.transaction(() => {
    const saleResult = db.prepare("INSERT INTO cash_sales (total, payment_method) VALUES (0, ?)").run(paymentMethod || "cash");
    const saleId = saleResult.lastInsertRowid;
    let total = 0;

    for (const item of normalizedItems) {
      const quantity = item.quantity;
      const product = db.prepare("SELECT * FROM products WHERE id = ? AND active = 1").get(item.productId);
      if (!product) throw Object.assign(new Error("Product not found"), { statusCode: 404 });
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
        INSERT INTO cash_sale_items (sale_id, product_id, name, quantity, unit_price, line_total, cost_price)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(saleId, product.id, product.name, quantity, product.price, lineTotal, product.cost_price);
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

function normalizeProductPayload({ name, categoryId, costPrice, sellingPrice, price, sku, stockCount, lowStockThreshold, shiftInventoryGroup }) {
  const normalizedName = normalizeName(name);
  const normalizedCategoryId = categoryId === null || categoryId === "" || categoryId === undefined ? null : Number(categoryId);
  const normalizedCostPrice = Number(costPrice ?? 0);
  const normalizedSellingPrice = Number(sellingPrice ?? price);
  const normalizedStockCount = Number(stockCount);
  const normalizedLowStockThreshold = Number(lowStockThreshold ?? 5);
  const normalizedSku = sku ? String(sku).trim() : null;
  const normalizedShiftInventoryGroup = shiftInventoryGroup === "normal" ? "normal" : "operations";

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
    shiftInventoryGroup: normalizedShiftInventoryGroup
  };
}

function consolidateItems(items, errorMessage) {
  const quantities = new Map();
  for (const item of items) {
    const productId = item.productId;
    const quantity = item.quantity ?? 1;
    if (!Number.isInteger(productId) || !Number.isInteger(quantity) || quantity <= 0) {
      throw Object.assign(new Error(errorMessage), { statusCode: 400 });
    }
    quantities.set(productId, (quantities.get(productId) || 0) + quantity);
  }
  return [...quantities.entries()].map(([productId, quantity]) => ({ productId, quantity }));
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
  returnSessionItem,
  updateCategory,
  updateProduct,
  updateOrderStatus
};
