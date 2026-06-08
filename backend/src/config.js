const path = require("path");

const DATA_DIR = process.env.PS_CAFE_DATA_DIR || path.join(process.cwd(), "data");
const DB_PATH = process.env.PS_CAFE_DB || path.join(DATA_DIR, "playstation-cafe.sqlite");
const STATIC_DIR = process.env.PS_CAFE_STATIC_DIR || path.join(process.cwd(), "frontend", "src");
const PORT = Number(process.env.PORT || 3030);

module.exports = {
  DATA_DIR,
  DB_PATH,
  STATIC_DIR,
  PORT
};
