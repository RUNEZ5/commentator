const { spawnSync } = require("node:child_process");
const path = require("node:path");

const root = path.join(__dirname, "..");
const result = spawnSync(
  process.execPath,
  [path.join(root, "node_modules", "playwright", "cli.js"), "install", "chromium", "--no-shell"],
  {
    cwd: root,
    env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: path.join(root, "playwright-browsers") },
    stdio: "inherit"
  }
);

if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status || 1);
