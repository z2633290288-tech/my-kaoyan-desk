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
await page.evaluate(async () => { saveS({ mode: "zsb", examDate: "", major: "电子信息工程" }); applyMode("zsb"); await DB.flush(); ui.view = "knowledge"; render(); });
const initial = await page.evaluate(() => ({ versions: knowledgeVersionList().length, math: knowledgeTree("math").chapters[0].name }));
assert.deepEqual(initial, { versions: 1, math: "函数与极限" });
await page.locator('[data-act="ksVersionImport"]').click();

const base = () => ({ math: { chapters: [{ name: "m", kps: [{ name: "mk" }] }] }, eng: { chapters: [] }, pol: { chapters: [] }, cs: { chapters: [] } });
const cases = [
  ["错误 JSON", "{", "JSON 格式不正确"],
  ["null", "null", "顶层必须是对象"],
  ["空对象", "{}", "四科必须包含 chapters"],
  ["缺科目", JSON.stringify({ trees: { math: { chapters: [] }, eng: { chapters: [] }, pol: { chapters: [] } } }), "四科必须包含 chapters"],
  ["kps 非数组", JSON.stringify({ trees: (() => { const x = base(); x.math.chapters[0].kps = "bad"; return x; })() }), "kps 必须是数组"],
  ["章节非对象", JSON.stringify({ trees: (() => { const x = base(); x.math.chapters[0] = null; return x; })() }), "章节必须是对象"],
  ["章节名空", JSON.stringify({ trees: (() => { const x = base(); x.math.chapters[0].name = " "; return x; })() }), "章节名称不能为空"],
  ["知识点名空", JSON.stringify({ trees: (() => { const x = base(); x.math.chapters[0].kps[0].name = ""; return x; })() }), "知识点名称不能为空"],
  ["重复章节 ID", JSON.stringify({ trees: (() => { const x = base(); x.math.chapters = [{ id: "dup-ch", name: "a", kps: [] }, { id: "dup-ch", name: "b", kps: [] }]; return x; })() }), "章节 ID 重复"],
  ["重复知识点 ID", JSON.stringify({ trees: (() => { const x = base(); x.math.chapters[0].kps = [{ id: "dup-kp", name: "a" }, { id: "dup-kp", name: "b" }]; return x; })() }), "知识点 ID 重复"],
  ["章节知识点 ID 冲突", JSON.stringify({ trees: (() => { const x = base(); x.math.chapters[0].id = "same"; x.math.chapters[0].kps[0].id = "same"; return x; })() }), "冲突"],
  ["无效前置知识点", JSON.stringify({ trees: (() => { const x = base(); x.math.chapters[0].kps[0].prereq = ["missing"]; return x; })() }), "前置知识点 ID 不存在"],
  ["自引用前置知识点", JSON.stringify({ trees: (() => { const x = base(); x.math.chapters[0].kps[0].id = "self"; x.math.chapters[0].kps[0].prereq = ["self"]; return x; })() }), "不能将自身设为前置"],
  ["标签类型错误", JSON.stringify({ trees: (() => { const x = base(); x.math.chapters[0].kps[0].tags = "bad"; return x; })() }), "标签必须是数组"],
];
for (const [label, payload, expected] of cases) {
  await page.locator("#ksVersionJson").fill(payload);
  await page.locator('[data-act="ksVersionImportSave"]').click();
  await page.waitForTimeout(60);
  const toast = await page.locator("#toast").textContent();
  assert.match(toast, new RegExp(expected), label);
  assert.equal(await page.evaluate(() => knowledgeVersionList().length), initial.versions, label);
}
assert.equal(await page.evaluate(() => knowledgeTree("math").chapters[0].name), initial.math);
await page.locator('[data-act="close"]').click();
assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2), false);
assert.deepEqual(errors, []);

await browser.close();
server.close();
console.log("phase5 knowledge import validation tests passed");
