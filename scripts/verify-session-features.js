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
const settings = require("../backend/src/modules/settings");
const auth = require("../backend/src/modules/auth");

migrate();
assert.equal(settings.getReceiptSettings().hasCustomLogo, false);
const verificationLogo = "data:image/png;base64,iVBORw0KGgo=";
assert.equal(settings.updateReceiptLogo({ logoDataUrl: verificationLogo }).logoUrl, verificationLogo);
assert.equal(settings.getReceiptSettings().hasCustomLogo, true);
assert.equal(settings.updateReceiptLogo({ logoDataUrl: null }).hasCustomLogo, false);
db.prepare("UPDATE devices SET allow_total_override = 1 WHERE id = 1").run();
const owner = db.prepare("SELECT * FROM users WHERE role = 'owner' ORDER BY id LIMIT 1").get();
const managedUser = auth.createUser({
  username: "verification-user",
  displayName: "Verification User",
  password: "verify123",
  role: "cashier"
});
assert(auth.listUsers().some((user) => user.id === managedUser.id));
const updatedManagedUser = auth.updateUser(managedUser.id, {
  username: "verification-cashier",
  displayName: "Verification Cashier",
  password: "verify456",
  role: "cashier"
}, { actorId: owner.id });
assert.equal(updatedManagedUser.username, "verification-cashier");
assert.equal(auth.login({ username: "verification-cashier", password: "verify456" }).user.id, managedUser.id);
assert.throws(() => auth.removeUser(owner.id, owner.id), /cannot delete your own account/i);
assert.equal(auth.removeUser(managedUser.id, owner.id).removed, true);
assert(!auth.listUsers().some((user) => user.id === managedUser.id));
assert.throws(() => auth.login({ username: "verification-cashier", password: "verify456" }), /Invalid username or password/);
auth.updateUser(owner.id, {
  username: owner.username,
  displayName: owner.display_name,
  role: "owner",
  password: "owner456"
}, { actorId: owner.id });
assert.equal(auth.login({ username: owner.username, password: "owner456" }).user.id, owner.id);
const openingCounts = cafe.listProducts()
  .filter((item) => item.shift_inventory_group === "operations")
  .map((item) => ({ productId: item.id, quantity: item.stock_count }));
const activeShift = shifts.startShift(owner.id, { counts: openingCounts, notes: "Feature verification shift" });
const normalProduct = cafe.createProduct({
  name: "Verification Controller",
  categoryId: null,
  costPrice: 10000,
  sellingPrice: 15000,
  sku: "VERIFY-CONTROLLER",
  stockCount: 2,
  lowStockThreshold: 1,
  shiftInventoryGroup: "normal"
});
assert.equal(normalProduct.shift_inventory_group, "normal");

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
const stockBeforeRoomOrder = cafe.listProducts().find((item) => item.id === product.id).stock_count;
cafe.createOrder({ sessionId: session.sessionId, items: [{ productId: product.id, quantity: 2 }] });
const returnedItem = cafe.returnSessionItem({
  sessionId: session.sessionId,
  productId: product.id,
  quantity: 1,
  unitPrice: product.price,
  itemName: product.name
});
assert.equal(returnedItem.bill.cafeItems[0].quantity, 1);
assert.equal(returnedItem.bill.cafeItems[0].productId, product.id);
assert.equal(returnedItem.bill.cafeTotal, product.price);
assert.equal(cafe.listProducts().find((item) => item.id === product.id).stock_count, stockBeforeRoomOrder - 1);
assert.throws(() => cafe.returnSessionItem({
  sessionId: session.sessionId,
  productId: product.id,
  quantity: 2,
  unitPrice: product.price,
  itemName: product.name
}), /exceeds the quantity/i);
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
const cashSale = cafe.createSale({
  saleType: "cash",
  paymentMethod: "cash",
  items: [
    { productId: product.id, quantity: 2 },
    { productId: product.id, quantity: 3 }
  ]
});
assert.equal(cashSale.saleType, "cash");
assert.equal(cashSale.sale.items.length, 1);
assert.equal(cashSale.sale.items[0].product_id, product.id);
assert.equal(cashSale.sale.items[0].quantity, 5);
const liveSession = sessions.startSession({
  deviceId: 3,
  mode: "single",
  sessionType: "open",
  notes: "Live shift session verification"
});
const closingCounts = cafe.listProducts()
  .filter((item) => item.shift_inventory_group === "operations")
  .map((item) => ({
    productId: item.id,
    quantity: item.id === product.id ? item.stock_count - 1 : item.stock_count
  }));
const shiftReport = shifts.closeShift(activeShift.id, owner, { counts: closingCounts });
const productBalance = shiftReport.items.find((item) => item.product_id === product.id);
const normalProductBalance = shiftReport.items.find((item) => item.product_id === normalProduct.id);
assert.equal(shiftReport.status, "closed");
assert.equal(normalProductBalance, undefined);
assert.equal(productBalance.added_quantity, 4);
assert.equal(productBalance.sold_quantity, 8);
assert.equal(productBalance.difference_quantity, -1);
assert.equal(shiftReport.totalShortage, 1);
const includedLiveSession = shiftReport.sessions.find((item) => item.id === liveSession.sessionId);
assert.equal(includedLiveSession.active, true);
assert.equal(Object.hasOwn(includedLiveSession, "pending"), false);
const reportWithLiveSession = shifts.getShiftReport(activeShift.id, { includeActiveSessions: true });
const liveReportItem = reportWithLiveSession.sessions.find((item) => item.id === liveSession.sessionId);
assert.equal(liveReportItem.active, true);
assert(liveReportItem.total >= 0);
assert.equal(reportWithLiveSession.sessions.at(-1).id, liveSession.sessionId);
const filteredReports = shifts.listShiftReports({
  startDate: new Date(Date.now() - 86400000).toISOString(),
  endDate: new Date(Date.now() + 86400000).toISOString(),
  openingTime: "00:00",
  closingTime: "23:59",
  timezoneOffsetMinutes: 180,
  includeActiveSessions: true
});
assert(filteredReports.some((report) => report.id === shiftReport.id));
const dateFilteredReports = shifts.listShiftReports({
  openingStartDate: new Date(Date.now() - 86400000).toISOString(),
  openingEndDate: new Date(Date.now() + 86400000).toISOString(),
  closingStartDate: new Date(Date.now() - 86400000).toISOString(),
  closingEndDate: new Date(Date.now() + 86400000).toISOString(),
  includeActiveSessions: true
});
assert(dateFilteredReports.some((report) => report.id === shiftReport.id));

const revenue = analytics.getRevenueAnalytics().today;
assert.equal(revenue.playstationRevenue, 0);
assert.equal(revenue.coffeeRevenue, product.price * 5);
assert.equal(revenue.totalRevenue, product.price * 5);

db.close();
fs.rmSync(testDataDir, { recursive: true, force: true });
console.log("Session mode switching and revenue exclusion verified.");
