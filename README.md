# PlayStation Cafe

Local PlayStation cafe management system built with Node.js, Electron, SQLite, REST APIs, and Socket.io.

## Features

- Start and close PlayStation room sessions.
- Calculate live session cost without writing every second to the database.
- Add cafe products to an active session bill.
- Deduct stock through an inventory ledger.
- Show live dashboard updates through Socket.io.
- Track kitchen orders.
- Authenticate users with Owner/Admin and Employee/Cashier permissions.

## Default Accounts

- Owner/Admin: `owner` / `owner123`
- Employee/Cashier: `cashier` / `cashier123`

Set `PS_CAFE_OWNER_PASSWORD` and `PS_CAFE_CASHIER_PASSWORD` before the first start to replace the seeded passwords.

Logins lock out for 5 minutes after 5 failed attempts for that username.

By default the API accepts requests from any origin, which is fine when the frontend and backend share an origin on a local network. If this server is reachable from outside the LAN, set `PS_CAFE_CORS_ORIGINS` to a comma-separated list of allowed origins, e.g. `PS_CAFE_CORS_ORIGINS=https://cafe.example.com`.

Owner accounts can access analytics, room configuration, product pricing, stock adjustments, categories, and inventory history. Cashier accounts can operate sessions and process cafe sales without access to administrative changes or financial analytics.

## Quick Start

```bash
npm install
npm run dev
```

The backend listens on `http://localhost:3030`.

## Scripts

- `npm run server`: start only the Node.js backend and browser dashboard.
- `npm run electron`: start only the Electron app.
- `npm run dev`: start backend and Electron together.
- `npm run check`: syntax-check the backend and Electron entry point.
- `npm run build:win`: create the Windows 10/11 x64 installer in `release/`.
- `npm run build:unpacked`: create an unpacked application for local packaging checks.

## Customer Build

Run the Windows build from a Windows machine:

```bash
npm install
npm run build:win
```

Distribute the generated `release/PlayStation Cafe POS-0.1.0-Setup.exe` installer. Customer data is stored outside the installation directory in Electron's per-user application data folder, so upgrades do not overwrite the cafe database.
