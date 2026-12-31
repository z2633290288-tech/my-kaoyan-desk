// V1.6.24 专升本 2028 总规划：规划页「2028 总规划」标签展示三阶段 / 周作息 / 四科做法；
// V1.6.35 换新教材版：电子按新教材章节（1–11 模拟、12–17 数字），新增逐题失分账 / 阶段检查点 / 三条纪律；
// 一键写入考试日期、四科目标分、学习目标、阶段目标和 9 条每周重复计划（每日计划），可重复同步且不覆盖用户自己的计划。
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

// 切换到广东专升本模式，并预置一条用户自己的计划 / 阶段目标，验证写入不会覆盖它们
await page.evaluate(async () => {
  saveS({ mode: "zsb", examDate: "", major: "电子信息工程" });
  applyMode("zsb");
  DB.put("studyPlans", { id: "my-own-plan", date: today(), subj: "math", chapter: "我自己的计划", kp: "", minutes: 20, goal: "不要被覆盖", repeat: "none", weekday: 0, createdAt: 1, updatedAt: 1 });
  const items = goalItems(); items.push({ id: "my-own-goal", title: "我自己的阶段目标", date: today(), done: false, note: "", createdAt: 1 }); saveGoalItems(items);
  await DB.flush();
});

// 规划页在专升本模式下默认打开「2028 总规划」标签
await page.evaluate(() => { ui.planTab = null; go("plan"); });
await page.waitForTimeout(300);
assert.equal(await page.locator('.plan-tabs button[data-t="blueprint"]').count(), 1);
assert.equal(await page.locator('.plan-tabs button.on[data-t="blueprint"]').count(), 1);
const txt = await page.locator("#main").textContent();
for (const kw of ["专升本 2028 总规划", "425", "政治理论", "电子技术基础", "基础", "强化", "冲刺", "第 3–5 章器件", "第 12–17 章数字", "第 1、2、6–11 章", "3000 词", "每天早", "周一 / 三 / 五", "Pom", "逐题失分账", "阶段检查点", "三条纪律", "硬指标", "9 条每周计划", "7 个阶段目标", "写入我的计划"]) {
  assert.ok(txt.includes(kw), "总规划页缺少：" + kw);
}
assert.ok(!txt.includes("新概念二"), "新教材版不应再出现新概念二");
assert.ok(!txt.includes("1500 核心"), "新教材版不应再出现旧词汇口径");
assert.equal(await page.locator("#main .bp-stage").count(), 3);
assert.equal(await page.locator("#main .bp-score").count(), 4);
assert.equal(await page.locator("#main .bp-method").count(), 4);
assert.equal(await page.locator("#main .bp-budget").count(), 4, "应有 4 张逐题失分账卡");
assert.equal(await page.locator("#main .bp-cp").count(), 5, "应有 5 行阶段检查点");
assert.equal(await page.locator("#main .bp-week .li").count(), 5);

// 写入前不会擅自修改考试日期和目标分
const before = await page.evaluate(() => ({ exam: S().examDate, cfgDate: examConfig("zsb").examDate, plans: DB.all("studyPlans").length, goals: goalItems().length }));
assert.equal(before.exam, "");
assert.equal(before.cfgDate, "");
assert.equal(before.plans, 1);
assert.equal(before.goals, 1);

// 点「写入我的计划」→ 弹出确认层 → 确认写入
await page.locator('[data-act="zsbPlanApply"]').click();
await page.waitForSelector("#sheet .sheet");
const sheetTxt = await page.locator("#sheet").textContent();
assert.ok(sheetTxt.includes("写入 2028 总规划"), "缺少确认层标题");
assert.ok(sheetTxt.includes("2028-03-25"), "确认层未写考试日期");
assert.ok(sheetTxt.includes("9 条每周重复计划"), "确认层未写计划条数");
assert.ok(sheetTxt.includes("7 个"), "确认层未写阶段目标数");
await page.locator('[data-act="zsbPlanConfirm"]').click();
await page.waitForTimeout(500);
assert.equal(await page.locator("#sheet .sheet").count(), 0, "写入后应关闭确认层");

const applied = await page.evaluate(() => {
  const cfg = examConfig("zsb"), s = S(), gc = studyGoalCfg();
  const plans = DB.all("studyPlans").filter(p => p.source === "zsb-plan");
  const goals = goalItems();
  const planTodos = DB.all("todos").filter(x => x.autoKind === "plan" && String(x.sourceKey || "").startsWith("plan:zsbplan-"));
  return {
    mode: APP_MODE, examDate: s.examDate, targets: s.targets, dailyGoalMin: s.dailyGoalMin,
    cfgDate: cfg.examDate, cfgTargets: cfg.subjects.map(x => [x.id, x.target]),
    plans: plans.map(p => ({ id: p.id, subj: p.subj, chapter: p.chapter, minutes: p.minutes, repeat: p.repeat, weekday: p.weekday, date: p.date })),
    goals: goals.map(g => ({ id: g.id, title: g.title, date: g.date, done: !!g.done })),
    allPlans: DB.all("studyPlans").length, allGoals: goals.length,
    gc: { daily: gc.dailyMinutes, weekly: gc.weeklyMinutes, subj: gc.subjectMinutes, q: gc.dailyQuestions, cards: gc.dailyCards },
    planTodos: planTodos.map(t => ({ title: t.title, subj: t.subj, est: t.estimateMin, date: t.date })),
    weeklyMin: plans.reduce((a, p) => a + (p.repeat === "daily" ? p.minutes * 7 : p.minutes), 0),
    expectedToday: ZSB_PLAN.plans.filter(p => planOccursOn({ id: p.id, date: ZSB_PLAN.start, repeat: p.repeat, weekday: p.weekday }, today())).length,
  };
});
assert.equal(applied.mode, "zsb");
assert.equal(applied.examDate, "2028-03-25");
assert.equal(applied.cfgDate, "2028-03-25");
assert.deepEqual(applied.targets, { math: 85, eng: 80, pol: 80, cs: 180 });
assert.deepEqual(applied.cfgTargets, [["pol", 80], ["eng", 80], ["math", 85], ["cs", 180]]);
assert.equal(applied.dailyGoalMin, 165);
assert.equal(applied.plans.length, 9);
assert.equal(applied.weeklyMin, 1245, "每周计划合计应为 1245 分钟（20.75 小时）");
assert.equal(applied.gc.daily, 165);
assert.equal(applied.gc.weekly, 1245);
assert.deepEqual(applied.gc.subj, { math: 35, eng: 55, pol: 0, cs: 75 });
assert.equal(applied.gc.q, 0);
assert.equal(applied.gc.cards, 0);
const byId = Object.fromEntries(applied.plans.map(p => [p.id, p]));
assert.equal(byId["zsbplan-eng-am"].repeat, "daily");
assert.equal(byId["zsbplan-eng-am"].minutes, 45);
assert.equal(byId["zsbplan-eng-am"].subj, "eng");
for (const d of [1, 3, 5]) {
  const p = applied.plans.find(x => x.id === "zsbplan-elec-" + ["", "mon", "", "wed", "", "fri"][d]);
  assert.ok(p, "缺少周" + d + "电子计划");
  assert.equal(p.weekday, d); assert.equal(p.subj, "cs"); assert.equal(p.minutes, 120); assert.equal(p.repeat, "weekly");
}
assert.equal(byId["zsbplan-math-tue"].weekday, 2);
assert.equal(byId["zsbplan-math-tue"].minutes, 120);
assert.equal(byId["zsbplan-math-thu"].weekday, 4);
assert.equal(byId["zsbplan-sat-elec"].weekday, 6);
assert.equal(byId["zsbplan-sat-elec"].minutes, 150);
assert.equal(byId["zsbplan-sat-eng"].weekday, 6);
assert.equal(byId["zsbplan-sat-eng"].minutes, 60);
assert.equal(byId["zsbplan-sun-review"].weekday, 0);
assert.equal(byId["zsbplan-sun-review"].minutes, 120);
assert.equal(applied.goals.length, 1 + 7, "应保留用户自己的 1 个阶段目标并新增 7 个");
assert.ok(applied.goals.some(g => g.id === "my-own-goal" && g.title === "我自己的阶段目标"));
assert.deepEqual(applied.goals.filter(g => g.id.startsWith("zsbplan-")).map(g => g.date), ["2027-01-03", "2027-01-03", "2027-01-03", "2027-06-30", "2027-09-01", "2027-12-31", "2028-03-25"]);
assert.ok(applied.goals.some(g => g.id === "zsbplan-goal-base" && g.title.includes("基础阶段收官")));
assert.ok(applied.goals.some(g => g.id === "zsbplan-goal-strong" && g.title.includes("强化阶段收官")));
assert.ok(applied.goals.some(g => g.id === "zsbplan-goal-pol" && g.title.includes("政治正式启动")));
assert.equal(applied.allPlans, 1 + 9, "应保留用户自己的 1 条计划并新增 9 条");
assert.equal(applied.planTodos.length, applied.expectedToday, "今天应生成当日生效的计划任务（不重复）");
assert.ok(applied.planTodos.length >= 1, "今天至少要生成每天早英语任务");

// 写入后页面状态提示与「今日任务」/「每日计划」内容
await page.waitForTimeout(200);
const afterTxt = await page.locator("#main").textContent();
assert.ok(afterTxt.includes("已写入本机专升本数据"), "状态提示未更新");
assert.ok(afterTxt.includes("已完成"), "状态提示缺少阶段目标进度");
await page.locator('.plan-tabs button[data-t="daily"]').click();
await page.waitForTimeout(250);
const dailyTxt = await page.locator("#main").textContent();
for (const kw of ["我自己的计划", "早读：英语单词 + 阅读", "电子技术基础 · 晚间 2 小时", "电子计算专项", "英语真题", "周日复盘", "今日生效"]) {
  assert.ok(dailyTxt.includes(kw), "每日计划页缺少：" + kw);
}

// 重复同步：不产生重复计划 / 目标 / 今日任务；已完成的阶段目标保持完成
await page.evaluate(() => { const items = goalItems(); const g = items.find(x => x.id === "zsbplan-goal-diagnose"); g.done = true; saveGoalItems(items); });
await page.evaluate(() => { ui.planTab = "blueprint"; render(); });
await page.waitForTimeout(250);
await page.locator('[data-act="zsbPlanApply"]').click();
await page.waitForSelector("#sheet .sheet");
await page.locator('[data-act="zsbPlanConfirm"]').click();
await page.waitForTimeout(400);
const again = await page.evaluate(() => {
  const goals = goalItems();
  const planTodos = DB.all("todos").filter(x => x.autoKind === "plan" && String(x.sourceKey || "").startsWith("plan:zsbplan-"));
  return { plans: DB.all("studyPlans").length, goals: goals.length, done: !!goals.find(g => g.id === "zsbplan-goal-diagnose").done, todos: planTodos.length, planTitles: DB.all("studyPlans").filter(p => p.source === "zsb-plan").map(p => p.chapter), allTitles: DB.all("studyPlans").map(p => p.chapter) };
});
assert.equal(again.plans, 10, "重复同步不应增加计划");
assert.equal(again.goals, 8, "重复同步不应增加阶段目标");
assert.equal(again.done, true, "重复同步不应重置已完成状态");
assert.equal(again.todos, applied.expectedToday, "重复同步不应重复生成今日任务");
assert.equal(again.planTitles.filter(x => x === "早读：英语单词 + 阅读").length, 1);
assert.ok(again.allTitles.includes("我自己的计划"), "同步不应删除用户自己的计划");

// 手机 390px 宽度下不横向溢出（总规划页 + 确认层）
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(350);
await page.evaluate(() => { ui.planTab = "blueprint"; render(); window.scrollTo(0, 0); });
await page.waitForTimeout(300);
const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
assert.ok(overflow <= 0, "总规划页手机横向溢出 " + overflow);
assert.equal(await page.locator("#main .bp-stage").count(), 3);
assert.ok((await page.locator("#main .bp-stage").first().boundingBox()).width <= 390);
await page.locator('[data-act="zsbPlanApply"]').click();
await page.waitForSelector("#sheet .sheet");
await page.waitForTimeout(250);
const sheetOverflow = await page.evaluate(() => { const s = document.querySelector("#sheet .sheet"); return s ? s.scrollWidth - s.clientWidth : 0; });
assert.ok(sheetOverflow <= 2, "确认层手机横向溢出 " + sheetOverflow);
await page.locator('#sheet [data-act="close"]').first().click();
await page.waitForTimeout(150);

// 模式隔离：切回考研模式后，看不到也不触发专升本的计划；总规划标签提示先切换
await page.setViewportSize({ width: 1280, height: 900 });
await page.evaluate(async () => { saveS({ mode: "kaoyan", examDate: "2027-12-25", major: "计算机科学与技术（11408）", targets: { math: 120, eng: 70, pol: 70, cs: 120 } }); applyMode("kaoyan"); await DB.flush(); ui.planTab = null; ui.view = "plan"; render(); });
await page.waitForTimeout(300);
assert.equal(await page.locator('.plan-tabs button.on[data-t="week"]').count(), 1, "考研模式规划页默认仍是本周安排");
const ky = await page.evaluate(() => ({ plans: DB.all("studyPlans").map(p => p.id), goals: goalItems().map(g => g.id), exam: S().examDate, targets: S().targets }));
assert.ok(!ky.plans.some(id => id.startsWith("zsbplan-")), "考研模式不应看到专升本计划");
assert.ok(!ky.goals.some(id => id.startsWith("zsbplan-")), "考研模式不应看到专升本阶段目标");
assert.equal(ky.exam, "2027-12-25");
assert.deepEqual(ky.targets, { math: 120, eng: 70, pol: 70, cs: 120 });
await page.locator('.plan-tabs button[data-t="blueprint"]').click();
await page.waitForTimeout(250);
assert.ok((await page.locator("#main").textContent()).includes("当前是「考研 11408」模式"));
await page.locator('[data-act="zsbPlanApply"]').click();
await page.waitForTimeout(250);
assert.equal(await page.locator("#sheet .sheet").count(), 0, "考研模式下不应打开写入确认层");
assert.ok((await page.locator("#toast").textContent()).includes("广东普通专升本"));
const kyAfter = await page.evaluate(() => ({ exam: S().examDate, plans: DB.all("studyPlans").length, cfgDate: examConfig("zsb").examDate }));
assert.equal(kyAfter.exam, "2027-12-25");
assert.equal(kyAfter.plans, 0);
assert.equal(kyAfter.cfgDate, "2028-03-25", "写入只应影响专升本考试配置，不应改回");

assert.deepEqual(errors, []);
await context.close();
await browser.close();
server.close();
console.log("phase6 zsb blueprint tests passed");
