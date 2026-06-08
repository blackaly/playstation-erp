const assert = require("assert");
const fs = require("fs");
const path = require("path");

const testDataDir = path.join("/tmp", `ps-cafe-session-features-${process.pid}`);
fs.rmSync(testDataDir, { recursive: true, force: true });
process.env.PS_CAFE_DATA_DIR = testDataDir;

const db = require("../backend/src/database/db");
const { migrate } = require("../backend/src/database/schema");
const sessions = require("../backend/src/modules/sessions");
const cafe = require("../backend/src/modules/cafe");
const analytics = require("../backend/src/modules/analytics");
const shifts = require("../backend/src/modules/shifts");

migrate();
db.prepare("UPDATE devices SET allow_total_override = 1 WHERE id = 1").run();
const owner = db.prepare("SELECT * FROM users WHERE role = 'owner' ORDER BY id LIMIT 1").get();
const openingCounts = cafe.listProducts().map((item) => ({ productId: item.id, quantity: item.stock_count }));
const activeShift = shifts.startShift(owner.id, { counts: openingCounts, notes: "Feature verification shift" });
const storeProduct = cafe.createProduct({
  name: "Verification Controller",
  categoryId: null,
  costPrice: 10000,
  sellingPrice: 15000,
  sku: "VERIFY-CONTROLLER",
  stockCount: 2,
  lowStockThreshold: 1,
  inventoryScope: "store"
});
assert.equal(storeProduct.inventory_scope, "store");
assert.throws(
  () => cafe.createSale({ saleType: "cash", items: [{ productId: storeProduct.id, quantity: 1 }] }),
  /not a Coffee Inventory item/
);

const session = sessions.startSession({
  deviceId: 1,
  mode: "single",
  sessionType: "open",
  notes: "Feature verification"
});
sessions.switchSessionMode(session.sessionId, { mode: "multi" });

const now = Date.now();
const twoHoursAgo = new Date(now - 7200000).toISOString();
const oneHourAgo = new Date(now - 3600000).toISOString();
db.prepare("UPDATE sessions SET start_time = ? WHERE id = ?").run(twoHoursAgo, session.sessionId);
const segments = db.prepare("SELECT * FROM session_mode_segments WHERE session_id = ? ORDER BY id").all(session.sessionId);
db.prepare("UPDATE session_mode_segments SET start_time = ?, end_time = ? WHERE id = ?").run(twoHoursAgo, oneHourAgo, segments[0].id);
db.prepare("UPDATE session_mode_segments SET start_time = ? WHERE id = ?").run(oneHourAgo, segments[1].id);

const product = cafe.listProducts()[0];
cafe.createOrder({ sessionId: session.sessionId, items: [{ productId: product.id, quantity: 1 }] });
const closedBill = sessions.closeSession(session.sessionId, {
  excludeRevenue: true,
  totalAmount: 18000,
  playDiscountPercent: 10,
  cafeDiscountPercent: 20
});

assert.equal(closedBill.revenueStatus, "excluded");
assert.equal(closedBill.total, 18000);
assert.equal(closedBill.totalOverridden, true);
assert.equal(closedBill.playDiscountPercent, 10);
assert.equal(closedBill.cafeDiscountPercent, 20);
assert.equal(closedBill.playDiscount, Math.round(closedBill.calculatedPlayCost * 0.1));
assert.equal(closedBill.cafeDiscount, Math.round(closedBill.grossCafeTotal * 0.2));
assert(closedBill.calculatedPlayCost >= 16990 && closedBill.calculatedPlayCost <= 17010);
assert.equal(closedBill.modeSegments.length, 2);
assert(closedBill.modeDurations.single >= 3599);
assert(closedBill.modeDurations.multi >= 3599);
assert.equal(closedBill.playCost + closedBill.cafeTotal, 18000);

const discountSession = sessions.startSession({
  deviceId: 2,
  mode: "single",
  sessionType: "open",
  notes: "Discount verification"
});
cafe.createOrder({ sessionId: discountSession.sessionId, items: [{ productId: product.id, quantity: 1 }] });
const discountedBill = sessions.closeSession(discountSession.sessionId, { cafeDiscountPercent: 100 });
assert.equal(discountedBill.cafeTotal, 0);
assert.equal(discountedBill.grossCafeTotal, product.price);

cafe.adjustStock(product.id, { quantity: 3, reason: "verification_restock" });
const pendingSession = sessions.startSession({
  deviceId: 3,
  mode: "single",
  sessionType: "open",
  notes: "Pending shift session verification"
});
const closingCounts = cafe.listProducts().map((item) => ({
  productId: item.id,
  quantity: item.id === product.id ? item.stock_count - 1 : item.stock_count
}));
const shiftReport = shifts.closeShift(activeShift.id, owner, { counts: closingCounts });
const productBalance = shiftReport.items.find((item) => item.product_id === product.id);
assert.equal(shiftReport.status, "closed");
assert.equal(productBalance.added_quantity, 3);
assert.equal(productBalance.sold_quantity, 2);
assert.equal(productBalance.difference_quantity, -1);
assert.equal(shiftReport.totalShortage, 1);
assert(!shiftReport.sessions.some((item) => item.id === pendingSession.sessionId));
const reportWithPending = shifts.getShiftReport(activeShift.id, { includeActiveSessions: true });
const pendingReportItem = reportWithPending.sessions.find((item) => item.id === pendingSession.sessionId);
assert.equal(pendingReportItem.pending, true);
assert.equal(pendingReportItem.total, null);
assert.equal(reportWithPending.sessions.at(-1).id, pendingSession.sessionId);
const filteredReports = shifts.listShiftReports({
  startDate: new Date(Date.now() - 86400000).toISOString(),
  endDate: new Date(Date.now() + 86400000).toISOString(),
  openingTime: "00:00",
  closingTime: "23:59",
  timezoneOffsetMinutes: 180,
  includeActiveSessions: true
});
assert(filteredReports.some((report) => report.id === shiftReport.id));

const revenue = analytics.getRevenueAnalytics().today;
assert.equal(revenue.playstationRevenue, 0);
assert.equal(revenue.coffeeRevenue, 0);
assert.equal(revenue.totalRevenue, 0);

db.close();
fs.rmSync(testDataDir, { recursive: true, force: true });
console.log("Session mode switching and revenue exclusion verified.");
