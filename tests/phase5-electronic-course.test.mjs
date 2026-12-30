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
await page.evaluate(async () => { saveS({ mode: "zsb", examDate: "", major: "电子信息工程" }); applyMode("zsb"); setKnowledgeMastery("cs", "cs-ch-1-kp-1", 3); setKnowledgeMastery("cs", "cs-ch-1-kp-2", 1); await DB.flush(); ui.view = "electronic"; render(); });
assert.match(await page.locator("#main").textContent(), /电子技术基础 · 从零开始/);
assert.equal(await page.locator(".ec-chapter").count(), 17);
assert.match(await page.locator("#main").textContent(), /课程完成率/);
assert.match(await page.locator("#main").textContent(), /2 \/ 78/);
assert.match(await page.locator(".ec-chapter[data-ec-chapter='cs-ch-1']").textContent(), /2 \/ 3 已学 · 67%/);
assert.match(await page.locator(".ec-chapter[data-ec-chapter='cs-ch-1']").textContent(), /零基础入门/);
assert.match(await page.locator(".ec-chapter[data-ec-chapter='cs-ch-1']").textContent(), /简单/);
assert.equal(await page.evaluate(() => knowledgeKpStatus("cs", { id: "cs-ch-1-kp-1", name: "电压与电流" })), 3);
assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2), false);

await page.locator('[data-act="ecToggle"][data-c="cs-ch-1"]').click();
assert.equal(await page.evaluate(() => ui.ecClosed.has("cs-ch-1")), true);
assert.equal(await page.locator(".ec-chapter[data-ec-chapter='cs-ch-1'] .ec-kp").count(), 0);
await page.locator('[data-act="ecToggle"][data-c="cs-ch-1"]').click();
assert.equal(await page.evaluate(() => ui.ecClosed.has("cs-ch-1")), false);

await page.locator("#ecq").fill("放大电路");
await page.waitForTimeout(100);
const search = await page.locator("#main").textContent();
assert.match(search, /第一章 绪论/);
assert.match(search, /放大电路模型/);
assert.doesNotMatch(search, /第十七章 时序逻辑电路/);
await page.locator("#ecq").fill("");
await page.waitForTimeout(100);

await page.reload();
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
await page.waitForTimeout(450);
assert.equal(await page.evaluate(() => knowledgeKpStatus("cs", { id: "cs-ch-1-kp-1", name: "电压与电流" })), 3);
assert.equal(await page.evaluate(() => knowledgeKpStatus("cs", { id: "cs-ch-1-kp-2", name: "放大电路模型" })), 1);
assert.deepEqual(errors, []);

await browser.close();
server.close();
console.log("phase5 electronic course tests passed");
