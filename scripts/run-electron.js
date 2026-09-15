const { spawn } = require("child_process");
const electronPath = require("electron");

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

if (process.argv.includes("--external-server")) {
  env.PS_CAFE_EXTERNAL_SERVER = "1";
}

const electronArgs = process.argv
  .slice(2)
  .filter((arg) => arg !== "--external-server");

const child = spawn(electronPath, [".", ...electronArgs], {
  cwd: process.cwd(),
  env,
  stdio: "inherit"
});

child.on("error", (error) => {
  console.error(`Failed to start Electron: ${error.message}`);
  process.exitCode = 1;
});

child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exit(code ?? 1);
});
