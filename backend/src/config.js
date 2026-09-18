const path = require("path");

const DATA_DIR = process.env.PS_CAFE_DATA_DIR || path.join(process.cwd(), "data");
const DB_PATH = process.env.PS_CAFE_DB || path.join(DATA_DIR, "playstation-cafe.sqlite");
const STATIC_DIR = process.env.PS_CAFE_STATIC_DIR || path.join(process.cwd(), "frontend", "src");
const PORT = Number(process.env.PORT || 3030);

// Comma-separated list of allowed origins, e.g. "http://192.168.1.10:3030,http://localhost:3030".
// Leave unset for local/LAN use, where the frontend is served from the same
// origin as the API and CORS is not actually load-bearing.
const CORS_ORIGINS = (process.env.PS_CAFE_CORS_ORIGINS || "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

module.exports = {
  DATA_DIR,
  DB_PATH,
  STATIC_DIR,
  PORT,
  CORS_ORIGINS
};
