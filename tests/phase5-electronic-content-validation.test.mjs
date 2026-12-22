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
await page.evaluate(async () => { saveS({ mode: "zsb", examDate: "", major: "电子信息工程" }); applyMode("zsb"); setKnowledgeMastery("cs", "cs-ch-1-kp-1", 3); const t = knowledgeTree("cs"), k = t.chapters.find(c => c.id === "cs-ch-1").kps.find(k => k.id === "cs-ch-1-kp-1"); k.favorite = true; k.note = "正常课程笔记"; saveKnowledgeTree("cs", t); await DB.flush(); });
const shape = await page.evaluate(() => {
  const base = defaultElectronicLesson("cs-ch-1-kp-1");
  const bads = [{ ...base, symbols: undefined }, { ...base, example: { ...base.example, steps: "bad" } }, { ...base, example: { ...base.example, question: 123 } }, { ...base, practice: { ...base.practice, analysis: undefined } }, { ...base, diagramKey: "invalid" }, { ...base, symbols: ["ok", 1] }];
  return bads.map(x => isElectronicLessonShape(x));
});
assert.deepEqual(shape, [false, false, false, false, false, false]);

const mismatch = await page.evaluate(() => {
  const docs = {}; DB.cols.forEach(c => docs[c] = DB.raw(c).filter(o => backupAllowed(c, o)));
  const make = () => JSON.parse(JSON.stringify({ app: "kaoyan-desk", version: 1, exportedAt: new Date().toISOString(), docs, photos: [] }));
  const idBad = make(); idBad.docs.electronicLessons.find(x => x.id === "cs-ch-1-kp-1").id = "missing-kp"; let idMsg = ""; try { validateBackup(idBad); } catch (e) { idMsg = e.message; }
  const chapterBad = make(); chapterBad.docs.electronicLessons.find(x => x.id === "cs-ch-1-kp-1").chapterId = "cs-ch-2"; let chapterMsg = ""; try { validateBackup(chapterBad); } catch (e) { chapterMsg = e.message; }
  return { idMsg, chapterMsg };
});
assert.match(mismatch.idMsg, /课程记录与知识点 ID 不匹配/);
assert.match(mismatch.chapterMsg, /课程章节与知识点不匹配/);

const invalidImport = await page.evaluate(async () => {
  const docs = {}; DB.cols.forEach(c => docs[c] = DB.raw(c).filter(o => backupAllowed(c, o)));
  const bad = JSON.parse(JSON.stringify({ app: "kaoyan-desk", version: 1, exportedAt: new Date().toISOString(), docs, photos: [] }));
  delete bad.docs.electronicLessons.find(x => x.id === "cs-ch-1-kp-1").practice.analysis;
  await doImport(JSON.stringify(bad)); await DB.flush();
  const lesson = electronicLesson("cs-ch-1-kp-1"), k = knowledgeTree("cs").chapters.find(c => c.id === "cs-ch-1").kps.find(k => k.id === "cs-ch-1-kp-1");
  return { toast: document.querySelector("#toast")?.textContent || "", valid: isElectronicLessonValid(lesson, "cs-ch-1-kp-1"), note: k.note, favorite: k.favorite, progress: DB.get("progress", "cs-ch-1-kp-1").status };
});
assert.match(invalidImport.toast, /备份文件未通过检查/);
assert.equal(invalidImport.valid, true);
assert.equal(invalidImport.note, "正常课程笔记");
assert.equal(invalidImport.favorite, true);
assert.equal(invalidImport.progress, 3);

const missingDefault = await page.evaluate(async () => { DB.del("electronicLessons", "cs-ch-1-kp-1"); await DB.flush(); ensureElectronicLessons(); const x = DB.get("electronicLessons", "cs-ch-1-kp-1"); return { exists: !!x, valid: isElectronicLessonValid(x, "cs-ch-1-kp-1") }; });
assert.deepEqual(missingDefault, { exists: true, valid: true });

await page.evaluate(async () => {
  DB.put("electronicLessons", { id: "cs-ch-1-kp-2", subj: "cs", explanation: "x", formula: "x", symbols: "bad", example: { question: "x", steps: [], answer: "x" }, practice: { question: "x", answer: "x", analysis: "x" }, updatedAt: Date.now() });
  await DB.flush(); ui.view = "electronic"; render();
});
await page.locator('[data-act="ecOpenLesson"][data-k="cs-ch-1-kp-2"]').click();
assert.match(await page.locator(".sheet").textContent(), /课程内容数据异常/);
await page.locator('[data-act="close"]').first().click();
await page.evaluate(async () => { DB.del("electronicLessons", "cs-ch-1-kp-2"); await DB.flush(); ensureElectronicLessons(); ui.view = "electronic"; render(); });
assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2), false);
assert.deepEqual(errors, []);

await browser.close();
server.close();
console.log("phase5 electronic content validation tests passed");
