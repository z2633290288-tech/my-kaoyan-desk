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
const context = await browser.newContext();
const page = await context.newPage();
const errors = [];
page.on("pageerror", e => errors.push(String(e)));
await page.goto(url);
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
await page.waitForTimeout(350);
await page.evaluate(() => { const q = document.querySelector(".quote"); if (q) q.click(); });
await page.waitForTimeout(500);

const seeded = await page.evaluate(async () => {
  for (const [id, name] of [["edge-a", "任务A"], ["edge-b", "任务B"], ["edge-c", "任务C"]]) {
    DB.put("studyPlans", { id, date: today(), subj: "math", chapter: name, kp: "知识点", minutes: 30, goal: name, repeat: "none", weekday: 0, createdAt: Date.now(), updatedAt: Date.now() });
  }
  await DB.flush();
  const created = generatePlanTasks(today());
  return { created, tasks: DB.all("todos").filter(x => x.autoKind === "plan").map(x => ({ id: x.id, planId: x.planId })) };
});
assert.equal(seeded.created, 3);

const deleted = await page.evaluate(async () => {
  const t = DB.all("todos").find(x => x.planId === "edge-b"); DB.del("todos", t.id); await DB.flush();
  const created = generatePlanTasks(today());
  return { created, active: DB.all("todos").filter(x => x.planId === "edge-b").length, raw: !!DB.raw("todos").find(x => x.planId === "edge-b") };
});
assert.equal(deleted.created, 0);
assert.equal(deleted.active, 0);
assert.equal(deleted.raw, true);

await page.reload();
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
await page.waitForTimeout(450);
const afterReloadDelete = await page.evaluate(() => ({ active: DB.all("todos").filter(x => x.planId === "edge-b").length, raw: !!DB.raw("todos").find(x => x.planId === "edge-b") }));
assert.equal(afterReloadDelete.active, 0);
assert.equal(afterReloadDelete.raw, true);

const taskA = await page.evaluate(() => DB.all("todos").find(x => x.planId === "edge-a").id);
await page.evaluate(() => { ui.view = "today"; render(); });
await page.locator(`[data-act="todoDone"][data-id="${taskA}"]`).click();
const completedA = await page.evaluate((id) => { const t = DB.get("todos", id); return { done: t.done, completedAt: t.completedAt || 0 }; }, taskA);
assert.equal(completedA.done, true);
assert.ok(completedA.completedAt > 0);

const protectedA = await page.evaluate(async () => {
  const p = DB.get("studyPlans", "edge-a"); p.minutes = 99; p.goal = "不应覆盖已完成任务"; p.updatedAt = Date.now(); DB.put("studyPlans", p); await DB.flush();
  generatePlanTasks(today()); await DB.flush();
  const t = DB.all("todos").find(x => x.planId === "edge-a");
  return { done: t.done, minutes: t.estimateMin, note: t.note };
});
assert.equal(protectedA.done, true);
assert.equal(protectedA.minutes, 30);
assert.equal(protectedA.note, "任务A");

const deferred = await page.evaluate(async () => {
  const t = DB.all("todos").find(x => x.planId === "edge-c"); t.date = addDays(today(), 1); DB.put("todos", t); await DB.flush();
  const created = generatePlanTasks(today());
  return { created, date: t.date, id: t.id, count: DB.all("todos").filter(x => x.planId === "edge-c").length };
});
assert.equal(deferred.created, 0);
assert.equal(deferred.date, await page.evaluate(() => addDays(today(), 1)));
assert.equal(deferred.count, 1);

await page.reload();
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
await page.waitForTimeout(450);
const afterReloadDefer = await page.evaluate((id) => { const tasks = DB.all("todos").filter(x => x.planId === "edge-c"); return { count: tasks.length, date: tasks[0]?.date || "", id: tasks[0]?.id || "" }; }, deferred.id);
assert.equal(afterReloadDefer.count, 1);
assert.equal(afterReloadDefer.date, deferred.date);
assert.equal(afterReloadDefer.id, deferred.id);
assert.deepEqual(errors, []);

await browser.close();
server.close();
console.log("phase5 plan task edge tests passed");
