// V1.6.26 手机端显示与数据修复：
// 1) 专升本模式下考试科目被写成考研名称/满分（政治/英语一/数学一/408，150 分等）时，启动自动修正为
//    政治理论/英语/高等数学/电子技术基础（100/100/100/200），目标分保留，百分比不再出现 57% / 120%；
// 2) 设置页考试科目行改为 grid，手机 360px 下分两行显示、满分/目标分输入框够宽、标签不竖排；
// 3) 今日页科目标签单行横向滚动不挤出白框；标题波浪下划线与下一行不再重叠；主题卡片背景/标题可见；
// 4) 计划自动生成的待办不再重复显示 plan.goal 备注（正常待办备注仍显示）。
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
const context = await browser.newContext({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true });
const page = await context.newPage();
const errors = [];
page.on("pageerror", e => errors.push(String(e)));
const dismissQuote = async () => { await page.waitForTimeout(350); await page.evaluate(() => { const q = document.querySelector(".quote"); if (q) q.click(); }); await page.waitForTimeout(500); };
await page.goto(url);
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
await dismissQuote();

// 准备：模拟用户当前手机的脏数据——专升本模式，但 examConfigs.zsb 的科目名与满分是考研的（政治/英语一/数学一/408，100/100/150/150），
// 目标分却是专升本总规划的 80/80/85/180；另有一条计划生成的待办（带 plan.goal）和一条普通待办（带备注）。
await page.evaluate(async () => {
  saveS({ mode: "zsb", examDate: "2028-03-25", targets: { pol: 80, eng: 80, math: 85, cs: 180 }, major: "电子信息工程" });
  applyMode("zsb");
  const cfg = examConfig("zsb");
  cfg.subjects = [
    { id: "pol", name: "政治", full: 100, target: 80 },
    { id: "eng", name: "英语一", full: 100, target: 80 },
    { id: "math", name: "数学一", full: 150, target: 85 },
    { id: "cs", name: "408", full: 150, target: 180 },
  ];
  DB.put("examConfigs", { ...cfg, id: "zsb", updatedAt: Date.now() });
  DB.put("todos", { id: "t-plan", title: "早读：英语单词 + 阅读", subj: "eng", date: today(), done: false, pomos: 0, planId: "zsbplan-eng-am", planDate: today(), estimateMin: 45, note: "每天早 45 分钟：单词 + 阅读（雷打不动）", auto: true, autoKind: "plan", sourceKey: "plan:zsbplan-eng-am:" + today(), createdAt: Date.now(), updatedAt: Date.now() });
  DB.put("todos", { id: "t-note", title: "普通待办", subj: "math", date: today(), done: false, pomos: 0, note: "我的备注可见", createdAt: Date.now(), updatedAt: Date.now() });
  await DB.flush();
});
// 重新加载：启动时自动修复
await page.reload();
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
await dismissQuote();

// ---------- 1. 专升本考试配置修复 ----------
let st = await page.evaluate(() => ({
  subj: SK.map(k => [SUBJ[k].name, SUBJ[k].full]),
  cfg: examConfig("zsb").subjects.map(x => [x.id, x.name, x.full, x.target]),
  targets: S().targets,
  brand: document.querySelector(".brand b")?.textContent || "",
  repairedAgain: repairZsbExamConfig(),
}));
assert.deepEqual(st.subj, [["高等数学", 100], ["英语", 100], ["政治理论", 100], ["电子技术基础", 200]]);
assert.deepEqual(st.cfg, [["pol", "政治理论", 100, 80], ["eng", "英语", 100, 80], ["math", "高等数学", 100, 85], ["cs", "电子技术基础", 200, 180]]);
assert.deepEqual(st.targets, { pol: 80, eng: 80, math: 85, cs: 180 });
assert.match(st.brand, /专升本工作台/);
assert.equal(st.repairedAgain, false, "配置正常后再次修复应无变化");

// 用户自定义过的科目名/满分不应被修复覆盖
st = await page.evaluate(() => {
  const cfg = examConfig("zsb"); const bak = JSON.parse(JSON.stringify(cfg));
  cfg.subjects = cfg.subjects.map(x => x.id === "cs" ? { ...x, name: "电子技术", full: 200, target: 170 } : x);
  saveExamConfig("zsb", cfg);
  const changed = repairZsbExamConfig();
  const after = examConfig("zsb").subjects.find(x => x.id === "cs");
  saveExamConfig("zsb", bak);
  return { changed, after };
});
assert.equal(st.changed, false, "自定义科目名不应被重置");
assert.deepEqual(st.after, { id: "cs", name: "电子技术", full: 200, target: 170 });

// 即使旧配置还在，点「写入我的计划」也会先修复再写目标分（不会出现 85/150、180/150 这种比例）
st = await page.evaluate(() => {
  const cfg = examConfig("zsb");
  cfg.subjects = [
    { id: "pol", name: "政治", full: 100, target: 70 },
    { id: "eng", name: "英语一", full: 100, target: 70 },
    { id: "math", name: "数学一", full: 150, target: 70 },
    { id: "cs", name: "408", full: 150, target: 140 },
  ];
  saveExamConfig("zsb", cfg); applyMode("zsb");
  const ret = applyZsbPlan();
  return { ret: !!ret, names: SK.map(k => [SUBJ[k].name, SUBJ[k].full]), cfg: examConfig("zsb").subjects.map(x => [x.name, x.full, x.target]), targets: S().targets };
});
assert.equal(st.ret, true);
assert.deepEqual(st.names, [["高等数学", 100], ["英语", 100], ["政治理论", 100], ["电子技术基础", 200]]);
assert.deepEqual(st.cfg, [["政治理论", 100, 80], ["英语", 100, 80], ["高等数学", 100, 85], ["电子技术基础", 200, 180]]);
assert.deepEqual(st.targets, { pol: 80, eng: 80, math: 85, cs: 180 });

// ---------- 2. 设置页：考试科目行手机布局 + 无 57% / 120% ----------
await page.evaluate(() => go("setup"));
await page.waitForSelector(".ex-subj");
await page.waitForTimeout(300);
st = await page.evaluate(() => {
  const ov = document.documentElement.scrollWidth - window.innerWidth;
  const rows = [...document.querySelectorAll(".ex-subj")].map(el => {
    const r = el.getBoundingClientRect();
    const q = s => { const e = el.querySelector(s); const b = e.getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right), t: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) }; };
    const name = el.querySelector(".ex-name input"), full = el.querySelector(".ex-full input"), target = el.querySelector(".ex-target input");
    return { h: Math.round(r.height), name: q(".ex-name"), full: q(".ex-full"), target: q(".ex-target"), ratio: q(".ex-ratio"), del: q(".ex-del"),
      vals: [name.value, full.value, target.value], spans: [el.querySelector(".ex-full span").getBoundingClientRect().height, el.querySelector(".ex-target span").getBoundingClientRect().height].map(Math.round) };
  });
  const h1 = document.querySelector(".page-head h1").getBoundingClientRect();
  const ver = [...document.querySelectorAll(".page-head .small.muted")].find(e => e.textContent.includes("应用版本")).getBoundingClientRect();
  const tc = document.querySelector(".theme-card .tc-ph"); const b = tc.querySelector("b");
  return { ov, rows, txt: document.querySelector("#main").textContent, h1Bottom: Math.round(h1.bottom), verTop: Math.round(ver.top), padB: getComputedStyle(document.querySelector(".page-head h1")).paddingBottom,
    tc: { bgImg: getComputedStyle(tc).backgroundImage, bg: getComputedStyle(tc).backgroundColor, h: Math.round(tc.getBoundingClientRect().height), bColor: getComputedStyle(b).color, inline: tc.getAttribute("style") || "" } };
});
assert.ok(st.ov <= 0, "设置页手机横向溢出 " + st.ov);
assert.equal(st.rows.length, 4);
for (const [i, row] of st.rows.entries()) {
  assert.ok(row.full.w >= 80, "第 " + (i + 1) + " 行满分输入框太窄: " + row.full.w);
  assert.ok(row.target.w >= 80, "第 " + (i + 1) + " 行目标分输入框太窄: " + row.target.w);
  assert.ok(row.name.w >= 150, "第 " + (i + 1) + " 行科目名输入框太窄: " + row.name.w);
  assert.ok(row.full.r <= row.target.l - 2, "满分与目标分重叠");
  assert.ok(row.name.r <= row.del.l - 2, "科目名称与删除按钮重叠");
  assert.ok(row.spans[0] <= 30 && row.spans[1] <= 30, "标签竖排换行: " + JSON.stringify(row.spans));
  assert.ok(row.ratio.h <= 50, "比例文字换行: " + row.ratio.h);
  assert.ok(row.h >= 130, "科目行未分两行显示: " + row.h);
}
assert.deepEqual(st.rows.map(r => r.vals), [["政治理论", "100", "80"], ["英语", "100", "80"], ["高等数学", "100", "85"], ["电子技术基础", "200", "180"]]);
assert.ok(st.txt.includes("目标/满分 80%") && st.txt.includes("目标/满分 85%") && st.txt.includes("目标/满分 90%"), "百分比不正确");
assert.ok(!st.txt.includes("120%") && !st.txt.includes("57%"), "仍显示错误的目标百分比");
assert.ok(st.verTop >= st.h1Bottom - 1, "设置页标题下划线与版本文字重叠: " + JSON.stringify([st.h1Bottom, st.verTop]));
assert.ok(parseInt(st.padB, 10) >= 10);
assert.ok(/gradient|rgb\(15, 94, 107\)/.test(st.tc.bgImg + st.tc.bg), "主题卡片背景未显示: " + JSON.stringify(st.tc));
assert.equal(st.tc.bColor, "rgb(255, 255, 255)");
assert.ok(st.tc.h >= 90, "主题卡片头部高度异常");
assert.ok(/background/.test(st.tc.inline), "主题卡片缺少行内背景");

// ---------- 3. 今日页：标题间距、科目标签横向滚动、计划待办不重复备注、无考研科目名 ----------
await page.evaluate(() => go("today"));
await page.waitForSelector(".todo-item");
await page.waitForTimeout(300);
st = await page.evaluate(() => {
  const ov = document.documentElement.scrollWidth - window.innerWidth;
  const h1El = document.querySelector(".page-head h1"); const h1 = h1El.getBoundingClientRect(); const next = h1El.parentElement.querySelector(".row").getBoundingClientRect();
  const seg = document.querySelector(".seg.seg-scroll"); const sr = seg.getBoundingClientRect();
  const btns = [...seg.querySelectorAll("button")].map(b => ({ t: b.textContent, top: Math.round(b.getBoundingClientRect().top), left: Math.round(b.getBoundingClientRect().left), right: Math.round(b.getBoundingClientRect().right) }));
  const planItem = [...document.querySelectorAll(".todo-item")].find(x => x.textContent.includes("早读：英语单词 + 阅读"));
  const noteItem = [...document.querySelectorAll(".todo-item")].find(x => x.textContent.includes("普通待办"));
  return { ov, seg: { top: Math.round(sr.top), bottom: Math.round(sr.bottom), left: Math.round(sr.left), width: Math.round(sr.width), sw: seg.scrollWidth, cw: seg.clientWidth, btns }, h1B: Math.round(h1.bottom), nextT: Math.round(next.top),
    planTxt: planItem?.textContent || "", noteTxt: noteItem?.textContent || "", mainTxt: document.querySelector("#main").textContent };
});
assert.ok(st.ov <= 0, "今日页手机横向溢出 " + st.ov);
assert.ok(st.nextT >= st.h1B - 1, "今日页标题下划线与日期行重叠: " + JSON.stringify([st.h1B, st.nextT]));
assert.equal(st.seg.btns.length, 5);
assert.deepEqual(st.seg.btns.map(b => b.t), ["全部科目", "高等数学", "英语", "政治理论", "电子技术基础"]);
assert.equal(new Set(st.seg.btns.map(b => b.top)).size, 1, "科目标签不在同一行: " + JSON.stringify(st.seg.btns));
assert.ok(st.seg.btns.every(b => b.left >= st.seg.left - 1 && b.top >= st.seg.top && b.top <= st.seg.bottom), "科目标签超出白框");
assert.ok(st.seg.sw > st.seg.cw, "科目标签应可横向滚动");
assert.ok(st.seg.width <= 360, "科目分段超出屏幕");
assert.ok(st.planTxt.includes("英语") && !st.planTxt.includes("英语一"), "计划待办科目名未修正: " + st.planTxt);
assert.ok(!st.planTxt.includes("雷打不动") && !st.planTxt.includes("每天早 45 分钟"), "计划待办不应重复显示 plan.goal 备注: " + st.planTxt);
assert.ok(st.noteTxt.includes("我的备注可见"), "普通待办的备注仍应显示");
for (const bad of ["英语一", "数学一", "408"]) assert.ok(!st.mainTxt.includes(bad), "今日页仍出现考研科目字样: " + bad);

// 点击「电子技术基础」科目筛选后待办正常过滤（数据层 subj 仍为 cs）
await page.screenshot({ path: resolve(root, "../_acc/ui_fixed_today.png") });
await page.locator(".seg.seg-scroll button", { hasText: "电子技术基础" }).click();
await page.waitForTimeout(200);
st = await page.evaluate(() => ({ filter: ui.taskFilter.subj, count: document.querySelectorAll(".todo-item").length, txt: document.querySelector("#main").textContent }));
assert.equal(st.filter, "cs");
assert.ok(!st.txt.includes("早读：英语单词"), "电子筛选下不应出现英语待办");
assert.ok(!st.txt.includes("普通待办"), "电子筛选下不应出现数学待办");

assert.deepEqual(errors, []);
await context.close();
await browser.close();
server.close();
console.log("phase6 mobile ui repair tests passed");
