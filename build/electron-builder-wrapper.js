// Allows electron-builder to run through Electron's bundled Node runtime
// on development machines that do not have a system Node.js installation.
process.argv.splice(1, 1);
require("../node_modules/electron-builder/out/cli/cli");
