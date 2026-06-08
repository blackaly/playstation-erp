const { spawn } = require("child_process");
const electronPath = require("electron");

const script = process.argv[2];
if (!script) {
  console.error("Usage: node scripts/run-electron-node.js <script>");
  process.exit(1);
}

const child = spawn(electronPath, [script, ...process.argv.slice(3)], {
  cwd: process.cwd(),
  env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
  stdio: "inherit"
});

child.on("error", (error) => {
  console.error(`Failed to start Electron Node runtime: ${error.message}`);
  process.exitCode = 1;
});

child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exit(code ?? 1);
});
