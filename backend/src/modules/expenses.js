const db = require("../database/db");

const CATEGORIES = ["rent", "salaries", "utilities", "other"];

// ── Expenses ─────────────────────────────────────────────────────────────────

/**
 * @param {object} params
 * @param {string} [params.from]     - YYYY-MM-DD inclusive
 * @param {string} [params.to]       - YYYY-MM-DD inclusive
 * @param {string} [params.category]
 */
function listExpenses({ from, to, category } = {}) {
  const conditions = [];
  const params = [];

  if (from) {
    conditions.push("date(e.expense_date) >= date(?)");
    params.push(from);
  }
  if (to) {
    conditions.push("date(e.expense_date) <= date(?)");
    params.push(to);
  }
  if (category && category !== "all") {
    conditions.push("e.category = ?");
    params.push(category);
  }

  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

  return db.prepare(`
    SELECT e.id, e.category, e.description, e.amount, e.expense_date, e.created_at,
      u.display_name AS created_by_name
    FROM expenses e
    LEFT JOIN users u ON u.id = e.created_by
    ${where}
    ORDER BY date(e.expense_date) DESC, e.id DESC
  `).all(...params);
}

/**
 * @param {object} body
 * @param {string} body.category     - 'rent' | 'salaries' | 'utilities' | 'other'
 * @param {number} body.amount       - piasters (EGP × 100)
 * @param {string} body.expenseDate  - YYYY-MM-DD
 * @param {string} [body.description]
 * @param {number} [userId]
 */
function createExpense({ category, amount, expenseDate, description } = {}, userId) {
  if (!CATEGORIES.includes(category)) {
    throw Object.assign(new Error(`category must be one of: ${CATEGORIES.join(", ")}`), { statusCode: 400 });
  }
  if (!Number.isInteger(Number(amount)) || Number(amount) <= 0) {
    throw Object.assign(new Error("amount must be a positive integer (piasters)"), { statusCode: 400 });
  }
  if (!expenseDate || !/^\d{4}-\d{2}-\d{2}$/.test(expenseDate)) {
    throw Object.assign(new Error("expenseDate must be YYYY-MM-DD"), { statusCode: 400 });
  }

  const result = db.prepare(`
    INSERT INTO expenses (category, description, amount, expense_date, created_by)
    VALUES (?, ?, ?, ?, ?)
  `).run(category, description ? String(description).trim() : null, Number(amount), expenseDate, userId || null);

  return db.prepare(`
    SELECT e.id, e.category, e.description, e.amount, e.expense_date, e.created_at,
      u.display_name AS created_by_name
    FROM expenses e
    LEFT JOIN users u ON u.id = e.created_by
    WHERE e.id = ?
  `).get(result.lastInsertRowid);
}

function removeExpense(expenseId) {
  const existing = db.prepare("SELECT id FROM expenses WHERE id = ?").get(expenseId);
  if (!existing) throw Object.assign(new Error("Expense not found"), { statusCode: 404 });
  db.prepare("DELETE FROM expenses WHERE id = ?").run(expenseId);
  return { removed: true, id: expenseId };
}

module.exports = {
  CATEGORIES,
  listExpenses,
  createExpense,
  removeExpense
};
