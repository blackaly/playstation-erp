const db = require("../database/db");
const { calculatePlayCost, getBill } = require("./billing");

const AVAILABLE_DEVICE_STATUSES = new Set(["available", "maintenance", "offline"]);
const PLAY_MODES = new Set(["single", "multi"]);
const SESSION_TYPES = new Set(["open", "limit"]);
const CONSOLE_TYPES = new Set(["PS3", "PS4", "PS5"]);
// Maximum a session's total may be adjusted away from its calculated value when
// a device has "limit total override" enabled, in piasters (2.5 EGP).
const TOTAL_OVERRIDE_MAX_DELTA = 250;

function listDevices() {
  const devices = db.prepare("SELECT * FROM devices WHERE active = 1 ORDER BY id").all();
  const activeSessions = db.prepare("SELECT * FROM sessions WHERE status = 'active'").all();
  const sessionByDevice = new Map(activeSessions.map((session) => [session.device_id, session]));

  return devices.map((device) => {
    const activeSession = sessionByDevice.get(device.id);
    return {
      ...device,
      type: formatDeviceType(device),
      status: activeSession ? "occupied" : device.status,
      activeSession: activeSession ? getBill(activeSession.id) : null
    };
  });
}

function createDevice(payload) {
  const normalized = normalizeDevicePayload(payload);
  const result = db.prepare(`
    INSERT INTO devices (name, type, console_type, is_vip, hourly_single_rate, hourly_multi_rate, allow_total_override, limit_total_override, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'available')
  `).run(
    normalized.name,
    formatDeviceType(normalized),
    normalized.consoleType,
    normalized.isVip ? 1 : 0,
    normalized.hourlySingleRate,
    normalized.hourlyMultiRate,
    normalized.allowTotalOverride ? 1 : 0,
    normalized.limitTotalOverride ? 1 : 0
  );
  return listDevices().find((device) => device.id === result.lastInsertRowid);
}

function updateDevice(deviceId, payload) {
  const existing = db.prepare("SELECT * FROM devices WHERE id = ? AND active = 1").get(deviceId);
  if (!existing) throw Object.assign(new Error("Device not found"), { statusCode: 404 });

  const normalized = normalizeDevicePayload(payload);
  db.prepare(`
    UPDATE devices
    SET name = ?, type = ?, console_type = ?, is_vip = ?, hourly_single_rate = ?, hourly_multi_rate = ?,
        allow_total_override = ?, limit_total_override = ?
    WHERE id = ?
  `).run(
    normalized.name,
    formatDeviceType(normalized),
    normalized.consoleType,
    normalized.isVip ? 1 : 0,
    normalized.hourlySingleRate,
    normalized.hourlyMultiRate,
    normalized.allowTotalOverride ? 1 : 0,
    normalized.limitTotalOverride ? 1 : 0,
    deviceId
  );
  return listDevices().find((device) => device.id === deviceId);
}

function removeDevice(deviceId) {
  const device = db.prepare("SELECT * FROM devices WHERE id = ? AND active = 1").get(deviceId);
  if (!device) throw Object.assign(new Error("Device not found"), { statusCode: 404 });

  const active = db.prepare("SELECT id FROM sessions WHERE device_id = ? AND status = 'active'").get(deviceId);
  if (active) {
    throw Object.assign(new Error("Close the active session before removing this room"), { statusCode: 409 });
  }

  db.prepare("UPDATE devices SET active = 0 WHERE id = ?").run(deviceId);
  return { removed: true, id: deviceId };
}

function startSession({ deviceId, mode, sessionType, durationMinutes, notes }) {
  const device = db.prepare("SELECT * FROM devices WHERE id = ?").get(deviceId);
  if (!device) throw Object.assign(new Error("Device not found"), { statusCode: 404 });
  if (device.status !== "available") {
    throw Object.assign(new Error("Device is not available"), { statusCode: 409 });
  }
  if (!PLAY_MODES.has(mode)) {
    throw Object.assign(new Error("Invalid play mode"), { statusCode: 400 });
  }

  const normalizedSessionType = sessionType || "open";
  if (!SESSION_TYPES.has(normalizedSessionType)) {
    throw Object.assign(new Error("Invalid session type"), { statusCode: 400 });
  }

  const normalizedDuration = normalizedSessionType === "limit" ? Number(durationMinutes) : null;
  if (normalizedSessionType === "limit" && (!Number.isInteger(normalizedDuration) || normalizedDuration <= 0)) {
    throw Object.assign(new Error("Limit time duration must be a positive whole number of minutes"), { statusCode: 400 });
  }

  const active = db.prepare("SELECT id FROM sessions WHERE device_id = ? AND status = 'active'").get(deviceId);
  if (active) throw Object.assign(new Error("Device already has an active session"), { statusCode: 409 });

  const hourlyRate = mode === "multi" ? device.hourly_multi_rate : device.hourly_single_rate;
  const startTime = new Date().toISOString();
  const tx = db.transaction(() => {
    const result = db.prepare(`
      INSERT INTO sessions (device_id, mode, hourly_rate, session_type, duration_minutes, start_time, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(deviceId, mode, hourlyRate, normalizedSessionType, normalizedDuration, startTime, notes || null);
    db.prepare(`
      INSERT INTO session_mode_segments (session_id, mode, hourly_rate, start_time)
      VALUES (?, ?, ?, ?)
    `).run(result.lastInsertRowid, mode, hourlyRate, startTime);
    return result.lastInsertRowid;
  });

  return getBill(tx());
}

function closeSession(sessionId, { excludeRevenue = false, totalAmount, playDiscountPercent = 0, cafeDiscountPercent = 0 } = {}) {
  const session = db.prepare("SELECT * FROM sessions WHERE id = ?").get(sessionId);
  if (!session) throw Object.assign(new Error("Session not found"), { statusCode: 404 });
  if (session.status === "closed") return getBill(sessionId);

  const device = db.prepare("SELECT * FROM devices WHERE id = ?").get(session.device_id);
  const endTime = new Date().toISOString();
  const calculatedPlayCost = calculatePlayCost(session, device, endTime);
  const currentBill = getBill(sessionId);
  if (
    !Number.isFinite(playDiscountPercent) ||
    playDiscountPercent < 0 ||
    playDiscountPercent > 100 ||
    !Number.isFinite(cafeDiscountPercent) ||
    cafeDiscountPercent < 0 ||
    cafeDiscountPercent > 100
  ) {
    throw Object.assign(new Error("Discount percentage must be between 0 and 100"), { statusCode: 400 });
  }
  const playDiscount = Math.round((calculatedPlayCost * playDiscountPercent) / 100);
  const cafeDiscount = Math.round((currentBill.cafeTotal * cafeDiscountPercent) / 100);
  const discountedCafeTotal = currentBill.cafeTotal - cafeDiscount;
  let finalPlayCost = calculatedPlayCost - playDiscount;
  let totalOverridden = false;
  if (totalAmount !== undefined && totalAmount !== null) {
    if (!device.allow_total_override) {
      throw Object.assign(new Error("Total override is not enabled for this device"), { statusCode: 403 });
    }
    if (!Number.isInteger(totalAmount) || totalAmount < discountedCafeTotal) {
      throw Object.assign(new Error("Final total must be a whole amount at least equal to the cafe total"), { statusCode: 400 });
    }
    const naturalTotal = calculatedPlayCost - playDiscount + discountedCafeTotal;
    if (device.limit_total_override && Math.abs(totalAmount - naturalTotal) > TOTAL_OVERRIDE_MAX_DELTA) {
      throw Object.assign(new Error(`Total adjustment cannot exceed ±${(TOTAL_OVERRIDE_MAX_DELTA / 100).toFixed(2)} EGP`), { statusCode: 400 });
    }
    finalPlayCost = totalAmount - discountedCafeTotal;
    totalOverridden = totalAmount !== naturalTotal;
  }
  const totalPausedSeconds = session.is_paused && session.paused_at
    ? session.total_paused_seconds + Math.floor((new Date(endTime).getTime() - new Date(session.paused_at).getTime()) / 1000)
    : session.total_paused_seconds;

  const currentPauseSeconds = session.is_paused && session.paused_at
    ? Math.max(0, Math.floor((new Date(endTime).getTime() - new Date(session.paused_at).getTime()) / 1000))
    : 0;
  const tx = db.transaction(() => {
    db.prepare(`
      UPDATE session_mode_segments
      SET end_time = ?, paused_seconds = paused_seconds + ?
      WHERE session_id = ? AND end_time IS NULL
    `).run(endTime, currentPauseSeconds, sessionId);
    db.prepare(`
      UPDATE sessions
      SET status = 'closed', end_time = ?, final_play_cost = ?, calculated_play_cost = ?,
          total_overridden = ?, play_discount = ?, cafe_discount = ?,
          play_discount_percent = ?, cafe_discount_percent = ?, revenue_status = ?,
          is_paused = 0, paused_at = NULL, total_paused_seconds = ?
      WHERE id = ?
    `).run(
      endTime,
      finalPlayCost,
      calculatedPlayCost,
      totalOverridden ? 1 : 0,
      playDiscount,
      cafeDiscount,
      playDiscountPercent,
      cafeDiscountPercent,
      excludeRevenue ? "excluded" : "included",
      totalPausedSeconds,
      sessionId
    );
  });
  tx();

  return getBill(sessionId);
}

function pauseSession(sessionId) {
  const session = getActiveSession(sessionId);
  if (session.is_paused) return getBill(sessionId);

  db.prepare("UPDATE sessions SET is_paused = 1, paused_at = ? WHERE id = ?").run(new Date().toISOString(), sessionId);
  return getBill(sessionId);
}

function resumeSession(sessionId) {
  const session = getActiveSession(sessionId);
  if (!session.is_paused) return getBill(sessionId);

  const pausedSeconds = Math.max(0, Math.floor((Date.now() - new Date(session.paused_at).getTime()) / 1000));
  const tx = db.transaction(() => {
    db.prepare(`
      UPDATE session_mode_segments
      SET paused_seconds = paused_seconds + ?
      WHERE session_id = ? AND end_time IS NULL
    `).run(pausedSeconds, sessionId);
    db.prepare(`
      UPDATE sessions
      SET is_paused = 0, paused_at = NULL, total_paused_seconds = total_paused_seconds + ?
      WHERE id = ?
    `).run(pausedSeconds, sessionId);
  });
  tx();

  return getBill(sessionId);
}

function switchSessionMode(sessionId, { mode }) {
  if (!PLAY_MODES.has(mode)) {
    throw Object.assign(new Error("Invalid play mode"), { statusCode: 400 });
  }
  const session = getActiveSession(sessionId);
  if (session.is_paused) {
    throw Object.assign(new Error("Resume the session before switching play mode"), { statusCode: 409 });
  }
  if (session.mode === mode) return getBill(sessionId);

  const device = db.prepare("SELECT * FROM devices WHERE id = ?").get(session.device_id);
  const hourlyRate = mode === "multi" ? device.hourly_multi_rate : device.hourly_single_rate;
  const switchTime = new Date().toISOString();
  const tx = db.transaction(() => {
    db.prepare(`
      UPDATE session_mode_segments SET end_time = ?
      WHERE session_id = ? AND end_time IS NULL
    `).run(switchTime, sessionId);
    db.prepare(`
      INSERT INTO session_mode_segments (session_id, mode, hourly_rate, start_time)
      VALUES (?, ?, ?, ?)
    `).run(sessionId, mode, hourlyRate, switchTime);
    db.prepare("UPDATE sessions SET mode = ?, hourly_rate = ? WHERE id = ?").run(mode, hourlyRate, sessionId);
  });
  tx();
  return getBill(sessionId);
}

function transferSession(sessionId, { targetDeviceId }) {
  if (!Number.isInteger(targetDeviceId)) {
    throw Object.assign(new Error("Target device is required"), { statusCode: 400 });
  }

  const session = getActiveSession(sessionId);
  if (session.device_id === targetDeviceId) return getBill(sessionId);

  const targetDevice = db.prepare("SELECT * FROM devices WHERE id = ?").get(targetDeviceId);
  if (!targetDevice) throw Object.assign(new Error("Target device not found"), { statusCode: 404 });
  if (targetDevice.status !== "available") {
    throw Object.assign(new Error("Target device is not available"), { statusCode: 409 });
  }

  const activeOnTarget = db.prepare("SELECT id FROM sessions WHERE device_id = ? AND status = 'active'").get(targetDeviceId);
  if (activeOnTarget) {
    throw Object.assign(new Error("Target device already has an active session"), { statusCode: 409 });
  }

  db.prepare("UPDATE sessions SET device_id = ? WHERE id = ?").run(targetDeviceId, sessionId);
  return getBill(sessionId);
}

function addPayment(sessionId, { amount, method }, { allowClosed = false } = {}) {
  if (!Number.isInteger(amount) || amount <= 0) {
    throw Object.assign(new Error("Payment amount must be a positive integer"), { statusCode: 400 });
  }

  const session = db.prepare("SELECT id, status FROM sessions WHERE id = ?").get(sessionId);
  if (!session) throw Object.assign(new Error("Session not found"), { statusCode: 404 });
  if (!allowClosed && session.status !== "active") {
    throw Object.assign(new Error("Past sessions cannot be changed"), { statusCode: 403 });
  }

  db.prepare("INSERT INTO payments (session_id, amount, method) VALUES (?, ?, ?)").run(sessionId, amount, method || "cash");
  return getBill(sessionId);
}

function getActiveSession(sessionId) {
  const session = db.prepare("SELECT * FROM sessions WHERE id = ?").get(sessionId);
  if (!session) throw Object.assign(new Error("Session not found"), { statusCode: 404 });
  if (session.status !== "active") {
    throw Object.assign(new Error("Session is not active"), { statusCode: 409 });
  }
  return session;
}

function updateDeviceStatus(deviceId, status) {
  if (!AVAILABLE_DEVICE_STATUSES.has(status)) {
    throw Object.assign(new Error("Invalid device status"), { statusCode: 400 });
  }

  const device = db.prepare("SELECT * FROM devices WHERE id = ?").get(deviceId);
  if (!device) throw Object.assign(new Error("Device not found"), { statusCode: 404 });

  const active = db.prepare("SELECT id FROM sessions WHERE device_id = ? AND status = 'active'").get(deviceId);
  if (active) {
    throw Object.assign(new Error("Close the active session before changing device status"), { statusCode: 409 });
  }

  db.prepare("UPDATE devices SET status = ? WHERE id = ?").run(status, deviceId);
  return listDevices().find((item) => item.id === deviceId);
}

function normalizeDevicePayload({ name, consoleType, isVip, hourlySingleRate, hourlyMultiRate, allowTotalOverride, limitTotalOverride }) {
  const normalizedName = name ? String(name).trim() : "";
  const normalizedConsoleType = String(consoleType || "").trim().toUpperCase();
  const normalizedSingleRate = Number(hourlySingleRate);
  const normalizedMultiRate = Number(hourlyMultiRate);

  if (
    !normalizedName ||
    !CONSOLE_TYPES.has(normalizedConsoleType) ||
    !Number.isInteger(normalizedSingleRate) ||
    normalizedSingleRate < 0 ||
    !Number.isInteger(normalizedMultiRate) ||
    normalizedMultiRate < 0
  ) {
    throw Object.assign(new Error("Invalid room payload"), { statusCode: 400 });
  }

  return {
    name: normalizedName,
    consoleType: normalizedConsoleType,
    isVip: Boolean(isVip),
    allowTotalOverride: Boolean(allowTotalOverride),
    limitTotalOverride: Boolean(limitTotalOverride),
    hourlySingleRate: normalizedSingleRate,
    hourlyMultiRate: normalizedMultiRate
  };
}

function formatDeviceType(device) {
  const consoleType = device.consoleType || device.console_type || "PS5";
  return `${consoleType}${device.isVip || device.is_vip ? " VIP" : ""}`;
}

module.exports = {
  addPayment,
  closeSession,
  createDevice,
  listDevices,
  pauseSession,
  removeDevice,
  resumeSession,
  startSession,
  switchSessionMode,
  transferSession,
  updateDevice,
  updateDeviceStatus
};
