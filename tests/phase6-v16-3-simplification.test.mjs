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
  DB.put("mistakes", { id: "v163-old", subj: "math", title: "拍题历史错题", note: "", imp: 1, redo: 2, mastered: false, stage: 0, nextReview: addDays(t, 1), createdAt: now, updatedAt: now });
  const q = { id: "v163-qwrong", subj: "math", type: "single", chapter: "函数", kp: "函数", difficulty: "basic", stem: "错题页面简化测试题", options: ["A", "B"], answer: "A", analysis: "简化测试解析", source: "测试", favorite: false, createdAt: now, updatedAt: now };
  DB.put("questions", q);
  DB.put("qWrong", { id: q.id, questionId: q.id, questionSnapshot: q, questionDeleted: false, subj: "math", chapter: "函数", wrongCount: 2, firstWrongAt: now, lastWrongAt: now, note: "已有笔记", mastered: false, mastery: 1, marked: false, important: false, correctStreak: 0, correctCount: 0, canMaster: false, history: [{ at: now, correct: false, answer: "B", mode: "test" }], createdAt: now, updatedAt: now });
  await DB.flush();
  ui.view = "mistakes"; ui.mistakesTab = "qbank"; ui.qwFilter = "all"; ui.qwSelected = new Set(); render();
  return { mistakes: DB.all("mistakes").length, qwrong: DB.all("qWrong").length };
});
assert.equal(setup.mistakes, 1);
assert.equal(setup.qwrong, 1);
await page.waitForTimeout(100);

const text = await page.locator("#main").textContent();
assert.match(text, /错题页面简化测试题/);
assert.match(text, /正确答案/);
assert.match(text, /简化测试解析/);
assert.match(text, /答题记录（1）/);
assert.match(text, /更多复习方式/);
assert.match(text, /更多操作/);
assert.equal(await page.locator('[data-act="qWrongMastered"]').count(), 0);
assert.equal(await page.getByRole("button", { name: "查看解析" }).count(), 0);
assert.equal(await page.locator('[data-act="qWrongRemove"]').count(), 1);
assert.equal(await page.locator('[data-act="qWrongRemove"]').isVisible(), false);
assert.equal(await page.locator('[data-act="qWrongPracticeWrongCount"]').isVisible(), false);
assert.equal(await page.locator('[data-act="qWrongPracticeFiltered"]').isVisible(), true);
assert.equal(await page.locator('[data-act="qWrongPracticeRandom"]').isVisible(), true);
assert.equal(await page.locator('[data-act="qWrongPracticeAll"]').isVisible(), true);
assert.equal(await page.locator('[data-act="qWrongBatchImportant"]').isVisible(), true);
assert.equal(await page.locator("#qwSearch").count(), 1);
assert.equal(await page.locator("#qwSort").count(), 1);
assert.equal(await page.locator("#qwKp").count(), 1);

await page.locator("#qwMoreReview summary").click();
assert.equal(await page.locator('[data-act="qWrongPracticeWrongCount"]').isVisible(), true);
await page.locator('[data-act="qWrongImportant"]').click();
await page.waitForTimeout(80);
assert.equal(await page.evaluate(() => DB.get("qWrong", "v163-qwrong").important), true);
await page.locator('[data-act="qWrongSetMastery"][data-v="3"]').click();
await page.waitForTimeout(80);
assert.equal(await page.evaluate(() => DB.get("qWrong", "v163-qwrong").mastery), 3);
assert.equal(await page.evaluate(() => DB.get("qWrong", "v163-qwrong").mastered), true);
assert.equal(await page.evaluate(() => DB.get("qWrong", "v163-qwrong").history.length), 1);

await page.locator('[data-act="qWrongPracticeFiltered"]').click();
await page.waitForTimeout(100);
assert.deepEqual(await page.evaluate(() => quizActive().questionIds), ["v163-qwrong"]);
await page.evaluate(async () => { const s = quizActive(); if (s) { s.abandoned = true; s.updatedAt = Date.now(); DB.put("quiz", s); await DB.flush(); } ui.view = "mistakes"; ui.mistakesTab = "qbank"; ui.qwFilter = "all"; render(); });
await page.waitForTimeout(100);
assert.match(await page.locator("#main").textContent(), /错题页面简化测试题/);
assert.equal(await page.evaluate(() => DB.all("mistakes").length), 1);
assert.equal(await page.evaluate(() => DB.all("qWrong").length), 1);
assert.equal(await page.evaluate(() => DB.get("qWrong", "v163-qwrong").history.length), 1);
// V1.6.3.2 知识体系页面已彻底移除（入口、视图和 ks 操作代码均删除；旧链接回首页）
await page.evaluate(() => { go("knowledge"); });
await page.waitForTimeout(100);
assert.equal(await page.evaluate(() => ui.view), "home");
const homeAfterHidden = await page.locator("#main").textContent();
assert.ok(!homeAfterHidden.includes("四科知识体系"));
assert.equal(await page.locator('.ks-mastery, .ks-chapter-status, [data-act="ksEditToggle"], [data-act="ksChapterAdd"], [data-act="ksKpAdd"]').count(), 0);
assert.equal(await page.evaluate(() => typeof vKnowledge), "undefined");

// V1.6.3.3 mock exam settings simplification.
await page.evaluate(async () => {
  const now = Date.now();
  const mk = (id, subj) => DB.put("questions", { id, subj, type: "single", chapter: "测试章节", kp: "测试知识点", difficulty: "basic", stem: id, options: ["A", "B"], answer: "A", analysis: "解析", source: "测试题", favorite: false, createdAt: now, updatedAt: now });
  mk("v1633-math", "math"); mk("v1633-eng", "eng"); mk("v1633-pol", "pol");
  DB.del("meta", "examDraft");
  ui.eexamForm = null; ui.examAdvanced = false; ui.examStartConfirm = false; ui.examResultId = ""; ui.epDetailId = "";
  ui.view = "qbank"; ui.qbankTab = "eexam"; render();
});
await page.waitForTimeout(100);
assert.equal(await page.locator("#exMode").count(), 1);
assert.equal(await page.locator("#exSubject").count(), 1);
assert.equal(await page.locator("#exMinutes").count(), 1);
assert.equal(await page.locator('[data-act="examStart"]').count(), 1);
assert.equal(await page.locator('[data-act="examAdvancedToggle"]').count(), 1);
assert.equal(await page.locator("#exName").count(), 0);
assert.equal(await page.locator("#exFull").count(), 0);
assert.equal(await page.locator("#exCountSingle").count(), 0);
assert.equal(await page.locator("#exRandom").count(), 0);
assert.match(await page.locator("#main").textContent(), /题目数量/);

await page.locator('[data-act="examAdvancedToggle"]').click();
await page.waitForTimeout(80);
assert.equal(await page.locator("#exName").count(), 1);
assert.equal(await page.locator("#exFull").count(), 1);
assert.equal(await page.locator("#exCountSingle").count(), 1);
assert.equal(await page.locator("#exRandom").count(), 1);
await page.locator('[data-act="examAdvancedToggle"]').click();
await page.waitForTimeout(80);
assert.equal(await page.locator("#exName").count(), 0);
await page.locator('[data-act="examAdvancedToggle"]').click();
await page.waitForTimeout(80);

await page.locator("#exName").fill("V1633测试考试");
await page.locator("#exMinutes").fill("30");
await page.locator("#exFull").fill("120");
await page.locator("#exCountSingle").fill("1");
await page.locator("#exCountMulti").fill("0");
await page.locator("#exCountJudge").fill("0");
await page.locator("#exCountFill").fill("0");
await page.locator("#exCountCalc").fill("0");
await page.locator("#exCountShort").fill("0");
await page.locator("#exRandom").selectOption("0");
await page.locator('[data-act="examAdvancedToggle"]').click();
await page.waitForTimeout(80);
assert.equal(await page.evaluate(() => ui.eexamForm.name), "V1633测试考试");
assert.equal(await page.evaluate(() => ui.eexamForm.fullScore), 120);
assert.equal(await page.evaluate(() => ui.eexamForm.minutes), 30);
assert.equal(await page.evaluate(() => { const f = examFormDefaults(); f.counts = { single: 0, multi: 0, judge: 0, fill: 0, calc: 0, short: 0 }; return examFormValidation(f); }), "没有符合条件的题目");

await page.reload();
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 500, null, { timeout: 15000 });
await page.waitForFunction(() => typeof DB !== "undefined" && !!DB.get("meta", "examDraft"), null, { timeout: 8000 });
await page.waitForTimeout(450);
await page.evaluate(() => { ui.view = "qbank"; ui.qbankTab = "eexam"; render(); });
await page.waitForTimeout(120);
assert.equal(await page.locator("#exMinutes").inputValue(), "30");
assert.equal(await page.locator("#exMode").inputValue(), "single");
assert.equal(await page.locator("#exName").count(), 0);
await page.locator('[data-act="examAdvancedToggle"]').click();
await page.waitForTimeout(80);
assert.equal(await page.locator("#exName").inputValue(), "V1633测试考试");
assert.equal(await page.locator("#exFull").inputValue(), "120");
assert.equal(await page.locator("#exCountSingle").inputValue(), "1");
assert.equal(await page.locator("#exRandom").inputValue(), "0");

const historyBefore = await page.evaluate(() => electronicExamHistory().length);
// 确认后修改考试时间，确认状态失效且不能开始考试。
await page.locator('[data-act="examStart"]').click();
await page.waitForTimeout(80);
assert.equal(await page.locator("#examConfirmCard").count(), 1);
await page.locator("#exMinutes").fill("0");
assert.equal(await page.locator("#examConfirmCard").count(), 0);
assert.equal(await page.evaluate(() => !!electronicExamActive()), false);
await page.locator('[data-act="examStart"]').click();
await page.waitForTimeout(80);
assert.equal(await page.locator("#examConfirmCard").count(), 0);
assert.equal(await page.evaluate(() => !!electronicExamActive()), false);
await page.locator("#exMinutes").fill("30");

// 确认后修改题量，必须重新确认。
await page.locator('[data-act="examStart"]').click();
await page.waitForTimeout(80);
assert.equal(await page.locator("#examConfirmCard").count(), 1);
await page.locator("#exCountSingle").fill("2");
assert.equal(await page.locator("#examConfirmCard").count(), 0);
assert.equal(await page.evaluate(() => !!electronicExamActive()), false);
await page.locator('[data-act="examStart"]').click();
await page.waitForTimeout(80);
assert.equal(await page.locator("#examConfirmCard").count(), 1);
assert.match(await page.locator("#main").textContent(), /题目 2/);
await page.locator('[data-act="examStartCancel"]').click();
await page.waitForTimeout(80);
await page.locator("#exCountSingle").fill("1");

// 确认后修改总分，必须重新确认。
await page.locator('[data-act="examStart"]').click();
await page.waitForTimeout(80);
assert.equal(await page.locator("#examConfirmCard").count(), 1);
await page.locator("#exFull").fill("130");
assert.equal(await page.locator("#examConfirmCard").count(), 0);
assert.equal(await page.evaluate(() => !!electronicExamActive()), false);
await page.locator('[data-act="examStart"]').click();
await page.waitForTimeout(80);
assert.equal(await page.locator("#examConfirmCard").count(), 1);
assert.match(await page.locator("#main").textContent(), /总分 130/);
await page.locator('[data-act="examStartCancel"]').click();
await page.waitForTimeout(80);
await page.locator("#exFull").fill("120");

// 配置未变化时正常确认开始。
await page.locator('[data-act="examStart"]').click();
await page.waitForTimeout(80);
assert.equal(await page.locator("#examConfirmCard").count(), 1);
await page.locator('[data-act="examStartCancel"]').click();
await page.waitForTimeout(80);
assert.equal(await page.evaluate(() => !!electronicExamActive()), false);
await page.locator('[data-act="examStart"]').click();
await page.waitForTimeout(80);
await page.locator('[data-act="examStartConfirm"]').click();
await page.waitForTimeout(150);
const singleExam = await page.evaluate(() => { const s = electronicExamActive(); return s ? { id: s.id, title: s.title, n: s.questionIds.length, fullScore: s.fullScore } : null; });
assert.ok(singleExam);
assert.equal(singleExam.title, "V1633测试考试");
assert.equal(singleExam.n, 1);
assert.equal(singleExam.fullScore, 120);
assert.equal(await page.evaluate(() => DB.raw("quiz").filter(s => s.electronicExam && !s.submitted && !s.abandoned).length), 1);
const duplicateStart = await page.evaluate(() => { const before = DB.raw("quiz").filter(s => s.electronicExam && !s.submitted && !s.abandoned).length; startElectronicExam(examForm()); const after = DB.raw("quiz").filter(s => s.electronicExam && !s.submitted && !s.abandoned).length; return { before, after }; });
assert.deepEqual(duplicateStart, { before: 1, after: 1 });
await page.evaluate(async () => { const s = electronicExamActive(); s.answers[s.questionIds[0]] = "C"; s.updatedAt = Date.now(); DB.put("quiz", s); await DB.flush(); });
await page.reload();
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 500, null, { timeout: 15000 });
await page.waitForFunction((id) => typeof DB !== "undefined" && !!DB.get("quiz", id), singleExam.id, { timeout: 8000 });
await page.waitForTimeout(450);
await page.evaluate(() => { ui.view = "qbank"; ui.qbankTab = "eexam"; render(); });
await page.waitForTimeout(120);
assert.equal(await page.evaluate((id) => { const s = DB.get("quiz", id); return s && s.answers[s.questionIds[0]]; }, singleExam.id), "C");
await page.evaluate(async () => { const s = electronicExamActive(); if (s) { s.abandoned = true; s.updatedAt = Date.now(); DB.put("quiz", s); await DB.flush(); } });

await page.evaluate(() => { ui.view = "qbank"; ui.qbankTab = "eexam"; ui.examResultId = ""; ui.epDetailId = ""; ui.examAdvanced = false; ui.examStartConfirm = false; const f = examFormDefaults(); f.compCounts = { math: 1, eng: 1, pol: 1, cs: 1 }; f.compScores = { math: 100, eng: 100, pol: 100, cs: 200 }; ui.eexamForm = f; render(); });
await page.waitForTimeout(100);
await page.locator("#exMode").selectOption("all");
await page.waitForTimeout(100);
assert.match(await page.locator("#main").textContent(), /四科综合模拟考试/);
await page.locator('[data-act="examStart"]').click();
await page.waitForTimeout(80);
await page.locator('[data-act="examStartConfirm"]').click();
await page.waitForTimeout(150);
const compExam = await page.evaluate(() => { const s = electronicExamActive(); return s ? { subjects: s.subjects, n: s.questionIds.length, fullScore: s.fullScore } : null; });
assert.ok(compExam);
assert.equal(compExam.subjects.length, 4);
assert.equal(compExam.n, 4);
assert.equal(compExam.fullScore, 500);
assert.equal(await page.evaluate(() => electronicExamHistory().length), historyBefore);
await page.evaluate(async () => { const s = electronicExamActive(); if (s) { s.abandoned = true; s.updatedAt = Date.now(); DB.put("quiz", s); await DB.flush(); } });

assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2), false);
assert.deepEqual(errors, []);
await browser.close();
server.close();
console.log("phase6 V1.6.3 simplification tests passed");
