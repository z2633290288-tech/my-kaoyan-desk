// Requires: npm install --no-save playwright && npx playwright install chromium
import { launchBrowser } from "./browser-helper.mjs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png" };
const server = createServer(async (req, res) => {
  try {
    const pathname = decodeURIComponent(new URL(req.url, "http://127.0.0.1").pathname);
    const file = resolve(join(root, pathname === "/" ? "index.html" : pathname));
    if (file !== root && !file.startsWith(root + sep)) { res.writeHead(403).end(); return; }
    const body = await readFile(file);
    res.writeHead(200, { "content-type": types[extname(file)] || "application/octet-stream" });
    res.end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise(done => server.listen(0, "127.0.0.1", done));
const url = `http://127.0.0.1:${server.address().port}/index.html`;
const browser = await launchBrowser();
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, acceptDownloads: true });
const page = await context.newPage();
const errors = [];
page.on("pageerror", e => errors.push(String(e)));
await page.goto(url);
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 500, null, { timeout: 15000 });
await page.waitForTimeout(350);
await page.evaluate(() => { const q = document.querySelector(".quote"); if (q) q.click(); });
await page.waitForTimeout(500);
await page.evaluate(async () => { saveS({ mode: "zsb", examDate: "", major: "电子信息工程" }); applyMode("zsb"); DB.put("meta", { id: "bulkSeen" }); await DB.flush(); });

const views = ["home", "focus", "today", "progress", "kb", "knowledge", "electronic", "qbank", "mistakes", "report", "stats", "plan", "exams", "materials", "graph", "school", "summary", "examMode", "setup", "notices", "more"];
const viewResults = await page.evaluate((views) => {
  const out = [];
  for (const view of views) {
    try { ui.view = view; render(); out.push({ view, overflow: document.documentElement.scrollWidth > window.innerWidth + 2 }); }
    catch (e) { out.push({ view, error: String(e && e.message || e) }); }
  }
  return out;
}, views);
for (const r of viewResults) {
  assert.equal(r.error, undefined, r.view + ": " + r.error);
  assert.equal(r.overflow, false, r.view + " has horizontal overflow");
}

await page.evaluate(() => { ui.view = "home"; render(); });
assert.doesNotMatch(await page.locator("#main").textContent(), /当前考试模式/);
assert.equal(await page.locator('#main [data-v="examMode"]').count(), 0);

const tabResults = await page.evaluate(() => {
  const out = [];
  ui.view = "qbank";
  for (const tab of ["bank", "electronic", "epractice", "eexam", "weak", "review", "cards", "cardHistory", "quiz", "favorites", "stats"]) {
    try { ui.qbankTab = tab; render(); out.push({ tab, overflow: document.documentElement.scrollWidth > window.innerWidth + 2 }); }
    catch (e) { out.push({ tab, error: String(e && e.message || e) }); }
  }
  ui.view = "plan";
  for (const tab of ["today", "week", "daily", "phase", "smart", "overall", "calendar", "goals", "stats"]) {
    try { ui.planTab = tab; render(); out.push({ tab: "plan-" + tab, overflow: document.documentElement.scrollWidth > window.innerWidth + 2 }); }
    catch (e) { out.push({ tab: "plan-" + tab, error: String(e && e.message || e) }); }
  }
  ui.view = "mistakes";
  for (const tab of ["photo", "qbank"]) {
    try { ui.mistakesTab = tab; render(); out.push({ tab: "mistakes-" + tab, overflow: document.documentElement.scrollWidth > window.innerWidth + 2 }); }
    catch (e) { out.push({ tab: "mistakes-" + tab, error: String(e && e.message || e) }); }
  }
  ui.view = "more";
  render();
  out.push({ tab: "more-groups", groups: document.querySelectorAll("#main details").length, buttons: document.querySelectorAll("#main .more-grid button").length, overflow: document.documentElement.scrollWidth > window.innerWidth + 2 });
  return out;
});
for (const r of tabResults) {
  assert.equal(r.error, undefined, r.tab + ": " + r.error);
  assert.equal(r.overflow, false, r.tab + " has horizontal overflow");
}
const more = tabResults.find(x => x.tab === "more-groups");
assert.equal(more.groups, 3);
assert.equal(more.buttons, 16);

await page.evaluate(() => { if (ui.sheet) { closeSheet(); render(); } });
await page.setViewportSize({ width: 1724, height: 1080 });
await page.waitForTimeout(120);
await page.evaluate(() => { ui.view = "home"; render(); });
await page.waitForTimeout(80);
assert.equal(await page.locator("#topnav .tabs button").count(), 11);
assert.equal(await page.locator('#topnav .tabs button[data-v="report"]').count(), 0);
assert.equal(await page.locator('#topnav .topmore').isVisible(), true);
assert.match(await page.locator('#topnav .topmore').textContent(), /更多/);
assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2), false);
await page.locator('#topnav .topmore').click();
await page.waitForTimeout(80);
assert.equal(await page.evaluate(() => ui.view), "more");

assert.deepEqual(errors, []);
await browser.close();
server.close();
console.log("phase6 V1.6.4 final regression tests passed");
