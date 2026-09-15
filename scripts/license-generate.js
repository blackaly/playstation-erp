const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const rootDir = path.join(__dirname, "..");
const privateKeyPath = path.join(rootDir, ".license-private.pem");

const args = parseArgs(process.argv.slice(2));
if (!args.customer) {
  console.error("Usage: npm run license:generate -- --customer \"Customer Name\" [--expires YYYY-MM-DD] [--id LICENSE-ID]");
  process.exit(1);
}

if (!fs.existsSync(privateKeyPath)) {
  console.error("Missing .license-private.pem. Run: npm run license:keygen");
  process.exit(1);
}

const payload = {
  version: 1,
  product: "playstation-cafe",
  licenseId: args.id || `LIC-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`,
  customer: args.customer,
  issuedAt: new Date().toISOString()
};

if (args.expires) {
  payload.expiresAt = new Date(`${args.expires}T23:59:59.999Z`).toISOString();
}

const privateKey = fs.readFileSync(privateKeyPath, "utf8");
const payloadPart = base64UrlEncode(Buffer.from(JSON.stringify(payload)));
const signature = crypto.sign(null, Buffer.from(payloadPart), privateKey);
const code = `RAQMNA-${payloadPart}.${base64UrlEncode(signature)}`;

console.log(code);

function parseArgs(values) {
  const parsed = {};
  for (let index = 0; index < values.length; index += 1) {
    const value = values[index];
    if (!value.startsWith("--")) continue;
    parsed[value.slice(2)] = values[index + 1];
    index += 1;
  }
  return parsed;
}

function base64UrlEncode(buffer) {
  return buffer.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
