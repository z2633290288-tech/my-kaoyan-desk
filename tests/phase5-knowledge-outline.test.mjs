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

await page.evaluate(async () => { saveS({ mode: "zsb", examDate: "", major: "电子信息工程" }); applyMode("zsb"); await DB.flush(); ui.view = "knowledge"; ui.ksEdit = true; render(); });
const defaults = await page.evaluate(() => {
  const t = knowledgeTree("cs"), c1 = t.chapters[0], c2 = t.chapters[1], k = c1.kps[0];
  return { prereq: c2.prereq, difficulty: k.difficulty, importance: k.importance, minutes: k.estimatedMin, zero: k.zeroBased, versions: knowledgeVersionList().length };
});
assert.equal(defaults.prereq, "电路基础");
assert.equal(defaults.difficulty, "easy");
assert.equal(defaults.importance, "normal");
assert.equal(defaults.minutes, 20);
assert.equal(defaults.zero, true);
assert.equal(defaults.versions, 1);

await page.locator('.ks-mastery[data-s="cs"][data-k="cs-ch-1-kp-1"]').selectOption("3");
await page.waitForTimeout(80);
await page.locator('[data-act="ksKpEdit"][data-s="cs"][data-c="cs-ch-1"][data-k="cs-ch-1-kp-1"]').click();
await page.locator("#ksKpDifficulty").selectOption("hard");
await page.locator("#ksKpImportance").selectOption("hf");
await page.locator("#ksKpMinutes").fill("35");
await page.locator("#ksKpTags").fill("公式，重点");
await page.locator("#ksKpZero").uncheck();
await page.locator("#ksKpPrereq").selectOption(["cs-ch-1-kp-2"]);
await page.locator('[data-act="ksKpSave"]').click();
await page.waitForTimeout(100);
const edited = await page.evaluate(() => { const k = knowledgeTree("cs").chapters.find(c => c.id === "cs-ch-1").kps.find(x => x.id === "cs-ch-1-kp-1"); return { difficulty: k.difficulty, importance: k.importance, minutes: k.estimatedMin, tags: k.tags, zero: k.zeroBased, prereq: k.prereq }; });
assert.equal(edited.difficulty, "hard");
assert.equal(edited.importance, "hf");
assert.equal(edited.minutes, 35);
assert.deepEqual(edited.tags, ["公式", "重点"]);
assert.equal(edited.zero, false);
assert.deepEqual(edited.prereq, ["cs-ch-1-kp-2"]);

await page.locator('[data-act="ksChapterEdit"][data-s="cs"][data-c="cs-ch-2"]').click();
await page.locator("#ksChPrereq").fill("电路基础");
await page.locator('[data-act="ksChapterSave"]').click();
await page.waitForTimeout(80);
assert.equal(await page.evaluate(() => knowledgeTree("cs").chapters.find(c => c.id === "cs-ch-2").prereq), "电路基础");

await page.locator('[data-act="ksKpAdd"][data-s="cs"][data-c="cs-ch-1"]').click();
await page.locator("#ksKpName").fill("零基础新知识点");
await page.locator("#ksKpDifficulty").selectOption("easy");
await page.locator("#ksKpImportance").selectOption("key");
await page.locator("#ksKpMinutes").fill("25");
await page.locator("#ksKpTags").fill("入门，零基础");
await page.locator("#ksKpZero").check();
await page.locator("#ksKpPrereq").selectOption(["cs-ch-1-kp-2"]);
await page.locator('[data-act="ksKpSave"]').click();
await page.waitForTimeout(80);
const newKp = await page.evaluate(() => knowledgeTree("cs").chapters.find(c => c.id === "cs-ch-1").kps.find(k => k.name === "零基础新知识点"));
assert.equal(newKp.importance, "key");
assert.equal(newKp.zeroBased, true);
assert.deepEqual(newKp.prereq, ["cs-ch-1-kp-2"]);
assert.match(await page.locator("#main").textContent(), /课程|难度|零基础/);

await page.locator('[data-act="ksVersionAdd"]').click();
await page.locator("#ksVersionName").fill("2029 测试大纲");
await page.locator('[data-act="ksVersionAddSave"]').click();
await page.waitForTimeout(120);
const versions = await page.evaluate(() => knowledgeVersionList().map(v => ({ id: v.id, name: v.name, active: v.id === activeKnowledgeVersion().id })));
assert.equal(versions.length, 2);
assert.equal(new Set(versions.map(v => v.id)).size, 2);
const oldId = versions.find(v => v.name.includes("2028")).id, newId = versions.find(v => v.name.includes("2029")).id;
assert.equal(await page.evaluate(() => activeKnowledgeVersion().id), newId);

await page.locator('[data-act="ksChapterAdd"][data-s="cs"]').click();
await page.locator("#ksChName").fill("版本新增章节");
await page.locator("#ksChPrereq").fill("直流电路");
await page.locator('[data-act="ksChapterSave"]').click();
await page.waitForTimeout(100);
const addedChapter = await page.evaluate(() => knowledgeTree("cs").chapters.find(c => c.name === "版本新增章节"));
await page.locator('[data-act="ksKpAdd"][data-s="cs"][data-c="' + addedChapter.id + '"]').click();
await page.locator("#ksKpName").fill("版本新增知识点");
await page.locator('[data-act="ksKpSave"]').click();
await page.waitForTimeout(80);
await page.evaluate(async () => { const t = knowledgeTree("cs"), k = t.chapters.find(c => c.id === "cs-ch-1").kps.find(x => x.id === "cs-ch-1-kp-2"); Object.assign(k, { difficulty: "medium", importance: "key", estimatedMin: 50, tags: ["版本标签"], prereq: ["cs-ch-1-kp-3"] }); saveKnowledgeTree("cs", t); await DB.flush(); });

await page.locator("#ksVersionSelect").selectOption(oldId);
await page.waitForTimeout(120);
const oldState = await page.evaluate(() => ({ active: activeKnowledgeVersion().id, hasNewChapter: knowledgeTree("cs").chapters.some(c => c.name === "版本新增章节"), mastery: DB.get("progress", "cs-ch-1-kp-1").status }));
assert.equal(oldState.active, oldId);
assert.equal(oldState.hasNewChapter, false);
assert.equal(oldState.mastery, 3);

await page.locator("#ksVersionSelect").selectOption(newId);
await page.waitForTimeout(120);
assert.equal(await page.evaluate(() => activeKnowledgeVersion().id), newId);
assert.equal(await page.evaluate(() => knowledgeTree("cs").chapters.some(c => c.name === "版本新增章节")), true);
assert.equal(await page.evaluate(() => DB.get("progress", "cs-ch-1-kp-1").status), 3);

await page.locator('[data-act="ksVersionDiff"]').click();
await page.locator("#ksDiffA").selectOption(oldId);
await page.locator("#ksDiffB").selectOption(newId);
await page.locator('[data-act="ksVersionDiffRun"]').click();
await page.waitForTimeout(100);
const diffText = await page.locator(".sheet").textContent();
assert.match(diffText, /版本新增章节/);
assert.match(diffText, /版本新增知识点/);
assert.match(diffText, /新增章节/);
assert.match(diffText, /难度：简单 → 中等/);
assert.match(diffText, /重要程度：普通 → 重点/);
assert.match(diffText, /预计学习时间：20 分钟 → 50 分钟/);
assert.match(diffText, /标签：无 → 版本标签/);
assert.match(diffText, /前置知识点：无 → 串联与并联/);
await page.locator('[data-act="close"]').first().click();

await page.locator('[data-act="ksVersionImport"]').click();
const importPayload = { name: "导入测试大纲", trees: { math: { chapters: [{ name: "导入章节", kps: [{ name: "导入知识点" }] }] }, eng: { chapters: [] }, pol: { chapters: [] }, cs: { chapters: [{ name: "导入电路", kps: [] }] } } };
await page.locator("#ksVersionJson").fill(JSON.stringify(importPayload));
await page.locator('[data-act="ksVersionImportSave"]').click();
await page.waitForTimeout(150);
const imported = await page.evaluate(() => ({ name: activeKnowledgeVersion().name, versions: knowledgeVersionList().length, mathChapter: knowledgeTree("math").chapters[0].name, mathKp: knowledgeTree("math").chapters[0].kps[0].name }));
assert.equal(imported.name, "导入测试大纲");
assert.equal(imported.versions, 3);
assert.equal(imported.mathChapter, "导入章节");
assert.equal(imported.mathKp, "导入知识点");
await page.locator("#ksVersionSelect").selectOption(newId);
await page.waitForTimeout(100);
assert.equal(await page.evaluate(() => activeKnowledgeVersion().id), newId);

const backup = await page.evaluate(() => {
  const docs = {}; DB.cols.forEach(c => docs[c] = DB.raw(c).filter(o => backupAllowed(c, o)));
  const parsed = validateBackup({ app: "kaoyan-desk", version: 1, exportedAt: new Date().toISOString(), docs, photos: [] });
  return { versions: docs.knowledgeVersions.length, trees: docs.knowledgeTrees.length, parsed: parsed.records.length };
});
assert.equal(backup.versions, 3);
assert.equal(backup.trees, 4);
assert.ok(backup.parsed >= 4);
assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2), false);

await page.reload();
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
await page.waitForTimeout(450);
const persisted = await page.evaluate(() => ({ active: activeKnowledgeVersion().id, versions: knowledgeVersionList().length, kp: (() => { const k = knowledgeTree("cs").chapters.find(c => c.id === "cs-ch-1").kps.find(x => x.id === "cs-ch-1-kp-1"); return { difficulty: k.difficulty, importance: k.importance, prereq: k.prereq, minutes: k.estimatedMin }; })(), mastery: DB.get("progress", "cs-ch-1-kp-1").status }));
assert.equal(persisted.active, newId);
assert.equal(persisted.versions, 3);
assert.equal(persisted.kp.difficulty, "hard");
assert.equal(persisted.kp.importance, "hf");
assert.deepEqual(persisted.kp.prereq, ["cs-ch-1-kp-2"]);
assert.equal(persisted.kp.minutes, 35);
assert.equal(persisted.mastery, 3);
assert.deepEqual(errors, []);

await browser.close();
server.close();
console.log("phase5 knowledge outline tests passed");
