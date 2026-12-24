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
// V1.6.3.2 knowledge browse and edit mode.
await page.evaluate(() => { ui.view = "knowledge"; ui.ksEdit = false; ui.ksEditDirty = false; ui.ksEditExitConfirm = false; render(); });
await page.waitForTimeout(100);
let knowledgeText = await page.locator("#main").textContent();
assert.match(knowledgeText, /四科知识体系/);
assert.ok(await page.locator(".ks-mastery").count() > 0);
assert.ok(await page.locator(".ks-chapter-status").count() > 0);
assert.equal(await page.locator('[data-act="ksChapterAdd"]').count(), 0);
assert.equal(await page.locator('[data-act="ksKpAdd"]').count(), 0);
assert.equal(await page.locator('[data-act="ksChapterDel"]').count(), 0);
assert.equal(await page.locator('[data-act="ksKpDel"]').count(), 0);
assert.equal(await page.locator('[data-act="ksChapterMove"]').count(), 0);
assert.equal(await page.locator('[data-act="ksKpMove"]').count(), 0);
assert.equal(await page.locator('[data-act="ksLinks"]').count(), 0);
assert.equal(await page.locator('[data-act="ksEditToggle"]').count(), 1);

const progressBefore = await page.evaluate(() => DB.all("progress").length);
const originalChapter = await page.evaluate(() => knowledgeTree("cs").chapters[0]);
await page.locator('[data-act="ksEditToggle"]').click();
await page.waitForTimeout(80);
assert.match(await page.locator("#main").textContent(), /编辑模式/);
assert.ok(await page.locator('[data-act="ksChapterAdd"]').count() > 0);
assert.ok(await page.locator('[data-act="ksKpAdd"]').count() > 0);

await page.locator('[data-act="ksChapterEdit"][data-s="cs"][data-c="' + originalChapter.id + '"]').click();
await page.locator(".sheet [data-act='close']").click();
await page.waitForTimeout(80);
assert.equal(await page.evaluate(() => ui.ksEditDirty), false);
await page.locator('[data-act="ksEditToggle"]').click();
await page.waitForTimeout(80);
assert.equal(await page.evaluate(() => ui.ksEdit), false);
await page.locator('[data-act="ksEditToggle"]').click();
await page.waitForTimeout(80);

await page.locator('[data-act="ksChapterEdit"][data-s="cs"][data-c="' + originalChapter.id + '"]').click();
await page.locator("#ksChName").fill("不应保存的章节名");
await page.locator(".sheet [data-act='close']").click();
await page.waitForTimeout(80);
assert.equal(await page.evaluate((id) => knowledgeTree("cs").chapters.find(c => c.id === id).name, originalChapter.id), originalChapter.name);
assert.equal(await page.evaluate(() => ui.ksEditDirty), true);
await page.locator('[data-act="ksEditToggle"]').click();
await page.waitForTimeout(80);
assert.equal(await page.evaluate(() => ui.ksEdit), true);
assert.equal(await page.evaluate(() => ui.ksEditExitConfirm), true);
assert.match(await page.locator("#main").textContent(), /再次点击确认退出/);
await page.locator('[data-act="ksEditToggle"]').click();
await page.waitForTimeout(80);
assert.equal(await page.evaluate(() => ui.ksEdit), false);

const originalKp = await page.evaluate(() => knowledgeTree("cs").chapters[0].kps[0]);
await page.locator('[data-act="ksEditToggle"]').click();
await page.waitForTimeout(80);
await page.locator('[data-act="ksKpEdit"][data-s="cs"][data-c="' + originalChapter.id + '"][data-k="' + originalKp.id + '"]').click();
await page.locator("#ksKpName").fill("不应保存的知识点名");
await page.locator(".sheet [data-act='close']").click();
await page.waitForTimeout(80);
assert.equal(await page.evaluate(({ cid, kid }) => knowledgeTree("cs").chapters.find(c => c.id === cid).kps.find(k => k.id === kid).name, { cid: originalChapter.id, kid: originalKp.id }), originalKp.name);
assert.equal(await page.evaluate(() => ui.ksEditDirty), true);
await page.locator('[data-act="ksEditToggle"]').click();
await page.waitForTimeout(80);
assert.equal(await page.evaluate(() => ui.ksEdit), true);
assert.equal(await page.evaluate(() => ui.ksEditExitConfirm), true);
await page.locator('[data-act="ksEditToggle"]').click();
await page.waitForTimeout(80);
assert.equal(await page.evaluate(() => ui.ksEdit), false);

await page.locator('[data-act="ksEditToggle"]').click();
await page.waitForTimeout(80);
const chapterCountBefore = await page.evaluate(() => knowledgeTree("cs").chapters.length);
await page.locator('[data-act="ksChapterAdd"][data-s="cs"]').click();
await page.locator("#ksChName").fill("V163临时章节");
await page.locator('[data-act="ksChapterSave"]').click();
await page.waitForTimeout(80);
const addedChapter = await page.evaluate(() => knowledgeTree("cs").chapters.find(c => c.name === "V163临时章节"));
assert.ok(addedChapter);
assert.equal(await page.evaluate(() => knowledgeTree("cs").chapters.length), chapterCountBefore + 1);
assert.equal(await page.evaluate(() => ui.ksEditDirty), false);

await page.locator('[data-act="ksChapterEdit"][data-s="cs"][data-c="' + addedChapter.id + '"]').click();
await page.locator("#ksChName").fill("V163临时章节改");
await page.locator('[data-act="ksChapterSave"]').click();
await page.waitForTimeout(80);
assert.equal(await page.evaluate((id) => knowledgeTree("cs").chapters.find(c => c.id === id).name, addedChapter.id), "V163临时章节改");

await page.locator('[data-act="ksKpAdd"][data-s="cs"][data-c="' + addedChapter.id + '"]').click();
await page.locator("#ksKpName").fill("V163临时知识点");
await page.locator('[data-act="ksKpSave"]').click();
await page.waitForTimeout(80);
const addedKp = await page.evaluate((id) => knowledgeTree("cs").chapters.find(c => c.id === id).kps[0], addedChapter.id);
assert.ok(addedKp);
assert.equal(await page.evaluate(() => ui.ksEditDirty), false);
await page.locator('[data-act="ksKpEdit"][data-s="cs"][data-c="' + addedChapter.id + '"][data-k="' + addedKp.id + '"]').click();
await page.locator("#ksKpName").fill("V163临时知识点改");
await page.locator('[data-act="ksKpSave"]').click();
await page.waitForTimeout(80);
assert.equal(await page.evaluate(({ id, kid }) => knowledgeTree("cs").chapters.find(c => c.id === id).kps.find(k => k.id === kid).name, { id: addedChapter.id, kid: addedKp.id }), "V163临时知识点改");

await page.locator('[data-act="ksKpDel"][data-s="cs"][data-c="' + addedChapter.id + '"][data-k="' + addedKp.id + '"]').click();
await page.waitForTimeout(80);
assert.equal(await page.evaluate((id) => knowledgeTree("cs").chapters.find(c => c.id === id).kps.length, addedChapter.id), 0);
await page.locator('[data-act="ksChapterDel"][data-s="cs"][data-c="' + addedChapter.id + '"]').click();
await page.waitForTimeout(80);
assert.equal(await page.evaluate((id) => knowledgeTree("cs").chapters.some(c => c.id === id), addedChapter.id), false);
assert.equal(await page.evaluate(() => knowledgeTree("cs").chapters.length), chapterCountBefore);
assert.equal(await page.evaluate(() => DB.all("progress").length), progressBefore);
await page.locator('[data-act="ksEditToggle"]').click();
await page.waitForTimeout(80);
assert.equal(await page.evaluate(() => ui.ksEdit), false);
assert.equal(await page.evaluate(() => ui.ksEditDirty), false);

assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2), false);
assert.deepEqual(errors, []);
await browser.close();
server.close();
console.log("phase6 V1.6.3.1 wrong and V1.6.3.2 knowledge simplification tests passed");
