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

await page.evaluate(async () => { saveS({ mode: "zsb", examDate: "", major: "电子信息工程" }); applyMode("zsb"); DB.put("progress", { id: "cs:电压与电流", status: 3, masteredAt: today(), learnedAt: today(), updatedAt: Date.now() }); await DB.flush(); ui.view = "knowledge"; render(); });
const initial = await page.evaluate(() => ({ subjects: SK.map(s => SUBJ[s].name), csChapters: DB.get("knowledgeTrees", "cs").chapters.length, circuitKps: DB.get("knowledgeTrees", "cs").chapters.find(c => c.name === "电路基础").kps.length, csStats: knowledgeChapterStats("cs", DB.get("knowledgeTrees", "cs").chapters.find(c => c.name === "电路基础")) }));
assert.deepEqual(initial.subjects, ["高等数学", "英语", "政治理论", "电子技术基础"]);
assert.equal(initial.csChapters, 9);
assert.equal(initial.circuitKps, 5);
assert.equal(initial.csStats.learned, 1);
assert.match(await page.locator("#main").textContent(), /四科知识体系/);
assert.match(await page.locator("#main").textContent(), /四科知识体系.*?电路基础/);
assert.match(await page.locator(".ks-subject[data-ks-subject=cs]").textContent(), /时序逻辑电路/);
assert.match(await page.locator(".ks-subject[data-ks-subject=cs]").textContent(), /5 个知识点 · 已学 1 · 20%/);
assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2), false);

await page.locator('[data-act="ksToggle"][data-s="math"]').click();
assert.equal(await page.evaluate(() => ui.ksOpen.has("math")), false);
await page.locator('[data-act="ksToggle"][data-s="math"]').click();
assert.equal(await page.evaluate(() => ui.ksOpen.has("math")), true);

await page.locator("#ksq").fill("放大电路");
await page.waitForTimeout(100);
const searchText = await page.locator("#main").textContent();
assert.match(searchText, /基本放大电路/);
assert.match(searchText, /共射放大电路/);
assert.doesNotMatch(searchText, /时序逻辑电路/);
await page.locator("#ksq").fill("");
await page.waitForTimeout(100);
await page.evaluate(() => { ui.ksEdit = true; render(); });

await page.locator('[data-act="ksChapterAdd"][data-s="cs"]').click();
await page.locator("#ksChName").fill("持久章节");
await page.locator('[data-act="ksChapterSave"]').click();
await page.waitForTimeout(100);
const chapter = await page.evaluate(() => { const t = DB.get("knowledgeTrees", "cs"); return t.chapters.find(c => c.name === "持久章节"); });
assert.ok(chapter);
assert.equal(chapter.kps.length, 0);

await page.locator('[data-act="ksChapterEdit"][data-s="cs"][data-c="' + chapter.id + '"]').click();
await page.locator("#ksChName").fill("持久章节（已编辑）");
await page.locator('[data-act="ksChapterSave"]').click();
await page.waitForTimeout(80);
assert.equal(await page.evaluate((id) => DB.get("knowledgeTrees", "cs").chapters.find(c => c.id === id).name, chapter.id), "持久章节（已编辑）");

await page.locator('[data-act="ksKpAdd"][data-s="cs"][data-c="' + chapter.id + '"]').click();
await page.locator("#ksKpName").fill("持久知识点1");
await page.locator('[data-act="ksKpSave"]').click();
await page.waitForTimeout(80);
await page.locator('[data-act="ksKpAdd"][data-s="cs"][data-c="' + chapter.id + '"]').click();
await page.locator("#ksKpName").fill("持久知识点2");
await page.locator('[data-act="ksKpSave"]').click();
await page.waitForTimeout(80);
let kps = await page.evaluate((id) => DB.get("knowledgeTrees", "cs").chapters.find(c => c.id === id).kps.map(k => k.name), chapter.id);
assert.deepEqual(kps, ["持久知识点1", "持久知识点2"]);

const kp2 = await page.evaluate((id) => DB.get("knowledgeTrees", "cs").chapters.find(c => c.id === id).kps[1], chapter.id);
await page.locator('[data-act="ksKpMove"][data-s="cs"][data-c="' + chapter.id + '"][data-k="' + kp2.id + '"][data-d="-1"]').click();
await page.waitForTimeout(80);
kps = await page.evaluate((id) => DB.get("knowledgeTrees", "cs").chapters.find(c => c.id === id).kps.map(k => k.name), chapter.id);
assert.deepEqual(kps, ["持久知识点2", "持久知识点1"]);

const kp1 = await page.evaluate((id) => DB.get("knowledgeTrees", "cs").chapters.find(c => c.id === id).kps[1], chapter.id);
await page.locator('[data-act="ksKpEdit"][data-s="cs"][data-c="' + chapter.id + '"][data-k="' + kp1.id + '"]').click();
await page.locator("#ksKpName").fill("持久知识点1（编辑）");
await page.locator('[data-act="ksKpSave"]').click();
await page.waitForTimeout(80);
assert.equal(await page.evaluate(({ id, kid }) => DB.get("knowledgeTrees", "cs").chapters.find(c => c.id === id).kps.find(k => k.id === kid).name, { id: chapter.id, kid: kp1.id }), "持久知识点1（编辑）");

const indexBefore = await page.evaluate((id) => DB.get("knowledgeTrees", "cs").chapters.findIndex(c => c.id === id), chapter.id);
await page.locator('[data-act="ksChapterMove"][data-s="cs"][data-c="' + chapter.id + '"][data-d="-1"]').click();
const indexAfter = await page.evaluate((id) => DB.get("knowledgeTrees", "cs").chapters.findIndex(c => c.id === id), chapter.id);
assert.equal(indexAfter, indexBefore - 1);

await page.locator('[data-act="ksChapterAdd"][data-s="cs"]').click();
await page.locator("#ksChName").fill("删除章节");
await page.locator('[data-act="ksChapterSave"]').click();
await page.waitForTimeout(80);
const delChapter = await page.evaluate(() => DB.get("knowledgeTrees", "cs").chapters.find(c => c.name === "删除章节"));
await page.locator('[data-act="ksKpAdd"][data-s="cs"][data-c="' + delChapter.id + '"]').click();
await page.locator("#ksKpName").fill("删除知识点");
await page.locator('[data-act="ksKpSave"]').click();
await page.waitForTimeout(80);
const delKp = await page.evaluate((id) => DB.get("knowledgeTrees", "cs").chapters.find(c => c.id === id).kps[0], delChapter.id);
await page.locator('[data-act="ksKpDel"][data-s="cs"][data-c="' + delChapter.id + '"][data-k="' + delKp.id + '"]').click();
await page.waitForTimeout(80);
assert.equal(await page.evaluate((id) => DB.get("knowledgeTrees", "cs").chapters.find(c => c.id === id).kps.length, delChapter.id), 0);
await page.locator('[data-act="ksChapterDel"][data-s="cs"][data-c="' + delChapter.id + '"]').click();
await page.waitForTimeout(80);
assert.equal(await page.evaluate(() => DB.get("knowledgeTrees", "cs").chapters.some(c => c.name === "删除章节")), false);

const backup = await page.evaluate(() => {
  const docs = {}; DB.cols.forEach(c => docs[c] = DB.raw(c).filter(o => backupAllowed(c, o)));
  const parsed = validateBackup({ app: "kaoyan-desk", version: 1, exportedAt: new Date().toISOString(), docs, photos: [] });
  return { count: docs.knowledgeTrees.length, chapter: docs.knowledgeTrees.find(x => x.id === "cs").chapters.find(c => c.name === "持久章节（已编辑）")?.name, parsed: parsed.records.length };
});
assert.equal(backup.count, 4);
assert.equal(backup.chapter, "持久章节（已编辑）");
assert.ok(backup.parsed >= 4);

await page.reload();
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
await page.waitForTimeout(450);
const persisted = await page.evaluate((id) => { const c = DB.get("knowledgeTrees", "cs").chapters.find(x => x.id === id); return { name: c?.name, kps: c?.kps.map(k => k.name), csChapters: DB.get("knowledgeTrees", "cs").chapters.length }; }, chapter.id);
assert.equal(persisted.name, "持久章节（已编辑）");
assert.deepEqual(persisted.kps, ["持久知识点2", "持久知识点1（编辑）"]);
assert.equal(persisted.csChapters, 10);
assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2), false);
assert.deepEqual(errors, []);

await browser.close();
server.close();
console.log("phase5 knowledge tree tests passed");
