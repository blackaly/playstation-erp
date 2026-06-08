const fs = require("fs");
const Database = require("better-sqlite3");
const { DATA_DIR, DB_PATH } = require("../config");

fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new Database(DB_PATH);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

module.exports = db;
