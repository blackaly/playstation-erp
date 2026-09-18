const crypto = require("crypto");
const db = require("../database/db");

const SESSION_HOURS = 12;
const ROLES = new Set(["owner", "cashier"]);

// In-memory login throttling, keyed by username. Fine for a single-process
// local server; if this ever runs behind multiple instances, move this to
// the database or a shared store instead.
const MAX_LOGIN_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 5;
const loginAttempts = new Map();

function checkLoginLockout(username) {
  const entry = loginAttempts.get(username);
  if (!entry) return;
  if (entry.count < MAX_LOGIN_ATTEMPTS) return;
  const unlocksAt = entry.lastAttempt + LOCKOUT_MINUTES * 60 * 1000;
  if (Date.now() < unlocksAt) {
    const waitMinutes = Math.ceil((unlocksAt - Date.now()) / 60000);
    throw Object.assign(
      new Error(`Too many failed attempts. Try again in ${waitMinutes} minute${waitMinutes === 1 ? "" : "s"}.`),
      { statusCode: 429 }
    );
  }
  loginAttempts.delete(username);
}

function recordFailedLogin(username) {
  const entry = loginAttempts.get(username) || { count: 0, lastAttempt: 0 };
  entry.count += 1;
  entry.lastAttempt = Date.now();
  loginAttempts.set(username, entry);
}

function clearLoginAttempts(username) {
  loginAttempts.delete(username);
}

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
  checkLoginLockout(normalizedUsername);

  const user = db.prepare("SELECT * FROM users WHERE username = ? AND active = 1").get(normalizedUsername);
  if (!user || !verifyPassword(password, user.password_hash)) {
    recordFailedLogin(normalizedUsername);
    throw Object.assign(new Error("Invalid username or password"), { statusCode: 401 });
  }
  clearLoginAttempts(normalizedUsername);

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
    SELECT u.id, u.username, u.display_name, u.role, u.active, u.created_at, s.expires_at
    FROM auth_sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ?
      AND datetime(s.expires_at) > datetime('now')
      AND u.active = 1
  `).get(tokenHash(token));
  return session ? { user: publicUser(session), expiresAt: session.expires_at } : null;
}

function createUser({ username, displayName, password, role }) {
  const { normalizedUsername, normalizedDisplayName, normalizedRole } = normalizeUserPayload({ username, displayName, role });
  validatePassword(password, true);
  const result = db.prepare(`
    INSERT INTO users (username, display_name, password_hash, role)
    VALUES (?, ?, ?, ?)
  `).run(normalizedUsername, normalizedDisplayName, hashPassword(password), normalizedRole);
  return publicUser(db.prepare("SELECT * FROM users WHERE id = ?").get(result.lastInsertRowid));
}

function listUsers() {
  return db.prepare(`
    SELECT id, username, display_name, role, active, created_at
    FROM users
    WHERE active = 1
    ORDER BY role DESC, display_name, id
  `).all().map(publicUser);
}

function updateUser(userId, payload, { actorId, currentToken } = {}) {
  const existing = getActiveUser(userId);
  const { normalizedUsername, normalizedDisplayName, normalizedRole } = normalizeUserPayload({
    username: payload.username ?? existing.username,
    displayName: payload.displayName ?? existing.display_name,
    role: payload.role ?? existing.role
  });
  if (existing.id === actorId && normalizedRole !== "owner") {
    throw Object.assign(new Error("You cannot change your own owner role"), { statusCode: 409 });
  }
  if (existing.role === "owner" && normalizedRole !== "owner") ensureAnotherOwner(existing.id);

  const password = payload.password === undefined || payload.password === null ? "" : String(payload.password);
  validatePassword(password, false);
  const passwordHash = password ? hashPassword(password) : existing.password_hash;
  db.prepare(`
    UPDATE users
    SET username = ?, display_name = ?, role = ?, password_hash = ?
    WHERE id = ? AND active = 1
  `).run(normalizedUsername, normalizedDisplayName, normalizedRole, passwordHash, existing.id);

  if (password) revokeUserSessions(existing.id, existing.id === actorId ? currentToken : null);
  return publicUser(getActiveUser(existing.id));
}

function removeUser(userId, actorId) {
  const existing = getActiveUser(userId);
  if (existing.id === actorId) {
    throw Object.assign(new Error("You cannot delete your own account"), { statusCode: 409 });
  }
  if (existing.role === "owner") ensureAnotherOwner(existing.id);
  const tx = db.transaction(() => {
    db.prepare("UPDATE users SET active = 0 WHERE id = ?").run(existing.id);
    db.prepare("DELETE FROM auth_sessions WHERE user_id = ?").run(existing.id);
  });
  tx();
  return { removed: true, id: existing.id };
}

function getActiveUser(userId) {
  const user = db.prepare("SELECT * FROM users WHERE id = ? AND active = 1").get(userId);
  if (!user) throw Object.assign(new Error("User not found"), { statusCode: 404 });
  return user;
}

function ensureAnotherOwner(excludedUserId) {
  const count = db.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'owner' AND active = 1 AND id != ?").get(excludedUserId).count;
  if (count === 0) throw Object.assign(new Error("At least one active owner account is required"), { statusCode: 409 });
}

function revokeUserSessions(userId, preservedToken = null) {
  if (!preservedToken) {
    db.prepare("DELETE FROM auth_sessions WHERE user_id = ?").run(userId);
    return;
  }
  db.prepare("DELETE FROM auth_sessions WHERE user_id = ? AND token_hash != ?").run(userId, tokenHash(preservedToken));
}

function normalizeUserPayload({ username, displayName, role }) {
  const normalizedUsername = String(username || "").trim().toLowerCase();
  const normalizedDisplayName = String(displayName || "").trim();
  const normalizedRole = String(role || "").trim().toLowerCase();
  if (!normalizedUsername || !normalizedDisplayName || !ROLES.has(normalizedRole)) {
    throw Object.assign(new Error("Invalid user payload"), { statusCode: 400 });
  }
  return { normalizedUsername, normalizedDisplayName, normalizedRole };
}

function validatePassword(password, required) {
  const normalized = String(password || "");
  if ((required && normalized.length < 6) || (!required && normalized && normalized.length < 6)) {
    throw Object.assign(new Error("Password must contain at least 6 characters"), { statusCode: 400 });
  }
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
    role: user.role,
    active: Boolean(user.active),
    createdAt: user.created_at
  };
}

module.exports = {
  authenticate,
  createUser,
  getSessionByToken,
  getUserByToken,
  hashPassword,
  listUsers,
  login,
  logout,
  removeUser,
  updateUser,
  requireRole
};
