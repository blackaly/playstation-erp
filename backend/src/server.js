const express = require("express");
const cors = require("cors");
const http = require("http");
const path = require("path");
const { PORT, STATIC_DIR } = require("./config");
const { migrate } = require("./database/schema");
const realtime = require("./realtime");
const sessions = require("./modules/sessions");
const cafe = require("./modules/cafe");
const billing = require("./modules/billing");
const analytics = require("./modules/analytics");
const auth = require("./modules/auth");
const shifts = require("./modules/shifts");

migrate();

const app = express();
const server = http.createServer(app);
realtime.initRealtime(server);

app.use(cors());
app.use(express.json());
app.use(express.static(STATIC_DIR));

function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

app.get("/api/health", (req, res) => {
  res.json({ ok: true, time: new Date().toISOString() });
});

app.post("/api/auth/login", asyncRoute((req, res) => {
  res.json(auth.login(req.body));
}));

app.use("/api", auth.authenticate);

app.get("/api/auth/me", (req, res) => {
  res.json(req.user);
});

app.post("/api/auth/logout", (req, res) => {
  res.json(auth.logout(req.authToken));
});

app.get("/api/shifts/active", (req, res) => {
  res.json(shifts.getActiveShift(req.query));
});

app.get("/api/shifts", auth.requireRole("owner"), (req, res) => {
  res.json(shifts.listShifts(req.query));
});

app.get("/api/shift-reports", auth.requireRole("owner"), (req, res) => {
  res.json(shifts.listShiftReports(req.query));
});

app.get("/api/shifts/:id", asyncRoute((req, res) => {
  const report = shifts.getShiftReport(Number(req.params.id), req.query);
  if (!report) return res.status(404).json({ error: "Shift not found" });
  if (req.user.role !== "owner" && report.user_id !== req.user.id) {
    return res.status(403).json({ error: "You do not have permission for this shift" });
  }
  res.json(report);
}));

app.post("/api/shifts", asyncRoute((req, res) => {
  const shift = shifts.startShift(req.user.id, req.body);
  realtime.emit("shift:changed", shift);
  realtime.emit("inventory:changed", { changed: true });
  res.status(201).json(shift);
}));

app.post("/api/shifts/:id/close", asyncRoute((req, res) => {
  const shift = shifts.closeShift(Number(req.params.id), req.user, req.body);
  realtime.emit("shift:changed", shift);
  realtime.emit("inventory:changed", { changed: true });
  res.json(shift);
}));

app.get("/api/analytics/revenue", auth.requireRole("owner"), (req, res) => {
  res.json(analytics.getRevenueAnalytics());
});

app.get("/api/devices", (req, res) => {
  res.json(sessions.listDevices());
});

app.post("/api/devices", auth.requireRole("owner"), asyncRoute((req, res) => {
  const device = sessions.createDevice(req.body);
  realtime.emit("device:created", device);
  realtime.emit("dashboard:changed", { reason: "device_created" });
  res.status(201).json(device);
}));

app.patch("/api/devices/:id", auth.requireRole("owner"), asyncRoute((req, res) => {
  const device = sessions.updateDevice(Number(req.params.id), req.body);
  realtime.emit("device:updated", device);
  realtime.emit("dashboard:changed", { reason: "device_updated" });
  res.json(device);
}));

app.delete("/api/devices/:id", auth.requireRole("owner"), asyncRoute((req, res) => {
  const result = sessions.removeDevice(Number(req.params.id));
  realtime.emit("device:removed", result);
  realtime.emit("dashboard:changed", { reason: "device_removed" });
  res.json(result);
}));

app.patch("/api/devices/:id/status", auth.requireRole("owner"), asyncRoute((req, res) => {
  const device = sessions.updateDeviceStatus(Number(req.params.id), req.body.status);
  realtime.emit("device:statusChanged", device);
  realtime.emit("dashboard:changed", { reason: "device_status_changed" });
  res.json(device);
}));

app.post("/api/sessions", asyncRoute((req, res) => {
  const bill = sessions.startSession(req.body);
  realtime.emit("session:started", bill);
  realtime.emit("dashboard:changed", { reason: "session_started" });
  res.status(201).json(bill);
}));

app.post("/api/sessions/:id/close", asyncRoute((req, res) => {
  if (req.body.excludeRevenue && req.user.role !== "owner") {
    return res.status(403).json({ error: "Only an owner can exclude a bill from revenue" });
  }
  const bill = sessions.closeSession(Number(req.params.id), {
    excludeRevenue: Boolean(req.body.excludeRevenue),
    totalAmount: req.body.totalAmount,
    playDiscountPercent: Number(req.body.playDiscountPercent || 0),
    cafeDiscountPercent: Number(req.body.cafeDiscountPercent || 0)
  });
  realtime.emit("session:closed", bill);
  realtime.emit("dashboard:changed", { reason: "session_closed" });
  res.json(bill);
}));

app.post("/api/sessions/:id/mode", asyncRoute((req, res) => {
  const bill = sessions.switchSessionMode(Number(req.params.id), req.body);
  realtime.emit("session:modeChanged", bill);
  realtime.emit("dashboard:changed", { reason: "session_mode_changed" });
  res.json(bill);
}));

app.post("/api/sessions/:id/pause", asyncRoute((req, res) => {
  const bill = sessions.pauseSession(Number(req.params.id));
  realtime.emit("session:paused", bill);
  realtime.emit("dashboard:changed", { reason: "session_paused" });
  res.json(bill);
}));

app.post("/api/sessions/:id/resume", asyncRoute((req, res) => {
  const bill = sessions.resumeSession(Number(req.params.id));
  realtime.emit("session:resumed", bill);
  realtime.emit("dashboard:changed", { reason: "session_resumed" });
  res.json(bill);
}));

app.post("/api/sessions/:id/transfer", asyncRoute((req, res) => {
  const bill = sessions.transferSession(Number(req.params.id), req.body);
  realtime.emit("session:transferred", bill);
  realtime.emit("dashboard:changed", { reason: "session_transferred" });
  res.json(bill);
}));

app.get("/api/sessions/:id/bill", asyncRoute((req, res) => {
  const bill = billing.getBill(Number(req.params.id));
  if (!bill) return res.status(404).json({ error: "Session not found" });
  res.json(bill);
}));

app.post("/api/sessions/:id/payments", asyncRoute((req, res) => {
  const bill = sessions.addPayment(Number(req.params.id), req.body, { allowClosed: req.user.role === "owner" });
  realtime.emit("bill:updated", bill);
  realtime.emit("dashboard:changed", { reason: "payment_added" });
  res.status(201).json(bill);
}));

app.get("/api/products", (req, res) => {
  res.json(cafe.listProducts({ includeCost: req.user.role === "owner" }));
});

app.get("/api/inventory-movements", auth.requireRole("owner"), (req, res) => {
  res.json(cafe.listInventoryMovements(req.query.limit));
});

app.delete("/api/inventory-movements/:id", auth.requireRole("owner"), asyncRoute((req, res) => {
  const result = cafe.removeInventoryMovement(Number(req.params.id));
  realtime.emit("inventory:changed", { changed: true });
  res.json(result);
}));

app.get("/api/categories", (req, res) => {
  res.json(cafe.listCategories());
});

app.post("/api/categories", auth.requireRole("owner"), asyncRoute((req, res) => {
  const category = cafe.createCategory(req.body);
  realtime.emit("inventory:changed", { changed: true });
  res.status(201).json(category);
}));

app.patch("/api/categories/:id", auth.requireRole("owner"), asyncRoute((req, res) => {
  const category = cafe.updateCategory(Number(req.params.id), req.body);
  realtime.emit("inventory:changed", { changed: true });
  res.json(category);
}));

app.delete("/api/categories/:id", auth.requireRole("owner"), asyncRoute((req, res) => {
  const result = cafe.removeCategory(Number(req.params.id));
  realtime.emit("inventory:changed", { changed: true });
  res.json(result);
}));

app.post("/api/products", auth.requireRole("owner"), asyncRoute((req, res) => {
  const product = cafe.createProduct(req.body);
  realtime.emit("inventory:changed", { changed: true });
  res.status(201).json(product);
}));

app.patch("/api/products/:id", auth.requireRole("owner"), asyncRoute((req, res) => {
  const product = cafe.updateProduct(Number(req.params.id), req.body);
  realtime.emit("inventory:changed", { changed: true });
  res.json(product);
}));

app.delete("/api/products/:id", auth.requireRole("owner"), asyncRoute((req, res) => {
  const result = cafe.removeProduct(Number(req.params.id));
  realtime.emit("inventory:changed", { changed: true });
  res.json(result);
}));

app.post("/api/products/:id/stock", auth.requireRole("owner"), asyncRoute((req, res) => {
  const product = cafe.adjustStock(Number(req.params.id), req.body);
  realtime.emit("inventory:changed", { changed: true });
  res.json(product);
}));

app.get("/api/orders", (req, res) => {
  res.json(cafe.listOrders());
});

app.post("/api/orders", asyncRoute((req, res) => {
  const order = cafe.createOrder(req.body);
  realtime.emit("order:created", order);
  realtime.emit("bill:updated", order.bill);
  realtime.emit("inventory:changed", { changed: true });
  realtime.emit("dashboard:changed", { reason: "order_created" });
  res.status(201).json(order);
}));

app.post("/api/sales", asyncRoute((req, res) => {
  const sale = cafe.createSale(req.body);
  if (sale.saleType === "room") {
    realtime.emit("order:created", sale.order);
    realtime.emit("bill:updated", sale.order.bill);
  } else {
    realtime.emit("sale:created", sale.sale);
  }
  realtime.emit("inventory:changed", { changed: true });
  realtime.emit("dashboard:changed", { reason: "sale_created" });
  res.status(201).json(sale);
}));

app.patch("/api/orders/:id", asyncRoute((req, res) => {
  const order = cafe.updateOrderStatus(
    Number(req.params.id),
    req.body.status,
    { allowHistorical: req.user.role === "owner" }
  );
  realtime.emit("order:updated", order);
  realtime.emit("dashboard:changed", { reason: "order_updated" });
  res.json(order);
}));

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err.code === "SQLITE_CONSTRAINT_UNIQUE") {
    return res.status(409).json({ error: "Name or SKU already exists" });
  }
  res.status(err.statusCode || 500).json({ error: err.message || "Server error" });
});

server.listen(PORT, () => {
  console.log(`PlayStation Cafe server running at http://localhost:${PORT}`);
});

module.exports = server;
