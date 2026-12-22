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
  saveS({ mode: "zsb", examDate: "", major: "电子信息工程" }); applyMode("zsb");
  for (const v of DB.raw("knowledgeVersions")) DB.del("knowledgeVersions", v.id);
  DB.del("meta", "knowledgeVersion");
  DB.put("knowledgeTrees", { id: "math", chapters: [{ id: "math-ch-1", name: "旧章节", kps: [{ id: "math-ch-1-kp-1", name: "函数概念" }] }] });
  DB.put("progress", { id: "math:函数概念", status: 3, masteredAt: today(), learnedAt: today(), updatedAt: 1 });
  DB.put("cards", { id: "final-card", subj: "cs", kind: "concept", front: "最终备份卡片", back: "答案", createdAt: 1, updatedAt: 1 });
  DB.put("questions", { id: "final-q", subj: "cs", type: "single", stem: "最终备份错题", options: ["0", "1"], answer: "B", createdAt: 1, updatedAt: 1 });
  DB.put("qWrong", { id: "final-q", questionId: "final-q", subj: "cs", wrongCount: 1, mastered: false, createdAt: 1, updatedAt: 1 });
  DB.put("sessions", { id: "final-s", subj: "cs", date: today(), minutes: 30, createdAt: 1, updatedAt: 1 });
  await DB.flush();
});
await page.reload();
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
await page.waitForTimeout(450);
const migrated = await page.evaluate(() => {
  const k = DB.get("knowledgeTrees", "math").chapters[0].kps[0], v = knowledgeVersionList();
  return { versions: v.length, active: activeKnowledgeVersion().id, difficulty: k.difficulty, estimatedMin: k.estimatedMin, legacyStatus: knowledgeKpStatus("math", k), counts: [DB.all("cards").length, DB.all("qWrong").length, DB.all("sessions").length] };
});
assert.equal(migrated.versions, 1);
assert.equal(migrated.active, "ref-2028");
assert.equal(migrated.difficulty, "easy");
assert.equal(migrated.estimatedMin, 20);
assert.equal(migrated.legacyStatus, 3);
assert.deepEqual(migrated.counts, [1, 1, 1]);
await page.reload();
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
await page.waitForTimeout(450);
assert.equal(await page.evaluate(() => knowledgeVersionList().length), 1);

const versionCheck = await page.evaluate(async () => {
  const oldId = activeKnowledgeVersion().id, newV = addKnowledgeVersion("备份测试大纲"), t = knowledgeTree("cs"), c = t.chapters.find(x => x.id === "cs-ch-1"), k = c.kps.find(x => x.id === "cs-ch-1-kp-1");
  Object.assign(k, { difficulty: "hard", importance: "hf", estimatedMin: 55, tags: ["备份标签"], prereq: ["cs-ch-1-kp-2"], note: "最终笔记", cardIds: ["final-card"], wrongIds: ["final-q"], sessionIds: ["final-s"], zeroBased: false });
  saveKnowledgeTree("cs", t);
  setKnowledgeMastery("cs", k.id, 3);
  await DB.flush();
  const oldVersion = DB.get("knowledgeVersions", oldId), snap = DB.get("knowledgeVersions", newV.id);
  return { oldId, newId: newV.id, versions: knowledgeVersionList().length, oldNote: oldVersion.trees.cs.chapters.find(c => c.id === "cs-ch-1").kps.find(k => k.id === "cs-ch-1-kp-1").note || "", snapshotNote: snap.trees.cs.chapters.find(c => c.id === "cs-ch-1").kps.find(k => k.id === "cs-ch-1-kp-1").note || "", active: activeKnowledgeVersion().id, invalidSwitch: switchKnowledgeVersion("not-a-version"), stillActive: activeKnowledgeVersion().id, progress: DB.get("progress", "cs-ch-1-kp-1").status };
});
assert.equal(versionCheck.versions, 2);
assert.equal(versionCheck.active, versionCheck.newId);
assert.equal(versionCheck.oldNote, "");
assert.equal(versionCheck.snapshotNote, "最终笔记");
assert.equal(versionCheck.invalidSwitch, false);
assert.equal(versionCheck.stillActive, versionCheck.newId);
assert.equal(versionCheck.progress, 3);

await page.evaluate((oldId) => switchKnowledgeVersion(oldId), versionCheck.oldId);
assert.equal(await page.evaluate(() => activeKnowledgeVersion().id), versionCheck.oldId);
assert.equal(await page.evaluate(() => { const k = knowledgeTree("cs").chapters.find(c => c.id === "cs-ch-1").kps.find(k => k.id === "cs-ch-1-kp-1"); return k.note || ""; }), "");
assert.equal(await page.evaluate(() => DB.get("progress", "cs-ch-1-kp-1").status), 3);
await page.evaluate((newId) => switchKnowledgeVersion(newId), versionCheck.newId);
assert.equal(await page.evaluate(() => { const k = knowledgeTree("cs").chapters.find(c => c.id === "cs-ch-1").kps.find(k => k.id === "cs-ch-1-kp-1"); return k.note || ""; }), "最终笔记");

const backupResult = await page.evaluate(async ({ oldId, newId }) => {
  const docs = {}; DB.cols.forEach(c => docs[c] = DB.raw(c).filter(o => backupAllowed(c, o)));
  const backup = JSON.parse(JSON.stringify({ app: "kaoyan-desk", version: 1, exportedAt: new Date().toISOString(), docs, photos: [] }));
  const parsed = validateBackup(backup);
  for (const v of DB.raw("knowledgeVersions")) DB.del("knowledgeVersions", v.id);
  for (const s of SK) DB.del("knowledgeTrees", s);
  DB.del("meta", "knowledgeVersion");
  DB.del("progress", "cs-ch-1-kp-1");
  await DB.flush();
  await doImport(JSON.stringify(backup)); await DB.flush();
  const k = knowledgeTree("cs").chapters.find(c => c.id === "cs-ch-1").kps.find(k => k.id === "cs-ch-1-kp-1");
  const restored = { versions: knowledgeVersionList().length, active: activeKnowledgeVersion() ? activeKnowledgeVersion().id : "", oldId, newId, note: k.note, cards: k.cardIds, wrongs: k.wrongIds, sessions: k.sessionIds, difficulty: k.difficulty, importance: k.importance, minutes: k.estimatedMin, prereq: k.prereq, progress: (DB.get("progress", "cs-ch-1-kp-1") || {}).status || 0, parsed: parsed.records.length, parsedVersions: parsed.records.filter(r => r.col === "knowledgeVersions").length, versionsInBackup: docs.knowledgeVersions.length };
  await doImport("{bad json"); await DB.flush();
  restored.afterBad = knowledgeVersionList().length;
  return restored;
}, { oldId: versionCheck.oldId, newId: versionCheck.newId });
assert.equal(backupResult.versions, 2);
assert.equal(backupResult.active, versionCheck.newId);
assert.equal(backupResult.note, "最终笔记");
assert.deepEqual(backupResult.cards, ["final-card"]);
assert.deepEqual(backupResult.wrongs, ["final-q"]);
assert.deepEqual(backupResult.sessions, ["final-s"]);
assert.equal(backupResult.difficulty, "hard");
assert.equal(backupResult.importance, "hf");
assert.equal(backupResult.minutes, 55);
assert.deepEqual(backupResult.prereq, ["cs-ch-1-kp-2"]);
assert.equal(backupResult.progress, 3);
assert.equal(backupResult.afterBad, 2);
assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2), false);
assert.deepEqual(errors, []);

await browser.close();
server.close();
console.log("phase5 knowledge final tests passed");
