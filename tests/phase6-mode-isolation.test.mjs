// 考研 11408 与 广东专升本 数据隔离验收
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
const browser = await launchBrowser();

async function openApp() {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(String(e)));
  await page.goto(url);
  await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
  await page.waitForTimeout(350);
  await page.evaluate(() => { const q = document.querySelector(".quote"); if (q) q.click(); });
  await page.waitForTimeout(450);
  return { context, page, errors };
}
async function switchMode(page, m) {
  await page.evaluate((m) => { ui.view = "setup"; render(); const sel = document.querySelector("#setMode"); if (sel) sel.value = m; document.querySelector('[data-act="saveSettings"]').click(); }, m);
  await page.waitForTimeout(200);
  await page.evaluate(async () => { await DB.flush(); });
}

// ============================================================
// 1. 两个模式互相独立，并要求同 ID 记录不互相覆盖
// ============================================================
const { context, page, errors } = await openApp();
const k = await page.evaluate(async () => {
  const t = today();
  DB.put("todos", { id: "iso-k-todo", title: "考研任务", subj: "math", date: t, done: false, pomos: 0, createdAt: 1, updatedAt: 1 });
  DB.put("sessions", { id: "iso-k-s", subj: "math", date: t, minutes: 30, from: "09:00", note: "", createdAt: 1, updatedAt: 1 });
  DB.put("mistakes", { id: "iso-k-m", subj: "math", kpId: "math-ch-1-kp-1", title: "考研错题", imp: 0, redo: 2, mastered: false, createdAt: 1, updatedAt: 1 });
  DB.put("cards", { id: "iso-k-c", subj: "math", kind: "concept", chapter: "", kp: "", front: "考研卡片", back: "A", createdAt: 1, updatedAt: 1 });
  DB.put("questions", { id: "iso-k-q", subj: "math", type: "single", chapter: "", kp: "", difficulty: "basic", stem: "考研题", options: ["A", "B"], answer: "A", analysis: "", source: "自编题", favorite: false, createdAt: 1, updatedAt: 1 });
  DB.put("progress", { id: "math-ch-1-kp-1", status: 2, note: "考研进度", updatedAt: 1 });
  DB.put("studyGoals", { id: "goalCfg", dailyMinutes: 60, weeklyMinutes: 300, subjectMinutes: { math: 30, eng: 10, pol: 10, cs: 10 }, subjectPriority: { math: 3, eng: 2, pol: 1, cs: 3 }, dailyQuestions: 1, dailyCards: 1, updatedAt: 1 });
  DB.put("studyPlans", { id: "iso-k-plan", date: t, subj: "math", chapter: "", kp: "", minutes: 40, repeat: "none", createdAt: 1, updatedAt: 1 });
  DB.put("weakSnapshots", { id: t, date: t, items: [{ kpId: "math-ch-1-kp-1", subj: "math", index: 80 }], createdAt: 1, updatedAt: 1 });
  DB.put("materials", { id: "b0", subj: "math", phase: "基础", name: "考研资料", status: 2, createdAt: 1, updatedAt: 1 });
  DB.put("schools", { id: "iso-k-school", year: 2026, name: "考研院校", line: 360, createdAt: 1, updatedAt: 1 });
  DB.put("customKp", { id: "math:同名自定义", subj: "math", part: "自定义", chapter: "补充", name: "考研自定义", createdAt: 1, updatedAt: 1 });
  DB.put("cardReviewLogs", { id: "iso-k-log", cardId: "iso-k-c", front: "考研卡片", subj: "math", chapter: "", d: t, rating: 2, stage: 2, next: t, createdAt: 1, updatedAt: 1 });
  saveGoalItems([{ id: "goal-k", title: "考研阶段目标", date: "", done: false, note: "" }]);
  saveNoteItems([{ id: "note-k", title: "考研笔记", body: "考研内容", subj: "math", kpId: "", mistakeId: "", todoId: "", createdAt: 1, updatedAt: 1 }]);
  const tree = JSON.parse(JSON.stringify(knowledgeTree("math")));
  tree.chapters.push({ id: "kaoyan-only-ch", name: "仅考研章节", kps: [{ id: "kaoyan-only-kp", name: "仅考研知识点", difficulty: "easy", importance: "normal", estimatedMin: 10, tags: [], prereq: [], zeroBased: false }] });
  saveKnowledgeTree("math", tree);
  await DB.flush();
  const raw = DB.rawAll("todos").find(o => o.id === "iso-k-todo");
  return {
    mode: modeNow(), goal: goalItems().length, note: noteItems().length, sg: studyGoalCfg().dailyMinutes, prog: prog("math-ch-1-kp-1").status,
    treeHas: knowledgeTree("math").chapters.some(c => c.name === "仅考研章节"), rawMode: raw && raw._mode, rawId: raw && raw.id,
    counts: ["todos", "sessions", "mistakes", "cards", "questions", "progress", "studyPlans", "weakSnapshots", "materials", "schools", "customKp", "cardReviewLogs"].map(c => DB.all(c).length)
  };
});
assert.equal(k.mode, "kaoyan");
assert.equal(k.goal, 1); assert.equal(k.note, 1); assert.equal(k.sg, 60); assert.equal(k.prog, 2); assert.equal(k.treeHas, true);
assert.equal(k.rawMode, "kaoyan"); assert.equal(k.rawId, "iso-k-todo");
assert.deepEqual(k.counts, [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]);

// 切到专升本：看不到任何考研记录，且新模式的默认内容独立
await switchMode(page, "zsb");
const zEmpty = await page.evaluate(async () => ({
  mode: APP_MODE, goal: goalItems().length, note: noteItems().length, sg: studyGoalCfg().dailyMinutes,
  counts: ["todos", "sessions", "mistakes", "cards", "questions", "progress", "studyPlans", "weakSnapshots", "materials", "schools", "customKp", "cardReviewLogs"].map(c => DB.all(c).length),
  treeKaoyan: knowledgeTree("math").chapters.some(c => c.name === "仅考研章节"),
  treeExtra: knowledgeTree("math").chapters.some(c => c.name === "仅专升本章节"),
  treeDefault: knowledgeTree("math").chapters.length,
  versions: knowledgeVersionList().map(v => v.id), active: activeKnowledgeVersion()?.id || "",
  prog: DB.get("progress", "math-ch-1-kp-1"), goalKVisible: goalItems().length
}));
assert.equal(zEmpty.mode, "zsb");
assert.equal(zEmpty.goal, 0); assert.equal(zEmpty.note, 0); assert.equal(zEmpty.sg, 180);
assert.deepEqual(zEmpty.counts, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
assert.equal(zEmpty.treeKaoyan, false); assert.equal(zEmpty.treeExtra, false);
assert.equal(zEmpty.versions.length, 1); assert.equal(zEmpty.active, "ref-2028");
assert.equal(zEmpty.prog, null);
assert.ok(zEmpty.goalKVisible === 0, "专升本模式不应看到考研阶段目标");

// 在专升本模式创建同名/同逻辑 ID 的记录
const zMade = await page.evaluate(async () => {
  const t = today();
  DB.put("todos", { id: "iso-z-todo", title: "专升本任务", subj: "math", date: t, done: false, pomos: 0, createdAt: 1, updatedAt: 1 });
  DB.put("sessions", { id: "iso-z-s", subj: "math", date: t, minutes: 50, from: "10:00", note: "", createdAt: 1, updatedAt: 1 });
  DB.put("mistakes", { id: "iso-z-m", subj: "math", kpId: "math-ch-1-kp-1", title: "专升本错题", imp: 0, redo: 2, mastered: false, createdAt: 1, updatedAt: 1 });
  DB.put("cards", { id: "iso-z-c", subj: "math", kind: "concept", chapter: "", kp: "", front: "专升本卡片", back: "B", createdAt: 1, updatedAt: 1 });
  DB.put("questions", { id: "iso-z-q", subj: "math", type: "single", chapter: "", kp: "", difficulty: "basic", stem: "专升本题", options: ["A", "B"], answer: "B", analysis: "", source: "自编题", favorite: false, createdAt: 1, updatedAt: 1 });
  DB.put("progress", { id: "math-ch-1-kp-1", status: 1, note: "专升本进度", updatedAt: 2 });
  DB.put("studyGoals", { id: "goalCfg", dailyMinutes: 90, weeklyMinutes: 400, subjectMinutes: { math: 40, eng: 20, pol: 15, cs: 15 }, subjectPriority: { math: 3, eng: 2, pol: 1, cs: 3 }, dailyQuestions: 2, dailyCards: 2, updatedAt: 2 });
  DB.put("studyPlans", { id: "iso-z-plan", date: t, subj: "math", chapter: "", kp: "", minutes: 55, repeat: "none", createdAt: 1, updatedAt: 1 });
  DB.put("weakSnapshots", { id: t, date: t, items: [{ kpId: "math-ch-1-kp-1", subj: "math", index: 20 }], createdAt: 2, updatedAt: 2 });
  DB.put("materials", { id: "b0", subj: "math", phase: "基础", name: "专升本资料", status: 1, createdAt: 1, updatedAt: 1 });
  DB.put("schools", { id: "iso-z-school", year: 2026, name: "专升本院校", line: 380, createdAt: 1, updatedAt: 1 });
  DB.put("customKp", { id: "math:同名自定义", subj: "math", part: "自定义", chapter: "补充", name: "专升本自定义", createdAt: 1, updatedAt: 1 });
  DB.put("cardReviewLogs", { id: "iso-z-log", cardId: "iso-z-c", front: "专升本卡片", subj: "math", chapter: "", d: t, rating: 1, stage: 1, next: t, createdAt: 1, updatedAt: 1 });
  saveGoalItems([{ id: "goal-z", title: "专升本阶段目标", date: "", done: false, note: "" }]);
  saveNoteItems([{ id: "note-z", title: "专升本笔记", body: "专升本内容", subj: "math", kpId: "", mistakeId: "", todoId: "", createdAt: 1, updatedAt: 1 }]);
  const tree = JSON.parse(JSON.stringify(knowledgeTree("math")));
  tree.chapters.push({ id: "zsb-only-ch", name: "仅专升本章节", kps: [{ id: "zsb-only-kp", name: "仅专升本知识点", difficulty: "easy", importance: "normal", estimatedMin: 10, tags: [], prereq: [], zeroBased: false }] });
  saveKnowledgeTree("math", tree);
  await DB.flush();
  return {
    prog: prog("math-ch-1-kp-1").status, sg: studyGoalCfg().dailyMinutes, goals: goalItems().length, notes: noteItems().length,
    treeHas: knowledgeTree("math").chapters.some(c => c.name === "仅专升本章节"),
    rawAllProgress: DB.rawAll("progress").filter(p => p.id === "math-ch-1-kp-1").map(p => [p._mode, p.status]),
    rawAllTodos: DB.rawAll("todos").map(p => [p._mode, p.id]),
    rawAllTree: DB.rawAll("knowledgeTrees").filter(t => t.id === "math").map(t => t._mode)
  };
});
assert.equal(zMade.prog, 1); assert.equal(zMade.sg, 90); assert.equal(zMade.goals, 1); assert.equal(zMade.notes, 1); assert.equal(zMade.treeHas, true);
assert.deepEqual(zMade.rawAllProgress.sort(), [["kaoyan", 2], ["zsb", 1]]);
assert.deepEqual(zMade.rawAllTodos.sort(), [["kaoyan", "iso-k-todo"], ["zsb", "iso-z-todo"]]);
assert.deepEqual(zMade.rawAllTree.sort(), ["kaoyan", "zsb"]);

// 界面：专升本今日页只出现专升本任务
const zToday = await page.evaluate(() => { ui.view = "today"; render(); return document.querySelector("#main").textContent; });
assert.match(zToday, /专升本任务/); assert.doesNotMatch(zToday, /考研任务/);

// 切回考研：原考研数据完整且没有被专升本覆盖
await switchMode(page, "kaoyan");
const kBack = await page.evaluate(async () => {
  const t = today();
  const kp = DB.get("progress", "math-ch-1-kp-1"), sg = studyGoalCfg(), mat = DB.get("materials", "b0"), ck = DB.get("customKp", "math:同名自定义"), ws = DB.get("weakSnapshots", t);
  ui.view = "today"; render();
  const text = document.querySelector("#main").textContent;
  return {
    mode: APP_MODE, prog: kp && kp.status, sg: sg.dailyMinutes, mat: mat && mat.name, matStatus: mat && mat.status, ck: ck && ck.name, ws: ws && ws.items[0].index,
    goals: goalItems().map(g => g.title), notes: noteItems().map(n => n.title),
    tree: knowledgeTree("math").chapters.map(c => c.name),
    todoTitles: DB.all("todos").map(todo => todo.title), sessionMin: DB.all("sessions").map(s => s.minutes),
    textHasKaoyan: text.includes("考研任务"), textHasZsb: text.includes("专升本任务"),
    loginVisible: DB.all("questions").map(q => q.stem), cards: DB.all("cards").map(c => c.front), plans: DB.all("studyPlans").map(x => x.id)
  };
});
assert.equal(kBack.mode, "kaoyan");
assert.equal(kBack.prog, 2); assert.equal(kBack.sg, 60); assert.equal(kBack.mat, "考研资料"); assert.equal(kBack.matStatus, 2); assert.equal(kBack.ck, "考研自定义"); assert.equal(kBack.ws, 80);
assert.deepEqual(kBack.goals, ["考研阶段目标"]); assert.deepEqual(kBack.notes, ["考研笔记"]);
assert.equal(kBack.tree.some(n => n === "仅考研章节"), true); assert.equal(kBack.tree.some(n => n === "仅专升本章节"), false);
assert.deepEqual(kBack.todoTitles, ["考研任务"]); assert.deepEqual(kBack.sessionMin, [30]);
assert.equal(kBack.textHasKaoyan, true); assert.equal(kBack.textHasZsb, false);
assert.deepEqual(kBack.loginVisible, ["考研题"]); assert.deepEqual(kBack.cards, ["考研卡片"]); assert.deepEqual(kBack.plans, ["iso-k-plan"]);

// 再切回专升本验证其数据也保留
await switchMode(page, "zsb");
const zBack = await page.evaluate(() => ({
  prog: prog("math-ch-1-kp-1").status, sg: studyGoalCfg().dailyMinutes, mat: DB.get("materials", "b0").name, ck: DB.get("customKp", "math:同名自定义").name,
  goals: goalItems().map(g => g.title), notes: noteItems().map(n => n.title), todos: DB.all("todos").map(t => t.title),
  treeHasZsb: knowledgeTree("math").chapters.some(c => c.name === "仅专升本章节"), treeHasK: knowledgeTree("math").chapters.some(c => c.name === "仅考研章节")
}));
assert.equal(zBack.prog, 1); assert.equal(zBack.sg, 90); assert.equal(zBack.mat, "专升本资料"); assert.equal(zBack.ck, "专升本自定义");
assert.deepEqual(zBack.goals, ["专升本阶段目标"]); assert.deepEqual(zBack.notes, ["专升本笔记"]); assert.deepEqual(zBack.todos, ["专升本任务"]);
assert.equal(zBack.treeHasZsb, true); assert.equal(zBack.treeHasK, false);

// 刷新：保持上次选择的专升本模式，且两套数据仍隔离
await page.reload();
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
await page.waitForTimeout(500);
await page.evaluate(() => { const q = document.querySelector(".quote"); if (q) q.click(); });
await page.waitForTimeout(300);
const zReload = await page.evaluate(() => ({ mode: APP_MODE, todos: DB.all("todos").map(t => t.title), prog: prog("math-ch-1-kp-1").status, notes: noteItems().map(n => n.title), treeHasZsb: knowledgeTree("math").chapters.some(c => c.name === "仅专升本章节"), treeHasK: knowledgeTree("math").chapters.some(c => c.name === "仅考研章节") }));
assert.equal(zReload.mode, "zsb"); assert.ok(zReload.todos.includes("专升本任务") && !zReload.todos.includes("考研任务")); assert.equal(zReload.prog, 1); assert.deepEqual(zReload.notes, ["专升本笔记"]);
assert.equal(zReload.treeHasZsb, true); assert.equal(zReload.treeHasK, false);

// ============================================================
// 2. 备份导出包含两个模式，恢复后仍然隔离
// ============================================================
await switchMode(page, "kaoyan");
const [download] = await Promise.all([page.waitForEvent("download", { timeout: 30000 }), page.evaluate(() => doExport())]);
const backupPath = await download.path();
const backup = JSON.parse(readFileSync(backupPath, "utf8"));
const bt = backup.docs.todos || [];
assert.ok(bt.some(o => o.id === "iso-k-todo" && o._mode === "kaoyan"));
assert.ok(bt.some(o => o.id === "iso-z-todo" && o._mode === "zsb"));
const bp = backup.docs.progress || [];
assert.equal(bp.filter(o => o.id === "math-ch-1-kp-1").length, 2);
assert.equal(backup.docs.meta.some(o => o.id === "modeIsolation"), false);
assert.equal((backup.docs.knowledgeTrees || []).filter(o => o.id === "math" && o._mode === "kaoyan").length, 1);
assert.equal((backup.docs.knowledgeTrees || []).filter(o => o.id === "math" && o._mode === "zsb").length, 1);

// 在新上下文中恢复备份
const { context: ctx2, page: page2, errors: errors2 } = await openApp();
await page2.evaluate(async (txt) => { await doImport(txt); await DB.flush(); }, JSON.stringify(backup));
await page2.reload();
await page2.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
await page2.waitForTimeout(600);
await page2.evaluate(() => { const q = document.querySelector(".quote"); if (q) q.click(); });
await page2.waitForTimeout(300);
const restored = await page2.evaluate(async () => {
  const snap = () => ({ mode: APP_MODE, todos: DB.all("todos").map(t => t.title), prog: prog("math-ch-1-kp-1")?.status, notes: noteItems().map(n => n.title) });
  const first = snap();
  const other = first.mode === "kaoyan" ? "zsb" : "kaoyan";
  saveS({ mode: other }); applyMode(other); await DB.flush();
  const second = snap();
  saveS({ mode: first.mode }); applyMode(first.mode); await DB.flush();
  return { first, second };
});
assert.equal(restored.first.mode, "kaoyan");
assert.ok(restored.first.todos.includes("考研任务") && !restored.first.todos.includes("专升本任务"));
assert.equal(restored.first.prog, 2);
assert.deepEqual(restored.first.notes, ["考研笔记"]);
assert.equal(restored.second.mode, "zsb");
assert.ok(restored.second.todos.includes("专升本任务") && !restored.second.todos.includes("考研任务"));
assert.equal(restored.second.prog, 1);
assert.deepEqual(restored.second.notes, ["专升本笔记"]);
assert.deepEqual(errors2, []);
await ctx2.close();

// ============================================================
// 3. 旧版本（无 _mode）数据升级：归入升级时模式；专升本专属题自动归专升本
// ============================================================
const { context: ctx3, page: page3, errors: errors3 } = await openApp();
await page3.evaluate(async () => {
  const db = await new Promise((res, rej) => { const r = indexedDB.open("kaoyan-desk-community", 1); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const put = (key, col, data) => new Promise((res, rej) => { const t = db.transaction("docs", "readwrite"); t.objectStore("docs").put({ key, col, data }); t.oncomplete = res; t.onerror = () => rej(t.error); });
  await put("todos/legacy-todo", "todos", { id: "legacy-todo", title: "旧版考研任务", subj: "math", date: today(), done: false, pomos: 0, createdAt: 1, updatedAt: 1 });
  await put("progress/legacy-kp", "progress", { id: "legacy-kp", status: 2, createdAt: 1, updatedAt: 1 });
  await put("quiz/legacy-zquiz", "quiz", { id: "legacy-zquiz", electronic: true, submitted: false, abandoned: false, createdAt: 1, updatedAt: 1 });
  await put("meta/settings", "meta", { id: "settings", mode: "kaoyan", examDate: "2027-12-25", startDate: today(), targets: { math: 120, eng: 70, pol: 70, cs: 120 }, dailyGoalMin: 480, favSubj: "math", homeView: "home", fontScale: 1, theme: "shore", createdAt: 1, updatedAt: 99 });
  await put("meta/goals", "meta", { id: "goals", items: [{ id: "legacy-goal", title: "旧版阶段目标", done: false }], createdAt: 1, updatedAt: 1 });
  await new Promise((res, rej) => { const t = db.transaction("docs", "readwrite"); t.objectStore("docs").delete("meta/modeIsolation"); t.oncomplete = res; t.onerror = () => rej(t.error); });
  db.close();
});
await page3.reload();
await page3.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
await page3.waitForTimeout(600);
await page3.evaluate(() => { const q = document.querySelector(".quote"); if (q) q.click(); });
await page3.waitForTimeout(300);
const legacy = await page3.evaluate(async () => {
  await DB.flush();
  const todoRaw = DB.rawAll("todos").find(x => x.id === "legacy-todo");
  const progRaw = DB.rawAll("progress").find(x => x.id === "legacy-kp");
  const quizRaw = DB.rawAll("quiz").find(x => x.id === "legacy-zquiz");
  return { mode: APP_MODE, hasTodo: !!DB.get("todos", "legacy-todo"), hasProg: !!DB.get("progress", "legacy-kp"), hasQuiz: !!DB.get("quiz", "legacy-zquiz"), goals: goalItems().map(g => g.title), rawModes: [todoRaw?._mode, progRaw?._mode, quizRaw?._mode], migrated: !!DB.get("meta", "modeIsolation") };
});
assert.equal(legacy.mode, "kaoyan");
assert.equal(legacy.hasTodo, true); assert.equal(legacy.hasProg, true); assert.equal(legacy.hasQuiz, false);
assert.deepEqual(legacy.goals, ["旧版阶段目标"]);
assert.deepEqual(legacy.rawModes, ["kaoyan", "kaoyan", "zsb"]);
assert.equal(legacy.migrated, true);
await switchMode(page3, "zsb");
const legacyZ = await page3.evaluate(() => ({ todo: !!DB.get("todos", "legacy-todo"), prog: !!DB.get("progress", "legacy-kp"), quiz: !!DB.get("quiz", "legacy-zquiz"), goals: goalItems().length }));
assert.equal(legacyZ.todo, false); assert.equal(legacyZ.prog, false); assert.equal(legacyZ.quiz, true); assert.equal(legacyZ.goals, 0);

// 年度总结文案随模式切换（专升本不显示“考研”）
const sumZ = await page3.evaluate(() => summaryBody(summaryData()));
assert.ok(sumZ.includes("我的专升本这一年") && !sumZ.includes("我的考研这一年"), "专升本年度总结标题应为专升本");
// 「添加到主屏幕」的 manifest 也随模式切换
assert.equal(await page3.evaluate(() => document.getElementById("appManifest")?.getAttribute("href") || ""), "manifest-zsb.json");
await switchMode(page3, "kaoyan");
const sumK = await page3.evaluate(() => summaryBody(summaryData()));
assert.ok(sumK.includes("我的考研这一年") && !sumK.includes("我的专升本这一年"), "考研年度总结标题应为考研");
assert.equal(await page3.evaluate(() => document.getElementById("appManifest")?.getAttribute("href") || ""), "manifest-kaoyan.json");
const mfK = JSON.parse(readFileSync("manifest-kaoyan.json", "utf8"));
const mfZsb = JSON.parse(readFileSync("manifest-zsb.json", "utf8"));
assert.equal(mfK.name, "考研工作台"); assert.equal(mfZsb.name, "专升本工作台");

// 主题只有「上岸」和「韩山师范学院」，旧院校主题值自动归一到上岸
const themeInfo = await page3.evaluate(() => {
  saveS({ theme: "nju" }); const invalid = S().theme;
  saveS({ theme: "hstc" }); const saved = S().theme; const th = theme(); const grid = themeGrid();
  saveS({ theme: "shore" });
  return { keys: Object.keys(THEMES), invalid, saved, cur: tk(), t1: th.t1, motto: th.motto, en: th.en, grid };
});
assert.deepEqual(themeInfo.keys, ["shore", "hstc"]);
assert.equal(themeInfo.invalid, "shore");
assert.equal(themeInfo.saved, "hstc");
assert.equal(themeInfo.cur, "shore");
assert.equal(themeInfo.t1, "#0f6f9c");
assert.equal(themeInfo.motto, "勤教力学 为人师表");
assert.equal(themeInfo.en, "HANSHAN NORMAL UNIVERSITY");
assert.equal((themeInfo.grid.match(/theme-card/g) || []).length, 2);
assert.ok(themeInfo.grid.includes("上岸") && themeInfo.grid.includes("韩山师范学院") && themeInfo.grid.includes("勤教力学 为人师表"));
assert.ok(!themeInfo.grid.includes("南京大学"));

// 知识体系入口已下掉：导航、首页、更多里都不再出现，旧链接回首页
const removed = await page3.evaluate(() => {
  const moreText = (() => { ui.view = "more"; render(); return document.querySelector("#main").textContent; })();
  go("knowledge");
  return { view: ui.view, views: VIEWS.map(v => v[0]), homeText: document.querySelector("#main").textContent, moreText };
});
assert.equal(removed.view, "home");
assert.ok(!removed.views.includes("knowledge"));
assert.ok(!removed.homeText.includes("知识体系"));
assert.ok(!removed.moreText.includes("知识体系"));

assert.deepEqual(errors, []);
assert.deepEqual(errors3, []);
await ctx3.close();
await context.close();
await browser.close();
server.close();
console.log("mode isolation tests passed");
