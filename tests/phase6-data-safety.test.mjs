// 数据安全 / 迁移总回归（替代历史 v143-final 收口测试）
// 覆盖：真实演示测试数据导入、过期/非法备份拒绝且原数据不变、旧版无模式备份归入当前模式、
// 真实导出→另一设备导入、迁移幂等、隐藏入口不影响主流程、主要页面渲染与 390px 无横向溢出。
// Requires: npm install --no-save playwright && npx playwright install chromium
import { launchBrowser } from "./browser-helper.mjs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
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

// 演示数据文件：按日期找到 test-data 下最新的 zsb-demo-*.json
const demoName = "zsb-demo-2026-12-30.json";
const demoText = readFileSync(join(root, "test-data", demoName), "utf8");
const demo = JSON.parse(demoText);

const browser = await launchBrowser();
async function openPage() {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, acceptDownloads: true });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(String(e)));
  await page.goto(url);
  await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
  await page.waitForTimeout(350);
  await page.evaluate(() => { const q = document.querySelector(".quote"); if (q) q.click(); });
  await page.waitForTimeout(250);
  await page.evaluate(async () => { saveS({ mode: "zsb", theme: "hstc", examDate: "2028-03-25", startDate: addDays(today(), -31), dailyGoalMin: 480 }); applyMode("zsb"); await DB.flush(); });
  return { context, page, errors };
}
async function importText(page, text) {
  return await page.evaluate(async (json) => { await doImport(json); await DB.flush(); return document.querySelector("#toast")?.textContent || ""; }, text);
}
async function snapshot(page) {
  return await page.evaluate(() => ({
    sessions: DB.all("sessions").length, todos: DB.all("todos").length, mistakes: DB.all("mistakes").length,
    cards: DB.all("cards").length, exams: DB.all("exams").length, questions: DB.all("questions").length,
    qWrong: DB.all("qWrong").length, quiz: DB.all("quiz").length, progress: DB.all("progress").length,
    electronicLessons: DB.all("electronicLessons").length, studyPlans: DB.all("studyPlans").length,
    studyGoals: DB.all("studyGoals").length, materials: DB.all("materials").length, schools: DB.all("schools").length,
  }));
}

const { context: ctx1, page: page1, errors: errors1 } = await openPage();

// 1) 真实测试数据文件可以导入最新版，且导入后结构、题目、课程、页面均正常
const before = await snapshot(page1);
assert.equal(before.sessions, 0);
assert.equal(before.questions, 0);
const toast1 = await importText(page1, demoText);
assert.match(toast1, /已导入/);
const after = await snapshot(page1);
assert.deepEqual(after, {
  sessions: 10, todos: 7, mistakes: 4, cards: 5, exams: 4, questions: 26, qWrong: 6, quiz: 1, progress: 6,
  electronicLessons: 78, studyPlans: 1, studyGoals: 1, materials: 1, schools: 1,
});
const demoState = await page1.evaluate(() => {
  const tree = knowledgeTree("cs"), kps = tree.chapters.flatMap(c => c.kps), qs = DB.all("questions");
  const quiz = DB.all("quiz")[0];
  return {
    chapters: tree.chapters.map(c => [c.name, c.kps.length]),
    kpCount: kps.length,
    treeMatchesKb: JSON.stringify(tree.chapters.map(c => [c.name, c.kps.map(k => k.name)])) === JSON.stringify(KB_ZSB.cs.map(c => [c.name, c.kps.map(k => k.name)])),
    moduleCount: qs.filter(q => q.module).length,
    moduleValid: qs.filter(q => q.module).every(q => isElectronicQuestionValid(q)),
    customCount: qs.filter(q => !q.module).length,
    quizSubmitted: !!(quiz && quiz.electronicExam && quiz.submitted && quiz.score > 0),
    quizHasWrong: !!(quiz && quiz.wrongIds && quiz.wrongIds.length >= 1),
    quizChapters: [...new Set(Object.values(quiz.snapshots || {}).map(q => q.chapter))],
    lessonsValid: kps.every(k => { const l = electronicLesson(k.id); return l && l.id === k.id && isElectronicLessonValid(l, k.id); }),
    goals: goalItems(),
    noteCount: noteItems().length,
    quizCountAll: DB.all("quiz").length,
    rawQuizKeys: DB._isolation.rawStored("quiz").map(q => q.id),
  };
});
assert.deepEqual(demoState.chapters.map(c => c[1]), [3, 3, 5, 6, 7, 4, 4, 7, 5, 5, 3, 4, 5, 6, 4, 3, 4]);
assert.equal(demoState.kpCount, 78);
assert.equal(demoState.treeMatchesKb, true);
assert.equal(demoState.moduleCount, 21);
assert.equal(demoState.moduleValid, true);
assert.equal(demoState.customCount, 5);
assert.equal(demoState.quizSubmitted, true);
assert.equal(demoState.quizHasWrong, true);
assert.ok(demoState.quizChapters.every(c => typeof c === "string" && c.length > 0 && c !== "电路基础" && c !== "半导体基础"));
assert.equal(demoState.lessonsValid, true);
assert.equal(demoState.quizCountAll, 1);

// 页面可渲染并读到演示数据
await page1.evaluate(() => { ui.view = "home"; render(); });
await page1.waitForTimeout(120);
const homeText = await page1.locator("#main").textContent();
assert.match(homeText, /高数极限专题 20 题|电子技术二极管复习|背单词 50 个/);
await page1.evaluate(() => { ui.view = "electronic"; render(); });
await page1.waitForTimeout(120);
assert.equal(await page1.locator(".ec-chapter").count(), 17);
assert.match(await page1.locator("#main").textContent(), /78/);

// 2) 过期数据（旧 9 章 74 点题目）必须被拒绝，原数据不变
const stale = JSON.parse(demoText);
const staleQ = stale.docs.questions.find(q => q.id === "eq-ec8-3");
staleQ.kpId = "cs-ch-9-kp-10"; staleQ.chapter = "时序逻辑电路"; staleQ.kp = "同步与十进制计数器";
const beforeBad = await snapshot(page1);
const toastStale = await importText(page1, JSON.stringify(stale));
assert.match(toastStale, /未通过检查/);
assert.match(toastStale, /questions 记录内容不合法/);
assert.deepEqual(await snapshot(page1), beforeBad);

// 3) 结构错误、危险 ID、非法图片同样被拒绝且不改原数据
for (const bad of [
  { app: "other-app", version: 1, docs: {} },
  { app: "kaoyan-desk", version: 1, docs: { todos: [{ id: "../evil", title: "坏记录", subj: "math", date: "2026-12-26", done: false }] } },
  { app: "kaoyan-desk", version: 1, docs: {}, photos: [{ id: "p1", data: "data:image/png;base64,AAAA" }] },
  { app: "kaoyan-desk", version: 1, docs: { questions: [{ id: "bad-q", subj: "math", type: "single", chapter: "x", kp: "x", stem: "x", options: [], answer: "A", createdAt: 1, updatedAt: 1, module: "ec1", kpId: "cs-ch-9-kp-10" }] } },
]) {
  const t = await importText(page1, JSON.stringify(bad));
  assert.match(t, /未通过检查/);
  assert.deepEqual(await snapshot(page1), beforeBad);
}
// 非法 JSON 文本
const tBadJson = await importText(page1, "{not json");
assert.match(tBadJson, /格式不对/);
assert.deepEqual(await snapshot(page1), beforeBad);

// 4) 旧版无模式标记的备份归入当前模式（专升本），切换模式后互不可见
const legacy = {
  app: "kaoyan-desk", version: 1,
  docs: {
    todos: [{ id: "legacy-t1", title: "旧版无模式待办", subj: "math", date: "2026-12-26", done: false }],
    meta: [{ id: "goals", items: [{ id: "legacy-goal", title: "旧版目标", done: false }] }, { id: "notes", items: [{ id: "legacy-note", title: "旧版笔记", body: "x" }] }],
  },
};
const tLegacy = await importText(page1, JSON.stringify(legacy));
assert.match(tLegacy, /已导入/);
const legacyState = await page1.evaluate(() => {
  const legacyTodo = DB.get("todos", "legacy-t1");
  const rawTodo = DB.rawAll("todos").find(t => t.id === "legacy-t1");
  const rawGoals = DB._isolation.rawStored("meta").find(m => m.id === "goals");
  return { todo: legacyTodo && legacyTodo.title, mode: legacyTodo && legacyTodo._mode, rawKey: rawTodo && rawTodo._mode, goals: goalItems().map(g => g.id), notes: noteItems().map(n => n.id), goalsByMode: rawGoals && Object.keys(rawGoals.byMode || {}) };
});
assert.equal(legacyState.todo, "旧版无模式待办");
assert.equal(legacyState.mode, undefined); // 对外返回逻辑记录，不暴露 _mode
assert.equal(legacyState.rawKey, "zsb");
assert.deepEqual(legacyState.goals, ["legacy-goal"]);
assert.deepEqual(legacyState.notes, ["legacy-note"]);
assert.ok(legacyState.goalsByMode.includes("zsb"));
await page1.evaluate(async () => { saveS({ mode: "kaoyan" }); applyMode("kaoyan"); await DB.flush(); });
const otherMode = await page1.evaluate(() => ({ todo: !!DB.get("todos", "legacy-t1"), goals: goalItems().map(g => g.id), demoSession: DB.all("sessions").length }));
assert.equal(otherMode.todo, false);
assert.equal(otherMode.goals.includes("legacy-goal"), false);
assert.equal(otherMode.demoSession, 0);
await page1.evaluate(async () => { saveS({ mode: "zsb" }); applyMode("zsb"); await DB.flush(); });

// 5) 迁移幂等：重复执行不重复记录、不丢数据
const mig = await page1.evaluate(() => {
  const snap = () => ({ todos: DB.rawAll("todos").length, trees: DB.rawAll("knowledgeTrees").length, questions: DB.rawAll("questions").length, progress: DB.rawAll("progress").length });
  const before = snap();
  const ran = migrateModeIsolation();
  const marker = DB._isolation.getStored("meta", "modeIsolation");
  return { ran, before, after: snap(), marker };
});
assert.equal(mig.ran, false);
assert.deepEqual(mig.after, mig.before);
assert.equal(mig.marker.version, 1);
assert.ok(["kaoyan", "zsb"].includes(mig.marker.legacyMode));

// 6) 真实导出 → 新设备导入（备份本轮全部记录，包括两模式与旧版导入数据）
const [download] = await Promise.all([page1.waitForEvent("download"), page1.evaluate(() => doExport())]);
const exportedText = readFileSync(await download.path(), "utf8");
const exported = JSON.parse(exportedText);
assert.equal(exported.app, "kaoyan-desk");
assert.ok(exported.docs.todos.some(t => t.id === "demo-t1"));
assert.ok(exported.docs.todos.some(t => t.id === "legacy-t1"));
assert.ok(exported.docs.questions.some(q => q.id === "eq-ec2-3"));
const exportedCount = await page1.evaluate((json) => validateBackup(JSON.parse(json)).records.length, exportedText);
assert.ok(exportedCount >= 75);

const { context: ctx2, page: page2, errors: errors2 } = await openPage();
const snapBefore2 = await snapshot(page2);
const t2 = await importText(page2, exportedText);
assert.match(t2, /已导入/);
const after2 = await page2.evaluate(() => ({
  ...({ sessions: DB.all("sessions").length, todos: DB.all("todos").length, mistakes: DB.all("mistakes").length, cards: DB.all("cards").length, exams: DB.all("exams").length, questions: DB.all("questions").length, qWrong: DB.all("qWrong").length, quiz: DB.all("quiz").length, progress: DB.all("progress").length, electronicLessons: DB.all("electronicLessons").length, studyPlans: DB.all("studyPlans").length, studyGoals: DB.all("studyGoals").length, materials: DB.all("materials").length, schools: DB.all("schools").length }),
  legacyTodo: !!DB.get("todos", "legacy-t1"),
  goals: goalItems().map(g => g.id),
}));
assert.equal(after2.sessions, 10);
assert.ok(after2.todos >= 8);
assert.equal(after2.mistakes, 4);
assert.equal(after2.cards, 5);
assert.equal(after2.exams, 4);
assert.equal(after2.questions, 26);
assert.equal(after2.quiz, 1);
assert.equal(after2.progress, 6);
assert.equal(after2.electronicLessons, 78);
assert.equal(after2.legacyTodo, true);
assert.ok(after2.goals.includes("legacy-goal"));
assert.ok(snapBefore2.todos < after2.todos);

// 7) 主要页面渲染正常（隐藏的 knowledge 页旧链接回首页，不再作为入口）
const views = ["home", "today", "focus", "plan", "qbank", "mistakes", "progress", "report", "stats", "exams", "materials", "school", "summary", "electronic", "setup", "notices", "more"];
for (const v of views) {
  await page2.evaluate((view) => { ui.view = view; render(); }, v);
  await page2.waitForTimeout(40);
  const state = await page2.evaluate(() => ({ len: document.querySelector("#main").innerHTML.length, overflow: document.documentElement.scrollWidth > window.innerWidth + 2 }));
  assert.ok(state.len > 200, v + " 页面应正常渲染");
  assert.equal(state.overflow, false, v + " 页面在 390px 下不应横向溢出");
}
const hidden = await page2.evaluate(() => { go("knowledge"); return { view: ui.view, text: document.querySelector("#main").textContent }; });
assert.equal(hidden.view, "home");

// 8) 清除全部数据后保留模式隔离标记与设置（不会把旧数据误归模式）
await page2.evaluate(() => { ui.view = "setup"; ui.confirm = "clear"; render(); });
await page2.waitForTimeout(100);
await page2.locator('[data-act="doClear"]').click();
await page2.waitForTimeout(400);
const cleared = await page2.evaluate(async () => {
  await DB.flush();
  return { todos: DB.all("todos").length, sessions: DB.all("sessions").length, questions: DB.all("questions").length, marker: !!DB._isolation.getStored("meta", "modeIsolation"), settings: !!DB.get("meta", "settings") };
});
assert.equal(cleared.todos, 0);
assert.equal(cleared.sessions, 0);
assert.equal(cleared.questions, 0);
assert.equal(cleared.marker, true);
assert.equal(cleared.settings, true);

assert.deepEqual(errors1, []);
assert.deepEqual(errors2, []);
await ctx1.close(); await ctx2.close(); await browser.close(); server.close();
console.log("phase6 data safety tests passed");
