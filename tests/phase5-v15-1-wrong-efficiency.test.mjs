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
await page.evaluate(async () => {
  saveS({ mode: "zsb", examDate: "", major: "电子信息工程" });
  applyMode("zsb");
  ui.view = "qbank"; ui.qbankTab = "electronic"; render();
});
await page.waitForTimeout(300);
const setup = await page.evaluate(async () => {
  const now = Date.now(), old = now - 10 * 86400000;
  const mk = (id, subj, chapter, kp, stem, answer, analysis, wrongCount, mastery, important, lastWrongAt, nextReview) => {
    const q = { id, subj, type: "single", chapter, kp, difficulty: "basic", stem, options: ["正确答案", "错误答案"], answer, analysis, formula: "F = ma", steps: ["步骤一", "步骤二"], commonError: "常见错误一", source: "测试题", favorite: false, reviewSources: ["wrong"], nextReview, createdAt: now, updatedAt: now };
    DB.put("questions", q);
    DB.put("qWrong", { id, questionId: id, questionSnapshot: JSON.parse(JSON.stringify(q)), questionDeleted: false, subj, chapter, wrongCount, firstWrongAt: lastWrongAt, lastWrongAt, note: "", mastered: mastery === 3, mastery, marked: false, important, correctStreak: 0, correctCount: 0, canMaster: false, history: [{ at: lastWrongAt, correct: false, answer: "", mode: "test" }], createdAt: now, updatedAt: now });
  };
  mk("wq1", "math", "函数", "函数", "数学错题一", "A", "数学错题一解析", 3, 1, true, now - 1000, "2026-12-20");
  mk("wq2", "math", "极限", "极限", "数学错题二", "A", "数学错题二解析", 1, 3, false, now - 2000, "2026-12-31");
  mk("wq3", "eng", "基础", "词汇", "英语错题", "A", "英语错题解析", 2, 0, false, now - 3000, "");
  mk("wq4", "pol", "基础", "概念", "政治错题", "A", "政治错题解析", 1, 2, false, now - 4000, "");
  const q5 = questionById("eq-ec2-3");
  DB.put("qWrong", { id: q5.id, questionId: q5.id, questionSnapshot: JSON.parse(JSON.stringify(q5)), questionDeleted: false, subj: "cs", chapter: q5.chapter, wrongCount: 1, firstWrongAt: old, lastWrongAt: old, note: "", mastered: false, mastery: 0, marked: false, important: false, correctStreak: 0, correctCount: 0, canMaster: false, history: [{ at: old, correct: false, answer: "", mode: "test" }], createdAt: old, updatedAt: old });
  await DB.flush();
  ui.qbankTab = "wrong"; ui.qwFilter = "all"; render();
  const beforeQuestions = allQuestions().length;
  return { beforeQuestions };
});
await page.waitForTimeout(150);

const stats = await page.evaluate(() => qWrongStats());
assert.equal(stats.total, 5);
assert.deepEqual(stats.bySubj, { math: 2, eng: 1, pol: 1, cs: 1 });
assert.equal(stats.repeated, 3);
assert.equal(stats.mastered, 1);
assert.equal(stats.masteredRate, 20);
assert.equal(stats.recent, 4);
assert.equal(stats.previous, 1);
assert.equal(stats.change, 3);
assert.equal(stats.weakest[0].name, "函数");

const filtered = await page.evaluate(() => {
  const old = { ...ui };
  const run = (patch) => { ui.qwSubj = "all"; ui.qwChapter = "all"; ui.qwKp = "all"; ui.qwWrongCount = "all"; ui.qwImportant = "all"; ui.qwSort = "recent"; ui.qwFilter = "all"; Object.assign(ui, patch); return qWrongFiltered().map(w => w.id); };
  const math = run({ qwSubj: "math" });
  const kp = run({ qwKp: "cs-ch-3-kp-3" });
  const wrong2 = run({ qwWrongCount: "2" });
  const important = run({ qwImportant: "important" });
  const recent = run({});
  const byCount = run({ qwSort: "wrongCount" });
  const byPriority = run({ qwSort: "priority" });
  const byReview = run({ qwSort: "review" });
  Object.assign(ui, old); return { math, kp, wrong2, important, recent, byCount, byPriority, byReview };
});
assert.deepEqual(filtered.math, ["wq1", "wq2"]);
assert.deepEqual(filtered.kp, ["eq-ec2-3"]);
assert.deepEqual(filtered.wrong2, ["wq1", "wq3"]);
assert.deepEqual(filtered.important, ["wq1"]);
assert.equal(filtered.recent[0], "wq1");
assert.equal(filtered.byCount[0], "wq1");
assert.equal(filtered.byPriority[0], "wq3");
assert.equal(filtered.byReview[0], "wq1");

let wrongText = await page.locator("#main").textContent();
assert.match(wrongText, /错题分析/);
assert.match(wrongText, /四科|数学一|英语一|政治|电子技术基础/);
assert.match(wrongText, /最薄弱知识点/);
assert.match(wrongText, /各知识点错题数量/);
assert.match(wrongText, /练习当前筛选/);
assert.match(wrongText, /随机错题/);
assert.match(wrongText, /错误次数优先/);
assert.match(wrongText, /遗忘时间优先/);
assert.match(wrongText, /批量标记重点/);
assert.match(wrongText, /完全掌握/);

const prepareWrong = async () => { await page.evaluate(() => { ui.qbankTab = "wrong"; ui.qwFilter = "all"; ui.qwSubj = "all"; ui.qwChapter = "all"; ui.qwKp = "all"; ui.qwWrongCount = "all"; ui.qwImportant = "all"; ui.qwSort = "recent"; ui.qwSelected = new Set(); render(); }); await page.waitForTimeout(100); };
const abandon = async () => { await page.evaluate(async () => { const s = quizActive(); if (s) { s.abandoned = true; s.updatedAt = Date.now(); DB.put("quiz", s); await DB.flush(); } }); await prepareWrong(); };

await prepareWrong();
await page.locator('[data-act="qWrongPracticeFiltered"]').click();
await page.waitForTimeout(100);
assert.equal(await page.evaluate(() => quizActive().questionIds.length), 5);
await abandon();
await page.locator('[data-act="qWrongPracticeRandom"]').click();
await page.waitForTimeout(100);
assert.equal(await page.evaluate(() => new Set(quizActive().questionIds).size), 5);
await abandon();
await page.locator('#qwMoreReview summary').click();
await page.locator('[data-act="qWrongPracticeWrongCount"]').click();
await page.waitForTimeout(100);
assert.equal(await page.evaluate(() => quizActive().questionIds[0]), "wq1");
await abandon();
await page.locator('#qwMoreReview summary').click();
await page.locator('[data-act="qWrongPracticeReview"]').click();
await page.waitForTimeout(100);
assert.equal(await page.evaluate(() => quizActive().questionIds[0]), "wq1");
await abandon();
await page.locator('[data-act="qWrongPracticeAll"]').click();
await page.waitForTimeout(100);
assert.equal(await page.evaluate(() => quizActive().questionIds.length), 4);
assert.equal(await page.evaluate(() => quizActive().questionIds.includes("wq2")), false);
await abandon();

await page.evaluate(() => { const s = quizActive(); if (s) { DB.put("quiz", { ...s, abandoned: true, updatedAt: Date.now() }); } });
await prepareWrong();
await page.locator('[data-act="qWrongPractice"][data-id="wq1"]').click();
await page.waitForTimeout(100);
assert.deepEqual(await page.evaluate(() => quizActive().questionIds), ["wq1"]);
await page.locator('[data-act="qOption"][data-v="A"]').click();
await page.locator('[data-act="qSubmit"]').click();
await page.waitForTimeout(150);
const resultText = await page.locator("#main").textContent();
assert.match(resultText, /数学错题一解析/);
assert.match(resultText, /公式：F = ma/);
assert.match(resultText, /步骤一/);
assert.match(resultText, /常见错误一/);

await prepareWrong();
await page.locator('.qw-select[data-id="wq1"]').check();
await page.waitForTimeout(80);
await page.locator('.qw-select[data-id="wq3"]').check();
await page.waitForTimeout(80);
assert.equal(await page.evaluate(() => ui.qwSelected.size), 2);
await page.locator('[data-act="qWrongBatchImportant"]').click();
await page.waitForTimeout(100);
assert.equal(await page.evaluate(() => DB.get("qWrong", "wq3").important), true);
await page.locator('[data-act="qWrongBatchMastery"][data-v="3"]').click();
await page.waitForTimeout(100);
assert.equal(await page.evaluate(() => DB.get("qWrong", "wq1").mastery), 3);
assert.equal(await page.evaluate(() => DB.get("qWrong", "wq3").mastered), true);
assert.equal(await page.evaluate(() => (questionById("wq1").reviewSources || []).includes("wrong")), false);

await prepareWrong();
await page.locator('[data-act="qWrongImportant"][data-id="wq4"]').click();
await page.waitForTimeout(80);
assert.equal(await page.evaluate(() => DB.get("qWrong", "wq4").important), true);
for (const v of [0, 1, 2, 3]) {
  await page.locator(`[data-act="qWrongSetMastery"][data-id="wq4"][data-v="${v}"]`).click();
  await page.waitForTimeout(60);
  assert.equal(await page.evaluate(() => DB.get("qWrong", "wq4").mastery), v);
}
assert.equal(await page.evaluate(() => DB.get("qWrong", "wq4").mastered), true);
assert.equal(await page.evaluate(() => (questionById("wq4").reviewSources || []).includes("wrong")), false);

await page.evaluate(() => { ui.qbankTab = "wrong"; ui.qwFilter = "all"; render(); });
await page.waitForTimeout(100);
await page.locator('.qw-select[data-id="wq1"]').check();
await page.waitForTimeout(80);
await page.locator('[data-act="qWrongBatchRemove"]').click();
await page.waitForTimeout(100);
assert.equal(await page.evaluate(() => !!DB.get("qWrong", "wq1")), false);
await page.locator("#undoBtn").click();
await page.waitForTimeout(100);
assert.equal(await page.evaluate(() => !!DB.get("qWrong", "wq1")), true);

const finalState = await page.evaluate(() => ({ questions: allQuestions().length, wrong: allQuestions().filter(q => q.id === "wq1").length, history: DB.get("qWrong", "wq1").history.length }));
assert.equal(finalState.questions, setup.beforeQuestions);
assert.equal(finalState.wrong, 1);
assert.equal(finalState.history, 1);
assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2), false);
assert.deepEqual(errors, []);
await browser.close();
server.close();
console.log("phase5 V1.5.1 wrong efficiency tests passed");
