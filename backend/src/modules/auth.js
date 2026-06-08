const crypto = require("crypto");
const db = require("../database/db");

const SESSION_HOURS = 12;
const ROLES = new Set(["owner", "cashier"]);

function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.scryptSync(String(password), salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

function verifyPassword(password, storedHash) {
  const [salt, expected] = String(storedHash || "").split(":");
  if (!salt || !expected) return false;
  const actual = crypto.scryptSync(String(password), salt, 64);
  const expectedBuffer = Buffer.from(expected, "hex");
  return actual.length === expectedBuffer.length && crypto.timingSafeEqual(actual, expectedBuffer);
}

function tokenHash(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function login({ username, password }) {
  const normalizedUsername = String(username || "").trim().toLowerCase();
  const user = db.prepare("SELECT * FROM users WHERE username = ? AND active = 1").get(normalizedUsername);
  if (!user || !verifyPassword(password, user.password_hash)) {
    throw Object.assign(new Error("Invalid username or password"), { statusCode: 401 });
  }

  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + SESSION_HOURS * 60 * 60 * 1000).toISOString();
  db.prepare("DELETE FROM auth_sessions WHERE datetime(expires_at) <= datetime('now')").run();
  db.prepare(`
    INSERT INTO auth_sessions (token_hash, user_id, expires_at)
    VALUES (?, ?, ?)
  `).run(tokenHash(token), user.id, expiresAt);

  return { token, expiresAt, user: publicUser(user) };
}

function logout(token) {
  if (token) db.prepare("DELETE FROM auth_sessions WHERE token_hash = ?").run(tokenHash(token));
  return { loggedOut: true };
}

function authenticate(req, res, next) {
  const token = bearerToken(req);
  const user = getUserByToken(token);
  if (!user) return res.status(401).json({ error: "Authentication required" });
  req.authToken = token;
  req.user = user;
  next();
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: "You do not have permission for this action" });
    }
    next();
  };
}

function getUserByToken(token) {
  return getSessionByToken(token)?.user || null;
}

function getSessionByToken(token) {
  if (!token) return null;
  const session = db.prepare(`
    SELECT u.id, u.username, u.display_name, u.role, s.expires_at
    FROM auth_sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ?
      AND datetime(s.expires_at) > datetime('now')
      AND u.active = 1
  `).get(tokenHash(token));
  return session ? { user: publicUser(session), expiresAt: session.expires_at } : null;
}

function createUser({ username, displayName, password, role }) {
  const normalizedUsername = String(username || "").trim().toLowerCase();
  const normalizedDisplayName = String(displayName || "").trim();
  if (!normalizedUsername || !normalizedDisplayName || String(password || "").length < 6 || !ROLES.has(role)) {
    throw Object.assign(new Error("Invalid user payload"), { statusCode: 400 });
  }
  const result = db.prepare(`
    INSERT INTO users (username, display_name, password_hash, role)
    VALUES (?, ?, ?, ?)
  `).run(normalizedUsername, normalizedDisplayName, hashPassword(password), role);
  return publicUser(db.prepare("SELECT * FROM users WHERE id = ?").get(result.lastInsertRowid));
}

function bearerToken(req) {
  const header = req.headers.authorization || "";
  return header.startsWith("Bearer ") ? header.slice(7).trim() : null;
}

function publicUser(user) {
  return {
    id: user.id,
    username: user.username,
    displayName: user.display_name,
    role: user.role
  };
}

module.exports = {
  authenticate,
  createUser,
  getSessionByToken,
  getUserByToken,
  hashPassword,
  login,
  logout,
  requireRole
};
