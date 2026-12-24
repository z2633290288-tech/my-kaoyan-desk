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
  ui.view = "plan"; ui.planTab = "smart"; render();
});
await page.waitForTimeout(300);
const setup = await page.evaluate(async () => {
  const now = Date.now(), t = today(), mathKp = knowledgeTree("math").chapters[0].kps[0];
  const q = { id: "smart-math-q", subj: "math", type: "single", chapter: "函数、极限与连续", kpId: mathKp.id, kp: mathKp.name, difficulty: "basic", stem: "智能调整测试题", options: ["A", "B"], answer: "A", analysis: "智能调整解析", source: "测试题", favorite: false, createdAt: now, updatedAt: now };
  DB.put("questions", q);
  const old = now - 20 * 86400000;
  DB.put("qWrong", { id: q.id, questionId: q.id, questionSnapshot: JSON.parse(JSON.stringify(q)), questionDeleted: false, subj: "math", chapter: q.chapter, wrongCount: 4, firstWrongAt: old, lastWrongAt: old, note: "", mastered: false, mastery: 0, marked: false, important: false, correctStreak: 0, correctCount: 0, canMaster: false, history: [{ at: old, correct: false, answer: "", mode: "test" }], createdAt: old, updatedAt: old });
  for (let i = 0; i < 4; i++) DB.put("quiz", { id: "smart-wrong-" + i, submitted: true, submittedAt: now, updatedAt: now, results: { [q.id]: { answer: "B", correct: false, questionSnapshot: JSON.parse(JSON.stringify(q)) } } });
  DB.put("progress", { id: mathKp.id, status: 0, nextReview: addDays(t, -10), updatedAt: old, createdAt: old });
  const sess = (id, subj, date, minutes) => DB.put("sessions", { id, subj, date, minutes, createdAt: now, updatedAt: now });
  sess("s-today-math", "math", t, 60); sess("s-today-eng", "eng", t, 20); sess("s-today-cs", "cs", t, 30);
  sess("s-old-math", "math", addDays(t, -10), 100); sess("s-old-pol", "pol", addDays(t, -20), 50); sess("s-old-cs", "cs", addDays(t, -15), 100);
  const todo = (id, subj, date, minutes, done, auto, autoKind, title) => DB.put("todos", { id, title: title || id, subj, date, done: !!done, pomos: 0, estimateMin: minutes, priority: 1, auto: !!auto, autoKind: autoKind || "", createdAt: now, updatedAt: now });
  todo("manual-today", "math", t, 60, false, false, "", "手动任务");
  todo("auto-plan-today", "cs", t, 80, false, true, "plan", "自动计划任务");
  todo("past-done", "eng", addDays(t, -1), 30, true, false, "", "已完成任务");
  todo("overdue-manual", "cs", addDays(t, -2), 20, false, false, "", "逾期手动任务");
  DB.put("studyGoals", { id: "goalCfg", dailyMinutes: 300, weeklyMinutes: 1200, subjectMinutes: { math: 60, eng: 45, pol: 30, cs: 45 }, subjectPriority: { math: 3, eng: 2, pol: 3, cs: 3 }, dailyQuestions: 20, dailyCards: 10, updatedAt: now });
  await DB.flush();
  return { mathKp: { id: mathKp.id, name: mathKp.name } };
});
await page.waitForTimeout(100);

const analysis = await page.evaluate(() => { const s7 = smartStudyStats(7), s30 = smartStudyStats(30), info = smartSuggestions(); return { s7, s30, suggestions: info.suggestions, subjectScores: info.subjectScores, load: info.load, weakTop: info.weakTop }; });
assert.deepEqual(analysis.s7.bySubj, { math: 60, eng: 20, pol: 0, cs: 30 });
assert.deepEqual(analysis.s30.bySubj, { math: 160, eng: 20, pol: 50, cs: 130 });
assert.deepEqual(analysis.s7.longAbsent, ["pol"]);
assert.equal(analysis.s7.tasksDone, 1);
assert.equal(analysis.s7.tasksTotal, 4);
assert.equal(analysis.s7.completionRate, 25);
assert.equal(analysis.load.total, 140);
assert.equal(analysis.load.autoMin, 80);
assert.equal(analysis.load.manualMin, 60);
assert.equal(analysis.suggestions.some(x => x.type === "absent" && x.subj === "pol"), true);
assert.equal(analysis.suggestions.some(x => x.type === "overdue"), true);
assert.equal(analysis.suggestions.some(x => x.type === "weak"), true);
assert.equal(analysis.suggestions.every(x => x.reason), true);
assert.equal(analysis.weakTop[0].kpId, setup.mathKp.id);

const proposal = await page.evaluate(() => smartPlanProposal());
assert.equal(proposal.actions.length, 4);
assert.equal(proposal.actions.filter(a => a.type === "add").length, 4);
assert.equal(proposal.actions.some(a => a.title.startsWith("补学：")), true);
assert.equal(proposal.actions.some(a => a.title.startsWith("薄弱专项：")), true);
assert.equal(proposal.actions.some(a => a.title.startsWith("错题复习：")), true);
assert.equal(proposal.actions.some(a => a.title.startsWith("补做未完成：")), true);

let text = await page.locator("#main").textContent();
assert.match(text, /学习计划智能调整/);
assert.match(text, /学习情况分析/);
assert.match(text, /今日学习建议/);
assert.match(text, /优先复习科目/);
assert.match(text, /优先处理薄弱知识点/);
assert.match(text, /调整预览/);
assert.match(text, /一键应用智能调整/);
assert.match(text, /计划调整历史/);
assert.match(text, /手动设置每日科目时间与优先级/);

const manualBefore = await page.evaluate(() => ({ id: "manual-today", estimateMin: DB.get("todos", "manual-today").estimateMin, exists: !!DB.get("todos", "manual-today") }));
const applied = await page.evaluate(() => smartPlanApply());
assert.ok(applied);
const afterApply = await page.evaluate(() => ({
  smart: DB.all("todos").filter(x => x.autoKind === "smart-adjust"),
  manual: DB.get("todos", "manual-today"),
  plan: DB.get("todos", "auto-plan-today"),
  history: DB.all("planAdjustments").length,
}));
assert.equal(afterApply.smart.length, 4);
assert.equal(afterApply.manual.estimateMin, manualBefore.estimateMin);
assert.equal(afterApply.plan.estimateMin, 80);
assert.equal(afterApply.history, 1);
assert.equal(await page.evaluate(() => smartPlanApply()), null);
assert.equal(await page.evaluate(() => DB.all("todos").filter(x => x.autoKind === "smart-adjust").length), 4);

const undone = await page.evaluate(() => smartPlanUndoLast());
assert.ok(undone);
assert.equal(await page.evaluate(() => DB.all("todos").filter(x => x.autoKind === "smart-adjust").length), 0);
assert.equal(await page.evaluate(() => DB.get("todos", "manual-today").estimateMin), 60);
assert.equal(await page.evaluate(() => DB.all("planAdjustments").filter(x => x.undone).length), 1);

await page.evaluate(() => { const g = studyGoalCfg(); g.dailyMinutes = 100; g.updatedAt = Date.now(); DB.put("studyGoals", g); });
const reduceProposal = await page.evaluate(() => smartPlanProposal());
assert.equal(reduceProposal.actions.some(a => a.type === "reduce"), true);
assert.equal(reduceProposal.actions.some(a => a.type === "add"), false);
assert.equal(await page.evaluate(() => smartSuggestions().suggestions.some(x => x.type === "overload")), true);
await page.evaluate(() => smartPlanApply());
assert.equal(await page.evaluate(() => DB.get("todos", "auto-plan-today").estimateMin), 60);
assert.equal(await page.evaluate(() => DB.get("todos", "manual-today").estimateMin), 60);
await page.evaluate(() => smartPlanUndoLast());
assert.equal(await page.evaluate(() => DB.get("todos", "auto-plan-today").estimateMin), 80);
await page.evaluate(() => smartPlanApply());
assert.equal(await page.evaluate(() => DB.get("todos", "auto-plan-today").estimateMin), 60);
await page.evaluate(() => { const t = DB.get("todos", "auto-plan-today"); t.estimateMin = 75; t.updatedAt = Date.now(); DB.put("todos", t); });
await page.evaluate(() => smartPlanUndoLast());
assert.equal(await page.evaluate(() => DB.get("todos", "auto-plan-today").estimateMin), 75);

await page.evaluate(() => { ui.view = "plan"; ui.planTab = "smart"; render(); });
await page.waitForTimeout(100);
await page.locator("#smartMin_math").fill("70");
await page.locator("#smartPriority_math").selectOption("2");
await page.locator('[data-act="smartSaveSettings"]').click();
await page.waitForTimeout(100);
assert.equal(await page.evaluate(() => studyGoalCfg().subjectMinutes.math), 70);
assert.equal(await page.evaluate(() => studyGoalCfg().subjectPriority.math), 2);
assert.equal(await page.evaluate(() => DB.all("sessions").length), 6);
assert.equal(await page.evaluate(() => DB.all("todos").some(x => x.autoKind === "smart-adjust")), false);
assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2), false);
assert.deepEqual(errors, []);
await browser.close();
server.close();
console.log("phase5 V1.5.3 smart plan tests passed");
