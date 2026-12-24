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
  ensureElectronicCourseKps(); ensureElectronicLessons(); ensureElectronicQuestions();
  const now = Date.now();
  const mk = (id, subj, type, answer, stem) => DB.put("questions", { id, subj, type, chapter: "测试章节", kp: "测试知识点", difficulty: "basic", stem: stem || id, options: ["A", "B"], answer, analysis: id + " 解析", source: "测试题", favorite: false, createdAt: now, updatedAt: now });
  mk("v154-math-1", "math", "single", "A"); mk("v154-math-2", "math", "single", "A"); mk("v154-math-short", "math", "short", "主观题参考答案", "数学主观题");
  mk("v154-eng-1", "eng", "single", "A"); mk("v154-eng-2", "eng", "single", "A");
  mk("v154-pol-1", "pol", "single", "A"); mk("v154-pol-2", "pol", "single", "A");
  await DB.flush();
  const d = examFormDefaults();
  return { defaultSubject: d.subject, defaultFullScore: d.fullScore, compScores: d.compScores, questions: allQuestions().length, csQuestions: allQuestions().filter(q => q.subj === "cs").length };
});
assert.equal(setup.defaultSubject, "cs");
assert.equal(setup.defaultFullScore, 200);
assert.deepEqual(setup.compScores, { math: 100, eng: 100, pol: 100, cs: 200 });

const selection = await page.evaluate(() => {
  const out = {};
  for (const subject of ["math", "eng", "pol", "cs"]) {
    const f = examFormDefaults(); f.subject = subject; f.counts = { single: 1, multi: 0, judge: 0, fill: 0, calc: 0, short: 0 }; f.random = false;
    out[subject] = selectElectronicExamQuestions(f).map(q => q.subj);
  }
  const f = examFormDefaults(); f.subject = "all"; f.compCounts = { math: 2, eng: 2, pol: 2, cs: 2 }; f.compScores = { math: 100, eng: 100, pol: 100, cs: 200 }; f.random = false;
  const all = selectElectronicExamQuestions(f);
  return { out, allSubjects: all.map(q => q.subj), allCount: all.length };
});
assert.deepEqual(selection.out, { math: ["math"], eng: ["eng"], pol: ["pol"], cs: ["cs"] });
assert.equal(selection.allCount, 8);
assert.deepEqual(selection.allSubjects.reduce((acc, s) => { acc[s] = (acc[s] || 0) + 1; return acc; }, {}), { math: 2, eng: 2, pol: 2, cs: 2 });

// Refresh and reopen restores the active comprehensive exam.
const restoreId = await page.evaluate(async () => {
  const f = examFormDefaults(); f.subject = "all"; f.name = "刷新恢复模考"; f.minutes = 30; f.random = false; f.compCounts = { math: 1, eng: 1, pol: 1, cs: 1 }; f.compScores = { math: 100, eng: 100, pol: 100, cs: 200 };
  const s = startElectronicExam(f); s.answers[s.questionIds[0]] = "A"; s.review[s.questionIds[1]] = true; s.updatedAt = Date.now(); DB.put("quiz", s); await DB.flush(); return { id: s.id, first: s.questionIds[0], second: s.questionIds[1] };
});
await page.reload();
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 500, null, { timeout: 15000 });
await page.waitForFunction((id) => typeof DB !== "undefined" && !!DB.get("quiz", id), restoreId.id, { timeout: 8000 });
await page.waitForTimeout(450);
await page.evaluate(() => { ui.view = "qbank"; ui.qbankTab = "eexam"; render(); });
await page.waitForTimeout(150);
const restored = await page.evaluate((ids) => { const s = electronicExamActive(); return s ? { id: s.id, answer: s.answers[ids.first], review: s.review[ids.second], index: s.index, count: s.questionIds.length } : null; }, restoreId);
assert.ok(restored);
assert.equal(restored.id, restoreId.id);
assert.equal(restored.answer, "A");
assert.equal(restored.review, true);
assert.equal(restored.index, 0);
assert.equal(restored.count, 4);
await page.evaluate(async () => { const s = electronicExamActive(); if (s) { s.abandoned = true; s.updatedAt = Date.now(); DB.put("quiz", s); await DB.flush(); } });

// Time-out auto-submit only once.
const autoSubmit = await page.evaluate(() => {
  const f = examFormDefaults(); f.subject = "math"; f.name = "自动交卷模考"; f.minutes = 1; f.fullScore = 10; f.random = false; f.counts = { single: 1, multi: 0, judge: 0, fill: 0, calc: 0, short: 0 };
  const s = startElectronicExam(f); s.answers[s.questionIds[0]] = "B"; s.startedAt = Date.now() - 61000; s.lastTickAt = Date.now() - 61000; s.updatedAt = Date.now(); DB.put("quiz", s);
  tick(); const first = { submitted: s.submitted, auto: s.autoSubmitted, score: s.score, at: s.submittedAt, wrong: DB.get("qWrong", s.questionIds[0])?.wrongCount || 0 };
  tick(); const second = { submitted: s.submitted, auto: s.autoSubmitted, score: s.score, at: s.submittedAt, wrong: DB.get("qWrong", s.questionIds[0])?.wrongCount || 0 };
  return { id: s.id, first, second };
});
assert.equal(autoSubmit.first.submitted, true);
assert.equal(autoSubmit.first.auto, true);
assert.equal(autoSubmit.first.score, 0);
assert.equal(autoSubmit.first.wrong, 1);
assert.equal(autoSubmit.second.at, autoSubmit.first.at);
assert.equal(autoSubmit.second.score, autoSubmit.first.score);
assert.equal(autoSubmit.second.wrong, autoSubmit.first.wrong);

// Single subject exam and per-subject timing.
const mathExam = await page.evaluate(() => {
  const f = examFormDefaults(); f.subject = "math"; f.name = "高数单科模考"; f.minutes = 30; f.fullScore = 80; f.random = false; f.counts = { single: 1, multi: 0, judge: 0, fill: 0, calc: 0, short: 0 };
  const s = startElectronicExam(f); s.lastTickAt = Date.now() - 2000; examAccumulateTime(s); s.answers[s.questionIds[0]] = "A"; s.subjectTimes.math = 2000; s.updatedAt = Date.now(); DB.put("quiz", s); const st = electronicExamStats(s); submitElectronicExam(s, false); return { id: s.id, fullScore: s.fullScore, maxScore: s.maxScores[s.questionIds[0]], subjectTimes: s.subjectTimes, subject: s.subjects };
});
assert.deepEqual(mathExam.subject, ["math"]);
assert.equal(mathExam.fullScore, 80);
assert.equal(mathExam.maxScore, 80);
assert.ok(mathExam.subjectTimes.math >= 2000);
const mathReport = await page.evaluate((id) => { const s = DB.get("quiz", id), st = electronicExamStats(s); return { score: s.score, subj: st.bySubj, text: electronicExamReportView(s) }; }, mathExam.id);
assert.equal(mathReport.score, 80);
assert.equal(mathReport.subj[0].score, 80);
assert.ok(mathReport.subj[0].time >= 2000);
assert.match(mathReport.text, /各科成绩/);
assert.match(mathReport.text, /高等数学/);
assert.match(mathReport.text, /单科考试：高等数学/);

// Comprehensive four-subject exam.
const compExam = await page.evaluate(() => {
  const f = examFormDefaults(); f.subject = "all"; f.name = "四科综合模考"; f.minutes = 30; f.random = false; f.compCounts = { math: 2, eng: 2, pol: 2, cs: 2 }; f.compScores = { math: 100, eng: 100, pol: 100, cs: 200 };
  const s = startElectronicExam(f), qs = s.questionIds.map(id => s.snapshots[id]);
  for (const q of qs) {
    if (q.subj === "math") s.answers[q.id] = "A";
    else if (q.subj === "eng") s.answers[q.id] = q.id === "v154-eng-1" ? "A" : "B";
    else if (q.subj === "pol") s.answers[q.id] = "B";
    else if (q.id === "eq-ec1-1") s.answers[q.id] = "C"; else s.answers[q.id] = "1 A";
  }
  s.subjectTimes = { math: 60000, eng: 50000, pol: 40000, cs: 70000 }; s.updatedAt = Date.now(); DB.put("quiz", s); submitElectronicExam(s, false);
  return { id: s.id, subjects: s.subjects, fullScore: s.fullScore, maxScores: s.maxScores, score: s.score, qids: s.questionIds };
});
assert.equal(compExam.subjects.length, 4);
assert.equal(compExam.fullScore, 500);
assert.equal(compExam.score, 250);
const compReport = await page.evaluate((id) => { const s = DB.get("quiz", id), st = electronicExamStats(s); return { st, text: electronicExamReportView(s), history: electronicExamHistoryView() }; }, compExam.id);
assert.equal(compReport.st.bySubj.length, 4);
assert.equal(compReport.st.bySubj.find(x => x.key === "math").score, 100);
assert.equal(compReport.st.bySubj.find(x => x.key === "eng").score, 50);
assert.equal(compReport.st.bySubj.find(x => x.key === "pol").score, 0);
assert.equal(compReport.st.bySubj.find(x => x.key === "cs").score, 100);
assert.ok(compReport.st.bySubj.find(x => x.key === "math").time >= 60000);
assert.ok(compReport.st.bySubj.find(x => x.key === "cs").time >= 70000);
assert.match(compReport.text, /各科成绩/);
assert.match(compReport.text, /优势科目：高等数学（100%）/);
assert.match(compReport.text, /薄弱科目：政治理论（0%）/);
assert.match(compReport.text, /用时 00:01:00/);
assert.match(compReport.text, /有数据依据的复习建议/);
assert.match(compReport.history, /成绩趋势/);
assert.match(compReport.history, /成绩对比/);
assert.match(compReport.history, /考试 A/);
assert.match(compReport.history, /<svg/);

const duplicate = await page.evaluate((id) => {
  const s = DB.get("quiz", id), at = s.submittedAt, score = s.score, results = Object.keys(s.results || {}).length;
  const before = DB.all("qWrong").map(w => [w.id, w.wrongCount || 1]).sort();
  submitElectronicExam(s, false);
  const after = DB.all("qWrong").map(w => [w.id, w.wrongCount || 1]).sort();
  return { sameAt: s.submittedAt === at, sameScore: s.score === score, sameResults: Object.keys(s.results || {}).length === results, sameWrong: JSON.stringify(before) === JSON.stringify(after) };
}, compExam.id);
assert.deepEqual(duplicate, { sameAt: true, sameScore: true, sameResults: true, sameWrong: true });

const compareRates = await page.evaluate((ids) => { ui.examCompareA = ids.a; ui.examCompareB = ids.b; return electronicExamHistoryView(); }, { a: mathExam.id, b: compExam.id });
assert.match(compareRates, /平均得分率/);
assert.match(compareRates, /最高得分率/);
assert.match(compareRates, /最低得分率/);
assert.match(compareRates, /得分率差值/);
assert.match(compareRates, /100%/);
assert.match(compareRates, /50%/);

// Manual subjective score is not auto-awarded.
const shortExam = await page.evaluate(() => {
  const f = examFormDefaults(); f.subject = "math"; f.name = "主观题模考"; f.minutes = 10; f.fullScore = 50; f.random = false; f.counts = { single: 0, multi: 0, judge: 0, fill: 0, calc: 0, short: 1 };
  const s = startElectronicExam(f); s.answers[s.questionIds[0]] = "我的主观题答案"; s.updatedAt = Date.now(); DB.put("quiz", s); submitElectronicExam(s, false); return { id: s.id, score: s.score, result: s.results[s.questionIds[0]], qid: s.questionIds[0] };
});
assert.equal(shortExam.score, 0);
assert.equal(shortExam.result.graded, false);
assert.equal(shortExam.result.score, 0);
const shortReport = await page.evaluate((id) => electronicExamReportView(DB.get("quiz", id)), shortExam.id);
assert.match(shortReport, /待自评/);
const shortAfter = await page.evaluate((id) => { ui.epDetailId = id; ui.epDetailIndex = 0; render(); const btn = document.querySelector('[data-act="epSelfEval"][data-v="1"]'); if (btn) btn.click(); const s = DB.get("quiz", id); return { score: s.score, pref: s.results[Object.keys(s.results)[0]].selfEval, st: electronicExamStats(s) }; }, shortExam.id);
assert.equal(shortAfter.score, 50);
assert.equal(shortAfter.pref, true);
assert.equal(shortAfter.st.bySubj[0].score, 50);

// History compare and double-confirm delete.
await page.evaluate(() => { ui.qbankTab = "eexam"; ui.examResultId = ""; ui.epDetailId = ""; render(); });
await page.waitForTimeout(150);
let historyText = await page.locator("#main").textContent();
assert.match(historyText, /成绩趋势/);
assert.match(historyText, /成绩对比/);
assert.match(historyText, /考试 A/);
assert.match(historyText, /考试 B/);
const deleteBefore = await page.evaluate((id) => !!DB.get("quiz", id), mathExam.id);
assert.equal(deleteBefore, true);
await page.locator(`[data-act="examDelete"][data-id="${mathExam.id}"]`).first().click();
await page.waitForTimeout(80);
assert.equal(await page.evaluate((id) => !!DB.get("quiz", id), mathExam.id), true);
assert.match(await page.locator("#main").textContent(), /再次点击确认删除/);
await page.locator(`[data-act="examDelete"][data-id="${mathExam.id}"]`).first().click();
await page.waitForTimeout(80);
assert.equal(await page.evaluate((id) => !!DB.get("quiz", id), mathExam.id), false);

assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2), false);
assert.deepEqual(errors, []);
await browser.close();
server.close();
console.log("phase5 V1.5.4 mock exam tests passed");
