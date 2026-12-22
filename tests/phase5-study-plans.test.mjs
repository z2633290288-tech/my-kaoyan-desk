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

await page.evaluate(() => { ui.view = "plan"; ui.planTab = "daily"; render(); });
assert.match(await page.locator("#main").textContent(), /还没有每日学习计划/);

await page.locator('[data-act="studyPlanAdd"]').click();
await page.locator("#spDate").fill(await page.evaluate(() => today()));
await page.locator("#spRepeat").selectOption("daily");
await page.locator("#spSubj").selectOption("math");
await page.locator("#spChapter").fill("函数、极限与连续");
await page.locator("#spKp").fill("极限计算");
await page.locator("#spMinutes").fill("45");
await page.locator("#spGoal").fill("完成极限基础题 10 道");
await page.locator('[data-act="studyPlanSave"]').click();
await page.waitForTimeout(150);
const dailyPlan = await page.evaluate(() => allStudyPlans()[0]);
assert.equal(dailyPlan.subj, "math");
assert.equal(dailyPlan.chapter, "函数、极限与连续");
assert.equal(dailyPlan.kp, "极限计算");
assert.equal(dailyPlan.minutes, 45);
assert.equal(dailyPlan.repeat, "daily");
assert.equal(dailyPlan.goal, "完成极限基础题 10 道");
const generated = await page.evaluate(() => {
  const p = allStudyPlans()[0]; const ts = DB.all("todos").filter(x => x.planId === p.id && x.planDate === today());
  return { count: ts.length, title: ts[0]?.title || "", note: ts[0]?.note || "", minutes: ts[0]?.estimateMin || 0, source: ts[0]?.sourceKey || "", auto: ts[0]?.autoKind || "" };
});
assert.equal(generated.count, 1);
assert.match(generated.title, /函数、极限与连续/);
assert.match(generated.note, /10 道/);
assert.equal(generated.minutes, 45);
assert.equal(generated.source, "plan:" + dailyPlan.id + ":" + (await page.evaluate(() => today())));
assert.equal(generated.auto, "plan");
const noDuplicate = await page.evaluate(() => { const before = DB.all("todos").filter(x => x.autoKind === "plan").length; const created = generatePlanTasks(today()); return { before, created, after: DB.all("todos").filter(x => x.autoKind === "plan").length }; });
assert.equal(noDuplicate.created, 0);
assert.equal(noDuplicate.after, noDuplicate.before);

await page.locator('[data-act="studyPlanEdit"]').first().click();
await page.locator("#spMinutes").fill("60");
await page.locator("#spGoal").fill("完成极限基础题 15 道");
await page.locator('[data-act="studyPlanSave"]').click();
await page.waitForTimeout(120);
assert.equal(await page.evaluate(() => allStudyPlans()[0].minutes), 60);
assert.match(await page.evaluate(() => allStudyPlans()[0].goal), /15 道/);
const updatedTask = await page.evaluate(() => { const p = allStudyPlans()[0]; return DB.all("todos").find(x => x.planId === p.id); });
assert.equal(updatedTask.estimateMin, 60);
assert.match(updatedTask.note, /15 道/);

await page.locator('[data-act="studyPlanAdd"]').click();
await page.locator("#spDate").fill(await page.evaluate(() => today()));
await page.locator("#spRepeat").selectOption("weekly");
await page.locator("#spWeekday").selectOption(await page.evaluate(() => String(new Date(today() + "T00:00:00").getDay())));
await page.locator("#spSubj").selectOption("eng");
await page.locator("#spChapter").fill("基础");
await page.locator("#spMinutes").fill("30");
await page.locator("#spGoal").fill("英语单词复习");
await page.locator('[data-act="studyPlanSave"]').click();
await page.waitForTimeout(120);
assert.equal(await page.evaluate(() => allStudyPlans().length), 2);
assert.equal(await page.evaluate(() => planOccursOn(allStudyPlans().find(p => p.repeat === "weekly"), today())), true);
assert.equal(await page.evaluate(() => DB.all("todos").filter(x => x.autoKind === "plan").length), 2);

const dailyTaskId = await page.evaluate(() => DB.all("todos").find(x => x.planId === allStudyPlans().find(p => p.repeat === "daily").id).id);
await page.evaluate(() => { ui.view = "today"; render(); });
await page.locator(`[data-act="todoDone"][data-id="${dailyTaskId}"]`).click();
const completedTask = await page.evaluate((taskId) => { const x = DB.get("todos", taskId); return { done: x.done, completedAt: x.completedAt || 0 }; }, dailyTaskId);
assert.equal(completedTask.done, true);
assert.ok(completedTask.completedAt > 0);
await page.evaluate(() => { ui.view = "plan"; ui.planTab = "daily"; render(); });

const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
assert.equal(overflow, false);

const backupCheck = await page.evaluate(() => {
  const docs = {}; DB.cols.forEach(c => docs[c] = DB.raw(c).filter(o => backupAllowed(c, o)));
  const data = { app: "kaoyan-desk", version: 1, exportedAt: new Date().toISOString(), docs, photos: [] };
  return { plans: docs.studyPlans.length, parsed: validateBackup(data).records.length };
});
assert.equal(backupCheck.plans, 2);
assert.ok(backupCheck.parsed >= 2);

const restore = await page.evaluate(async () => {
  const docs = {}; DB.cols.forEach(c => docs[c] = DB.raw(c).filter(o => backupAllowed(c, o)));
  const text = JSON.stringify({ app: "kaoyan-desk", version: 1, exportedAt: new Date().toISOString(), docs, photos: [] });
  for (const p of DB.raw("studyPlans")) if (!p.deleted) DB.del("studyPlans", p.id);
  await DB.flush();
  const cleared = DB.all("studyPlans").length;
  await doImport(text); await DB.flush();
  return { cleared, restored: DB.all("studyPlans").length };
});
assert.equal(restore.cleared, 0);
assert.equal(restore.restored, 2);

await page.locator('[data-act="studyPlanDel"]').first().click();
await page.waitForTimeout(120);
assert.equal(await page.evaluate(() => allStudyPlans().length), 1);
assert.equal(await page.evaluate(() => allStudyPlans()[0].repeat), "daily");

await page.reload();
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
await page.waitForTimeout(500);
const persisted = await page.evaluate(() => ({ plans: allStudyPlans().length, minute: allStudyPlans()[0].minutes, daily: allStudyPlans().filter(p => p.repeat === "daily").length }));
assert.equal(persisted.plans, 1);
assert.equal(persisted.minute, 60);
assert.equal(persisted.daily, 1);
assert.deepEqual(errors, []);

await browser.close();
server.close();
console.log("phase5 study plan tests passed");
