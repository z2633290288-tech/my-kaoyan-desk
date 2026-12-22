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
  DB.put("questions", { id: "cal-q-mastered", subj: "math", type: "single", chapter: "函数、极限与连续", kp: "极限计算", difficulty: "basic", stem: "已掌握复习错题", options: ["0", "1"], answer: "B", analysis: "", source: "自编题", nextReview: d, reviewStage: 0, reviewLog: [], createdAt: 1, updatedAt: 1 });
  DB.put("qWrong", { id: "cal-q-mastered", questionId: "cal-q-mastered", subj: "math", chapter: "函数、极限与连续", wrongCount: 1, firstWrongAt: Date.now(), lastWrongAt: Date.now(), note: "", mastered: true, createdAt: Date.now(), updatedAt: Date.now() });
  DB.put("questions", { id: "cal-q-removed", subj: "math", type: "single", chapter: "函数、极限与连续", kp: "极限计算", difficulty: "basic", stem: "已移出复习来源的题目", options: ["0", "1"], answer: "B", analysis: "", source: "自编题", nextReview: d, reviewStage: 0, reviewLog: [], createdAt: 1, updatedAt: 1 });
  DB.put("cards", { id: "cal-c", subj: "math", kind: "formula", chapter: "函数、极限与连续", kp: "重要极限", front: "日历卡片", back: "答案", nextReview: d, reviewStage: 0, reviewLog: [], createdAt: 1, updatedAt: 1 });
  DB.put("cards", { id: "cal-c-del", subj: "math", kind: "formula", chapter: "函数、极限与连续", kp: "重要极限", front: "已删除卡片", back: "答案", nextReview: d, reviewStage: 0, reviewLog: [], createdAt: 1, updatedAt: 1 });
  DB.del("cards", "cal-c-del");
  DB.put("sessions", { id: "cal-s1", subj: "math", date: d, minutes: 30, from: "09:00", note: "第一段", createdAt: 1, updatedAt: 1 });
  DB.put("sessions", { id: "cal-s2", subj: "eng", date: d, minutes: 45, from: "14:00", note: "第二段", createdAt: 1, updatedAt: 1 });
  DB.put("sessions", { id: "cal-s3", subj: "math", date: addDays(d, 1), minutes: 20, from: "10:00", note: "明天", createdAt: 1, updatedAt: 1 });
  DB.put("todos", { id: "cal-t1", title: "手动任务1", subj: "math", date: d, done: true, pomos: 0, createdAt: 1, updatedAt: 1 });
  DB.put("todos", { id: "cal-t2", title: "手动任务2", subj: "eng", date: d, done: false, pomos: 0, createdAt: 1, updatedAt: 1 });
  DB.put("todos", { id: "cal-t3", title: "手动任务3", subj: "pol", date: d, done: false, pomos: 0, createdAt: 1, updatedAt: 1 });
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
assert.doesNotMatch(sheet, /已掌握复习错题/);
assert.doesNotMatch(sheet, /已移出复习来源的题目/);
assert.doesNotMatch(sheet, /已删除卡片/);
assert.match(sheet, /复习安排/);
assert.match(sheet, /任务 1 \/ 6/);
assert.match(sheet, /学习时长 1 时 15 分/);
const cellTitle = await page.locator(`[data-act="calDay"][data-d="${day}"]`).getAttribute("title");
assert.match(cellTitle || "", /任务 1\/6/);

const repeatDates = await page.evaluate(() => {
  DB.put("studyPlans", { id: "cal-week", date: "2026-12-31", subj: "eng", chapter: "跨年计划", kp: "", minutes: 20, goal: "", repeat: "weekly", weekday: 4, createdAt: 1, updatedAt: 1 });
  return { before: planOccursOn(DB.get("studyPlans", "cal-week"), "2026-12-24"), sameWeek: planOccursOn(DB.get("studyPlans", "cal-week"), "2027-01-07"), otherWeek: planOccursOn(DB.get("studyPlans", "cal-week"), "2027-01-08") };
});
assert.equal(repeatDates.before, false);
assert.equal(repeatDates.sameWeek, true);
assert.equal(repeatDates.otherWeek, false);

await page.locator('[data-act="close"]').click();
const beforeMonth = await page.evaluate(() => ui.calMonth || today().slice(0, 7));
await page.locator('[data-act="calNext"]').click();
const afterMonth = await page.evaluate(() => ui.calMonth);
assert.notEqual(afterMonth, beforeMonth);
await page.locator('[data-act="calPrev"]').click();
assert.equal(await page.evaluate(() => ui.calMonth), beforeMonth);

await page.evaluate(() => { ui.calMonth = "2026-12"; render(); });
await page.locator('[data-act="calNext"]').click();
assert.equal(await page.evaluate(() => ui.calMonth), "2027-01");
await page.locator('[data-act="calPrev"]').click();
assert.equal(await page.evaluate(() => ui.calMonth), "2026-12");

await page.evaluate(() => sheetDay("2099-01-01"));
const blankSheet = await page.locator(".sheet").textContent();
assert.match(blankSheet, /没有每日学习计划|没有任务|没有专注记录/);
await page.locator('[data-act="close"]').click();
await page.setViewportSize({ width: 360, height: 800 });
await page.evaluate(() => { ui.view = "plan"; ui.planTab = "calendar"; render(); });
assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2), false);
assert.deepEqual(errors, []);

await browser.close();
server.close();
console.log("phase5 learning calendar tests passed");
