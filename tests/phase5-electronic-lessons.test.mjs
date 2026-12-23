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
await page.evaluate(async () => { saveS({ mode: "zsb", examDate: "", major: "电子信息工程" }); applyMode("zsb"); await DB.flush(); ui.view = "electronic"; render(); });
assert.equal(await page.evaluate(() => DB.all("electronicLessons").length), 53);
await page.locator('[data-act="ecOpenLesson"][data-k="cs-ch-1-kp-1"]').click();
let sheet = await page.locator(".sheet").textContent();
assert.match(sheet, /电压与电流/);
assert.match(sheet, /解释/);
assert.match(sheet, /公式与符号/);
assert.match(sheet, /I = Q \/ t/);
assert.match(sheet, /基础例题/);
assert.match(sheet, /某导体在 2 s 内/);
assert.match(sheet, /答案：I = 2 A/);
assert.match(sheet, /练习/);
assert.match(sheet, /某导体在 5 s 内/);
assert.doesNotMatch(sheet, /答案：I = Q \/ t = 10 \/ 5 = 2 A/);

await page.locator('[data-act="ecToggleAnswer"]').click();
await page.waitForTimeout(80);
sheet = await page.locator(".sheet").textContent();
assert.match(sheet, /答案：I = Q \/ t = 10 \/ 5 = 2 A/);
assert.match(sheet, /先确认电荷量/);

await page.locator('[data-act="ecSetMastery"][data-v="3"]').click();
await page.waitForTimeout(80);
assert.equal(await page.evaluate(() => DB.get("progress", "cs-ch-1-kp-1").status), 3);
await page.locator('[data-act="ecToggleFavorite"]').click();
await page.waitForTimeout(80);
assert.equal(await page.evaluate(() => knowledgeTree("cs").chapters.find(c => c.id === "cs-ch-1").kps.find(k => k.id === "cs-ch-1-kp-1").favorite), true);
assert.match(await page.locator(".sheet").textContent(), /已收藏/);

await page.locator("#ecLessonNote").fill("电压电流学习笔记");
await page.locator('[data-act="ecSaveLessonNote"]').click();
await page.waitForTimeout(80);
assert.equal(await page.evaluate(() => knowledgeTree("cs").chapters.find(c => c.id === "cs-ch-1").kps.find(k => k.id === "cs-ch-1-kp-1").note), "电压电流学习笔记");

await page.locator("#ecLessonChapter").selectOption("cs-ch-8");
await page.waitForTimeout(80);
assert.match(await page.locator(".sheet").textContent(), /组合逻辑分析/);
assert.match(await page.locator(".sheet").textContent(), /这个知识点的教学内容将在后续阶段补充/);
await page.locator("#ecLessonChapter").selectOption("cs-ch-1");
await page.waitForTimeout(80);
await page.locator('[data-act="close"]').first().click();
await page.locator('[data-act="ecOpenLesson"][data-k="cs-ch-1-kp-5"]').click();
await page.waitForTimeout(80);
assert.match(await page.locator(".sheet").textContent(), /电路的基本组成/);
assert.equal(await page.locator(".lesson-svg svg").count(), 1);
await page.locator('[data-act="close"]').first().click();
assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2), false);

const backup = await page.evaluate(() => {
  const docs = {}; DB.cols.forEach(c => docs[c] = DB.raw(c).filter(o => backupAllowed(c, o)));
  const parsed = validateBackup({ app: "kaoyan-desk", version: 1, exportedAt: new Date().toISOString(), docs, photos: [] });
  return { lessons: docs.electronicLessons.length, parsed: parsed.records.length };
});
assert.equal(backup.lessons, 53);
assert.ok(backup.parsed >= 5);

await page.reload();
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
await page.waitForTimeout(450);
const persisted = await page.evaluate(() => { const k = knowledgeTree("cs").chapters.find(c => c.id === "cs-ch-1").kps.find(k => k.id === "cs-ch-1-kp-1"); return { status: DB.get("progress", "cs-ch-1-kp-1").status, note: k.note, favorite: k.favorite }; });
assert.deepEqual(persisted, { status: 3, note: "电压电流学习笔记", favorite: true });
assert.deepEqual(errors, []);

await browser.close();
server.close();
console.log("phase5 electronic lesson tests passed");
