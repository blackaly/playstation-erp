const db = require("../database/db");
const { getBill } = require("./billing");

function getActiveShift(options = {}) {
  const shift = db.prepare(`
    SELECT sh.*, u.display_name AS employee_name, u.username, u.role
    FROM shifts sh
    JOIN users u ON u.id = sh.user_id
    WHERE sh.status = 'active'
    ORDER BY sh.id DESC
    LIMIT 1
  `).get();
  return shift ? getShiftReport(shift.id, options) : null;
}

function listShifts(filters = {}) {
  const { where, params } = buildShiftFilters(filters);
  return db.prepare(`
    SELECT sh.id, sh.status, sh.started_at, sh.ended_at, sh.notes,
      u.display_name AS employee_name, u.username, u.role,
      COALESCE(SUM(CASE
        WHEN p.shift_inventory_group = 'operations' AND sic.difference_quantity < 0
          THEN -sic.difference_quantity
        ELSE 0
      END), 0) AS shortage_quantity
    FROM shifts sh
    JOIN users u ON u.id = sh.user_id
    LEFT JOIN shift_inventory_counts sic ON sic.shift_id = sh.id
    LEFT JOIN products p ON p.id = sic.product_id
    ${where}
    GROUP BY sh.id
    ORDER BY sh.started_at DESC, sh.id DESC
    LIMIT ?
  `).all(...params, Math.max(1, Math.min(Number(filters.limit) || 30, 100)));
}

function listShiftReports(filters = {}) {
  return listShifts({ ...filters, limit: 100 }).map((shift) => getShiftReport(shift.id, filters));
}

function startShift(userId, { counts, notes } = {}) {
  if (getActiveShift()) {
    throw Object.assign(new Error("Close the active shift before starting another shift"), { statusCode: 409 });
  }
  const products = db.prepare(`
    SELECT id, stock_count
    FROM products
    WHERE active = 1 AND shift_inventory_group = 'operations'
    ORDER BY id
  `).all();
  const normalizedCounts = normalizeCounts(counts, products);
  const startedAt = new Date().toISOString();

  const tx = db.transaction(() => {
    const result = db.prepare(`
      INSERT INTO shifts (user_id, started_at, notes)
      VALUES (?, ?, ?)
    `).run(userId, startedAt, notes ? String(notes).trim() : null);
    const insertCount = db.prepare(`
      INSERT INTO shift_inventory_counts (shift_id, product_id, opening_quantity)
      VALUES (?, ?, ?)
    `);
    const updateStock = db.prepare("UPDATE products SET stock_count = ? WHERE id = ?");
    for (const product of products) {
      const quantity = normalizedCounts.get(product.id);
      insertCount.run(result.lastInsertRowid, product.id, quantity);
      updateStock.run(quantity, product.id);
    }
    return result.lastInsertRowid;
  });

  return getShiftReport(tx());
}

function closeShift(shiftId, user, { counts } = {}) {
  const shift = db.prepare("SELECT * FROM shifts WHERE id = ?").get(shiftId);
  if (!shift) throw Object.assign(new Error("Shift not found"), { statusCode: 404 });
  if (shift.status !== "active") return getShiftReport(shiftId);
  if (user.role !== "owner" && shift.user_id !== user.id) {
    throw Object.assign(new Error("Only the responsible cashier or owner can close this shift"), { statusCode: 403 });
  }

  const products = db.prepare(`
    SELECT p.id, p.stock_count
    FROM shift_inventory_counts sic
    JOIN products p ON p.id = sic.product_id
    WHERE sic.shift_id = ? AND p.shift_inventory_group = 'operations'
    ORDER BY p.id
  `).all(shiftId);
  const normalizedCounts = normalizeCounts(counts, products);
  const endedAt = new Date().toISOString();

  const tx = db.transaction(() => {
    const movementTotals = db.prepare(`
      SELECT product_id,
        COALESCE(SUM(CASE WHEN quantity > 0 THEN quantity ELSE 0 END), 0) AS added,
        COALESCE(SUM(CASE WHEN quantity < 0 THEN -quantity ELSE 0 END), 0) AS sold
      FROM inventory_movements
      WHERE shift_id = ?
      GROUP BY product_id
    `).all(shiftId);
    const totalsByProduct = new Map(movementTotals.map((row) => [row.product_id, row]));
    const openingStatement = db.prepare(`
      SELECT opening_quantity FROM shift_inventory_counts WHERE shift_id = ? AND product_id = ?
    `);
    const updateCount = db.prepare(`
      UPDATE shift_inventory_counts
      SET closing_quantity = ?, added_quantity = ?, sold_quantity = ?,
          expected_quantity = ?, difference_quantity = ?
      WHERE shift_id = ? AND product_id = ?
    `);
    const updateStock = db.prepare("UPDATE products SET stock_count = ? WHERE id = ?");

    for (const product of products) {
      const opening = openingStatement.get(shiftId, product.id).opening_quantity;
      const movement = totalsByProduct.get(product.id) || { added: 0, sold: 0 };
      const closing = normalizedCounts.get(product.id);
      const expected = opening + movement.added - movement.sold;
      updateCount.run(closing, movement.added, movement.sold, expected, closing - expected, shiftId, product.id);
      updateStock.run(closing, product.id);
    }
    db.prepare("UPDATE shifts SET status = 'closed', ended_at = ? WHERE id = ?").run(endedAt, shiftId);
  });
  tx();
  return getShiftReport(shiftId);
}

function getShiftReport(shiftId, { includeActiveSessions = true } = {}) {
  const shift = db.prepare(`
    SELECT sh.*, u.display_name AS employee_name, u.username, u.role
    FROM shifts sh
    JOIN users u ON u.id = sh.user_id
    WHERE sh.id = ?
  `).get(shiftId);
  if (!shift) return null;
  const items = db.prepare(`
    SELECT sic.*, p.name, p.sku, p.shift_inventory_group, pc.name AS category_name
    FROM shift_inventory_counts sic
    JOIN products p ON p.id = sic.product_id
    LEFT JOIN product_categories pc ON pc.id = p.category_id
    WHERE sic.shift_id = ? AND p.shift_inventory_group = 'operations'
    ORDER BY COALESCE(pc.name, 'Uncategorized'), p.name
  `).all(shiftId);
  if (shift.status === "active") {
    const movements = db.prepare(`
      SELECT product_id,
        COALESCE(SUM(CASE WHEN quantity > 0 THEN quantity ELSE 0 END), 0) AS added,
        COALESCE(SUM(CASE WHEN quantity < 0 THEN -quantity ELSE 0 END), 0) AS sold
      FROM inventory_movements
      WHERE shift_id = ?
      GROUP BY product_id
    `).all(shiftId);
    const byProduct = new Map(movements.map((row) => [row.product_id, row]));
    for (const item of items) {
      const movement = byProduct.get(item.product_id) || { added: 0, sold: 0 };
      item.added_quantity = movement.added;
      item.sold_quantity = movement.sold;
      item.expected_quantity = item.opening_quantity + movement.added - movement.sold;
    }
  }
  const sessions = getShiftSessions(shift, normalizeBoolean(includeActiveSessions));
  return {
    ...shift,
    items,
    sessions,
    sessionCount: sessions.length,
    activeSessionCount: sessions.filter((session) => session.active).length,
    playstationRevenue: sessions.reduce((sum, session) => sum + (session.total || 0), 0),
    totalShortage: items.reduce((sum, item) => sum + Math.max(0, -(item.difference_quantity || 0)), 0),
    totalDifference: items.reduce((sum, item) => sum + (item.difference_quantity || 0), 0)
  };
}

function getShiftSessions(shift, includeActiveSessions) {
  const boundary = shift.ended_at || new Date().toISOString();
  return db.prepare(`
    SELECT s.id, s.device_id, d.name AS device_name, d.console_type, s.mode, s.session_type,
      s.start_time, s.end_time, s.status, s.final_play_cost, s.revenue_status,
      COALESCE((
        SELECT SUM(coi.line_total)
        FROM cafe_order_items coi
        JOIN cafe_orders co ON co.id = coi.order_id
        WHERE co.session_id = s.id AND co.status != 'cancelled'
      ), 0) - COALESCE(s.cafe_discount, 0) AS cafe_total
    FROM sessions s
    JOIN devices d ON d.id = s.device_id
    WHERE datetime(s.start_time) <= datetime(?)
      AND (s.end_time IS NULL OR datetime(s.end_time) >= datetime(?))
    ORDER BY
      CASE WHEN s.end_time IS NULL OR datetime(s.end_time) > datetime(?) THEN 1 ELSE 0 END,
      s.start_time,
      s.id
  `).all(boundary, shift.started_at, boundary).map((session) => {
    const active = session.status === "active";
    const liveBill = active && includeActiveSessions ? getBill(session.id) : null;
    return {
      id: session.id,
      deviceId: session.device_id,
      deviceName: session.device_name,
      consoleType: session.console_type,
      mode: session.mode,
      sessionType: session.session_type,
      startTime: session.start_time,
      endTime: active ? null : session.end_time,
      active,
      playCost: active ? liveBill?.playCost ?? 0 : session.final_play_cost || 0,
      cafeTotal: active ? liveBill?.cafeTotal ?? 0 : Math.max(0, session.cafe_total || 0),
      total: active ? liveBill?.total ?? 0 : (session.final_play_cost || 0) + Math.max(0, session.cafe_total || 0),
      revenueStatus: session.revenue_status || "included"
    };
  }).filter((session) => includeActiveSessions || !session.active);
}

function getActiveShiftId() {
  return db.prepare("SELECT id FROM shifts WHERE status = 'active' ORDER BY id DESC LIMIT 1").get()?.id || null;
}

function normalizeCounts(counts, products) {
  if (!Array.isArray(counts) || counts.length !== products.length) {
    throw Object.assign(new Error("A count is required for every active inventory item"), { statusCode: 400 });
  }
  const map = new Map();
  for (const count of counts) {
    const productId = Number(count.productId);
    const quantity = Number(count.quantity);
    if (!Number.isInteger(productId) || !Number.isInteger(quantity) || quantity < 0 || map.has(productId)) {
      throw Object.assign(new Error("Inventory counts must be non-negative whole numbers"), { statusCode: 400 });
    }
    map.set(productId, quantity);
  }
  if (products.some((product) => !map.has(product.id))) {
    throw Object.assign(new Error("A count is required for every active inventory item"), { statusCode: 400 });
  }
  return map;
}

function buildShiftFilters({
  startDate,
  endDate,
  openingStartDate,
  openingEndDate,
  closingStartDate,
  closingEndDate,
  openingTime,
  closingTime,
  timezoneOffsetMinutes
} = {}) {
  const conditions = [];
  const params = [];
  const timezoneModifier = normalizeTimezoneOffset(timezoneOffsetMinutes);
  if (startDate || openingStartDate) {
    conditions.push("datetime(sh.started_at) >= datetime(?)");
    params.push(startDate || openingStartDate);
  }
  if (endDate || openingEndDate) {
    conditions.push("datetime(sh.started_at) <= datetime(?)");
    params.push(endDate || openingEndDate);
  }
  if (closingStartDate) {
    conditions.push("sh.ended_at IS NOT NULL AND datetime(sh.ended_at) >= datetime(?)");
    params.push(closingStartDate);
  }
  if (closingEndDate) {
    conditions.push("sh.ended_at IS NOT NULL AND datetime(sh.ended_at) <= datetime(?)");
    params.push(closingEndDate);
  }
  if (openingTime) {
    conditions.push("strftime('%H:%M', sh.started_at, ?) >= ?");
    params.push(timezoneModifier, normalizeTime(openingTime));
  }
  if (closingTime) {
    conditions.push("sh.ended_at IS NOT NULL AND strftime('%H:%M', sh.ended_at, ?) <= ?");
    params.push(timezoneModifier, normalizeTime(closingTime));
  }
  return {
    where: conditions.length ? `WHERE ${conditions.join(" AND ")}` : "",
    params
  };
}

function normalizeTime(value) {
  const normalized = String(value || "").trim();
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(normalized)) {
    throw Object.assign(new Error("Shift time filters must use HH:MM format"), { statusCode: 400 });
  }
  return normalized;
}

function normalizeTimezoneOffset(value) {
  const minutes = Number(value);
  const safeMinutes = Number.isInteger(minutes) && Math.abs(minutes) <= 840 ? minutes : 0;
  return `${safeMinutes >= 0 ? "+" : ""}${safeMinutes} minutes`;
}

function normalizeBoolean(value) {
  return value === true || value === "true" || value === "1";
}

module.exports = {
  closeShift,
  getActiveShift,
  getActiveShiftId,
  getShiftReport,
  listShiftReports,
  listShifts,
  startShift
};
