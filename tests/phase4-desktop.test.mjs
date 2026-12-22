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
  saveAutoCfg({ enabled: true, reminderTime: "00:00", autoReview: true, overdueReminder: true, dailyPlan: true, weekly: false, monthly: false });
  DB.put("mistakes", { id: "p4-dm", subj: "math", kpId: "math:泰勒公式", title: "桌面P4错题", imp: 1, redo: 2, mastered: false, stage: 0, nextReview: d, log: [], createdAt: 1, updatedAt: 1 });
  DB.put("todos", { id: "p4-dt", subj: "math", title: "桌面今日任务", date: d, done: false, createdAt: 1, updatedAt: 1 });
  DB.put("questions", { id: "p4-q", subj: "math", type: "single", chapter: "函数、极限与连续", kp: "极限计算", difficulty: "basic", stem: "桌面题库题目", options: ["0", "1"], answer: "B", analysis: "解析", source: "自编题", createdAt: 1, updatedAt: 1 });
  await DB.flush();
  const auto = autoRun();
  const day = dayReportBody(dayReportData(d)); const month = monthReportBody(monthReportData(d.slice(0, 7))); const stage = stageReportBody(stageReportData());
  const notices = vNotices(); const setup = vSetup();
  const dev = currentDevice();
  const qbank = vQBank(); const qstats = qStatsView();
  return { auto, autoTasks: DB.all("todos").filter(x => x.autoKind === "review").length, day, month, stage, notices, setup, dev, qbank, qstats, ai: await AI.suggest("x", {}) };
});
assert.ok(result.auto.created >= 1);
assert.ok(result.autoTasks >= 1);
assert.match(result.day, /学习日报/);
assert.match(result.month, /学习月报/);
assert.match(result.stage, /阶段学习总结/);
assert.match(result.notices, /通知中心/);
assert.match(result.setup, /自动化与提醒/);
assert.match(result.qbank, /题库与刷题/);
assert.match(result.qstats, /刷题统计/);
assert.ok(result.dev.id.startsWith("dev"));
assert.equal(result.ai.ok, false);
assert.deepEqual(errors, []);

await browser.close();
server.close();
console.log("phase4 desktop tests passed");
