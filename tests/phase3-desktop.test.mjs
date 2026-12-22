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
  setStatus("math:泰勒公式", 1); await DB.put("mistakes", { id: "p3-dm", subj: "math", kpId: "math:泰勒公式", title: "桌面P3错题", imp: 1, redo: 2, mastered: false, stage: 0, nextReview: d, log: [], createdAt: 1, updatedAt: 1 });
  await DB.flush(); reviewStep("kp", "math:泰勒公式", true);
  sheetKp("math:泰勒公式"); const kpSheet = document.querySelector("#sheet")?.textContent || ""; closeSheet();
  const analysis = analysisHTML();
  const cal = calendar(true); sheetDay(d); const daySheet = document.querySelector("#sheet")?.textContent || ""; closeSheet();
  const home = homeCustomHTML();
  const ai = await AI.suggest("summary", {});
  saveS({ dark: true }); applyTheme(); const dark = document.documentElement.classList.contains("dark"); saveS({ dark: false }); applyTheme();
  const goal = (() => { saveGoalItems([{ id: "g1", title: "桌面阶段目标", date: d, done: false }]); return goalSummary(); })();
  const notes = (() => { saveNoteItems([{ id: "n1", title: "桌面笔记", body: "内容", subj: "math" }]); return notesPanel(); })();
  return { kpSheet, analysis, cal, daySheet, home, ai, dark, goal, notes, stored: window.__store.has("docs|todos") || window.__store.size > 0 };
});
assert.match(result.kpSheet, /掌握状态/);
assert.match(result.kpSheet, /历史复习记录/);
assert.match(result.analysis, /查看依据/);
assert.match(result.cal, /data-act="calDay"/);
assert.match(result.daySheet, /复习安排/);
assert.match(result.home, /今日重点任务/);
assert.equal(result.ai.ok, false);
assert.equal(result.ai.fallback, "local-analysis");
assert.equal(result.dark, true);
assert.deepEqual(result.goal, { total: 1, done: 0, rate: 0 });
assert.match(result.notes, /桌面笔记/);
assert.equal(result.stored, true);
assert.deepEqual(errors, []);

await browser.close();
server.close();
console.log("phase3 desktop tests passed");
