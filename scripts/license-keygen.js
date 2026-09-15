const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const rootDir = path.join(__dirname, "..");
const privateKeyPath = path.join(rootDir, ".license-private.pem");
const publicKeyPath = path.join(rootDir, "backend", "src", "license-public.pem");
const force = process.argv.includes("--force");

for (const filePath of [privateKeyPath, publicKeyPath]) {
  if (!force && fs.existsSync(filePath)) {
    console.error(`${path.relative(rootDir, filePath)} already exists. Use --force to replace it.`);
    process.exit(1);
  }
}

const { privateKey, publicKey } = crypto.generateKeyPairSync("ed25519", {
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
  publicKeyEncoding: { type: "spki", format: "pem" }
});

fs.writeFileSync(privateKeyPath, privateKey, { mode: 0o600 });
fs.writeFileSync(publicKeyPath, publicKey);

console.log(`Private key: ${path.relative(rootDir, privateKeyPath)}`);
console.log(`Public key:  ${path.relative(rootDir, publicKeyPath)}`);
console.log("Keep the private key secret. It must never be sent to customers.");
