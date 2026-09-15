const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { DATA_DIR } = require("../config");

const PRODUCT_ID = "playstation-cafe";
const PUBLIC_KEY_PATH = path.join(__dirname, "..", "license-public.pem");
const LICENSE_PATH = path.join(DATA_DIR, "license.json");

function getStatus() {
  const record = readLicenseRecord();
  if (!record) return { active: false, reason: "missing" };

  const validation = validateLicenseCode(record.code);
  if (!validation.valid) {
    return { active: false, reason: validation.reason || "invalid" };
  }

  return {
    active: true,
    customer: validation.payload.customer,
    expiresAt: validation.payload.expiresAt || null,
    licenseId: validation.payload.licenseId || null,
    activatedAt: record.activatedAt
  };
}

function activate(code) {
  const normalizedCode = normalizeCode(code);
  const validation = validateLicenseCode(normalizedCode);
  if (!validation.valid) {
    throw Object.assign(new Error("Invalid or expired license code"), { statusCode: 400 });
  }

  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(LICENSE_PATH, JSON.stringify({
    code: normalizedCode,
    payload: validation.payload,
    activatedAt: new Date().toISOString()
  }, null, 2));

  return getStatus();
}

function requireLicense(req, res, next) {
  const status = getStatus();
  if (!status.active) {
    return res.status(423).json({ error: "License activation required", code: "LICENSE_REQUIRED" });
  }
  next();
}

function validateLicenseCode(code) {
  try {
    const normalizedCode = normalizeCode(code);
    if (!normalizedCode.startsWith("RAQMNA-")) return { valid: false, reason: "format" };
    const signedPart = normalizedCode.slice("RAQMNA-".length);

    const [payloadPart, signaturePart] = signedPart.split(".");
    if (!payloadPart || !signaturePart) return { valid: false, reason: "format" };

    const publicKey = readPublicKey();
    const signature = base64UrlDecode(signaturePart);
    const validSignature = crypto.verify(null, Buffer.from(payloadPart), publicKey, signature);
    if (!validSignature) return { valid: false, reason: "signature" };

    const payload = JSON.parse(base64UrlDecode(payloadPart).toString("utf8"));
    if (payload.product !== PRODUCT_ID || payload.version !== 1) return { valid: false, reason: "product" };
    if (payload.expiresAt && Date.now() > new Date(payload.expiresAt).getTime()) {
      return { valid: false, reason: "expired" };
    }

    return { valid: true, payload };
  } catch {
    return { valid: false, reason: "invalid" };
  }
}

function readLicenseRecord() {
  try {
    return JSON.parse(fs.readFileSync(LICENSE_PATH, "utf8"));
  } catch {
    return null;
  }
}

function readPublicKey() {
  return fs.readFileSync(PUBLIC_KEY_PATH, "utf8");
}

function normalizeCode(code) {
  return String(code || "").replace(/\s+/g, "").trim();
}

function base64UrlDecode(value) {
  return Buffer.from(String(value).replace(/-/g, "+").replace(/_/g, "/"), "base64");
}

module.exports = {
  activate,
  getStatus,
  requireLicense,
  validateLicenseCode
};
