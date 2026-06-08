# PlayStation Cafe Architecture

This project starts with a local-first client-server layout.

## Language

Arabic is the primary UI language. The frontend defaults to `lang="ar"` and `dir="rtl"`, with an English option available from the top bar language selector.

## Deployment

- `backend/src/server.js` runs the central Node.js server.
- Electron loads the dashboard from `http://localhost:3030`.
- For a multi-machine cafe, run the server on one cashier or mini-PC and set every client to the server URL.
- For a single-machine setup, Electron starts the bundled backend automatically.

## Data Model

- `devices`: PlayStation rooms or stations.
- `sessions`: active and closed play sessions.
- `products`: cafe items with current stock.
- `product_categories`: inventory categories such as Drinks and Snacks.
- `inventory_movements`: stock ledger for sales, restocks, and adjustments.
- `cafe_orders` and `cafe_order_items`: drink and snack orders attached to sessions.
- `payments`: partial or final payments against a session.

Money is stored as integer minor units. For EGP, `1500` means EGP 15.

## Room Management

Rooms are managed from the Rooms page. Each room supports:

- room name
- console type: `PS3`, `PS4`, or `PS5`
- VIP flag
- single-player hourly rate
- multiplayer hourly rate

Room endpoints:

```http
GET /api/devices
POST /api/devices
PATCH /api/devices/:id
DELETE /api/devices/:id
PATCH /api/devices/:id/status
```

Room create payload:

```json
{
  "name": "VIP Lounge",
  "consoleType": "PS5",
  "isVip": true,
  "hourlySingleRate": 9000,
  "hourlyMultiRate": 12000
}
```

Removing a room is a soft delete and is blocked while the room has an active session.

## Financial Analytics

The Analytics page shows revenue summaries for:

- today
- current week
- current month

It also shows daily, weekly, and monthly trends.

Revenue is split into:

- PlayStation hours: closed sessions, using `sessions.final_play_cost` by `end_time`.
- Coffee Corner: room-attached cafe orders plus walk-in cash sales.

Station utilization reports include:

- room profitability ranked by total revenue
- console utilization grouped by `PS3`, `PS4`, and `PS5`
- peak operating hours by weekday and hour, based on when closed sessions started

Endpoint:

```http
GET /api/analytics/revenue
```

This page is intended for the owner role. The current scaffold does not include authentication yet, so role restriction should be added when login/user management is implemented.

## Item And Category Management

Inventory items support:

- item name
- category
- cost price
- selling price
- optional barcode/SKU
- current stock count
- low-stock alert threshold

Category endpoints:

```http
GET /api/categories
POST /api/categories
PATCH /api/categories/:id
DELETE /api/categories/:id
```

Product endpoints:

```http
GET /api/products
GET /api/inventory-movements
POST /api/products
PATCH /api/products/:id
DELETE /api/products/:id
POST /api/products/:id/stock
POST /api/sales
```

Product create payload:

```json
{
  "name": "Cola",
  "categoryId": 1,
  "costPrice": 1800,
  "sellingPrice": 3000,
  "sku": "COLA-330",
  "stockCount": 24,
  "lowStockThreshold": 5
}
```

Removing products and categories is a soft delete. Removing a category leaves its products active and uncategorized.

When cafe orders are created, product stock is decremented inside the same database transaction that creates the order item. Every sale and manual stock adjustment writes to `inventory_movements`.

Products are marked low stock when:

```text
stock_count < low_stock_threshold
```

The POS quick-item buttons and inventory rows turn red when this condition is true.

## Sale Routing

Inventory sales can be routed in two ways:

- `cash`: immediate walk-in cash payment; stock is decremented and a `cash_sales` record is created.
- `room`: append items to an active PlayStation session bill; stock is decremented and a `cafe_orders` record is created.

Sale payload:

```json
{
  "saleType": "room",
  "sessionId": 12,
  "items": [
    { "productId": 3, "quantity": 2 }
  ]
}
```

For cash sales, use `"saleType": "cash"` and omit `sessionId`.

## Session Billing

The server stores `start_time` when a session starts. Live play cost is calculated when the dashboard or bill is requested. The final play cost is only persisted when the session closes.

Sessions support two time configurations:

- `open`: customer plays until staff closes the session.
- `limit`: staff sets `durationMinutes`; the dashboard counts down and highlights the room when the limit is reached.

Sessions also support two play modes:

- `single`: Single Player, priced from `hourly_single_rate`.
- `multi`: Multiplayer, priced from `hourly_multi_rate`.

The chosen hourly rate is copied onto the session at start. This keeps the open bill stable if the session is later transferred to another station.

Start a configured session with:

```http
POST /api/sessions
```

```json
{
  "deviceId": 1,
  "sessionType": "limit",
  "durationMinutes": 120,
  "mode": "multi",
  "notes": "Two hours"
}
```

## Live Session Management

Pause freezes billable play time and limit-time countdowns without closing the session:

```http
POST /api/sessions/:id/pause
POST /api/sessions/:id/resume
```

The server tracks `is_paused`, `paused_at`, and `total_paused_seconds`. Billing subtracts paused time from elapsed play time.

Transfer moves the active session to another available device while keeping the same session id, cafe orders, payments, and open bill:

```http
POST /api/sessions/:id/transfer
```

```json
{
  "targetDeviceId": 4
}
```

## Room Dashboard

The dashboard renders every PlayStation station as a live grid card.

- Green: `available`
- Red: `occupied`
- Yellow: `maintenance`, shown in the UI as Cleaning
- Gray: `offline`

Idle devices can be switched between available, cleaning, and offline with:

```http
PATCH /api/devices/:id/status
```

Active sessions override the persisted device status and show as occupied until the session is closed.

## Realtime Events

Socket.io broadcasts these events:

- `device:statusChanged`
- `session:started`
- `session:closed`
- `order:created`
- `order:updated`
- `bill:updated`
- `inventory:changed`
- `dashboard:changed`

The dashboard reloads relevant data when those events arrive.

## Running

Install dependencies, then run:

```bash
npm run dev
```

Server only:

```bash
npm run server
```

Use `PS_CAFE_EXTERNAL_SERVER=1 PS_CAFE_SERVER_URL=http://server-ip:3030 npm run electron` for a client that connects to an existing central server.
