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

await page.evaluate(async () => {
  saveS({ mode: "zsb", examDate: "", major: "电子信息工程" }); applyMode("zsb");
  DB.put("cards", { id: "ks-card", subj: "cs", kind: "concept", chapter: "电路基础", kp: "电压与电流", front: "电路知识点卡片", back: "答案", reviewStage: 0, reviewLog: [], createdAt: 1, updatedAt: 1 });
  DB.put("questions", { id: "ks-q", subj: "cs", type: "single", chapter: "电路基础", kp: "电压与电流", difficulty: "basic", stem: "知识点错题", options: ["0", "1"], answer: "B", analysis: "", source: "自编题", createdAt: 1, updatedAt: 1 });
  DB.put("qWrong", { id: "ks-q", questionId: "ks-q", subj: "cs", chapter: "电路基础", wrongCount: 2, firstWrongAt: Date.now(), lastWrongAt: Date.now(), note: "", mastered: false, createdAt: Date.now(), updatedAt: Date.now() });
  DB.put("sessions", { id: "ks-session", subj: "cs", date: today(), minutes: 45, from: "09:00", note: "电路基础学习", createdAt: 1, updatedAt: 1 });
  await DB.flush(); ui.view = "knowledge"; render();
});

const csTree = await page.evaluate(() => DB.get("knowledgeTrees", "cs"));
const circuit = csTree.chapters.find(c => c.name === "电路基础");
assert.equal(circuit.id, "cs-ch-1");
await page.locator(`.ks-chapter-status[data-s="cs"][data-c="${circuit.id}"]`).selectOption("2");
await page.waitForTimeout(100);
assert.equal(await page.evaluate((id) => DB.get("knowledgeTrees", "cs").chapters.find(c => c.id === id).status, circuit.id), 2);

await page.locator('.ks-mastery[data-s="cs"][data-k="cs-ch-1-kp-1"]').selectOption("3");
await page.waitForTimeout(80);
await page.locator('.ks-mastery[data-s="cs"][data-k="cs-ch-1-kp-2"]').selectOption("1");
await page.waitForTimeout(80);
await page.locator('.ks-mastery[data-s="cs"][data-k="cs-ch-1-kp-3"]').selectOption("2");
await page.waitForTimeout(80);
const mastery = await page.evaluate(async () => {
  const p = DB.get("progress", "cs-ch-1-kp-3"); p.nextReview = today(); DB.put("progress", p); await DB.flush();
  const s = knowledgeTreeStats("cs", knowledgeTree("cs"));
  return { s, p1: DB.get("progress", "cs-ch-1-kp-1"), p2: DB.get("progress", "cs-ch-1-kp-2") };
});
assert.equal(mastery.p1.status, 3);
assert.ok(mastery.p1.updatedAt > 0);
assert.equal(mastery.p2.status, 1);
assert.equal(mastery.s.learned, 3);
assert.equal(mastery.s.weak, 1);
assert.equal(mastery.s.due, 1);
assert.equal(mastery.s.unlearned, 71);

await page.locator("#ksStatusFilter").selectOption("2");
await page.waitForTimeout(80);
assert.equal(await page.locator(".ks-chapter").count(), 1);
await page.locator("#ksStatusFilter").selectOption("all");
await page.waitForTimeout(80);
await page.locator("#ksMasteryFilter").selectOption("due");
await page.waitForTimeout(80);
assert.equal(await page.locator(".ks-kp").count(), 1);
await page.locator("#ksMasteryFilter").selectOption("all");
await page.waitForTimeout(80);

await page.evaluate(() => { ui.view = "home"; render(); });
const homeText = await page.locator("#main").textContent();
assert.match(homeText, /四科知识体系进度/);
assert.match(homeText, /电子技术基础/);
assert.match(homeText, /3 \/ 74/);
assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2), false);

await page.evaluate(() => { ui.view = "knowledge"; ui.ksEdit = true; render(); });
await page.locator('[data-act="ksLinks"][data-s="cs"][data-c="cs-ch-1"][data-k="cs-ch-1-kp-4"]').click();
await page.locator("#ksNote").fill("这是知识点学习笔记");
await page.locator("#ksCards").selectOption(["ks-card"]);
await page.locator("#ksWrongs").selectOption(["ks-q"]);
await page.locator("#ksSessions").selectOption(["ks-session"]);
await page.locator('[data-act="ksLinksSave"]').click();
await page.waitForTimeout(100);
const linked = await page.evaluate(() => { const k = DB.get("knowledgeTrees", "cs").chapters.find(c => c.id === "cs-ch-1").kps.find(x => x.id === "cs-ch-1-kp-4"); return { note: k.note, cards: k.cardIds, wrongs: k.wrongIds, sessions: k.sessionIds }; });
assert.equal(linked.note, "这是知识点学习笔记");
assert.deepEqual(linked.cards, ["ks-card"]);
assert.deepEqual(linked.wrongs, ["ks-q"]);
assert.deepEqual(linked.sessions, ["ks-session"]);

await page.locator('[data-act="ksLinks"][data-s="cs"][data-c="cs-ch-1"][data-k="cs-ch-1-kp-4"]').click();
assert.match(await page.locator(".sheet").textContent(), /电路知识点卡片/);
await page.locator('[data-act="ksJump"][data-kind="card"][data-id="ks-card"]').click();
assert.equal(await page.evaluate(() => ui.view), "qbank");
assert.equal(await page.evaluate(() => ui.qbankTab), "cards");
await page.evaluate(() => { ui.view = "knowledge"; render(); });
await page.locator('[data-act="ksLinks"][data-s="cs"][data-c="cs-ch-1"][data-k="cs-ch-1-kp-4"]').click();
await page.locator('[data-act="ksJump"][data-kind="wrong"][data-id="ks-q"]').click();
assert.equal(await page.evaluate(() => ui.view), "mistakes");
await page.evaluate(() => { ui.view = "knowledge"; render(); });
await page.locator('[data-act="ksLinks"][data-s="cs"][data-c="cs-ch-1"][data-k="cs-ch-1-kp-4"]').click();
await page.locator('[data-act="ksJump"][data-kind="session"][data-id="ks-session"]').click();
assert.equal(await page.evaluate(() => ui.view), "stats");
await page.evaluate(() => { ui.view = "knowledge"; render(); });

const backup = await page.evaluate(() => {
  const docs = {}; DB.cols.forEach(c => docs[c] = DB.raw(c).filter(o => backupAllowed(c, o)));
  const parsed = validateBackup({ app: "kaoyan-desk", version: 1, exportedAt: new Date().toISOString(), docs, photos: [] });
  const kp = docs.knowledgeTrees.find(x => x.id === "cs").chapters.find(c => c.id === "cs-ch-1").kps.find(k => k.id === "cs-ch-1-kp-4");
  return { trees: docs.knowledgeTrees.length, note: kp.note, cards: kp.cardIds.length, parsed: parsed.records.length };
});
assert.equal(backup.trees, 4);
assert.equal(backup.note, "这是知识点学习笔记");
assert.equal(backup.cards, 1);
assert.ok(backup.parsed >= 4);

await page.reload();
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
await page.waitForTimeout(450);
const persisted = await page.evaluate(() => {
  const t = DB.get("knowledgeTrees", "cs"), c = t.chapters.find(x => x.id === "cs-ch-1"), k = c.kps.find(x => x.id === "cs-ch-1-kp-4");
  return { status: c.status, mastery: DB.get("progress", "cs-ch-1-kp-1").status, note: k.note, cardIds: k.cardIds, wrongIds: k.wrongIds, sessionIds: k.sessionIds };
});
assert.equal(persisted.status, 2);
assert.equal(persisted.mastery, 3);
assert.equal(persisted.note, "这是知识点学习笔记");
assert.deepEqual(persisted.cardIds, ["ks-card"]);
assert.deepEqual(persisted.wrongIds, ["ks-q"]);
assert.deepEqual(persisted.sessionIds, ["ks-session"]);

await page.evaluate(() => { ui.view = "knowledge"; render(); });
await page.evaluate(() => { ui.ksEdit = true; render(); });
await page.locator('[data-act="ksKpDel"][data-s="cs"][data-c="cs-ch-1"][data-k="cs-ch-1-kp-4"]').click();
await page.waitForTimeout(100);
const deleted = await page.evaluate(() => ({ kp: !!DB.get("knowledgeTrees", "cs").chapters.find(c => c.id === "cs-ch-1").kps.find(k => k.id === "cs-ch-1-kp-4"), card: !!DB.get("cards", "ks-card"), wrong: !!DB.get("qWrong", "ks-q"), session: !!DB.get("sessions", "ks-session") }));
assert.deepEqual(deleted, { kp: false, card: true, wrong: true, session: true });
assert.deepEqual(errors, []);

await browser.close();
server.close();
console.log("phase5 knowledge mastery tests passed");
