const db = require("../database/db");

const DEFAULT_RECEIPT_LOGO = "/assets/raqmna-logo.png";
const MAX_LOGO_DATA_URL_LENGTH = 4_200_000;
const RECEIPT_LOGO_PATTERN = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=\s]+$/;

function getReceiptSettings() {
  const customLogo = db.prepare("SELECT value FROM app_settings WHERE key = 'receipt_logo'").get()?.value || null;
  return {
    logoUrl: customLogo || DEFAULT_RECEIPT_LOGO,
    hasCustomLogo: Boolean(customLogo)
  };
}

function updateReceiptLogo({ logoDataUrl } = {}) {
  if (logoDataUrl === null || logoDataUrl === "") {
    db.prepare("DELETE FROM app_settings WHERE key = 'receipt_logo'").run();
    return getReceiptSettings();
  }

  const normalized = String(logoDataUrl || "").trim();
  if (
    !normalized ||
    normalized.length > MAX_LOGO_DATA_URL_LENGTH ||
    !RECEIPT_LOGO_PATTERN.test(normalized)
  ) {
    throw Object.assign(new Error("Receipt logo must be a PNG, JPEG, or WebP image up to 3 MB"), { statusCode: 400 });
  }

  db.prepare(`
    INSERT INTO app_settings (key, value, updated_at)
    VALUES ('receipt_logo', ?, CURRENT_TIMESTAMP)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP
  `).run(normalized);
  return getReceiptSettings();
}

module.exports = {
  getReceiptSettings,
  updateReceiptLogo
};
