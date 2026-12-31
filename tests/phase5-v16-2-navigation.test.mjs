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
const setup = await page.evaluate(async () => {
  saveS({ mode: "zsb", examDate: "", major: "电子信息工程" });
  applyMode("zsb");
  const now = Date.now(), t = today();
  DB.put("mistakes", { id: "nav-mistake", subj: "math", title: "拍题错题示例", note: "", imp: 1, redo: 2, mastered: false, stage: 0, nextReview: addDays(t, 1), createdAt: now, updatedAt: now });
  const q = { id: "nav-qwrong", subj: "math", type: "single", chapter: "函数", kp: "函数", difficulty: "basic", stem: "题库错题示例", options: ["A", "B"], answer: "A", analysis: "解析", source: "测试", favorite: false, createdAt: now, updatedAt: now };
  DB.put("qWrong", { id: q.id, questionId: q.id, questionSnapshot: q, questionDeleted: false, subj: "math", chapter: "函数", wrongCount: 1, firstWrongAt: now, lastWrongAt: now, note: "", mastered: false, mastery: 0, marked: false, important: false, correctStreak: 0, correctCount: 0, canMaster: false, history: [], createdAt: now, updatedAt: now });
  await DB.flush();
  ui.view = "more"; render();
  return { mistakes: DB.all("mistakes").length, qwrong: DB.all("qWrong").length };
});
assert.equal(setup.mistakes, 1);
assert.equal(setup.qwrong, 1);
assert.deepEqual(await page.locator("#topnav .tabs button").allTextContents().then(a => a.map(x => x.trim())), ["总览", "今日", "专注", "规划", "题库", "错题本", "进度", "更多"]);

let moreText = await page.locator("#main").textContent();
assert.match(moreText, /学习/);
assert.match(moreText, /复习与计划/);
assert.match(moreText, /数据与工具/);
assert.equal(await page.locator("#main details").count(), 3);
assert.equal(await page.locator("#main .more-grid button").count(), 11); // V1.6.31 新增「屏幕时间」，V1.6.36 移除该入口（统计页已有）
assert.equal(await page.locator("#main details[open]").count(), 3);
assert.equal(await page.locator('#main .more-grid button[data-v="mistakes"]').count(), 0);
assert.equal(await page.locator('#main button[data-v="today"]').count(), 0);
assert.equal(await page.locator('#main button[data-v="plan"]').count(), 0);
assert.equal(await page.locator('#main button[data-v="qbank"]').count(), 0);

await page.evaluate(() => { ui.view = "plan"; ui.planTab = "today"; render(); });
await page.waitForTimeout(100);
const planText = await page.locator("#main").textContent();
assert.match(planText, /今日任务/);
assert.match(planText, /本周安排/);
assert.match(planText, /每日计划/);
assert.equal(await page.locator('.plan-tabs button[data-t="today"]').count(), 1);

await page.evaluate(() => { ui.view = "mistakes"; ui.mistakesTab = "photo"; render(); });
await page.waitForTimeout(100);
let mistakesText = await page.locator("#main").textContent();
assert.match(mistakesText, /拍题错题/);
assert.match(mistakesText, /题库错题/);
assert.match(mistakesText, /错题本/);
assert.equal(await page.locator(".mcard").count(), 1);
await page.locator('[data-act="mistakesTab"][data-v="qbank"]').click();
await page.waitForTimeout(100);
mistakesText = await page.locator("#main").textContent();
assert.match(mistakesText, /题库错题/);
assert.match(mistakesText, /错题分析/);
assert.match(mistakesText, /题库错题示例/);
assert.equal(await page.evaluate(() => DB.all("mistakes").length), 1);
assert.equal(await page.evaluate(() => DB.all("qWrong").length), 1);
await page.locator('[data-act="mistakesTab"][data-v="photo"]').click();
await page.waitForTimeout(100);
assert.match(await page.locator("#main").textContent(), /拍题错题/);

await page.evaluate(() => { ui.view = "qbank"; ui.qbankTab = "bank"; render(); });
await page.waitForTimeout(100);
assert.equal(await page.locator('[data-act="qTab"][data-v="wrong"]').count(), 0);

// 移动端底部导航补齐规划、题库，7 项不溢出、可点击切换
const tabbar = await page.evaluate(() => {
  const btns = [...document.querySelectorAll("#tabbar button")];
  return {
    texts: btns.map(b => b.innerText.trim()),
    views: btns.map(b => b.dataset.v || b.dataset.act || ""),
    heights: btns.map(b => Math.round(b.getBoundingClientRect().height)),
    overflow: btns.some(b => b.scrollWidth > b.clientWidth + 1),
    colCount: getComputedStyle(document.querySelector("#tabbar")).gridTemplateColumns.split(" ").length,
  };
});
assert.deepEqual(tabbar.texts, ["总览", "今天", "专注", "记录", "规划", "题库", "进度"]);
assert.deepEqual(tabbar.views, ["home", "today", "focus", "quick", "plan", "qbank", "progress"]);
assert.equal(tabbar.colCount, 7);
assert.ok(tabbar.heights.every(h => h >= 44), JSON.stringify(tabbar.heights));
assert.equal(tabbar.overflow, false);
await page.locator('#tabbar button[data-v="plan"]').click();
await page.waitForTimeout(100);
assert.equal(await page.evaluate(() => ui.view), "plan");
assert.equal(await page.locator('#tabbar button[data-v="plan"].on').count(), 1);
await page.locator('#tabbar button[data-v="qbank"]').click();
await page.waitForTimeout(100);
assert.equal(await page.evaluate(() => ui.view), "qbank");
assert.equal(await page.locator('#tabbar button[data-v="qbank"].on').count(), 1);
assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2), false);
assert.deepEqual(errors, []);
await browser.close();
server.close();
console.log("phase5 V1.6.2 navigation simplification tests passed");
