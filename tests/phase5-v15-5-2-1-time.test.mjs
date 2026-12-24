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
await page.evaluate(async () => {
  saveS({ mode: "zsb", examDate: "", major: "电子信息工程" });
  applyMode("zsb");
  ui.view = "plan"; ui.planTab = "overall"; ui.overallPeriod = "30"; ui.overallDetailSubj = "";
});
const setup = await page.evaluate(async () => {
  const now = Date.now(), t = today();
  const sess = (id, subj, date, minutes) => DB.put("sessions", { id, subj, date, minutes, createdAt: now, updatedAt: now });
  sess("ov2-math-1", "math", t, 60); sess("ov2-math-2", "math", addDays(t, -3), 30); sess("ov2-math-3", "math", addDays(t, -20), 40); sess("ov2-math-4", "math", addDays(t, -80), 50); sess("ov2-math-5", "math", addDays(t, -120), 70);
  sess("ov2-math-bad", "math", t, -999); sess("ov2-math-huge", "math", t, 5000);
  sess("ov2-math-inf", "math", t, "Infinity"); sess("ov2-math-nan", "math", t, "NaN");
  sess("ov2-eng-1", "eng", t, 20); sess("ov2-eng-2", "eng", addDays(t, -10), 30);
  sess("ov2-cs-1", "cs", t, 30); sess("ov2-cs-2", "cs", addDays(t, -5), 20); sess("ov2-cs-3", "cs", addDays(t, -60), 40);
  sess("ov2-pol-1", "pol", addDays(t, -100), 10);
  await DB.flush();
  render();
  return { period: ui.overallPeriod };
});
await page.waitForTimeout(150);
assert.equal(setup.period, "30");

const stats = await page.evaluate(() => overallSubjectStats());
const by = Object.fromEntries(stats.subjects.map(x => [x.subj, x]));
assert.equal(by.math.totalMinutes, 1690);
assert.equal(by.math.minutes7, 1530);
assert.equal(by.math.minutes30, 1570);
assert.equal(by.math.minutes90, 1620);
assert.equal(by.math.sessions, 6);
assert.equal(by.eng.totalMinutes, 50);
assert.equal(by.eng.minutes7, 20);
assert.equal(by.eng.minutes30, 50);
assert.equal(by.eng.minutes90, 50);
assert.equal(by.cs.totalMinutes, 90);
assert.equal(by.cs.minutes7, 50);
assert.equal(by.cs.minutes30, 50);
assert.equal(by.cs.minutes90, 90);
assert.equal(by.pol.totalMinutes, 10);
assert.equal(by.pol.minutes7, 0);
assert.equal(by.pol.minutes30, 0);
assert.equal(by.pol.minutes90, 0);
assert.equal(stats.total.minutes, 1840);
assert.equal(stats.total.sessions, 12);

let text = await page.locator("#main").textContent();
assert.match(text, /四科学习时间对比/);
assert.match(text, /累计/);
assert.match(text, /最近7天/);
assert.match(text, /最近30天/);
assert.match(text, /最近90天/);
assert.match(text, /占比/);
assert.match(text, /26 时 10 分/);
assert.match(text, /占比 94%/);
assert.match(text, /点击科目名称查看详细学习记录/);

const period = async (p) => { await page.locator(`[data-act="overallPeriod"][data-v="${p}"]`).click(); await page.waitForTimeout(80); return await page.locator("#main").textContent(); };
let ptext = await period("all");
assert.match(ptext, /28 时 10 分/);
assert.match(ptext, /占比 92%/);
ptext = await period("7");
assert.match(ptext, /25 时 30 分/);
assert.match(ptext, /占比 96%/);
ptext = await period("90");
assert.match(ptext, /27 时/);
assert.match(ptext, /暂无数据/);

await page.locator('[data-act="overallSubjectDetail"][data-subj="math"]').click();
await page.waitForTimeout(100);
let detail = await page.locator("#main").textContent();
assert.match(detail, /高等数学 · 最近90天学习记录/);
assert.match(detail, /5 条 · 合计 27 时/);
assert.match(detail, /学习时长 24 时/);
assert.doesNotMatch(detail, /-999/);
await page.locator('[data-act="overallDetailBack"]').click();
await page.waitForTimeout(100);
text = await page.locator("#main").textContent();
assert.match(text, /四科学习时间对比/);

assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2), false);
assert.deepEqual(errors, []);
await browser.close();
server.close();
console.log("phase5 V1.5.5.2.1 time comparison tests passed");
