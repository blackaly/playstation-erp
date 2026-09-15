const db = require("../database/db");

function minutesBetween(startTime, endTime = new Date()) {
  const start = new Date(startTime).getTime();
  const end = new Date(endTime).getTime();
  return Math.max(1, Math.ceil((end - start) / 60000));
}

function getBillableMs(session, now = new Date()) {
  const start = new Date(session.start_time).getTime();
  const end = session.end_time
    ? new Date(session.end_time).getTime()
    : session.is_paused && session.paused_at
      ? new Date(session.paused_at).getTime()
      : new Date(now).getTime();
  const pausedMs = (session.total_paused_seconds || 0) * 1000;
  return Math.max(0, end - start - pausedMs);
}

function billableMinutes(session, now = new Date()) {
  return Math.max(1, Math.ceil(getBillableMs(session, now) / 60000));
}

function calculatePlayCost(session, device, endTime = new Date()) {
  const segments = getModeSegments(session, endTime);
  if (segments.length > 0) {
    return Math.ceil(segments.reduce((sum, segment) => sum + (segment.hourlyRate * segment.elapsedSeconds) / 3600, 0));
  }
  const minutes = billableMinutes(session, endTime);
  const hourlyRate = session.hourly_rate || (session.mode === "multi" ? device.hourly_multi_rate : device.hourly_single_rate);
  return Math.ceil((hourlyRate / 60) * minutes);
}

function getModeSegments(session, now = new Date()) {
  return db.prepare(`
    SELECT *
    FROM session_mode_segments
    WHERE session_id = ?
    ORDER BY start_time, id
  `).all(session.id).map((segment) => {
    const effectiveEnd = segment.end_time
      ? new Date(segment.end_time).getTime()
      : session.is_paused && session.paused_at
        ? new Date(session.paused_at).getTime()
        : new Date(now).getTime();
    const elapsedSeconds = Math.max(
      0,
      Math.floor((effectiveEnd - new Date(segment.start_time).getTime()) / 1000) - (segment.paused_seconds || 0)
    );
    return {
      id: segment.id,
      mode: segment.mode,
      hourlyRate: segment.hourly_rate,
      startTime: segment.start_time,
      endTime: segment.end_time,
      pausedSeconds: segment.paused_seconds || 0,
      elapsedSeconds,
      cost: Math.ceil((segment.hourly_rate * elapsedSeconds) / 3600)
    };
  });
}

function getLimitState(session, now = new Date()) {
  if (session.session_type !== "limit" || !session.duration_minutes) {
    return {
      sessionType: "open",
      durationMinutes: null,
      limitEndTime: null,
      remainingMinutes: null,
      isOverLimit: false
    };
  }

  const billableMs = getBillableMs(session, now);
  const remainingMs = session.duration_minutes * 60000 - billableMs;
  const limitEndTime = session.is_paused
    ? null
    : new Date(new Date(session.start_time).getTime() + session.duration_minutes * 60000 + (session.total_paused_seconds || 0) * 1000);

  return {
    sessionType: "limit",
    durationMinutes: session.duration_minutes,
    limitEndTime: limitEndTime ? limitEndTime.toISOString() : null,
    remainingMinutes: Math.ceil(remainingMs / 60000),
    isOverLimit: remainingMs <= 0
  };
}

function getBill(sessionId) {
  const session = db.prepare(`
    SELECT s.*, d.name AS device_name, d.type AS device_type, d.hourly_single_rate, d.hourly_multi_rate,
      d.allow_total_override, d.limit_total_override
    FROM sessions s
    JOIN devices d ON d.id = s.device_id
    WHERE s.id = ?
  `).get(sessionId);

  if (!session) return null;

  const cafeItems = db.prepare(`
    SELECT coi.product_id AS productId, coi.name, SUM(coi.quantity) AS quantity,
      coi.unit_price AS unitPrice, SUM(coi.line_total) AS total
    FROM cafe_order_items coi
    JOIN cafe_orders co ON co.id = coi.order_id
    WHERE co.session_id = ? AND co.status != 'cancelled'
    GROUP BY coi.product_id, coi.name, coi.unit_price
    ORDER BY coi.name
  `).all(sessionId);

  const payments = db.prepare("SELECT COALESCE(SUM(amount), 0) AS total FROM payments WHERE session_id = ?").get(sessionId).total;
  const modeSegments = getModeSegments(session, session.end_time || new Date());
  const modeDurations = modeSegments.reduce((durations, segment) => {
    durations[segment.mode] += segment.elapsedSeconds;
    return durations;
  }, { single: 0, multi: 0 });
  const playCost = session.status === "closed"
    ? session.final_play_cost
    : calculatePlayCost(session, session);
  const grossCafeTotal = cafeItems.reduce((sum, item) => sum + item.total, 0);
  const playDiscount = session.play_discount || 0;
  const cafeDiscount = session.cafe_discount || 0;
  const cafeTotal = Math.max(0, grossCafeTotal - cafeDiscount);
  const total = playCost + cafeTotal;
  const limitState = getLimitState(session, session.end_time || new Date());

  return {
    sessionId: session.id,
    deviceId: session.device_id,
    deviceName: session.device_name,
    mode: session.mode,
    modeLabel: session.mode === "multi" ? "Multiplayer" : "Single Player",
    hourlyRate: session.hourly_rate || (session.mode === "multi" ? session.hourly_multi_rate : session.hourly_single_rate),
    status: session.status,
    revenueStatus: session.revenue_status || "included",
    allowTotalOverride: Boolean(session.allow_total_override),
    limitTotalOverride: Boolean(session.limit_total_override),
    calculatedPlayCost: session.calculated_play_cost ?? playCost,
    totalOverridden: Boolean(session.total_overridden),
    playDiscount,
    cafeDiscount,
    playDiscountPercent: session.play_discount_percent || 0,
    cafeDiscountPercent: session.cafe_discount_percent || 0,
    isPaused: Boolean(session.is_paused),
    pausedAt: session.paused_at,
    totalPausedSeconds: session.total_paused_seconds || 0,
    ...limitState,
    startTime: session.start_time,
    endTime: session.end_time,
    elapsedMinutes: billableMinutes(session, session.end_time || new Date()),
    modeSegments,
    modeDurations,
    playCost,
    cafeItems,
    grossCafeTotal,
    cafeTotal,
    payments,
    total,
    balance: total - payments
  };
}

module.exports = {
  billableMinutes,
  calculatePlayCost,
  getBill,
  getBillableMs,
  getModeSegments,
  minutesBetween
};
