const db = require("../database/db");

function getRevenueAnalytics() {
  return {
    generatedAt: new Date().toISOString(),
    today: getSummary("day"),
    week: getSummary("week"),
    month: getSummary("month"),
    daily: getSeries("day", 14),
    weekly: getSeries("week", 8),
    monthly: getSeries("month", 12),
    stationUtilization: getStationUtilization(),
    consoleUtilization: getConsoleUtilization(),
    peakHours: getPeakHours()
  };
}

function getSummary(period) {
  const range = periodRange(period);
  const playstationRevenue = getPlaystationRevenue(range.start, range.end);
  const coffeeRevenue = getCoffeeRevenue(range.start, range.end);

  return {
    label: range.label,
    playstationRevenue,
    coffeeRevenue,
    totalRevenue: playstationRevenue + coffeeRevenue
  };
}

function getSeries(period, count) {
  const ranges = [];
  for (let offset = count - 1; offset >= 0; offset -= 1) {
    ranges.push(periodRange(period, offset));
  }

  return ranges.map((range) => {
    const playstationRevenue = getPlaystationRevenue(range.start, range.end);
    const coffeeRevenue = getCoffeeRevenue(range.start, range.end);
    return {
      label: range.label,
      start: range.start.toISOString(),
      end: range.end.toISOString(),
      playstationRevenue,
      coffeeRevenue,
      totalRevenue: playstationRevenue + coffeeRevenue
    };
  });
}

function getPlaystationRevenue(start, end) {
  return db.prepare(`
    SELECT COALESCE(SUM(final_play_cost), 0) AS total
    FROM sessions
    WHERE status = 'closed'
      AND revenue_status = 'included'
      AND datetime(end_time) >= datetime(?)
      AND datetime(end_time) < datetime(?)
  `).get(start.toISOString(), end.toISOString()).total;
}

function getCoffeeRevenue(start, end) {
  const roomOrders = db.prepare(`
    SELECT COALESCE(SUM(gross_total - MIN(gross_total, cafe_discount)), 0) AS total
    FROM (
      SELECT s.id, SUM(coi.line_total) AS gross_total, COALESCE(s.cafe_discount, 0) AS cafe_discount
      FROM cafe_order_items coi
      JOIN cafe_orders co ON co.id = coi.order_id
      JOIN sessions s ON s.id = co.session_id
      WHERE co.status != 'cancelled'
        AND s.revenue_status = 'included'
        AND datetime(co.created_at) >= datetime(?)
        AND datetime(co.created_at) < datetime(?)
      GROUP BY s.id
    )
  `).get(start.toISOString(), end.toISOString()).total;

  const cashSales = db.prepare(`
    SELECT COALESCE(SUM(total), 0) AS total
    FROM cash_sales
    WHERE datetime(created_at) >= datetime(?)
      AND datetime(created_at) < datetime(?)
  `).get(start.toISOString(), end.toISOString()).total;

  return roomOrders + cashSales;
}

function getStationUtilization() {
  return db.prepare(`
    SELECT
      d.id,
      d.name,
      d.type,
      d.console_type AS consoleType,
      d.is_vip AS isVip,
      COALESCE(ps.session_count, 0) AS sessionCount,
      COALESCE(ps.billable_minutes, 0) AS billableMinutes,
      COALESCE(ps.playstation_revenue, 0) AS playstationRevenue,
      COALESCE(cf.coffee_revenue, 0) AS coffeeRevenue,
      COALESCE(ps.playstation_revenue, 0) + COALESCE(cf.coffee_revenue, 0) AS totalRevenue
    FROM devices d
    LEFT JOIN (
      SELECT
        device_id,
        COUNT(*) AS session_count,
        CAST(SUM(CASE
          WHEN (((julianday(end_time) - julianday(start_time)) * 24 * 60) - (COALESCE(total_paused_seconds, 0) / 60.0)) < 1 THEN 1
          ELSE (((julianday(end_time) - julianday(start_time)) * 24 * 60) - (COALESCE(total_paused_seconds, 0) / 60.0))
        END) AS INTEGER) AS billable_minutes,
        SUM(final_play_cost) AS playstation_revenue
      FROM sessions
      WHERE status = 'closed' AND revenue_status = 'included'
      GROUP BY device_id
    ) ps ON ps.device_id = d.id
    LEFT JOIN (
      SELECT device_id, SUM(gross_total - MIN(gross_total, cafe_discount)) AS coffee_revenue
      FROM (
        SELECT s.id, s.device_id, SUM(coi.line_total) AS gross_total, COALESCE(s.cafe_discount, 0) AS cafe_discount
        FROM cafe_order_items coi
        JOIN cafe_orders co ON co.id = coi.order_id
        JOIN sessions s ON s.id = co.session_id
        WHERE co.status != 'cancelled' AND s.revenue_status = 'included'
        GROUP BY s.id, s.device_id
      )
      GROUP BY device_id
    ) cf ON cf.device_id = d.id
    WHERE d.active = 1
    ORDER BY totalRevenue DESC, sessionCount DESC, d.name
  `).all();
}

function getConsoleUtilization() {
  return db.prepare(`
    SELECT
      d.console_type AS consoleType,
      COUNT(DISTINCT d.id) AS roomCount,
      COALESCE(SUM(ps.session_count), 0) AS sessionCount,
      COALESCE(SUM(ps.billable_minutes), 0) AS billableMinutes,
      COALESCE(SUM(ps.playstation_revenue), 0) AS playstationRevenue,
      COALESCE(SUM(cf.coffee_revenue), 0) AS coffeeRevenue,
      COALESCE(SUM(ps.playstation_revenue), 0) + COALESCE(SUM(cf.coffee_revenue), 0) AS totalRevenue
    FROM devices d
    LEFT JOIN (
      SELECT
        device_id,
        COUNT(*) AS session_count,
        CAST(SUM(CASE
          WHEN (((julianday(end_time) - julianday(start_time)) * 24 * 60) - (COALESCE(total_paused_seconds, 0) / 60.0)) < 1 THEN 1
          ELSE (((julianday(end_time) - julianday(start_time)) * 24 * 60) - (COALESCE(total_paused_seconds, 0) / 60.0))
        END) AS INTEGER) AS billable_minutes,
        SUM(final_play_cost) AS playstation_revenue
      FROM sessions
      WHERE status = 'closed' AND revenue_status = 'included'
      GROUP BY device_id
    ) ps ON ps.device_id = d.id
    LEFT JOIN (
      SELECT device_id, SUM(gross_total - MIN(gross_total, cafe_discount)) AS coffee_revenue
      FROM (
        SELECT s.id, s.device_id, SUM(coi.line_total) AS gross_total, COALESCE(s.cafe_discount, 0) AS cafe_discount
        FROM cafe_order_items coi
        JOIN cafe_orders co ON co.id = coi.order_id
        JOIN sessions s ON s.id = co.session_id
        WHERE co.status != 'cancelled' AND s.revenue_status = 'included'
        GROUP BY s.id, s.device_id
      )
      GROUP BY device_id
    ) cf ON cf.device_id = d.id
    WHERE d.active = 1
    GROUP BY d.console_type
    ORDER BY totalRevenue DESC, sessionCount DESC
  `).all();
}

function getPeakHours() {
  return db.prepare(`
    SELECT
      CAST(strftime('%w', start_time) AS INTEGER) AS weekday,
      CAST(strftime('%H', start_time) AS INTEGER) AS hour,
      COUNT(*) AS sessionCount,
      CAST(SUM(CASE
        WHEN (((julianday(end_time) - julianday(start_time)) * 24 * 60) - (COALESCE(total_paused_seconds, 0) / 60.0)) < 1 THEN 1
        ELSE (((julianday(end_time) - julianday(start_time)) * 24 * 60) - (COALESCE(total_paused_seconds, 0) / 60.0))
      END) AS INTEGER) AS billableMinutes,
      SUM(final_play_cost) AS playstationRevenue
    FROM sessions
    WHERE status = 'closed' AND revenue_status = 'included'
    GROUP BY weekday, hour
    ORDER BY sessionCount DESC, playstationRevenue DESC
    LIMIT 12
  `).all().map((row) => ({
    ...row,
    label: `${weekdayName(row.weekday)} ${formatHour(row.hour)}`
  }));
}

function weekdayName(day) {
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][day] || "";
}

function formatHour(hour) {
  const suffix = hour >= 12 ? "PM" : "AM";
  const display = hour % 12 || 12;
  return `${display}:00 ${suffix}`;
}

function periodRange(period, offset = 0) {
  const now = new Date();
  if (period === "day") return dayRange(now, offset);
  if (period === "week") return weekRange(now, offset);
  if (period === "month") return monthRange(now, offset);
  throw Object.assign(new Error("Invalid analytics period"), { statusCode: 400 });
}

function dayRange(now, offset) {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return {
    label: start.toLocaleDateString("en", { month: "short", day: "numeric" }),
    start,
    end
  };
}

function weekRange(now, offset) {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const day = start.getDay();
  const mondayOffset = day === 0 ? -6 : 1 - day;
  start.setDate(start.getDate() + mondayOffset - offset * 7);
  const end = new Date(start);
  end.setDate(end.getDate() + 7);
  return {
    label: `Week of ${start.toLocaleDateString("en", { month: "short", day: "numeric" })}`,
    start,
    end
  };
}

function monthRange(now, offset) {
  const start = new Date(now.getFullYear(), now.getMonth() - offset, 1);
  const end = new Date(start);
  end.setMonth(end.getMonth() + 1);
  return {
    label: start.toLocaleDateString("en", { month: "short", year: "numeric" }),
    start,
    end
  };
}

module.exports = {
  getRevenueAnalytics
};
