const db = require("../database/db");
const { getBill } = require("./billing");
const { listExpenses } = require("./expenses");

// ── Independent hour-of-day filter ──────────────────────────────────────────
// Unlike the date range (which selects which days to include), this filters by
// time-of-day only — e.g. "only the 14:00–22:00 shift" — and applies across
// every day the date range covers. The two filters are orthogonal and either
// (or both) may be omitted. Supports overnight ranges (e.g. 22:00 -> 02:00).
const HOUR_PATTERN = /^\d{2}:\d{2}$/;

function addHourRangeCondition(conditions, params, column, fromHour, toHour) {
  const validFrom = fromHour && HOUR_PATTERN.test(fromHour) ? fromHour : null;
  const validTo = toHour && HOUR_PATTERN.test(toHour) ? toHour : null;
  if (!validFrom && !validTo) return;

  const timeExpr = `strftime('%H:%M', ${column})`;
  if (validFrom && validTo) {
    if (validFrom <= validTo) {
      conditions.push(`${timeExpr} >= ? AND ${timeExpr} <= ?`);
      params.push(validFrom, validTo);
    } else {
      // Overnight range, e.g. 22:00 -> 02:00
      conditions.push(`(${timeExpr} >= ? OR ${timeExpr} <= ?)`);
      params.push(validFrom, validTo);
    }
  } else if (validFrom) {
    conditions.push(`${timeExpr} >= ?`);
    params.push(validFrom);
  } else {
    conditions.push(`${timeExpr} <= ?`);
    params.push(validTo);
  }
}

function getBillReport({ from, to, fromHour, toHour, machineType = "all", reportType = "all", userId } = {}) {
  if (machineType === "cafe") {
    return getCafeSalesReport({ from, to, fromHour, toHour });
  }
  return getSessionReport({ from, to, fromHour, toHour, machineType, reportType, userId });
}

function getSessionReport({ from, to, fromHour, toHour, machineType, reportType, userId }) {
  const conditions = [];
  const params = [];

  if (from) {
    conditions.push("date(s.start_time) >= date(?)");
    params.push(from);
  }
  if (to) {
    conditions.push("date(s.start_time) <= date(?)");
    params.push(to);
  }
  addHourRangeCondition(conditions, params, "s.start_time", fromHour, toHour);
  if (machineType && machineType !== "all") {
    conditions.push("d.console_type = ?");
    params.push(String(machineType).toUpperCase());
  }
  if (reportType === "open") {
    conditions.push("s.status = 'active'");
  } else if (reportType === "closed") {
    conditions.push("s.status = 'closed'");
  }
  if (userId) {
    conditions.push(`(
      SELECT sh.user_id FROM shifts sh
      WHERE datetime(sh.started_at) <= datetime(s.start_time)
        AND (sh.ended_at IS NULL OR datetime(sh.ended_at) >= datetime(s.start_time))
      ORDER BY sh.started_at DESC LIMIT 1
    ) = ?`);
    params.push(Number(userId));
  }

  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

  const rows = db.prepare(`
    SELECT
      s.id,
      d.name AS device_name,
      d.console_type,
      s.mode,
      s.session_type,
      s.start_time,
      s.end_time,
      s.status,
      s.final_play_cost,
      s.play_discount,
      s.cafe_discount,
      s.play_discount_percent,
      s.cafe_discount_percent,
      s.revenue_status,
      s.notes,
      COALESCE((
        SELECT SUM(coi.line_total)
        FROM cafe_order_items coi
        JOIN cafe_orders co ON co.id = coi.order_id
        WHERE co.session_id = s.id AND co.status != 'cancelled'
      ), 0) - COALESCE(s.cafe_discount, 0) AS cafe_total,
      COALESCE((
        SELECT GROUP_CONCAT(coi.name || ' x' || coi.quantity, ', ')
        FROM cafe_order_items coi
        JOIN cafe_orders co ON co.id = coi.order_id
        WHERE co.session_id = s.id AND co.status != 'cancelled'
      ), '') AS cafe_items_summary,
      (
        SELECT sh.user_id FROM shifts sh
        WHERE datetime(sh.started_at) <= datetime(s.start_time)
          AND (sh.ended_at IS NULL OR datetime(sh.ended_at) >= datetime(s.start_time))
        ORDER BY sh.started_at DESC LIMIT 1
      ) AS shift_user_id,
      (
        SELECT u.display_name FROM users u
        JOIN shifts sh ON sh.user_id = u.id
        WHERE datetime(sh.started_at) <= datetime(s.start_time)
          AND (sh.ended_at IS NULL OR datetime(sh.ended_at) >= datetime(s.start_time))
        ORDER BY sh.started_at DESC LIMIT 1
      ) AS employee_name
    FROM sessions s
    JOIN devices d ON d.id = s.device_id
    ${where}
    ORDER BY s.start_time DESC, s.id DESC
  `).all(...params);

  const sessions = rows.map((row) => {
    const active = row.status === "active";
    let playCost, cafeTotal, total, elapsedMinutes;

    if (active) {
      try {
        const liveBill = getBill(row.id);
        playCost = liveBill?.playCost ?? 0;
        cafeTotal = Math.max(0, liveBill?.cafeTotal ?? 0);
        total = liveBill?.total ?? 0;
        elapsedMinutes = liveBill?.elapsedMinutes ?? 0;
      } catch {
        playCost = 0;
        cafeTotal = Math.max(0, row.cafe_total || 0);
        total = cafeTotal;
        elapsedMinutes = 0;
      }
    } else {
      playCost = row.final_play_cost || 0;
      cafeTotal = Math.max(0, row.cafe_total || 0);
      total = playCost + cafeTotal;
      elapsedMinutes = row.end_time && row.start_time
        ? Math.ceil((new Date(row.end_time) - new Date(row.start_time)) / 60000)
        : 0;
    }

    return {
      id: row.id,
      deviceName: row.device_name,
      consoleType: row.console_type,
      mode: row.mode,
      sessionType: row.session_type,
      startTime: row.start_time,
      endTime: active ? null : row.end_time,
      status: row.status,
      elapsedMinutes,
      playCost,
      cafeTotal,
      total,
      playDiscountPercent: row.play_discount_percent || 0,
      cafeDiscountPercent: row.cafe_discount_percent || 0,
      playDiscount: row.play_discount || 0,
      cafeDiscount: row.cafe_discount || 0,
      revenueStatus: row.revenue_status || "included",
      employeeName: row.employee_name || null,
      cafeItems: row.cafe_items_summary || null,
      notes: row.notes || null
    };
  });

  const includedSessions = sessions.filter((s) => s.revenueStatus === "included");
  const closedWithDuration = sessions.filter((s) => s.status === "closed" && s.elapsedMinutes > 0);

  const summary = {
    totalBills: sessions.length,
    openBills: sessions.filter((s) => s.status === "active").length,
    closedBills: sessions.filter((s) => s.status === "closed").length,
    totalPlayRevenue: includedSessions.reduce((n, s) => n + s.playCost, 0),
    totalCafeRevenue: includedSessions.reduce((n, s) => n + s.cafeTotal, 0),
    grandTotal: includedSessions.reduce((n, s) => n + s.total, 0),
    avgDurationMinutes: closedWithDuration.length
      ? Math.round(closedWithDuration.reduce((n, s) => n + s.elapsedMinutes, 0) / closedWithDuration.length)
      : 0
  };

  return { type: "sessions", summary, sessions };
}

function getCafeSalesReport({ from, to, fromHour, toHour }) {
  const conditions = [];
  const params = [];

  if (from) {
    conditions.push("date(cs.created_at) >= date(?)");
    params.push(from);
  }
  if (to) {
    conditions.push("date(cs.created_at) <= date(?)");
    params.push(to);
  }
  addHourRangeCondition(conditions, params, "cs.created_at", fromHour, toHour);

  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

  const sales = db.prepare(`
    SELECT
      cs.id,
      cs.total,
      cs.payment_method,
      cs.created_at,
      COALESCE((
        SELECT GROUP_CONCAT(csi.name || ' x' || csi.quantity, ', ')
        FROM cash_sale_items csi WHERE csi.sale_id = cs.id
      ), '') AS items_summary,
      (SELECT COUNT(*) FROM cash_sale_items csi WHERE csi.sale_id = cs.id) AS item_count
    FROM cash_sales cs
    ${where}
    ORDER BY cs.created_at DESC
  `).all(...params);

  const totalRevenue = sales.reduce((n, s) => n + (s.total || 0), 0);
  const summary = {
    totalSales: sales.length,
    totalRevenue,
    avgSale: sales.length ? Math.round(totalRevenue / sales.length) : 0
  };

  return { type: "cafe", summary, sales };
}

// ── Items Sales Report ────────────────────────────────────────────────────────

function getItemsSalesReport({ startDate, endDate } = {}) {
  const sessionConds = [];
  const sessionParams = [];
  const cashConds = [];
  const cashParams = [];

  if (startDate) {
    sessionConds.push("date(s.start_time) >= date(?)");
    sessionParams.push(startDate);
    cashConds.push("date(cs.created_at) >= date(?)");
    cashParams.push(startDate);
  }
  if (endDate) {
    sessionConds.push("date(s.start_time) <= date(?)");
    sessionParams.push(endDate);
    cashConds.push("date(cs.created_at) <= date(?)");
    cashParams.push(endDate);
  }

  const sessionWhere = sessionConds.length ? `AND ${sessionConds.join(" AND ")}` : "";
  const cashWhere    = cashConds.length    ? `WHERE ${cashConds.join(" AND ")}`   : "";

  const sessionRows = db.prepare(`
    SELECT coi.product_id, coi.name AS product_name,
           coi.quantity, coi.line_total AS revenue,
           coi.quantity * coi.cost_price AS cost
    FROM cafe_order_items coi
    JOIN cafe_orders co ON co.id = coi.order_id
    JOIN sessions s     ON s.id  = co.session_id
    WHERE co.status != 'cancelled' ${sessionWhere}
  `).all(...sessionParams);

  const cashRows = db.prepare(`
    SELECT csi.product_id, csi.name AS product_name,
           csi.quantity, csi.line_total AS revenue,
           csi.quantity * csi.cost_price AS cost
    FROM cash_sale_items csi
    JOIN cash_sales cs ON cs.id = csi.sale_id
    ${cashWhere}
  `).all(...cashParams);

  const productMap = new Map();

  function addRow(row, channel) {
    const key = row.product_id != null ? `id:${row.product_id}` : `name:${row.product_name}`;
    if (!productMap.has(key)) {
      productMap.set(key, {
        productId: row.product_id, productName: row.product_name,
        totalQty: 0, totalRevenue: 0, totalCost: 0,
        sessionQty: 0, sessionRevenue: 0,
        cashQty: 0,   cashRevenue: 0
      });
    }
    const g = productMap.get(key);
    g.totalQty += row.quantity; g.totalRevenue += row.revenue; g.totalCost += row.cost;
    if (channel === "session") { g.sessionQty += row.quantity; g.sessionRevenue += row.revenue; }
    else                       { g.cashQty    += row.quantity; g.cashRevenue    += row.revenue; }
  }

  for (const row of sessionRows) addRow(row, "session");
  for (const row of cashRows)    addRow(row, "cash");

  const items = [...productMap.values()].map((g) => {
    const netProfit     = g.totalRevenue - g.totalCost;
    const marginPercent = g.totalRevenue > 0 ? Math.round((netProfit / g.totalRevenue) * 100) : 0;
    return { ...g, netProfit, marginPercent };
  }).sort((a, b) => b.totalRevenue - a.totalRevenue);

  const totalRevenue   = items.reduce((n, i) => n + i.totalRevenue,  0);
  const totalNetProfit = items.reduce((n, i) => n + i.netProfit,     0);
  return {
    summary: {
      totalItems: items.length,
      totalQty:   items.reduce((n, i) => n + i.totalQty, 0),
      totalRevenue, totalCost: items.reduce((n, i) => n + i.totalCost, 0), totalNetProfit,
      overallMarginPercent: totalRevenue > 0 ? Math.round((totalNetProfit / totalRevenue) * 100) : 0
    },
    items
  };
}

// ── Items Balance Report ──────────────────────────────────────────────────────

function getItemsBalanceReport() {
  const rows = db.prepare(`
    SELECT
      p.id, p.name, p.stock_count AS currentBalance,
      p.cost_price, p.low_stock_threshold,
      p.stock_count < p.low_stock_threshold AS is_low_stock,
      pc.name AS category_name,
      COALESCE((
        SELECT SUM(im.quantity)
        FROM inventory_movements im
        WHERE im.product_id = p.id AND im.reason = 'purchase'
      ), 0) AS totalPurchased,
      COALESCE((
        SELECT SUM(-im.quantity)
        FROM inventory_movements im
        WHERE im.product_id = p.id AND im.reason IN ('sale', 'cash_sale')
      ), 0) AS totalSold,
      COALESCE((
        SELECT SUM(im.quantity)
        FROM inventory_movements im
        WHERE im.product_id = p.id
          AND im.reason NOT IN ('purchase', 'sale', 'cash_sale')
      ), 0) AS totalAdjusted
    FROM products p
    LEFT JOIN product_categories pc ON pc.id = p.category_id
    WHERE p.active = 1
    ORDER BY pc.name, p.name
  `).all();

  const items = rows.map((p) => ({
    productId: p.id, productName: p.name, categoryName: p.category_name || null,
    currentBalance: p.currentBalance,
    totalPurchased: p.totalPurchased, totalSold: p.totalSold, totalAdjusted: p.totalAdjusted,
    costPrice: p.cost_price, estimatedValue: p.currentBalance * p.cost_price,
    lowStockThreshold: p.low_stock_threshold, isLowStock: p.is_low_stock === 1
  }));

  return {
    summary: {
      totalItems: items.length,
      lowStockCount: items.filter((i) => i.isLowStock).length,
      totalEstimatedValue: items.reduce((n, i) => n + i.estimatedValue, 0)
    },
    items
  };
}

// ── Profit & Loss Report ──────────────────────────────────────────────────────

/**
 * Net profit for a date range: (play + cafe revenue) - cost of goods sold - operating expenses.
 * Reuses the existing session, cash-sale, and items-sales report builders instead of
 * re-deriving revenue/COGS totals with duplicate SQL.
 *
 * @param {object} params
 * @param {string} [params.from] - YYYY-MM-DD inclusive
 * @param {string} [params.to]   - YYYY-MM-DD inclusive
 */
function getProfitLossReport({ from, to } = {}) {
  const sessionReport = getSessionReport({ from, to, machineType: "all", reportType: "all" });
  const cafeSalesReport = getCafeSalesReport({ from, to });
  const itemsSalesReport = getItemsSalesReport({ startDate: from, endDate: to });
  const expenses = listExpenses({ from, to });

  const totalPlayRevenue = sessionReport.summary.totalPlayRevenue;
  const totalCafeRevenue = sessionReport.summary.totalCafeRevenue + cafeSalesReport.summary.totalRevenue;
  const totalRevenue = totalPlayRevenue + totalCafeRevenue;
  const totalCogs = itemsSalesReport.summary.totalCost;

  const expensesByCategory = new Map();
  for (const expense of expenses) {
    expensesByCategory.set(expense.category, (expensesByCategory.get(expense.category) || 0) + expense.amount);
  }
  const totalExpenses = expenses.reduce((n, e) => n + e.amount, 0);
  const netProfit = totalRevenue - totalCogs - totalExpenses;

  return {
    summary: {
      totalPlayRevenue,
      totalCafeRevenue,
      totalRevenue,
      totalCogs,
      totalExpenses,
      netProfit
    },
    expensesByCategory: [...expensesByCategory.entries()].map(([category, amount]) => ({ category, amount })),
    expenses
  };
}

module.exports = { getBillReport, getItemsSalesReport, getItemsBalanceReport, getProfitLossReport };
