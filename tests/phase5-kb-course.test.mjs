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
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, acceptDownloads: true });
const page = await context.newPage();
const errors = [];
page.on("pageerror", e => errors.push(String(e)));
await page.goto(url);
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
await page.waitForTimeout(350);
await page.evaluate(() => { const q = document.querySelector(".quote"); if (q) q.click(); });
await page.waitForTimeout(400);

// 1) 电子技术基础课程默认结构 = 知识库（专升本 cs）的 8 章 31 个知识点
await page.evaluate(async () => { saveS({ mode: "zsb", examDate: "", major: "电子信息工程" }); applyMode("zsb"); await DB.flush(); });
const treeInfo = await page.evaluate(() => {
  const tree = knowledgeTree("cs"), kps = tree.chapters.flatMap(c => c.kps);
  const lessons = DB.all("electronicLessons");
  return {
    chapters: tree.chapters.map(c => ({ id: c.id, name: c.name, part: c.part, n: c.kps.length })),
    kpCount: kps.length, firstKps: kps.slice(0, 6).map(k => [k.id, k.name, k.kbId, k.importance, k.zeroBased]),
    lessonCount: lessons.length,
    allValid: kps.every(k => { const l = electronicLesson(k.id); return l && isElectronicLessonValid(l, k.id) && l.chapterId === k.id.replace(/-kp-\d+$/, "") && l.title === k.name; }),
    kbMatches: JSON.stringify(tree.chapters.map(c => [c.name, c.kps.map(k => k.name)])) === JSON.stringify(KB_ZSB.cs.map(c => [c.name, c.kps.map(k => k.name)])),
  };
});
assert.equal(treeInfo.kpCount, 31);
assert.equal(treeInfo.lessonCount, 31);
assert.equal(treeInfo.allValid, true);
assert.equal(treeInfo.kbMatches, true);
assert.deepEqual(treeInfo.chapters.map(c => c.name), ["电压、电流、电阻", "电路分析方法", "二极管", "三极管", "集成运算放大器", "逻辑门", "组合逻辑", "触发器与计数器"]);
assert.deepEqual(treeInfo.chapters.map(c => c.n), [6, 4, 3, 4, 4, 3, 3, 4]);
assert.deepEqual(treeInfo.chapters.map(c => c.part), ["电路基础", "电路基础", "模拟电子技术", "模拟电子技术", "模拟电子技术", "数字电子技术", "数字电子技术", "数字电子技术"]);
assert.deepEqual(treeInfo.firstKps[0], ["cs-ch-1-kp-1", "电压", "cs:电压", "normal", true]);
assert.deepEqual(treeInfo.firstKps[4].slice(0, 4), ["cs-ch-1-kp-5", "串联与并联电路", "cs:串联与并联电路", "hf"]);

// 2) 课程页面直接展示知识库章节与知识点
await page.evaluate(() => { ui.view = "electronic"; render(); });
await page.waitForTimeout(150);
const pageText = await page.locator("#main").textContent();
assert.match(pageText, /章节与知识点取自知识库/);
assert.equal(await page.locator(".ec-chapter").count(), 8);
assert.match(pageText, /\/ 31已学/);
assert.match(await page.locator('.ec-chapter[data-ec-chapter="cs-ch-3"]').textContent(), /二极管/);
assert.match(await page.locator('.ec-chapter[data-ec-chapter="cs-ch-3"]').textContent(), /二极管伏安特性/);
assert.match(await page.locator('.ec-chapter[data-ec-chapter="cs-ch-8"]').textContent(), /触发器与计数器/);
assert.match(await page.locator('.ec-chapter[data-ec-chapter="cs-ch-8"]').textContent(), /JK 触发器/);

await page.locator("#ecq").fill("基尔霍夫");
await page.waitForTimeout(100);
const search = await page.locator("#main").textContent();
assert.match(search, /电压、电流、电阻/);
assert.match(search, /基尔霍夫定律/);
assert.doesNotMatch(search, /触发器与计数器/);
await page.locator("#ecq").fill("");
await page.waitForTimeout(100);

// 3) 课程进度与知识库进度互通：课程标记会同步到知识库，知识库已有标记课程也能读到
const sync = await page.evaluate(async () => {
  DB.put("progress", { id: "cs:电流", status: 2, updatedAt: Date.now() });
  const fromKb = knowledgeKpStatus("cs", { id: "cs-ch-1-kp-2", name: "电流" });
  setKnowledgeMastery("cs", "cs-ch-1-kp-1", 3);
  const mirrored = DB.get("progress", "cs:电压")?.status;
  setKnowledgeMastery("cs", "cs-ch-1-kp-2", 1);
  const kbUpdated = DB.get("progress", "cs:电流")?.status;
  await DB.flush();
  return { fromKb, mirrored, kbUpdated };
});
assert.equal(sync.fromKb, 2);
assert.equal(sync.mirrored, 3);
assert.equal(sync.kbUpdated, 1);

// 4) 课堂讲义、笔记与收藏
await page.evaluate(() => { ui.view = "electronic"; render(); });
await page.waitForTimeout(120);
await page.locator('[data-act="ecOpenLesson"][data-k="cs-ch-1-kp-1"]').click();
await page.waitForTimeout(150);
let sheetText = await page.locator("#sheet").textContent();
assert.match(sheetText, /电子技术基础 · 电压/);
assert.match(sheetText, /电压是推动电荷定向移动形成电流的原因/);
assert.match(sheetText, /基础例题/);
assert.match(sheetText, /练习/);
await page.locator('[data-act="ecSetMastery"][data-v="3"]').click();
await page.waitForTimeout(120);
await page.locator("#ecLessonNote").fill("知识库课程笔记");
await page.locator('[data-act="ecSaveLessonNote"]').click();
await page.waitForTimeout(120);
await page.locator('[data-act="ecToggleFavorite"]').click();
await page.waitForTimeout(120);
assert.equal(await page.evaluate(() => { const k = knowledgeTree("cs").chapters[0].kps[0]; return { status: DB.get("progress", "cs-ch-1-kp-1").status, kb: DB.get("progress", "cs:电压").status, note: k.note, fav: k.favorite }; }).then(x => { assert.deepEqual(x, { status: 3, kb: 3, note: "知识库课程笔记", fav: true }); return true; }), true);
await page.locator('[data-act="close"]').first().click();
await page.waitForTimeout(100);

// 5) 备份导出/恢复可校验新的课程与知识点
const [download] = await Promise.all([page.waitForEvent("download"), page.evaluate(() => doExport())]);
const backupJson = await readFile(await download.path(), "utf8");
const backup = JSON.parse(backupJson);
assert.equal(backup.docs.electronicLessons.length, 31);
assert.ok(backup.docs.knowledgeTrees.some(t => t.id === "cs" && t.chapters.length === 8));
assert.equal(await page.evaluate((json) => { const p = validateBackup(JSON.parse(json)); return p.records.filter(r => r.col === "electronicLessons").length; }, backupJson), 31);
let importBad = false;
await page.evaluate(async (json) => { await doImport(json); await DB.flush(); }, backupJson);
await page.waitForTimeout(150);
assert.equal(await page.evaluate(() => DB.get("progress", "cs:电压").status), 3);
assert.equal(importBad, false);

// 6) 旧版 9 章 74 点课程树自动迁移为知识库课程，清掉旧讲义并保留知识库标记
await page.evaluate(async () => {
  const old = { id: "cs", chapters: [{ id: "cs-ch-1", name: "电路基础", kps: [{ id: "cs-ch-1-kp-1", name: "电压与电流" }] }, { id: "cs-ch-9", name: "时序逻辑电路", kps: [{ id: "cs-ch-9-kp-1", name: "RS触发器" }] }] };
  DB.put("knowledgeTrees", old);
  DB.put("electronicLessons", { id: "cs-ch-9-kp-1", subj: "cs", chapterId: "cs-ch-9", title: "RS触发器", explanation: "旧讲义", formula: "", symbols: [], example: { question: "q", steps: [], answer: "a" }, practice: { question: "q", answer: "a", analysis: "a" } });
  const meta = DB.get("meta", "courseTreeVersion") || { id: "courseTreeVersion", byMode: {} };
  delete meta.byMode.zsb; DB.put("meta", meta);
  DB.put("progress", { id: "cs-ch-9-kp-1", status: 2, updatedAt: Date.now() });
  ensureElectronicQuestions();
  const oldQ = JSON.parse(JSON.stringify(DB.get("questions", "eq-ec1-1"))); oldQ.chapter = "电路基础"; oldQ.kpId = "cs-ch-1-kp-2"; oldQ.kp = "电阻与欧姆定律"; DB.put("questions", oldQ);
  await DB.flush();
});
await page.reload();
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
await page.waitForTimeout(500);
await page.evaluate(() => { const q = document.querySelector(".quote"); if (q) q.click(); });
await page.waitForTimeout(300);
const migrated = await page.evaluate(() => {
  const tree = knowledgeTree("cs"), kps = tree.chapters.flatMap(c => c.kps);
  const q = DB.get("questions", "eq-ec1-1");
  return { chapters: tree.chapters.length, kps: kps.length, lessonCount: DB.all("electronicLessons").length, oldLessonGone: !DB.get("electronicLessons", "cs-ch-9-kp-1"), staleProgressGone: !DB.get("progress", "cs-ch-9-kp-1"), questionFixed: q && q.chapter === "电压、电流、电阻" && q.kpId === "cs-ch-1-kp-4" && isQuestionRecordValid(q), kbStatus: knowledgeKpStatus("cs", kps[0]), version: DB.get("meta", "courseTreeVersion")?.byMode?.zsb };
});
assert.equal(migrated.chapters, 8);
assert.equal(migrated.kps, 31);
assert.equal(migrated.lessonCount, 31);
assert.equal(migrated.oldLessonGone, true);
assert.equal(migrated.staleProgressGone, true);
assert.equal(migrated.questionFixed, true);
assert.equal(migrated.kbStatus, 3);
assert.equal(migrated.version, 2);

assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2), false);
assert.deepEqual(errors, []);
await browser.close();
server.close();
console.log("phase5 KB course tests passed");
