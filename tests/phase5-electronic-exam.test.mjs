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

const selection = await page.evaluate(() => {
  const f = examFormDefaults(); f.counts = { single: 2, multi: 0, judge: 0, fill: 0, calc: 1, short: 1 }; f.random = false;
  const auto = selectElectronicExamQuestions(f).map(q => q.id);
  const chapter = selectElectronicExamQuestions({ ...f, chapter: "第十五章 组合逻辑电路", counts: { single: 1, multi: 0, judge: 0, fill: 1, calc: 0, short: 0 } }).map(q => q.id);
  const kp = selectElectronicExamQuestions({ ...f, kpId: "cs-ch-3-kp-2", counts: { single: 1, multi: 0, judge: 0, fill: 0, calc: 0, short: 0 } }).map(q => q.id);
  const manual = selectElectronicExamQuestions({ ...f, manualMode: true, manual: ["eq-ec2-3", "eq-ec5-3"], random: false }).map(q => q.id);
  const random = selectElectronicExamQuestions({ ...f, counts: { single: 5, multi: 1, judge: 3, fill: 6, calc: 3, short: 3 }, random: true }).map(q => q.id);
  return { auto, chapter, kp, manual, random, randomUnique: new Set(random).size };
});
assert.deepEqual(selection.auto, ["eq-ec2-2", "eq-ec4-1", "eq-ec2-3", "eq-ec5-3"]);
assert.deepEqual(selection.chapter, ["eq-ec6-1", "eq-ec6-2"]);
assert.deepEqual(selection.kp, ["eq-ec2-2"]);
assert.deepEqual(selection.manual, ["eq-ec2-3", "eq-ec5-3"]);
assert.equal(selection.random.length, 21);
assert.equal(selection.randomUnique, 21);
const weighted = await page.evaluate(() => {
  const f = examFormDefaults(); f.counts = { single: 1, multi: 0, judge: 0, fill: 0, calc: 1, short: 0 }; f.typeWeights = { single: 1, multi: 1, judge: 1, fill: 1, calc: 3, short: 1 }; f.random = false; f.minutes = 10; f.fullScore = 100;
  const s = startElectronicExam(f); const out = { ids: s.questionIds, maxScores: s.maxScores, total: s.questionIds.reduce((n, id) => n + s.maxScores[id], 0) };
  DB.put("quiz", { ...s, abandoned: true, updatedAt: Date.now() });
  return out;
});
assert.equal(weighted.ids.length, 2);
assert.equal(weighted.maxScores[weighted.ids[0]], 25);
assert.equal(weighted.maxScores[weighted.ids[1]], 75);
assert.equal(weighted.total, 100);

await page.evaluate(() => { ui.eexamForm = null; ui.qbankTab = "eexam"; render(); });
await page.waitForTimeout(150);
assert.match(await page.locator("#main").textContent(), /电子技术模拟考试/);
await page.locator('[data-act="examAdvancedToggle"]').click();
await page.waitForTimeout(100);
await page.locator("#exManualMode").selectOption("1");
await page.waitForTimeout(100);
assert.match(await page.locator("#main").textContent(), /手动选择题目/);
await page.locator(".exam-pick").first().check();
await page.waitForTimeout(100);
assert.equal(await page.evaluate(() => examForm().manual.length), 1);
await page.locator("#exManualMode").selectOption("0");
await page.waitForTimeout(100);

await page.locator("#exName").fill("电子技术测试卷");
await page.locator("#exMinutes").fill("60");
await page.locator("#exFull").fill("100");
await page.locator("#exCountSingle").fill("2");
await page.locator("#exCountMulti").fill("0");
await page.locator("#exCountJudge").fill("0");
await page.locator("#exCountFill").fill("0");
await page.locator("#exCountCalc").fill("1");
await page.locator("#exCountShort").fill("1");
await page.locator("#exRandom").selectOption("0");
await page.locator('[data-act="examStart"]').click();
await page.waitForTimeout(100);
assert.equal(await page.evaluate(() => !!electronicExamActive()), false);
await page.locator('[data-act="examStartConfirm"]').click();
await page.waitForTimeout(200);
const examStart = await page.evaluate(() => { const s = electronicExamActive(); return s ? { id: s.id, n: s.questionIds.length, fullScore: s.fullScore, maxScore: s.maxScore, title: s.title, ids: s.questionIds } : null; });
assert.ok(examStart);
assert.equal(examStart.n, 4);
assert.equal(examStart.fullScore, 100);
assert.equal(examStart.title, "电子技术测试卷");
assert.deepEqual(examStart.ids, ["eq-ec2-2", "eq-ec4-1", "eq-ec2-3", "eq-ec5-3"]);
let runnerText = await page.locator("#main").textContent();
assert.match(runnerText, /第 1 \/ 4 题/);
assert.match(runnerText, /倒计时/);
assert.match(runnerText, /已答 0/);
assert.match(runnerText, /未答 4/);
assert.match(runnerText, /待检查 0/);
assert.doesNotMatch(runnerText, /PN 结空间电荷区/);
assert.doesNotMatch(runnerText, /正确答案/);

await page.evaluate(async () => { const q = questionById("eq-ec2-2"); q.stem = "修改后的考试题干"; q.updatedAt = Date.now(); DB.put("questions", q); await DB.flush(); });
runnerText = await page.locator("#main").textContent();
assert.match(runnerText, /N 型半导体中多数载流子是/);
assert.doesNotMatch(runnerText, /修改后的考试题干/);

await page.locator('[data-act="examOption"][data-v="A"]').click();
await page.locator('[data-act="examNext"]').click();
await page.waitForTimeout(100);
await page.locator('[data-act="examOption"][data-v="B"]').click();
await page.locator('[data-act="examReview"]').click();
await page.waitForTimeout(100);
assert.match(await page.locator("#main").textContent(), /待检查 1/);
await page.reload();
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 500, null, { timeout: 15000 });
await page.waitForTimeout(450);
await page.evaluate(() => { ui.view = "qbank"; ui.qbankTab = "eexam"; render(); });
await page.waitForTimeout(200);
const resumed = await page.evaluate(() => { const s = electronicExamActive(); return s ? { index: s.index, q1: s.answers["eq-ec2-2"], q2: s.answers["eq-ec4-1"], review: !!s.review["eq-ec4-1"], ids: s.questionIds } : null; });
assert.ok(resumed);
assert.equal(resumed.index, 1);
assert.equal(resumed.q1, "A");
assert.equal(resumed.q2, "B");
assert.equal(resumed.review, true);
assert.deepEqual(resumed.ids, examStart.ids);
await page.evaluate((id) => { const s = DB.get("quiz", id); s.startedAt = Date.now() - 30000; s.updatedAt = Date.now(); DB.put("quiz", s); render(); }, examStart.id);
const timerText = await page.locator("#examTimer").textContent();
assert.notEqual(timerText, "00:01:00");
assert.match(timerText, /00:59:[23]\d/);
await page.locator('[data-act="examJump"][data-i="2"]').click();
await page.waitForTimeout(100);
assert.match(await page.locator("#main").textContent(), /5 V 电源串联硅二极管/);
await page.locator("#examText").fill("4.3 mA");
await page.locator('[data-act="examNext"]').click();
await page.waitForTimeout(100);
await page.locator("#examText").fill("与门全1才1，或门有1就1，非门取反");
await page.locator('[data-act="examSubmit"]').click();
await page.waitForTimeout(100);
assert.equal(await page.evaluate((id) => DB.get("quiz", id).submitted, examStart.id), false);
assert.match(await page.locator("#main").textContent(), /再次点击交卷/);
await page.locator('[data-act="examSubmit"]').click();
await page.waitForTimeout(200);
let reportText = await page.locator("#main").textContent();
assert.match(reportText, /模拟考试成绩报告/);
assert.match(reportText, /总分 50 \/ 100/);
assert.match(reportText, /得分率 50%/);
assert.match(reportText, /答题 4 \/ 4/);
assert.match(reportText, /正确 2/);
assert.match(reportText, /错误 1/);
assert.match(reportText, /未答 0/);
assert.match(reportText, /待自评 1/);
const examAfter = await page.evaluate((id) => { const s = DB.get("quiz", id); return { submitted: s.submitted, score: s.score, wrongIds: s.wrongIds, maxScore: s.maxScore, review: s.review }; }, examStart.id);
assert.equal(examAfter.submitted, true);
assert.equal(examAfter.score, 50);
assert.deepEqual(examAfter.wrongIds, ["eq-ec4-1"]);
assert.equal(await page.evaluate((id) => { const s = DB.get("quiz", id); const t = s.submittedAt; submitElectronicExam(s); return s.submittedAt === t; }, examStart.id), true);
assert.equal(await page.evaluate(() => DB.get("qWrong", "eq-ec4-1").wrongCount), 1);

await page.locator('[data-act="epDetailStart"]').click();
await page.waitForTimeout(100);
await page.locator('[data-act="epDetailNext"]').click();
await page.locator('[data-act="epDetailNext"]').click();
await page.locator('[data-act="epDetailNext"]').click();
await page.waitForTimeout(100);
assert.match(await page.locator("#main").textContent(), /简述与门、或门、非门/);
assert.match(await page.locator("#main").textContent(), /待自评/);
await page.locator('[data-act="epSelfEval"][data-v="1"]').click();
await page.waitForTimeout(100);
assert.equal(await page.evaluate((id) => DB.get("quiz", id).results["eq-ec5-3"].selfEval, examStart.id), true);
assert.equal(await page.evaluate((id) => DB.get("quiz", id).score, examStart.id), 75);
await page.locator('[data-act="epDetailBack"]').click();
await page.waitForTimeout(100);
reportText = await page.locator("#main").textContent();
assert.match(reportText, /总分 75 \/ 100/);
assert.match(reportText, /得分率 75%/);
assert.match(reportText, /正确 3/);
assert.match(reportText, /错误 1/);

const zeroDuration = await page.evaluate(() => { const f = examForm(); const old = f.minutes; f.minutes = 0; const r = startElectronicExam(f); f.minutes = old; return r; });
assert.equal(zeroDuration, null);

await page.evaluate(() => { ui.examResultId = ""; ui.qbankTab = "eexam"; render(); });
await page.waitForTimeout(100);
await page.evaluate(() => { ui.eexamForm = examFormDefaults(); ui.eexamForm.counts = { single: 1, multi: 0, judge: 0, fill: 0, calc: 0, short: 0 }; ui.eexamForm.minutes = 1; ui.eexamForm.fullScore = 100; ui.eexamForm.random = false; });
await page.locator('[data-act="examStart"]').click();
await page.waitForTimeout(100);
await page.locator('[data-act="examStartConfirm"]').click();
await page.waitForTimeout(150);
const autoExam = await page.evaluate(() => electronicExamActive().id);
await page.evaluate((id) => { const s = DB.get("quiz", id); s.startedAt = Date.now() - 61000; s.updatedAt = Date.now(); DB.put("quiz", s); tick(); }, autoExam);
await page.waitForTimeout(150);
const autoResult = await page.evaluate((id) => { const s = DB.get("quiz", id); return { submitted: s.submitted, autoSubmitted: s.autoSubmitted, unanswered: s.unanswered, score: s.score }; }, autoExam);
assert.deepEqual(autoResult, { submitted: true, autoSubmitted: true, unanswered: 1, score: 0 });
assert.match(await page.locator("#main").textContent(), /自动交卷/);
assert.match(await page.locator("#main").textContent(), /未答题目/);

await page.evaluate(() => { ui.examResultId = ""; ui.qbankTab = "eexam"; render(); });
await page.waitForTimeout(100);
assert.match(await page.locator("#main").textContent(), /历史考试与成绩趋势/);
assert.match(await page.locator("#main").textContent(), /平均得分率/);
assert.match(await page.locator("#main").textContent(), /最高得分率/);
assert.match(await page.locator("#main").textContent(), /最低得分率/);
assert.match(await page.locator("#main").textContent(), /反复失分知识点/);
assert.match(await page.locator("#main").textContent(), /75 \/ 100/);
const historyCount = await page.evaluate(() => electronicExamHistory().length);
assert.equal(historyCount, 2);
await page.evaluate(() => { ui.examFrom = "2999-01-01"; render(); });
await page.waitForTimeout(100);
assert.match(await page.locator("#main").textContent(), /共 0 次/);
await page.evaluate(() => { ui.examFrom = ""; render(); });

const [download] = await Promise.all([
  page.waitForEvent("download"),
  page.evaluate(async () => { await doExport(); }),
]);
const exported = JSON.parse(await readFile(await download.path(), "utf8"));
assert.ok(exported.docs.quiz.some(s => s.id === examStart.id && s.electronicExam && s.submitted));
await page.evaluate(async (id) => { DB.del("quiz", id); await DB.flush(); }, examStart.id);
assert.equal(await page.evaluate((id) => !!DB.get("quiz", id), examStart.id), false);
await page.evaluate(async (json) => { await doImport(json); }, JSON.stringify(exported));
await page.waitForTimeout(250);
const restoredExam = await page.evaluate((id) => DB.get("quiz", id), examStart.id);
assert.ok(restoredExam && restoredExam.electronicExam && restoredExam.submitted && restoredExam.score === 75);

assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2), false);
assert.deepEqual(errors, []);
await browser.close();
server.close();
console.log("phase5 electronic exam tests passed");
