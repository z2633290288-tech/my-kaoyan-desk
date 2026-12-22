// Requires: npm install --no-save playwright && npx playwright install chromium
import { launchBrowser } from "./browser-helper.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
execFileSync(process.execPath, ["src-tauri/prepare.mjs"], { cwd: root, stdio: "inherit" });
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
const url = `http://127.0.0.1:${server.address().port}/src-tauri/web/index.html`;
const browser = await launchBrowser();
const context = await browser.newContext();
await context.addInitScript(() => {
  window.__store = new Map();
  const invoke = async (cmd, args) => {
    if (cmd === "list_items") return [...window.__store.values()].filter(x => x.bucket === args.bucket).map(x => x.item);
    if (cmd === "read_photo") { const row = window.__store.get("photos|" + args.id); return row ? row.item : null; }
    if (cmd === "write_item") { window.__store.set(args.bucket + "|" + args.id, { bucket: args.bucket, id: args.id, item: args.item }); return null; }
    if (cmd === "import_items") { for (const [bucket, id, item] of args.items) window.__store.set(bucket + "|" + id, { bucket, id, item }); return null; }
    if (cmd === "clear_photos") return null;
    if (cmd === "delete_item") { window.__store.delete(args.bucket + "|" + args.id); return null; }
    if (cmd === "export_file") return true;
    throw new Error("unexpected command " + cmd);
  };
  window.__TAURI__ = { core: { invoke } };
});
const page = await context.newPage();
const errors = [];
page.on("pageerror", e => errors.push(String(e)));
await page.goto(url);
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
await page.waitForTimeout(400);
await page.evaluate(() => { const q = document.querySelector(".quote"); if (q) q.click(); });
await page.waitForTimeout(500);

const result = await page.evaluate(async () => {
  const d = today();
  const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nQAAAABJRU5ErkJggg==";
  await DB.put("todos", { id: "desk-task", title: "桌面任务", subj: "math", date: d, done: false, pomos: 0, estimateMin: 45, priority: 2, createdAt: 1, updatedAt: 1 });
  await DB.put("sessions", { id: "desk-session", subj: "math", date: d, minutes: 25, todoId: "desk-task", startedAt: 1, createdAt: 1, updatedAt: 1 });
  await DB.photoPut("desk-photo", png);
  await DB.put("mistakes", { id: "desk-mistake", subj: "math", kpId: "math:泰勒公式", title: "桌面错题", note: "备注", imp: 1, redo: 2, mastered: false, stage: 0, nextReview: d, log: [], photoId: "desk-photo", createdAt: 1, updatedAt: 1 });
  await DB.flush();
  ui.view = "today"; render();
  const todayHtml = document.querySelector("#main")?.innerHTML || "";
  const mistakesHtml = vMistakes();
  const kpi = kpis();
  const trend = monthTrend();
  const tasks = taskStatsCard();
  const sheetTaskOk = (() => { sheetTask({ ...DB.get("todos", "desk-task") }); const ok = !!document.querySelector("#wtEstimate") && !!document.querySelector("#wtPriority"); closeSheet(); return ok; })();
  const conflict = syncConflictOf({ id: "x", updatedAt: 10, title: "local" }, { id: "x", updatedAt: 20, title: "remote" }, 5);
  return {
    taskShown: todayHtml.includes("桌面任务"),
    spentShown: todayHtml.includes("已专注 25 分"),
    mistakeShown: mistakesHtml.includes("桌面错题") && mistakesHtml.includes("复习中"),
    kpiPlan: kpi.includes("计划"),
    trend: trend.includes("实际") && trend.includes("计划"),
    taskStats: tasks.includes("%"),
    sheetTaskOk,
    conflict: conflict?.kept,
    stored: window.__store.has("docs|todos/desk-task") && window.__store.has("photos|desk-photo")
  };
});
assert.equal(result.taskShown, true);
assert.equal(result.spentShown, true);
assert.equal(result.mistakeShown, true);
assert.equal(result.kpiPlan, true);
assert.equal(result.trend, true);
assert.equal(result.taskStats, true);
assert.equal(result.sheetTaskOk, true);
assert.equal(result.conflict, "remote");
assert.equal(result.stored, true);
assert.deepEqual(errors, []);

await browser.close();
server.close();
console.log("phase2 desktop tests passed");
