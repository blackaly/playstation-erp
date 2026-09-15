const db = require("../database/db");

// ── Suppliers ────────────────────────────────────────────────────────────────

function listSuppliers() {
  return db.prepare(`
    SELECT id, name, phone, notes, created_at
    FROM suppliers
    ORDER BY name
  `).all();
}

function createSupplier({ name, phone, notes } = {}) {
  if (!name || !String(name).trim()) {
    throw Object.assign(new Error("Supplier name is required"), { statusCode: 400 });
  }
  const result = db.prepare(`
    INSERT INTO suppliers (name, phone, notes)
    VALUES (?, ?, ?)
  `).run(String(name).trim(), phone ? String(phone).trim() : null, notes ? String(notes).trim() : null);
  return db.prepare("SELECT * FROM suppliers WHERE id = ?").get(result.lastInsertRowid);
}

// ── Purchase invoices ────────────────────────────────────────────────────────

/**
 * Record a new purchase invoice with its line items.
 *
 * @param {object} body
 * @param {number}   body.supplierId
 * @param {string}   body.invoiceDate  - YYYY-MM-DD
 * @param {string}   [body.notes]
 * @param {Array<{
 *   productId?:     number,
 *   productName:    string,
 *   purchasedUnit:  string,   // e.g. "كرتون"
 *   itemsPerUnit:   number,   // pieces per carton/packet
 *   unitsPurchased: number,   // how many cartons/packets bought
 *   totalCost:      number    // total cost for this line in piasters (EGP × 100)
 * }>} body.items
 */
function createPurchaseInvoice({ supplierId, invoiceDate, notes, items = [] } = {}) {
  if (!supplierId) throw Object.assign(new Error("supplierId is required"), { statusCode: 400 });
  if (!invoiceDate || !/^\d{4}-\d{2}-\d{2}$/.test(invoiceDate)) {
    throw Object.assign(new Error("invoiceDate must be YYYY-MM-DD"), { statusCode: 400 });
  }
  if (!items.length) throw Object.assign(new Error("At least one item is required"), { statusCode: 400 });

  for (const item of items) {
    if (!item.productName?.trim()) throw Object.assign(new Error("productName is required on every item"), { statusCode: 400 });
    if (!item.purchasedUnit?.trim()) throw Object.assign(new Error("purchasedUnit is required on every item"), { statusCode: 400 });
    if (!Number.isInteger(Number(item.itemsPerUnit)) || Number(item.itemsPerUnit) < 1) {
      throw Object.assign(new Error("itemsPerUnit must be a positive integer"), { statusCode: 400 });
    }
    if (!Number.isInteger(Number(item.unitsPurchased)) || Number(item.unitsPurchased) < 1) {
      throw Object.assign(new Error("unitsPurchased must be a positive integer"), { statusCode: 400 });
    }
    if (!Number.isInteger(Number(item.totalCost)) || Number(item.totalCost) < 0) {
      throw Object.assign(new Error("totalCost must be a non-negative integer (piasters)"), { statusCode: 400 });
    }
  }

  const insertInvoice = db.prepare(`
    INSERT INTO purchase_invoices (supplier_id, invoice_date, notes)
    VALUES (?, ?, ?)
  `);
  const insertItem = db.prepare(`
    INSERT INTO purchase_invoice_items
      (invoice_id, product_id, product_name, purchased_unit, items_per_unit, units_purchased, total_cost)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  const tx = db.transaction(() => {
    const { lastInsertRowid: invoiceId } = insertInvoice.run(
      Number(supplierId),
      invoiceDate,
      notes ? String(notes).trim() : null
    );
    for (const item of items) {
      insertItem.run(
        invoiceId,
        item.productId ? Number(item.productId) : null,
        String(item.productName).trim(),
        String(item.purchasedUnit).trim(),
        Number(item.itemsPerUnit),
        Number(item.unitsPurchased),
        Number(item.totalCost)
      );
    }
    return invoiceId;
  });

  const invoiceId = tx();
  return getInvoice(invoiceId);
}

function getInvoice(invoiceId) {
  const invoice = db.prepare(`
    SELECT pi.*, s.name AS supplier_name, s.phone AS supplier_phone
    FROM purchase_invoices pi
    JOIN suppliers s ON s.id = pi.supplier_id
    WHERE pi.id = ?
  `).get(invoiceId);
  if (!invoice) return null;

  invoice.items = db.prepare(`
    SELECT *, (items_per_unit * units_purchased) AS total_base_pieces,
      CAST(total_cost AS REAL) / (items_per_unit * units_purchased) AS cost_per_piece_real
    FROM purchase_invoice_items
    WHERE invoice_id = ?
    ORDER BY id
  `).all(invoiceId).map(normalizeItem);

  return invoice;
}

// ── Purchase report ──────────────────────────────────────────────────────────

/**
 * Items Purchase Report (تقرير مشتريات الأصناف)
 *
 * Returns all purchased line items in the date range, grouped by product.
 * Each group shows the total pieces received, total cash spent (EGP piasters),
 * cost-per-piece, and every supplier that provided the item.
 *
 * @param {object} params
 * @param {string} [params.startDate] - YYYY-MM-DD inclusive
 * @param {string} [params.endDate]   - YYYY-MM-DD inclusive
 */
function getPurchaseReport({ startDate, endDate } = {}) {
  const conditions = [];
  const params = [];

  // Date-only comparison — strip any time component from the stored ISO date
  if (startDate) {
    conditions.push("date(pi.invoice_date) >= date(?)");
    params.push(startDate);
  }
  if (endDate) {
    conditions.push("date(pi.invoice_date) <= date(?)");
    params.push(endDate);
  }

  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

  const rows = db.prepare(`
    SELECT
      pii.id,
      pii.product_id,
      pii.product_name,
      pii.purchased_unit,
      pii.items_per_unit,
      pii.units_purchased,
      pii.items_per_unit * pii.units_purchased       AS total_base_pieces,
      pii.total_cost,
      -- cost per individual piece, kept as real for precision; round when returning
      CAST(pii.total_cost AS REAL) / (pii.items_per_unit * pii.units_purchased) AS cost_per_piece_real,
      pi.id           AS invoice_id,
      pi.invoice_date,
      pi.notes        AS invoice_notes,
      s.id            AS supplier_id,
      s.name          AS supplier_name
    FROM purchase_invoice_items pii
    JOIN purchase_invoices pi ON pi.id = pii.invoice_id
    JOIN suppliers s          ON s.id  = pi.supplier_id
    ${where}
    ORDER BY pi.invoice_date DESC, pii.id DESC
  `).all(...params);

  // ── Group by product ──────────────────────────────────────────────────────
  // Key: product_id when linked to catalog, otherwise fall back to product_name
  const productMap = new Map();

  for (const row of rows) {
    const key = row.product_id != null ? `id:${row.product_id}` : `name:${row.product_name}`;

    if (!productMap.has(key)) {
      productMap.set(key, {
        productId: row.product_id,
        productName: row.product_name,
        totalBasePieces: 0,
        totalCost: 0,       // piasters
        supplierSet: new Set(),
        purchases: []
      });
    }

    const group = productMap.get(key);
    group.totalBasePieces += row.total_base_pieces;
    group.totalCost       += row.total_cost;
    group.supplierSet.add(row.supplier_name);
    group.purchases.push({
      invoiceId:       row.invoice_id,
      invoiceDate:     row.invoice_date,
      supplierName:    row.supplier_name,
      purchasedUnit:   row.purchased_unit,
      itemsPerUnit:    row.items_per_unit,
      unitsPurchased:  row.units_purchased,
      totalBasePieces: row.total_base_pieces,
      totalCost:       row.total_cost,
      costPerPiece:    Math.round(row.cost_per_piece_real) // piasters, rounded
    });
  }

  const items = [...productMap.values()].map((group) => ({
    productId:       group.productId,
    productName:     group.productName,
    totalBasePieces: group.totalBasePieces,
    totalCost:       group.totalCost,
    // Weighted average cost per piece across all purchases in range
    costPerPiece: group.totalBasePieces > 0
      ? Math.round(group.totalCost / group.totalBasePieces)
      : 0,
    suppliers: [...group.supplierSet],
    purchases: group.purchases
  }));

  const summary = {
    totalDistinctItems: items.length,
    totalPurchaseLines: rows.length,
    grandTotalCost:     items.reduce((n, item) => n + item.totalCost, 0)
  };

  return { summary, items };
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function normalizeItem(row) {
  return {
    id:              row.id,
    productId:       row.product_id,
    productName:     row.product_name,
    purchasedUnit:   row.purchased_unit,
    itemsPerUnit:    row.items_per_unit,
    unitsPurchased:  row.units_purchased,
    totalBasePieces: row.total_base_pieces,
    totalCost:       row.total_cost,
    costPerPiece:    Math.round(row.cost_per_piece_real)
  };
}

module.exports = {
  listSuppliers,
  createSupplier,
  createPurchaseInvoice,
  getInvoice,
  getPurchaseReport
};
