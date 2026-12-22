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

await page.evaluate(() => { ui.view = "qbank"; ui.qbankTab = "cards"; render(); });
assert.match(await page.locator("#main").textContent(), /还没有记忆卡片/);

await page.locator('[data-act="cardAdd"]').click();
await page.locator("#cSubj").selectOption("math");
await page.locator("#cKind").selectOption("formula");
await page.locator("#cChapter").fill("函数、极限与连续");
await page.locator("#cKp").fill("重要极限");
await page.locator("#cFront").fill("重要极限是什么？");
await page.locator("#cBack").fill("lim x→0 sin(x)/x = 1");
await page.locator('[data-act="cardSave"]').click();
await page.waitForTimeout(150);
const created = await page.evaluate(() => allCards()[0]);
assert.equal(created.subj, "math");
assert.equal(created.kind, "formula");
assert.equal(created.nextReview, await page.evaluate(() => addDays(today(), 1)));

await page.locator('[data-act="cardEdit"]').first().click();
await page.locator("#cBack").fill("lim x→0 sin(x)/x = 1（重要极限）");
await page.locator('[data-act="cardSave"]').click();
assert.match(await page.evaluate(() => cardById(allCards()[0].id).back), /重要极限/);

await page.locator('[data-act="cardRandom"]').click();
const random = await page.evaluate(() => ({ id: ui.cardRandomId, text: document.querySelector("#main").textContent }));
assert.equal(random.id, created.id);
assert.match(random.text, /重要极限是什么/);

await page.locator(`[data-act="cardReviewRate"][data-id="${created.id}"][data-v="1"]`).first().click();
const reviewed = await page.evaluate(() => { const c = cardById(allCards()[0].id); const logs = cardLogs(); return { stage: c.reviewStage, days: daysBetween(today(), c.nextReview), logs: logs.length, snapshot: logs[0].front }; });
assert.equal(reviewed.stage, 1);
assert.equal(reviewed.days, 3);
assert.equal(reviewed.logs, 1);
assert.equal(reviewed.snapshot, "重要极限是什么？");

const duplicate = await page.evaluate(() => { const c = cardById(allCards()[0].id); const before = cardLogs().length; const ok = cardReviewRate(c.id, 0); return { ok, before, after: cardLogs().length }; });
assert.equal(duplicate.ok, false);
assert.equal(duplicate.after, duplicate.before);

const allIntervals = await page.evaluate(async () => {
  const out = [];
  [0, 1, 2, 3, 3].forEach(r => { cardReviewRate(allCards()[0].id, r, true); const c = cardById(allCards()[0].id); out.push({ stage: c.reviewStage, days: daysBetween(today(), c.nextReview) }); });
  await DB.flush();
  return out;
});
assert.deepEqual(allIntervals.map(x => x.days), [1, 3, 7, 15, 30]);
assert.deepEqual(allIntervals.map(x => x.stage), [0, 1, 2, 3, 4]);

await page.locator("#cSearch").fill("重要极限");
await page.waitForTimeout(150);
assert.match(await page.locator("#main").textContent(), /重要极限是什么/);

const backupCheck = await page.evaluate(() => {
  const docs = {}; DB.cols.forEach(c => docs[c] = DB.raw(c).filter(o => backupAllowed(c, o)));
  const data = { app: "kaoyan-desk", version: 1, exportedAt: new Date().toISOString(), docs, photos: [] };
  const parsed = validateBackup(data);
  return { cards: docs.cards.length, logs: docs.cardReviewLogs.length, parsed: parsed.records.length };
});
assert.equal(backupCheck.cards, 1);
assert.equal(backupCheck.logs, 6);
assert.ok(backupCheck.parsed >= 1);

const restoreCycle = await page.evaluate(async () => {
  const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nQAAAABJRU5ErkJggg==";
  await DB.photoPut("cbackup", PNG);
  const docs = {}; DB.cols.forEach(c => docs[c] = DB.raw(c).filter(o => backupAllowed(c, o)));
  const photos = await DB.photoAll();
  const backupText = JSON.stringify({ app: "kaoyan-desk", version: 1, exportedAt: new Date().toISOString(), docs, photos });
  const before = { cards: allCards().length, logs: cardLogs().length, photos: photos.length, front: allCards()[0]?.front || "", logFront: cardLogs()[0]?.front || "", stage: allCards()[0]?.reviewStage || 0 };
  for (const c of DB.cols) for (const o of DB.raw(c)) if (!o.deleted) DB.del(c, o.id);
  await DB.photoClear();
  await DB.flush();
  const cleared = { cards: allCards().length, logs: cardLogs().length, photos: (await DB.photoAll()).length };
  await doImport(backupText); await DB.flush();
  const afterPhotos = await DB.photoAll();
  const after = { cards: allCards().length, logs: cardLogs().length, photos: afterPhotos.length, photoData: await DB.photoGet("cbackup"), front: allCards()[0]?.front || "", logFront: cardLogs()[0]?.front || "", stage: allCards()[0]?.reviewStage || 0 };
  return { before, cleared, after };
});
assert.equal(restoreCycle.cleared.cards, 0);
assert.equal(restoreCycle.cleared.logs, 0);
assert.equal(restoreCycle.cleared.photos, 0);
assert.equal(restoreCycle.after.cards, restoreCycle.before.cards);
assert.equal(restoreCycle.after.logs, restoreCycle.before.logs);
assert.equal(restoreCycle.after.photos, restoreCycle.before.photos);
assert.equal(restoreCycle.after.photoData, "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nQAAAABJRU5ErkJggg==");
assert.equal(restoreCycle.after.front, restoreCycle.before.front);
assert.equal(restoreCycle.after.logFront, restoreCycle.before.logFront);
assert.equal(restoreCycle.after.stage, restoreCycle.before.stage);

await page.reload();
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
await page.waitForTimeout(500);
const persisted = await page.evaluate(() => { const c = allCards()[0]; return { cards: allCards().length, stage: c.reviewStage, logs: cardLogs().length, back: c.back }; });
assert.equal(persisted.cards, 1);
assert.equal(persisted.stage, 4);
assert.equal(persisted.logs, 6);
assert.match(persisted.back, /重要极限/);

await page.evaluate(() => { ui.view = "qbank"; ui.qbankTab = "cardHistory"; render(); });
assert.match(await page.locator("#main").textContent(), /卡片复习历史/);
assert.match(await page.locator("#main").textContent(), /重要极限是什么/);

await page.evaluate(async () => {
  DB.put("cards", { id: "card2", subj: "math", kind: "concept", chapter: "函数、极限与连续", kp: "连续性", front: "第二张卡片", back: "第二张答案", createdAt: Date.now(), updatedAt: Date.now() });
  await DB.flush(); const c = cardById("card2"); cardEnsureReview(c); await DB.flush();
  ui.view = "qbank"; ui.qbankTab = "cards"; ui.cardRandomId = ""; render();
});
await page.locator('[data-act="cardStart"][data-v="random"]').click();
assert.equal(await page.evaluate(() => ui.cardRun.ids.length), 2);
await page.locator('[data-act="cardRunEnd"]').click();
await page.locator('[data-act="cardStart"][data-v="unmastered"]').click();
assert.deepEqual(await page.evaluate(() => ui.cardRun.ids), ["card2"]);
await page.locator('[data-act="cardRunEnd"]').click();
await page.locator('[data-act="cardStart"][data-v="sequence"]').click();
assert.equal(await page.evaluate(() => ui.cardRun.ids.length), 2);
assert.match(await page.locator("#main").textContent(), /1 \/ 2/);
await page.locator('[data-act="cardNext"]').click();
assert.equal(await page.evaluate(() => ui.cardRun.index), 1);
await page.locator('[data-act="cardPrev"]').click();
assert.equal(await page.evaluate(() => ui.cardRun.index), 0);
await page.locator(".flip-card").first().focus();
await page.locator(".flip-card").first().press("Enter");
assert.equal(await page.evaluate(() => document.querySelector(".flip-card")?.classList.contains("flipped")), true);
await page.locator('[data-act="cardRunEnd"]').click();

await page.locator("#cFilterMastery").selectOption("open");
await page.waitForTimeout(100);
const openCards = await page.locator("#main").textContent();
assert.match(openCards, /第二张卡片/);
assert.doesNotMatch(openCards, /重要极限是什么/);

await page.locator("#cFilterMastery").selectOption("all");
await page.waitForTimeout(100);
await page.evaluate(() => { ui.view = "qbank"; ui.qbankTab = "cards"; render(); });
await page.locator('[data-act="cardDel"]').first().click();
await page.locator('[data-act="cardDel"]').first().click();
assert.equal(await page.evaluate(() => allCards().length), 0);
assert.ok(await page.evaluate(() => cardLogs().length >= 6));
assert.ok(await page.evaluate(() => cardStats().streak >= 1));

const migration = await page.evaluate(async () => {
  const longId = "c" + "x".repeat(180);
  DB.put("cards", { id: longId, subj: "math", kind: "concept", chapter: "函数、极限与连续", kp: "极限", front: "迁移卡片", back: "迁移答案", reviewLog: [{ d: "2020-01-01", rating: 0, stage: 0, next: "2020-01-02" }, { d: "2020-01-02", rating: 1, stage: 1, next: "2020-01-05" }], createdAt: Date.now(), updatedAt: Date.now() });
  await DB.flush();
  const before = cardLogs().length;
  await ensureCardReviewLogs(); await DB.flush();
  const after1 = cardLogs().length;
  const c = cardById(longId);
  await ensureCardReviewLogs(); await DB.flush();
  const after2 = cardLogs().length;
  const logs = cardLogs().filter(l => l.cardId === longId);
  const maxId = Math.max(0, ...logs.map(l => l.id.length));
  const oldGone = !c.reviewLog;
  DB.del("cards", longId); await DB.flush();
  return { before, after1, after2, oldGone, maxId, logs: logs.length, front: logs[0]?.front || "" };
});
assert.equal(migration.after1, migration.before + 2);
assert.equal(migration.after2, migration.after1);
assert.equal(migration.oldGone, true);
assert.equal(migration.logs, 2);
assert.ok(migration.maxId <= 128);
assert.equal(migration.front, "迁移卡片");
assert.deepEqual(errors, []);

await browser.close();
server.close();
console.log("phase5 cards tests passed");
