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

await page.evaluate(async () => {
  const d = today();
  DB.put("studyPlans", { id: "cal-plan", date: d, subj: "math", chapter: "函数、极限与连续", kp: "极限计算", minutes: 45, goal: "日历计划目标", repeat: "none", weekday: 0, createdAt: Date.now(), updatedAt: Date.now() });
  DB.put("questions", { id: "cal-q", subj: "math", type: "single", chapter: "函数、极限与连续", kp: "极限计算", difficulty: "basic", stem: "日历错题", options: ["0", "1"], answer: "B", analysis: "", source: "自编题", nextReview: d, reviewStage: 0, reviewLog: [], createdAt: 1, updatedAt: 1 });
  DB.put("qWrong", { id: "cal-q", questionId: "cal-q", subj: "math", chapter: "函数、极限与连续", wrongCount: 2, firstWrongAt: Date.now(), lastWrongAt: Date.now(), note: "", mastered: false, createdAt: Date.now(), updatedAt: Date.now() });
  DB.put("cards", { id: "cal-c", subj: "math", kind: "formula", chapter: "函数、极限与连续", kp: "重要极限", front: "日历卡片", back: "答案", nextReview: d, reviewStage: 0, reviewLog: [], createdAt: 1, updatedAt: 1 });
  await DB.flush();
  generatePlanTasks(d);
  generateSmartReviewTasks(d);
  await DB.flush();
  ui.view = "plan"; ui.planTab = "calendar"; render();
});
assert.match(await page.locator("#main").textContent(), /学习日历/);
assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2), false);

const day = await page.evaluate(() => today());
await page.locator(`[data-act="calDay"][data-d="${day}"]`).click();
await page.waitForTimeout(120);
const sheet = await page.locator(".sheet").textContent();
assert.match(sheet, /每日学习计划 1/);
assert.match(sheet, /函数、极限与连续/);
assert.match(sheet, /日历计划目标/);
assert.match(sheet, /任务/);
assert.match(sheet, /错题复习/);
assert.match(sheet, /卡片复习/);
assert.match(sheet, /复习安排/);

await page.locator('[data-act="close"]').click();
const beforeMonth = await page.evaluate(() => ui.calMonth || today().slice(0, 7));
await page.locator('[data-act="calNext"]').click();
const afterMonth = await page.evaluate(() => ui.calMonth);
assert.notEqual(afterMonth, beforeMonth);
await page.locator('[data-act="calPrev"]').click();
assert.equal(await page.evaluate(() => ui.calMonth), beforeMonth);
assert.deepEqual(errors, []);

await browser.close();
server.close();
console.log("phase5 learning calendar tests passed");
