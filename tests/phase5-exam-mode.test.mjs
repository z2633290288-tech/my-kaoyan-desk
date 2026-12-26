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

const before = await page.evaluate(async () => {
  DB.put("questions", { id: "keep-q", subj: "math", type: "single", chapter: "函数、极限与连续", kp: "极限计算", difficulty: "basic", stem: "保留题目", options: ["0", "1"], answer: "B", analysis: "", source: "自编题", reviewStage: 2, nextReview: today(), reviewLog: [], createdAt: 1, updatedAt: 1 });
  DB.put("cards", { id: "keep-c", subj: "eng", kind: "concept", chapter: "词汇", kp: "核心词", front: "保留卡片", back: "答案", reviewStage: 1, nextReview: today(), reviewLog: [], createdAt: 1, updatedAt: 1 });
  DB.put("todos", { id: "keep-t", title: "保留任务", subj: "math", date: today(), done: false, pomos: 0, createdAt: 1, updatedAt: 1 });
  DB.put("sessions", { id: "keep-s", subj: "math", date: today(), minutes: 30, from: "09:00", note: "", createdAt: 1, updatedAt: 1 });
  await DB.flush();
  ui.view = "setup"; render();
  return { questions: DB.all("questions").length, cards: DB.all("cards").length, todos: DB.all("todos").length, sessions: DB.all("sessions").length };
});
assert.deepEqual(before, { questions: 1, cards: 1, todos: 1, sessions: 1 });
assert.match(await page.locator("#main").textContent(), /考试与目标/);

await page.locator("#setMode").selectOption("zsb");
await page.locator('[data-act="saveSettings"]').click();
await page.waitForTimeout(150);
const zsb = await page.evaluate(() => {
  const c = examConfig("zsb");
  return { mode: APP_MODE, savedMode: S().mode, examDate: c.examDate, phaseEnd: phaseDates()[3].to, region: c.region, examType: c.examType, year: c.targetYear, major: c.targetMajor, policy: c.policyStatus, subjects: c.subjects.map(s => [s.name, s.full, s.target]), total: examConfigTotal(c), subjNames: SK.map(k => SUBJ[k].name), counts: [DB.all("questions").length, DB.all("cards").length, DB.all("todos").length, DB.all("sessions").length] };
});
assert.equal(zsb.mode, "zsb");
assert.equal(zsb.savedMode, "zsb");
assert.equal(zsb.region, "广东省");
assert.equal(zsb.examDate, "");
assert.equal(zsb.phaseEnd, "2028-12-31");
assert.equal(zsb.examType, "普通专升本统一考试");
assert.equal(zsb.year, 2028);
assert.equal(zsb.major, "电子信息工程");
assert.match(zsb.policy, /2028/);
assert.equal(zsb.total, 500);
assert.deepEqual(zsb.subjects.map(x => x[0]), ["政治理论", "英语", "高等数学", "电子技术基础"]);
assert.deepEqual(zsb.subjNames, ["高等数学", "英语", "政治理论", "电子技术基础"]);
assert.deepEqual(zsb.counts, [0, 0, 0, 0]); // 数据按考试模式隔离：考研模式创建的题目/卡片/任务/时长不会出现在专升本模式

await page.evaluate(() => { ui.view = "home"; render(); });
const homeText = await page.locator("#main").textContent();
assert.doesNotMatch(homeText, /当前考试模式/);
assert.doesNotMatch(homeText, /修改考试信息/);
assert.match(homeText, /考试日期待官方公布/);
assert.match(homeText, /内部规划参考/);
assert.doesNotMatch(homeText, /距离 2028/);

await page.evaluate(() => { ui.view = "school"; render(); });
const zsbSchool = await page.locator("#main").textContent();
assert.match(zsbSchool, /考试报名/);
assert.match(zsbSchool, /资格审核/);
assert.match(zsbSchool, /准考证打印/);
assert.match(zsbSchool, /志愿填报与录取/);
assert.match(zsbSchool, /待官方公布/);
assert.doesNotMatch(zsbSchool, /预报名|正式报名|网上确认|国家线/);

await page.evaluate(() => { ui.view = "setup"; render(); });
await page.locator("#exYear").fill("2029");
await page.locator("#exMajor").fill("通信工程");
await page.locator("#setExam").fill("2029-04-01");
await page.locator("#exFull_cs").fill("250");
await page.locator("#exTarget_cs").fill("180");
await page.locator("#exName_math").fill("高等数学（工科）");
await page.locator('[data-act="saveSettings"]').click();
await page.waitForTimeout(150);
let edited = await page.evaluate(() => examConfig("zsb"));
assert.equal(edited.targetYear, 2029);
assert.equal(edited.targetMajor, "通信工程");
assert.equal(edited.subjects.find(s => s.id === "cs").full, 250);
assert.equal(edited.subjects.find(s => s.id === "cs").target, 180);
assert.equal(edited.subjects.find(s => s.id === "math").name, "高等数学（工科）");
assert.equal(edited.examDate, "2029-04-01");
assert.equal(await page.evaluate(() => S().examDate), "2029-04-01");
// 阶段节点按考试月 4 月倒推：基础/强化/真题分别在考前 6/3/1 个月月底结束，冲刺到考试日
const zsbPhases = await page.evaluate(() => phaseDates().map(p => [p.from, p.to]));
assert.deepEqual(zsbPhases.map(p => p[1]), ["2028-10-31", "2029-01-31", "2029-03-31", "2029-04-01"]);
assert.deepEqual(zsbPhases.map(p => p[0]).slice(1), ["2028-11-01", "2029-02-01", "2029-04-01"]);
assert.ok(zsbPhases[0][0] <= "2029-04-01");
await page.evaluate(() => { ui.view = "home"; render(); });
const datedHome = await page.locator("#main").textContent();
assert.match(datedHome, /距考试/);
assert.doesNotMatch(datedHome, /距初试/);
assert.doesNotMatch(datedHome, /内部规划参考/);

await page.evaluate(() => { ui.view = "setup"; render(); });
await page.locator('[data-act="examSubjectAdd"]').click();
await page.waitForTimeout(100);
const addedId = await page.evaluate(() => examConfig("zsb").subjects[examConfig("zsb").subjects.length - 1].id);
await page.locator(`#exName_${addedId}`).fill("计算机基础");
await page.locator(`#exFull_${addedId}`).fill("100");
await page.locator(`#exTarget_${addedId}`).fill("60");
await page.locator('[data-act="saveSettings"]').click();
await page.waitForTimeout(150);
assert.equal(await page.evaluate(() => examConfig("zsb").subjects.length), 5);
assert.equal(await page.evaluate(() => examConfig("zsb").subjects.find(s => s.name === "计算机基础").full), 100);

await page.locator('[data-act="examSubjectDel"][data-id="pol"]').click();
await page.waitForTimeout(100);
const afterDelete = await page.evaluate(() => { const c = examConfig("zsb"); return { names: c.subjects.map(s => s.name), total: examConfigTotal(c), targetTotal: c.subjects.reduce((a, x) => a + x.target, 0), ratioText: document.querySelector("#main").textContent }; });
assert.equal(afterDelete.names.includes("政治理论"), false);
assert.equal(afterDelete.total, 550);
assert.equal(afterDelete.targetTotal, 380);
assert.match(afterDelete.ratioText, /目标\/满分 72%/);

await page.locator("#setMode").selectOption("kaoyan");
await page.locator('[data-act="saveSettings"]').click();
await page.waitForTimeout(150);
assert.equal(await page.evaluate(() => APP_MODE), "kaoyan");
await page.evaluate(() => { ui.view = "school"; render(); });
const kaoyanSchool = await page.locator("#main").textContent();
assert.match(kaoyanSchool, /预报名/);
assert.match(kaoyanSchool, /正式报名/);
assert.match(kaoyanSchool, /国家线/);
assert.equal(await page.evaluate(() => examConfig("kaoyan").targetYear), 2027);
assert.equal(await page.evaluate(() => examConfig("kaoyan").subjects.length), 4);
assert.deepEqual(await page.evaluate(() => [DB.all("questions").length, DB.all("cards").length, DB.all("todos").length, DB.all("sessions").length]), [1, 1, 1, 1]);

await page.evaluate(() => { ui.view = "setup"; render(); });
await page.locator("#setMode").selectOption("zsb");
await page.locator('[data-act="saveSettings"]').click();
await page.waitForTimeout(150);
assert.equal(await page.evaluate(() => examConfig("zsb").targetYear), 2029);
assert.equal(await page.evaluate(() => examConfig("zsb").targetMajor), "通信工程");

const backup = await page.evaluate(() => {
  const docs = {}; DB.cols.forEach(c => docs[c] = DB.raw(c).filter(o => backupAllowed(c, o)));
  const parsed = validateBackup({ app: "kaoyan-desk", version: 1, exportedAt: new Date().toISOString(), docs, photos: [] });
  return { count: docs.examConfigs.length, mode: docs.examConfigs.find(x => x.id === "zsb")?.targetMajor, parsed: parsed.records.length };
});
assert.equal(backup.count, 2);
assert.equal(backup.mode, "通信工程");
assert.ok(backup.parsed >= 2);

await page.reload();
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
await page.waitForTimeout(450);
const persisted = await page.evaluate(() => ({ mode: APP_MODE, year: examConfig("zsb").targetYear, major: examConfig("zsb").targetMajor, subjects: examConfig("zsb").subjects.length, total: examConfigTotal(examConfig("zsb")), missingKaoyan: (() => { DB.del("examConfigs", "kaoyan"); return examConfig("kaoyan").targetYear; })() }));
assert.equal(persisted.mode, "zsb");
assert.equal(persisted.year, 2029);
assert.equal(persisted.major, "通信工程");
assert.equal(persisted.subjects, 4);
assert.equal(persisted.total, 550);
assert.equal(persisted.missingKaoyan, 2027);
await page.evaluate(async () => {
  const c = examConfig("zsb"); c.examDate = "2028-03-01"; DB.put("examConfigs", c);
  const s = S(); s.examDate = "2028-03-01"; DB.put("meta", s);
  DB.put("meta", { id: "schema", version: 12, history: [], updatedAt: Date.now() });
  await DB.flush();
});
await page.reload();
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
await page.waitForTimeout(450);
const migrated = await page.evaluate(() => ({ version: DB.get("meta", "schema")?.version, configDate: examConfig("zsb").examDate, settingsDate: S().examDate }));
assert.equal(migrated.version, 17);
assert.equal(migrated.configDate, "");
assert.equal(migrated.settingsDate, "");
assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2), false);
assert.deepEqual(errors, []);

await browser.close();
server.close();
console.log("phase5 exam mode tests passed");
