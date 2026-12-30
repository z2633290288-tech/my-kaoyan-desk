// V1.6.19 表单控件样式统一：普通 input（无 type）、密码、时间、禁用输入、下拉框和复选框在各页面外观一致。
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
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await context.newPage();
const errors = [];
page.on("pageerror", e => errors.push(String(e)));
await page.goto(url);
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
await page.waitForTimeout(350);
await page.evaluate(() => { const q = document.querySelector(".quote"); if (q) q.click(); });
await page.waitForTimeout(500);

const probe = () => {
  const info = el => {
    const cs = getComputedStyle(el); const r = el.getBoundingClientRect();
    return { h: Math.round(r.height), w: Math.round(r.width), top: Math.round(r.top), left: Math.round(r.left), bw: parseFloat(cs.borderTopWidth), bc: cs.borderTopColor, bg: cs.backgroundColor, radius: parseFloat(cs.borderTopLeftRadius) };
  };
  return { info };
};

// ---------- 设置页：云同步、局域网互传、自动化与提醒 ----------
await page.evaluate(() => go("setup"));
await page.waitForTimeout(900);
const setup = await page.evaluate((probeSrc) => {
  const info = new Function("return (" + probeSrc + ")()")();
  const ids = ["syUser", "syPass", "sySecret", "syEnv", "syKey", "lanName", "autoTime"];
  const fields = {};
  for (const id of ids) { const el = document.getElementById(id); fields[id] = el ? info.info(el) : null; }
  const boxes = ["syAuto", "lanAuto", "autoEnabled", "autoOverdue", "autoReview"].map(id => {
    const el = document.getElementById(id); if (!el) return null; const cs = getComputedStyle(el); const r = el.getBoundingClientRect();
    return { id, appearance: cs.appearance, w: Math.round(r.width), h: Math.round(r.height), bw: parseFloat(cs.borderTopWidth), bg: cs.backgroundColor };
  });
  return { fields, boxes, cardText: document.querySelector("#lanCard")?.textContent || "" };
}, "(" + probe.toString() + ")");
for (const id of ["syUser", "syPass", "sySecret", "syEnv", "syKey", "lanName", "autoTime"]) {
  const f = setup.fields[id];
  assert.ok(f, "缺少字段 " + id);
  assert.ok(f.h >= 43 && f.h <= 47, id + " 高度不一致: " + f.h);
  assert.ok(f.bw >= 1, id + " 缺少边框: " + JSON.stringify(f));
  assert.ok(f.bc === "rgb(42, 36, 48)", id + " 边框颜色不是主题墨色: " + f.bc);
  assert.ok(f.bg === "rgb(255, 253, 248)", id + " 背景不是输入框底色: " + f.bg);
  assert.ok(Math.abs(f.radius - 10) < 0.6, id + " 圆角不是 10px: " + f.radius);
}
for (const b of setup.boxes) {
  assert.ok(b, "缺少复选框");
  assert.equal(b.appearance, "none", b.id + " 仍是浏览器默认复选框");
  assert.equal(b.w, 18, b.id + " 宽度"); assert.equal(b.h, 18, b.id + " 高度");
  assert.ok(b.bw >= 1, b.id + " 缺少复选框边框");
}
assert.match(setup.cardText, /局域网互传/);
assert.match(setup.cardText, /自动同步（两台都打开应用并连同一 Wi-Fi 时自动合并，不用进设置页）/);

// ---------- 院校页：阶段目标输入、日期与按钮同一行对齐 ----------
await page.evaluate(() => go("school"));
await page.waitForTimeout(900);
const goal = await page.evaluate((probeSrc) => {
  const info = new Function("return (" + probeSrc + ")()")();
  const q = s => { const el = document.querySelector(s); return el ? Object.assign({ el: undefined }, info.info(el)) : null; };
  const title = q("#goalTitle"), date = q("#goalDate"), btn = q('[data-act="goalAdd"]');
  return { title, date, btn, rowOverflow: document.documentElement.scrollWidth - window.innerWidth };
}, "(" + probe.toString() + ")");
assert.ok(goal.title && goal.date && goal.btn);
for (const [k, v] of Object.entries({ title: goal.title, date: goal.date })) {
  assert.ok(v.h >= 43 && v.h <= 47, k + " 高度 " + v.h);
  assert.ok(v.bw >= 1 && v.bc === "rgb(42, 36, 48)", k + " 边框 " + JSON.stringify(v));
  assert.ok(v.bg === "rgb(255, 253, 248)", k + " 背景 " + v.bg);
}
assert.ok(Math.abs(goal.title.top - goal.date.top) <= 3, "标题输入和日期不在同一行: " + JSON.stringify(goal));
assert.ok(Math.abs(goal.btn.h - 44) <= 3, "添加按钮高度偏差过大: " + goal.btn.h);
assert.ok(goal.title.w > 300, "标题输入宽度没有撑开: " + goal.title.w);
assert.equal(goal.rowOverflow, 0);

// ---------- 题库页：搜索框与筛选下拉框统一，两列排版均衡 ----------
await page.evaluate(() => go("qbank"));
await page.waitForTimeout(900);
const bank = await page.evaluate((probeSrc) => {
  const info = new Function("return (" + probeSrc + ")()")();
  const q = s => { const el = document.querySelector(s); return el ? info.info(el) : null; };
  const search = q("#qSearch"), subj = q("#qFilterSubj"), chapter = q("#qFilterChapter"), diff = q("#qFilterDifficulty"), type = q("#qFilterType");
  const grid = document.querySelector("#qSearch").closest(".grid");
  const searchLabel = document.querySelector("#qSearch").closest("label");
  return { search, subj, chapter, diff, type, gridW: Math.round(grid.getBoundingClientRect().width), searchLabelW: Math.round(searchLabel.getBoundingClientRect().width), subjTop: subj.top, chapterTop: chapter.top, diffTop: diff.top, typeTop: type.top, overflow: document.documentElement.scrollWidth - window.innerWidth };
}, "(" + probe.toString() + ")");
for (const [k, v] of Object.entries({ search: bank.search, subj: bank.subj, chapter: bank.chapter, diff: bank.diff, type: bank.type })) {
  assert.ok(v, "缺少筛选控件 " + k);
  assert.ok(v.h >= 43 && v.h <= 47, k + " 高度 " + v.h);
  assert.ok(v.bw >= 1 && v.bc === "rgb(42, 36, 48)", k + " 边框 " + JSON.stringify(v));
  assert.ok(v.bg === "rgb(255, 253, 248)", k + " 背景 " + v.bg);
  assert.ok(Math.abs(v.radius - 10) < 0.6, k + " 圆角 " + v.radius);
}
assert.ok(Math.abs(bank.subjTop - bank.chapterTop) <= 2, "科目与章节不在同一行");
assert.ok(Math.abs(bank.diffTop - bank.typeTop) <= 2, "难度与题型不在同一行");
assert.ok(bank.diffTop > bank.subjTop + 40, "题型没有排到难度同一行");
assert.ok(bank.searchLabelW > bank.gridW * 0.9, "搜索题目没有占满整行: " + bank.searchLabelW + "/" + bank.gridW);
assert.equal(bank.overflow, 0);

// ---------- 收藏页：搜索框统一、题目卡片之间与搜索框有间距 ----------
await page.evaluate(() => {
  DB.put("questions", { id: "vf-1", subj: "eng", type: "single", chapter: "词汇", kp: "核心词", difficulty: "basic", stem: "Choose the closest meaning of “essential”.", options: ["A", "B"], answer: "A", analysis: "", source: "自测", favorite: true, createdAt: Date.now() });
  DB.put("questions", { id: "vf-2", subj: "cs", type: "single", chapter: "放大电路", kp: "静态工作点", difficulty: "medium", stem: "共射放大电路静态工作点的主要作用是？", options: ["A", "B"], answer: "A", analysis: "", source: "自测", favorite: true, createdAt: Date.now() });
  ui.qbankTab = "favorites"; render();
});
await page.waitForSelector("#qFavSearch");
await page.waitForTimeout(250);
const fav = await page.evaluate((probeSrc) => {
  const info = new Function("return (" + probeSrc + ")()")();
  const inp = document.querySelector("#qFavSearch");
  const list = document.querySelector(".q-list");
  const cards = list ? [...list.children] : [];
  const gap = cards.length > 1 ? Math.round(cards[1].getBoundingClientRect().top - cards[0].getBoundingClientRect().bottom) : null;
  const gapTop = cards.length ? Math.round(cards[0].getBoundingClientRect().top - inp.getBoundingClientRect().bottom) : null;
  return { input: info.info(inp), listGap: list ? getComputedStyle(list).rowGap : null, marginTop: list ? getComputedStyle(list).marginTop : null, cardCount: cards.length, gap, gapTop, overflow: document.documentElement.scrollWidth - window.innerWidth };
}, "(" + probe.toString() + ")");
assert.ok(fav.input.h >= 43 && fav.input.h <= 47, "收藏搜索框高度 " + fav.input.h);
assert.ok(fav.input.bc === "rgb(42, 36, 48)" && fav.input.bw >= 1, "收藏搜索框边框 " + JSON.stringify(fav.input));
assert.equal(fav.cardCount, 2);
assert.equal(fav.listGap, "12px");
assert.ok(parseFloat(fav.marginTop) >= 10, "搜索框与卡片间距 " + fav.marginTop);
assert.ok(fav.gap >= 10, "题目卡片之间没有间距: " + fav.gap);
assert.ok(fav.gapTop >= 10, "搜索框与第一张卡片没有间距: " + fav.gapTop);
assert.equal(fav.overflow, 0);

// ---------- 电子技术模拟考试：禁用输入框与可编辑控件外观一致（仅底色不同） ----------
await page.evaluate(() => { ui.qbankTab = "eexam"; render(); });
await page.waitForTimeout(350);
const exam = await page.evaluate((probeSrc) => {
  const info = new Function("return (" + probeSrc + ")()")();
  const card = [...document.querySelectorAll(".card")].find(c => c.textContent.includes("电子技术模拟考试"));
  if (!card) return null;
  const rows = [...card.querySelectorAll("input, select")].filter(e => e.offsetParent).map(e => {
    const i = info.info(e); return { tag: e.tagName, id: e.id || "", type: e.type || "", disabled: !!e.disabled, ...i };
  });
  const btns = [...card.querySelectorAll("button")].filter(e => e.offsetParent).map(e => ({ text: e.textContent.trim().slice(0, 6), ...info.info(e) }));
  return { rows, btns, overflow: document.documentElement.scrollWidth - window.innerWidth };
}, "(" + probe.toString() + ")");
assert.ok(exam && exam.rows.length >= 4, "模拟考试表单未渲染");
for (const r of exam.rows) {
  assert.ok(r.h >= 43 && r.h <= 47, "模拟考试控件高度 " + JSON.stringify(r));
  assert.ok(r.bw >= 1 && r.bc === "rgb(42, 36, 48)", "模拟考试控件边框 " + JSON.stringify(r));
  assert.ok(Math.abs(r.radius - 10) < 0.6, "模拟考试控件圆角 " + JSON.stringify(r));
}
const examDisabled = exam.rows.find(r => r.disabled);
const examEnabled = exam.rows.find(r => !r.disabled && r.tag === "INPUT");
assert.ok(examDisabled && examEnabled, "缺少禁用/可编辑输入框");
assert.notEqual(examDisabled.bg, examEnabled.bg, "禁用输入框应使用不同底色");
assert.equal(examDisabled.bg, "rgb(238, 244, 245)");
assert.equal(examEnabled.bg, "rgb(255, 253, 248)");
assert.equal(exam.overflow, 0);

// ---------- 手机宽度：设置、院校、题库筛选、收藏不横向溢出 ----------
{
  const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const mp = await mctx.newPage();
  const merr = [];
  mp.on("pageerror", e => merr.push(String(e)));
  await mp.goto(url);
  await mp.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
  await mp.waitForTimeout(350);
  await mp.evaluate(() => { const q = document.querySelector(".quote"); if (q) q.click(); });
  await mp.waitForTimeout(450);
  for (const [view, sel] of [["setup", "#lanName"], ["school", "#goalTitle"], ["qbank", "#qSearch"]]) {
    await mp.evaluate(v => go(v), view);
    await mp.waitForSelector(sel);
    await mp.waitForTimeout(300);
    const of = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(of <= 0, view + " 手机宽度横向溢出 " + of);
  }
  await mp.evaluate(() => { DB.put("questions", { id: "vf-m", subj: "eng", type: "single", chapter: "词汇", kp: "核心词", difficulty: "basic", stem: "手机收藏题", options: ["A", "B"], answer: "A", analysis: "", source: "自测", favorite: true, createdAt: Date.now() }); ui.qbankTab = "favorites"; render(); });
  await mp.waitForSelector("#qFavSearch");
  await mp.waitForTimeout(300);
  assert.ok((await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 0, "收藏页手机横向溢出");
  assert.deepEqual(merr, []);
  await mctx.close();
}

// ---------- 深色模式：输入框背景跟随深色，不再出现浅底浅字 ----------
await page.evaluate(() => { saveS({ dark: true }); applyTheme(); go("school"); });
await page.waitForTimeout(300);
const dark = await page.evaluate(() => { const el = document.querySelector("#goalTitle"); const cs = getComputedStyle(el); return { bg: cs.backgroundColor, color: cs.color, bc: cs.borderTopColor }; });
assert.equal(dark.bg, "rgb(42, 44, 58)");
assert.equal(dark.bc, "rgb(217, 221, 230)");
assert.equal(dark.color, "rgb(236, 234, 242)");

assert.deepEqual(errors, []);
await context.close();
await browser.close();
server.close();
console.log("phase6 form controls tests passed");
