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
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
const page = await context.newPage();
const errors = [];
page.on("pageerror", e => errors.push(String(e)));
await page.goto(url);
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
await page.waitForTimeout(350);
await page.evaluate(() => { const q = document.querySelector(".quote"); if (q) q.click(); });
await page.waitForTimeout(500);

const seeded = await page.evaluate(async () => {
  const t = today(), y = addDays(t, -1);
  DB.put("studyPlans", { id: "stats-plan", date: t, subj: "math", chapter: "统计计划", kp: "统计知识点", minutes: 40, goal: "完成统计分析", repeat: "none", weekday: 0, createdAt: 1, updatedAt: 1 });
  DB.put("sessions", { id: "stats-s1", subj: "math", date: t, minutes: 60, from: "09:00", note: "", createdAt: 1, updatedAt: 1 });
  DB.put("sessions", { id: "stats-s2", subj: "eng", date: t, minutes: 30, from: "14:00", note: "", createdAt: 1, updatedAt: 1 });
  DB.put("todos", { id: "stats-t1", title: "已完成任务", subj: "math", date: t, done: true, estimateMin: 30, pomos: 0, createdAt: 1, updatedAt: 1 });
  DB.put("todos", { id: "stats-t2", title: "今天的未完成任务", subj: "eng", date: t, done: false, estimateMin: 20, pomos: 0, createdAt: 1, updatedAt: 1 });
  DB.put("todos", { id: "stats-t3", title: "昨天的逾期任务", subj: "pol", date: y, done: false, estimateMin: 15, pomos: 0, createdAt: 1, updatedAt: 1 });
  await DB.flush();
  ui.view = "plan"; ui.planTab = "stats"; render();
  const todayStats = taskCompletion(t, t);
  return { todayStats };
});
assert.deepEqual(seeded.todayStats, { total: 2, done: 1, rate: 50 });
const pageText = await page.locator("#main").textContent();
assert.match(pageText, /学习数据分析/);
assert.match(pageText, /任务完成率/);
assert.match(pageText, /各科学习时长/);
assert.match(pageText, /计划与实际用时/);
assert.match(pageText, /未完成任务/);
assert.match(pageText, /学习计划历史/);
assert.match(pageText, /共 2 条 · 逾期 1 条/);
assert.match(pageText, /统计计划/);
assert.match(pageText, /逾期/);
assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2), false);
assert.deepEqual(errors, []);

await browser.close();
server.close();
console.log("phase5 analytics tests passed");
