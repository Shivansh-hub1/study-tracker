import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const logic = require("./app-logic.js");

const APP = "https://studytracker.newtonsir869.workers.dev";

// 1. Origin & route normalization
assert.equal(logic.resolveAppOrigin(undefined), APP);
assert.equal(logic.resolveAppOrigin("javascript:alert(1)"), APP);
assert.equal(logic.resolveAppOrigin("file:///etc/passwd"), APP);
assert.equal(logic.resolveAppOrigin("http://localhost:3000/foo"), "http://localhost:3000");

assert.equal(logic.buildAppUrl(APP, "/expenses"), `${APP}/expenses`);
assert.equal(logic.buildAppUrl(APP, "//evil.com"), `${APP}/dashboard`);
assert.equal(logic.buildAppUrl(APP, "timer"), `${APP}/dashboard`);

// 2. Navigation URL classification (in-app vs Google OAuth vs external study links vs denied schemes)
assert.equal(logic.classifyNavigationUrl(`${APP}/timer`, APP), "in-app");
assert.equal(logic.classifyNavigationUrl("https://accounts.google.com/o/oauth2/v2/auth", APP), "in-app");
assert.equal(logic.classifyNavigationUrl("https://leetcode.com/problems/two-sum", APP), "external");
assert.equal(logic.classifyNavigationUrl("mailto:support@example.com", APP), "external");
assert.equal(logic.classifyNavigationUrl("javascript:alert(1)", APP), "deny");
assert.equal(logic.classifyNavigationUrl("file:///C:/Windows/System32/calc.exe", APP), "deny");
assert.equal(logic.classifyNavigationUrl("data:text/html,<h1>x</h1>", APP), "deny");
assert.equal(logic.classifyNavigationUrl("not-a-url", APP), "deny");

// 3. Trusted IPC sender guard
assert.equal(logic.isTrustedSender(`${APP}/settings`, APP), true);
assert.equal(logic.isTrustedSender("https://accounts.google.com/signin", APP), false);
assert.equal(logic.isTrustedSender("https://evil.example/dashboard", APP), false);

// 4. Window bounds sanitization & multi-monitor disconnect recovery
const displays = [{ x: 0, y: 0, width: 1920, height: 1040 }];
const offscreen = logic.sanitizeWindowState({ width: 1200, height: 800, x: 2500, y: 200 }, displays);
assert.equal("x" in offscreen, false, "Offscreen disconnected monitor coords must be cleared so window centers safely");
assert.equal(offscreen.width, 1200);

const valid = logic.sanitizeWindowState({ width: 2400, height: 1400, x: 100, y: 50, alwaysOnTop: true }, displays);
assert.equal(valid.width, 1920, "Oversized width must clamp to display workArea");
assert.equal(valid.height, 1040, "Oversized height must clamp to display workArea");
assert.equal(valid.x, 100);
assert.equal(valid.alwaysOnTop, true);

// 5. All core Study Tracker routes exposed cleanly in menu/tray quick jump
const routeSet = new Set(logic.QUICK_ROUTES.map((r) => r.path));
for (const expected of ["/dashboard", "/timer", "/timetable", "/subjects", "/dsa", "/webdev", "/expenses", "/room", "/progress", "/achievements", "/shop", "/settings", "/admin"]) {
  assert.ok(routeSet.has(expected), `Expected quick-jump route ${expected}`);
}

// 6. Desktop package metadata (required by Windows NSIS & Linux deb/AppImage CI) + icon binaries
const pkg = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "package.json"), "utf8"));
assert.match(pkg.version, /^\d+\.\d+\.\d+$/, "package.json must declare a valid semver version");
assert.equal(pkg.version, "1.2.0", "Desktop package must reflect updated v1.2.0 build");
assert.ok(typeof pkg.homepage === "string" && pkg.homepage.startsWith("https://"), "homepage required for Linux .deb packaging");
assert.ok(/@/.test(String(pkg.author || "")), "author email required for Linux .deb packaging");

const assetsDir = path.join(import.meta.dirname, "assets");
const pngHead = fs.readFileSync(path.join(assetsDir, "icon.png")).subarray(0, 4);
assert.deepEqual([...pngHead], [0x89, 0x50, 0x4e, 0x47], "icon.png must have valid PNG header");
const trayHead = fs.readFileSync(path.join(assetsDir, "tray.png")).subarray(0, 4);
assert.deepEqual([...trayHead], [0x89, 0x50, 0x4e, 0x47], "tray.png must have valid PNG header");
const icoHead = fs.readFileSync(path.join(assetsDir, "icon.ico")).subarray(0, 4);
assert.deepEqual([...icoHead], [0x00, 0x00, 0x01, 0x00], "icon.ico must have valid Windows ICO header");

console.log("DESKTOP_TESTS_PASSED: URL routing/security, IPC trust guard, bounds recovery, full route coverage, and valid icon binaries verified.");
