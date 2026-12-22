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

async function openPage(options) {
  const context = await browser.newContext(options || {});
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(String(e)));
  await page.goto(url);
  await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
  await page.waitForTimeout(350);
  await page.evaluate(() => { const q = document.querySelector(".quote"); if (q) q.click(); });
  await page.waitForTimeout(500);
  return { context, page, errors };
}

// ---------- Backup safety: bad files must not damage existing data ----------
{
  const { context, page, errors } = await openPage();
  const result = await page.evaluate(async () => {
    DB.put("cards", { id: "safe-card", subj: "math", kind: "formula", chapter: "函数、极限与连续", kp: "重要极限", front: "安全测试卡片", back: "安全答案", createdAt: 1, updatedAt: 1 });
    await DB.flush();
    const c = cardById("safe-card"); cardEnsureReview(c); cardReviewRate("safe-card", 1, true); await DB.flush();
    const before = { cards: allCards().length, logs: cardLogs().length, front: cardById("safe-card").front, stage: cardById("safe-card").reviewStage, logsFront: cardLogs()[0].front };
    const bad = [
      "{broken json",
      JSON.stringify({ app: "kaoyan-desk", version: 1 }),
      JSON.stringify({ app: "other-app", docs: {} }),
      JSON.stringify({ app: "kaoyan-desk", docs: { cards: "not-an-array" } }),
      JSON.stringify({ app: "kaoyan-desk", docs: { cards: [] }, photos: [{ id: "bad", data: "data:image/svg+xml;base64,PHN2Zz4=" }] })
    ];
    const toasts = [];
    for (const text of bad) { await doImport(text); toasts.push(document.querySelector("#toast")?.textContent || ""); }
    const after = { cards: allCards().length, logs: cardLogs().length, front: cardById("safe-card").front, stage: cardById("safe-card").reviewStage, logsFront: cardLogs()[0].front };
    return { before, after, toasts };
  });
  assert.deepEqual(result.after, result.before);
  assert.ok(result.toasts.every(t => /未通过检查|格式不对|太大|不是.*备份文件/.test(t)), JSON.stringify(result.toasts));
  assert.deepEqual(errors, []);
  await context.close();
}

// ---------- Old-version backup compatibility ----------
{
  const { context, page, errors } = await openPage();
  const imported = await page.evaluate(async () => {
    const backup = {
      app: "kaoyan-desk", version: 1, exportedAt: new Date().toISOString(),
      docs: { cards: [{ id: "legacy-card", subj: "math", kind: "concept", chapter: "函数、极限与连续", kp: "极限", front: "旧备份卡片", back: "旧备份答案", createdAt: 1, updatedAt: 1, nextReview: addDays(today(), 1), reviewStage: 0, reviewLog: [{ d: "2020-01-01", rating: 0, stage: 0, next: "2020-01-02", front: "旧备份卡片", subj: "math", chapter: "函数、极限与连续" }, { d: "2020-01-02", rating: 1, stage: 1, next: "2020-01-05", front: "旧备份卡片", subj: "math", chapter: "函数、极限与连续" }] }] },
      photos: []
    };
    await doImport(JSON.stringify(backup)); await DB.flush();
    return { cards: allCards().length, logs: cardLogs().length, hasOld: !!cardById("legacy-card").reviewLog };
  });
  assert.equal(imported.cards, 1);
  assert.equal(imported.logs, 0);
  assert.equal(imported.hasOld, true);

  await page.reload();
  await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
  await page.waitForTimeout(500);
  const migrated = await page.evaluate(() => ({ cards: allCards().length, logs: cardLogs().length, oldGone: !cardById("legacy-card").reviewLog, front: cardLogs()[0].front }));
  assert.equal(migrated.cards, 1);
  assert.equal(migrated.logs, 2);
  assert.equal(migrated.oldGone, true);
  assert.equal(migrated.front, "旧备份卡片");
  assert.deepEqual(errors, []);
  await context.close();
}

// ---------- Mobile regression: card study, refresh, backup restore ----------
{
  const { context, page, errors } = await openPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await page.evaluate(async () => {
    DB.put("cards", { id: "mobile-card", subj: "math", kind: "pitfall", chapter: "函数、极限与连续", kp: "极限计算", front: "手机端卡片", back: "手机端答案", createdAt: Date.now(), updatedAt: Date.now() });
    await DB.flush(); const c = cardById("mobile-card"); cardEnsureReview(c); await DB.flush();
    ui.view = "qbank"; ui.qbankTab = "cards"; ui.cardRandomId = "mobile-card"; render();
  });
  const overflow1 = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
  assert.equal(overflow1, false);
  await page.locator(".flip-card").first().click();
  assert.equal(await page.evaluate(() => document.querySelector(".flip-card")?.classList.contains("flipped")), true);
  await page.locator('[data-act="cardReviewRate"][data-id="mobile-card"][data-v="3"]').click();
  await page.waitForTimeout(150);
  const studied = await page.evaluate(() => ({ stage: cardById("mobile-card").reviewStage, logs: cardLogs().length, overflow: document.documentElement.scrollWidth > window.innerWidth + 2 }));
  assert.equal(studied.stage, 3);
  assert.equal(studied.logs, 1);
  assert.equal(studied.overflow, false);

  const backupText = await page.evaluate(async () => {
    const docs = {}; DB.cols.forEach(c => docs[c] = DB.raw(c).filter(o => backupAllowed(c, o)));
    const photos = await DB.photoAll();
    return JSON.stringify({ app: "kaoyan-desk", version: 1, exportedAt: new Date().toISOString(), docs, photos });
  });
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
  await page.waitForTimeout(500);
  const reopened = await page.evaluate(() => ({ cards: allCards().length, logs: cardLogs().length, stage: cardById("mobile-card").reviewStage }));
  assert.equal(reopened.cards, 1);
  assert.equal(reopened.logs, 1);
  assert.equal(reopened.stage, 3);

  const restored = await page.evaluate(async (text) => {
    for (const col of ["cards", "cardReviewLogs"]) for (const o of DB.raw(col)) if (!o.deleted) DB.del(col, o.id);
    await DB.flush();
    const cleared = { cards: allCards().length, logs: cardLogs().length };
    await doImport(text); await DB.flush();
    return { cleared, cards: allCards().length, logs: cardLogs().length, front: cardById("mobile-card")?.front || "" };
  }, backupText);
  assert.equal(restored.cleared.cards, 0);
  assert.equal(restored.cleared.logs, 0);
  assert.equal(restored.cards, 1);
  assert.equal(restored.logs, 1);
  assert.equal(restored.front, "手机端卡片");
  assert.deepEqual(errors, []);
  await context.close();
}

await browser.close();
server.close();
console.log("phase5 acceptance tests passed");
