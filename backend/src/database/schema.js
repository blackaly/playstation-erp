const db = require("./db");

function migrate() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS devices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      type TEXT NOT NULL DEFAULT 'PS5',
      console_type TEXT NOT NULL DEFAULT 'PS5',
      is_vip INTEGER NOT NULL DEFAULT 0,
      hourly_single_rate INTEGER NOT NULL,
      hourly_multi_rate INTEGER NOT NULL,
      allow_total_override INTEGER NOT NULL DEFAULT 0,
      limit_total_override INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'available',
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      device_id INTEGER NOT NULL,
      mode TEXT NOT NULL CHECK (mode IN ('single', 'multi')),
      hourly_rate INTEGER,
      session_type TEXT NOT NULL DEFAULT 'open',
      duration_minutes INTEGER,
      is_paused INTEGER NOT NULL DEFAULT 0,
      paused_at TEXT,
      total_paused_seconds INTEGER NOT NULL DEFAULT 0,
      start_time TEXT NOT NULL,
      end_time TEXT,
      status TEXT NOT NULL CHECK (status IN ('active', 'closed')) DEFAULT 'active',
      final_play_cost INTEGER,
      calculated_play_cost INTEGER,
      total_overridden INTEGER NOT NULL DEFAULT 0,
      play_discount INTEGER NOT NULL DEFAULT 0,
      cafe_discount INTEGER NOT NULL DEFAULT 0,
      play_discount_percent REAL NOT NULL DEFAULT 0,
      cafe_discount_percent REAL NOT NULL DEFAULT 0,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (device_id) REFERENCES devices(id)
    );

    CREATE TABLE IF NOT EXISTS session_mode_segments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id INTEGER NOT NULL,
      mode TEXT NOT NULL CHECK (mode IN ('single', 'multi')),
      hourly_rate INTEGER NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT,
      paused_seconds INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (session_id) REFERENCES sessions(id)
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category_id INTEGER,
      name TEXT NOT NULL UNIQUE,
      price INTEGER NOT NULL,
      cost_price INTEGER NOT NULL DEFAULT 0,
      sku TEXT UNIQUE,
      stock_count INTEGER NOT NULL DEFAULT 0,
      low_stock_threshold INTEGER NOT NULL DEFAULT 5,
      shift_inventory_group TEXT NOT NULL DEFAULT 'operations',
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (category_id) REFERENCES product_categories(id)
    );

    CREATE TABLE IF NOT EXISTS product_categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS inventory_movements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL,
      shift_id INTEGER,
      quantity INTEGER NOT NULL,
      reason TEXT NOT NULL,
      reference_type TEXT,
      reference_id INTEGER,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (product_id) REFERENCES products(id)
    );

    CREATE TABLE IF NOT EXISTS shifts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('active', 'closed')) DEFAULT 'active',
      started_at TEXT NOT NULL,
      ended_at TEXT,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS shift_inventory_counts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      shift_id INTEGER NOT NULL,
      product_id INTEGER NOT NULL,
      opening_quantity INTEGER NOT NULL,
      closing_quantity INTEGER,
      added_quantity INTEGER NOT NULL DEFAULT 0,
      sold_quantity INTEGER NOT NULL DEFAULT 0,
      expected_quantity INTEGER,
      difference_quantity INTEGER,
      FOREIGN KEY (shift_id) REFERENCES shifts(id),
      FOREIGN KEY (product_id) REFERENCES products(id),
      UNIQUE (shift_id, product_id)
    );

    CREATE TABLE IF NOT EXISTS cafe_orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id INTEGER NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('new', 'preparing', 'served', 'cancelled')) DEFAULT 'new',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (session_id) REFERENCES sessions(id)
    );

    CREATE TABLE IF NOT EXISTS cafe_order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL,
      product_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      unit_price INTEGER NOT NULL,
      line_total INTEGER NOT NULL,
      FOREIGN KEY (order_id) REFERENCES cafe_orders(id),
      FOREIGN KEY (product_id) REFERENCES products(id)
    );

    CREATE TABLE IF NOT EXISTS cash_sales (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      total INTEGER NOT NULL,
      payment_method TEXT NOT NULL DEFAULT 'cash',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS cash_sale_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sale_id INTEGER NOT NULL,
      product_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      unit_price INTEGER NOT NULL,
      line_total INTEGER NOT NULL,
      FOREIGN KEY (sale_id) REFERENCES cash_sales(id),
      FOREIGN KEY (product_id) REFERENCES products(id)
    );

    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id INTEGER NOT NULL,
      amount INTEGER NOT NULL,
      method TEXT NOT NULL DEFAULT 'cash',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (session_id) REFERENCES sessions(id)
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('owner', 'cashier')),
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS auth_sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    -- ── Purchase tracking ────────────────────────────────────────────────
    -- Suppliers: vendors the cafe buys stock from
    CREATE TABLE IF NOT EXISTS suppliers (
      id   INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT    NOT NULL UNIQUE,
      phone TEXT,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    -- Purchase invoices: one record per delivery / visit from a supplier
    CREATE TABLE IF NOT EXISTS purchase_invoices (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      supplier_id   INTEGER NOT NULL,
      invoice_date  TEXT    NOT NULL, -- YYYY-MM-DD (date of purchase, no time)
      notes         TEXT,
      created_at    TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (supplier_id) REFERENCES suppliers(id)
    );

    -- Line items on a purchase invoice
    -- Supports bulk-to-piece conversion: e.g., 2 cartons × 24 pieces = 48 pieces
    CREATE TABLE IF NOT EXISTS purchase_invoice_items (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_id      INTEGER NOT NULL,
      product_id      INTEGER,          -- nullable: item may not exist in catalog yet
      product_name    TEXT    NOT NULL, -- snapshot so renames don't distort history
      purchased_unit  TEXT    NOT NULL, -- display label, e.g. "كرتون" / "طرد" / "قطعة"
      items_per_unit  INTEGER NOT NULL DEFAULT 1, -- pieces per purchased unit
      units_purchased INTEGER NOT NULL,           -- how many purchased units received
      total_cost      INTEGER NOT NULL, -- full invoice cost for this line, stored in piasters (EGP × 100)
      created_at      TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (invoice_id) REFERENCES purchase_invoices(id),
      FOREIGN KEY (product_id) REFERENCES products(id)
    );

    -- ── Operating expenses ────────────────────────────────────────────────
    -- Rent, salaries, utilities, and other recurring/one-off operating costs
    CREATE TABLE IF NOT EXISTS expenses (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      category      TEXT    NOT NULL, -- 'rent' | 'salaries' | 'utilities' | 'other'
      description   TEXT,
      amount        INTEGER NOT NULL, -- piasters (EGP × 100), same convention as purchase_invoice_items.total_cost
      expense_date  TEXT    NOT NULL, -- YYYY-MM-DD
      created_by    INTEGER,
      created_at    TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (created_by) REFERENCES users(id)
    );
  `);

  addColumnIfMissing("sessions", "session_type", "TEXT NOT NULL DEFAULT 'open'");
  addColumnIfMissing("sessions", "duration_minutes", "INTEGER");
  addColumnIfMissing("sessions", "hourly_rate", "INTEGER");
  addColumnIfMissing("sessions", "is_paused", "INTEGER NOT NULL DEFAULT 0");
  addColumnIfMissing("sessions", "paused_at", "TEXT");
  addColumnIfMissing("sessions", "total_paused_seconds", "INTEGER NOT NULL DEFAULT 0");
  addColumnIfMissing("sessions", "revenue_status", "TEXT NOT NULL DEFAULT 'included'");
  addColumnIfMissing("sessions", "calculated_play_cost", "INTEGER");
  addColumnIfMissing("sessions", "total_overridden", "INTEGER NOT NULL DEFAULT 0");
  addColumnIfMissing("sessions", "play_discount", "INTEGER NOT NULL DEFAULT 0");
  addColumnIfMissing("sessions", "cafe_discount", "INTEGER NOT NULL DEFAULT 0");
  addColumnIfMissing("sessions", "play_discount_percent", "REAL NOT NULL DEFAULT 0");
  addColumnIfMissing("sessions", "cafe_discount_percent", "REAL NOT NULL DEFAULT 0");
  addColumnIfMissing("products", "category_id", "INTEGER");
  addColumnIfMissing("products", "cost_price", "INTEGER NOT NULL DEFAULT 0");
  addColumnIfMissing("products", "sku", "TEXT");
  addColumnIfMissing("products", "low_stock_threshold", "INTEGER NOT NULL DEFAULT 5");
  addColumnIfMissing("products", "shift_inventory_group", "TEXT NOT NULL DEFAULT 'operations'");
  addColumnIfMissing("cafe_order_items", "cost_price", "INTEGER NOT NULL DEFAULT 0");
  addColumnIfMissing("cash_sale_items", "cost_price", "INTEGER NOT NULL DEFAULT 0");
  db.exec(`
    UPDATE products
    SET shift_inventory_group = 'operations'
    WHERE shift_inventory_group NOT IN ('operations', 'normal')
  `);
  db.exec(`
    UPDATE products
    SET shift_inventory_group = 'normal'
    WHERE category_id IN (
      SELECT id FROM product_categories
      WHERE LOWER(name) LIKE '%accessor%'
         OR LOWER(name) LIKE '%controller%'
         OR LOWER(name) LIKE '%hardware%'
    )
  `);
  addColumnIfMissing("inventory_movements", "shift_id", "INTEGER");
  addColumnIfMissing("devices", "console_type", "TEXT NOT NULL DEFAULT 'PS5'");
  addColumnIfMissing("devices", "is_vip", "INTEGER NOT NULL DEFAULT 0");
  addColumnIfMissing("devices", "active", "INTEGER NOT NULL DEFAULT 1");
  addColumnIfMissing("devices", "allow_total_override", "INTEGER NOT NULL DEFAULT 0");
  addColumnIfMissing("devices", "limit_total_override", "INTEGER NOT NULL DEFAULT 0");
  db.exec(`
    UPDATE devices
    SET is_vip = 1
    WHERE is_vip = 0 AND (LOWER(name) LIKE '%vip%' OR LOWER(type) LIKE '%vip%')
  `);
  db.exec(`
    INSERT INTO session_mode_segments (session_id, mode, hourly_rate, start_time, end_time, paused_seconds)
    SELECT
      s.id,
      s.mode,
      COALESCE(s.hourly_rate, CASE WHEN s.mode = 'multi' THEN d.hourly_multi_rate ELSE d.hourly_single_rate END),
      s.start_time,
      s.end_time,
      COALESCE(s.total_paused_seconds, 0)
    FROM sessions s
    JOIN devices d ON d.id = s.device_id
    WHERE NOT EXISTS (
      SELECT 1 FROM session_mode_segments sms WHERE sms.session_id = s.id
    )
  `);

  seed();
}

function addColumnIfMissing(tableName, columnName, definition) {
  const columns = db.prepare(`PRAGMA table_info(${tableName})`).all();
  if (!columns.some((column) => column.name === columnName)) {
    db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${definition}`);
  }
}

function seed() {
  const categoryCount = db.prepare("SELECT COUNT(*) AS count FROM product_categories").get().count;
  if (categoryCount === 0) {
    const insertCategory = db.prepare("INSERT INTO product_categories (name) VALUES (?)");
    ["Drinks", "Snacks"].forEach((name) => insertCategory.run(name));
  }

  const deviceCount = db.prepare("SELECT COUNT(*) AS count FROM devices").get().count;
  if (deviceCount === 0) {
    const insertDevice = db.prepare(`
      INSERT INTO devices (name, type, console_type, is_vip, hourly_single_rate, hourly_multi_rate)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    ["Room 1", "Room 2", "Room 3", "VIP Room"].forEach((name, index) => {
      insertDevice.run(
        name,
        index === 3 ? "PS5 VIP" : "PS5",
        "PS5",
        index === 3 ? 1 : 0,
        index === 3 ? 9000 : 7000,
        index === 3 ? 12000 : 10000
      );
    });
  }

  const productCount = db.prepare("SELECT COUNT(*) AS count FROM products").get().count;
  if (productCount === 0) {
    const drinkCategory = db.prepare("SELECT id FROM product_categories WHERE name = 'Drinks'").get();
    const snackCategory = db.prepare("SELECT id FROM product_categories WHERE name = 'Snacks'").get();
    const insertProduct = db.prepare(`
      INSERT INTO products (category_id, name, cost_price, price, stock_count, low_stock_threshold)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    [
      [drinkCategory.id, "Tea", 700, 1500, 50, 5],
      [drinkCategory.id, "Coffee", 1200, 2500, 35, 5],
      [drinkCategory.id, "Cola", 1800, 3000, 40, 5],
      [drinkCategory.id, "Water", 500, 1000, 80, 8],
      [snackCategory.id, "Potato Chips", 2200, 3500, 30, 5]
    ].forEach((product) => insertProduct.run(...product));
  }

  const userCount = db.prepare("SELECT COUNT(*) AS count FROM users").get().count;
  if (userCount === 0) {
    const { createUser } = require("../modules/auth");
    createUser({
      username: "owner",
      displayName: "Owner",
      password: process.env.PS_CAFE_OWNER_PASSWORD || "owner123",
      role: "owner"
    });
    createUser({
      username: "cashier",
      displayName: "Cashier",
      password: process.env.PS_CAFE_CASHIER_PASSWORD || "cashier123",
      role: "cashier"
    });
  }
}

module.exports = { migrate };
