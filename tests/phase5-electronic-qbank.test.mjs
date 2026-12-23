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
  saveS({ mode: "zsb", examDate: "", major: "电子信息工程" });
  applyMode("zsb");
  DB.put("questions", { id: "legacy-math", subj: "math", type: "judge", chapter: "函数、极限与连续", kp: "连续性", difficulty: "basic", stem: "连续函数一定可导。", options: ["正确", "错误"], answer: "错误", analysis: "连续不一定可导。", source: "自编题", favorite: false, createdAt: 1, updatedAt: Date.now() });
  await DB.flush();
  ui.view = "qbank"; ui.qbankTab = "electronic"; render();
});
await page.waitForTimeout(400);
const initial = await page.evaluate(() => ({
  counts: qElectronicCounts(),
  totalAll: allQuestions().length,
  invalid: qElectronicFiltered().filter(q => !isQuestionRecordValid(q) || !isElectronicAnswerDataValid(q.type, q.answerData)).length,
  badKp: qElectronicFiltered().filter(q => { const info = csKpInfo(q.kpId); return !info || info.chapter !== q.chapter || info.kp !== q.kp; }).length,
  typeCounts: qElectronicFiltered().reduce((o, q) => { o[q.type] = (o[q.type] || 0) + 1; return o; }, {}),
  modules: [...new Set(qElectronicFiltered().map(q => q.module))],
  legacy: !!questionById("legacy-math"),
  kpCount: knowledgeTree("cs").chapters.reduce((n, c) => n + c.kps.length, 0),
}));
assert.equal(initial.counts.total, 24);
assert.deepEqual(initial.counts.byModule, { ec1: 3, ec2: 3, ec3: 3, ec4: 3, ec5: 3, ec6: 3, ec7: 3, ec8: 3 });
assert.deepEqual(initial.modules.sort(), ["ec1", "ec2", "ec3", "ec4", "ec5", "ec6", "ec7", "ec8"]);
assert.deepEqual(initial.typeCounts, { single: 6, multi: 1, judge: 3, fill: 7, calc: 4, short: 3 });
assert.equal(initial.invalid, 0);
assert.equal(initial.badKp, 0);
assert.equal(initial.legacy, true);
assert.equal(initial.totalAll, 25);
assert.equal(initial.kpCount, 74);
assert.match(await page.locator("#main").textContent(), /总题数 24/);
assert.match(await page.locator("#main").textContent(), /各章节题目数量/);
assert.match(await page.locator("#main").textContent(), /参考学习题库（非官方题库）/);
await page.locator("#eModule").selectOption("ec2");
await page.waitForTimeout(100);
assert.equal(await page.evaluate(() => qElectronicFiltered().length), 3);
await page.locator("#eModule").selectOption("all");
await page.waitForTimeout(100);

const filterResults = await page.evaluate(() => {
  const base = ui.ef;
  const set = (patch) => { ui.ef = { ...base, ...patch }; return qElectronicFiltered().length; };
  return {
    module: set({ module: "ec2" }),
    chapter: set({ chapter: "半导体基础" }),
    kp: set({ kpId: "cs-ch-7-kp-1" }),
    type: set({ type: "calc" }),
    importance: set({ importance: "hf" }),
    query: set({ query: "PN" }),
  };
});
assert.equal(filterResults.module, 3);
assert.equal(filterResults.chapter, 3);
assert.equal(filterResults.kp, 1);
assert.equal(filterResults.type, 4);
assert.equal(filterResults.importance, 3);
assert.equal(filterResults.query, 3);
await page.evaluate(() => { ui.ef = { module: "all", chapter: "all", kpId: "all", type: "all", difficulty: "all", importance: "all", query: "" }; render(); });

await page.locator('[data-act="qFav"][data-id="eq-ec2-3"]').click();
await page.waitForTimeout(100);
assert.equal(await page.evaluate(() => questionById("eq-ec2-3").favorite), true);
await page.locator('[data-act="qToWrong"][data-id="eq-ec2-3"]').click();
await page.waitForTimeout(100);
assert.equal(await page.evaluate(() => !!DB.get("qWrong", "eq-ec2-3")), true);
assert.equal(await page.evaluate(() => qElectronicCounts().wrong), 1);

await page.locator('[data-act="qAdd"]').first().click();
await page.locator("#qSubj").selectOption("cs");
await page.locator("#qType").selectOption("single");
await page.locator("#qModule").selectOption("ec5");
await page.locator("#qKpId").selectOption("cs-ch-7-kp-1");
await page.locator("#qImportance").selectOption("key");
await page.locator("#qStem").fill("测试电子题库题目");
await page.locator("#qOptions").fill("选项A\n选项B");
await page.locator("#qAnswer").fill("A");
await page.locator("#qAnalysis").fill("这是测试解析。");
await page.locator("#qFormula").fill("Y=A");
await page.locator("#qSteps").fill("第一步\n第二步");
await page.locator("#qCommonError").fill("这是测试常见错误。");
await page.locator("#qSource").fill("非官方题库测试");
await page.locator('[data-act="qSave"]').click();
await page.waitForTimeout(150);
const added = await page.evaluate(() => allQuestions().find(q => q.stem === "测试电子题库题目"));
assert.ok(added);
assert.equal(added.subj, "cs");
assert.equal(added.module, "ec5");
assert.equal(added.kpId, "cs-ch-7-kp-1");
assert.equal(added.chapter, "数字逻辑基础");
assert.equal(added.kp, "进制转换");
assert.equal(added.answerData.kind, "single");
assert.deepEqual(added.answerData.letters, "A");
assert.deepEqual(added.steps, ["第一步", "第二步"]);
assert.equal(added.commonError, "这是测试常见错误。");
assert.equal(await page.evaluate(() => allQuestions().length), 26);

await page.reload();
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
await page.waitForTimeout(450);
await page.evaluate(() => { ui.view = "qbank"; ui.qbankTab = "electronic"; render(); });
await page.waitForTimeout(250);
assert.equal(await page.evaluate((id) => !!questionById(id), added.id), true);

await page.locator(`[data-act="qEdit"][data-id="${added.id}"]`).click();
await page.locator("#qStem").fill("测试电子题库题目（已修改）");
await page.locator('[data-act="qSave"]').click();
await page.waitForTimeout(150);
assert.equal(await page.evaluate((id) => questionById(id).stem, added.id), "测试电子题库题目（已修改）");

await page.locator(`[data-act="qDel"][data-id="${added.id}"]`).click();
await page.waitForTimeout(150);
assert.equal(await page.evaluate((id) => !!questionById(id), added.id), false);
assert.equal(await page.evaluate(() => allQuestions().length), 25);
assert.equal(await page.evaluate(() => !!questionById("legacy-math")), true);

await page.locator('[data-act="qAdd"]').first().click();
await page.locator("#qSubj").selectOption("cs");
await page.locator("#qType").selectOption("single");
await page.locator("#qModule").selectOption("ec5");
await page.locator("#qStem").fill("无效题目");
await page.locator("#qOptions").fill("A\nB");
await page.locator("#qAnswer").fill("A");
await page.locator("#qAnalysis").fill("缺少知识点关联。");
await page.locator("#qCommonError").fill("测试错误。");
await page.locator('[data-act="qSave"]').click();
await page.waitForTimeout(100);
assert.equal(await page.evaluate(() => allQuestions().filter(q => q.stem === "无效题目").length), 0);
await page.locator('[data-act="close"]').first().click();
assert.equal(await page.evaluate(() => isQuestionRecordValid({ id: "bad", subj: "cs", module: "ec1", chapter: "电路基础", kpId: "bad", kp: "bad", type: "single", difficulty: "basic", importance: "normal", stem: "坏题", options: ["A", "B"], answer: "C", answerData: { kind: "single", letters: "C" }, analysis: "", commonError: "" })), false);

const backupCheck = await page.evaluate(() => {
  const docs = {}; DB.cols.forEach(c => docs[c] = DB.raw(c).filter(o => backupAllowed(c, o)));
  const data = { app: "kaoyan-desk", version: 1, exportedAt: new Date().toISOString(), docs, photos: [] };
  const parsed = validateBackup(data);
  return { questions: docs.questions.filter(q => !q.deleted).length, parsed: parsed.records.length, legacy: !!docs.questions.find(q => q.id === "legacy-math") };
});
assert.equal(backupCheck.questions, 25);
assert.equal(backupCheck.legacy, true);
assert.ok(backupCheck.parsed >= 25);
assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2), false);
assert.deepEqual(errors, []);

await browser.close();
server.close();
console.log("phase5 electronic question bank tests passed");
