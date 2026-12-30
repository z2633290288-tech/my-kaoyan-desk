// V1.6.21 知识库导入：考研高数考频表与电子技术基础教材 17 章目录。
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
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
const page = await context.newPage();
const errors = [];
page.on("pageerror", e => errors.push(String(e)));
await page.goto(url);
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
await page.waitForTimeout(350);
await page.evaluate(() => { const q = document.querySelector(".quote"); if (q) q.click(); });
await page.waitForTimeout(400);

// 1) 考研模式：高数/线代/概率知识库保持教材导入前的原有大纲（考频表不是考研的）
const kaoyan = await page.evaluate(async () => {
  saveS({ mode: "kaoyan" }); applyMode("kaoyan"); await DB.flush();
  const math = KB.math;
  return {
    chapters: math.map(c => [c.name, c.kps.length]),
    kpFirst: math[0].kps.map(k => k.name),
    dup: math.flatMap(c => c.kps.map(k => k.id)).length - new Set(math.flatMap(c => c.kps.map(k => k.id))).size,
    hasLinear: math.some(c => c.name === "矩阵"), hasProb: math.some(c => c.name === "随机事件与概率"),
  };
});
assert.deepEqual(kaoyan.chapters.slice(0, 9), [
  ["函数、极限、连续", 5], ["一元函数微分学", 10], ["一元函数积分学", 6], ["常微分方程", 5], ["多元函数微分学", 6],
  ["重积分", 3], ["曲线与曲面积分", 6], ["无穷级数", 4], ["向量代数与空间解析几何", 3],
]);
assert.equal(kaoyan.chapters.length, 21);
assert.equal(kaoyan.dup, 0);
assert.equal(kaoyan.hasLinear, true);
assert.equal(kaoyan.hasProb, true);
assert.ok(kaoyan.kpFirst.includes("函数的性质") && kaoyan.kpFirst.includes("极限的计算"));
assert.ok(!kaoyan.chapters.some(c => c[0] === "第一章 函数与极限"), "专升本考频表不应出现在考研模式");

// 2) 专升本模式：电子技术基础按教材 17 章 78 个知识点重建
const zsb = await page.evaluate(async () => {
  saveS({ mode: "zsb", examDate: "", major: "电子信息工程" }); applyMode("zsb"); await DB.flush();
  const cs = KB.cs, tree = knowledgeTree("cs"), kps = tree.chapters.flatMap(c => c.kps);
  const lessons = DB.all("electronicLessons");
  ensureElectronicQuestions();
  const qs = allQuestions().filter(q => q.subj === "cs" && q.module);
  const moduleRangesOk = EC_MODULES.every(([k]) => (EC_MODULE_RANGES[k] || []).every(ch => cs.some(c => c.name === ch)));
  const questionsInRange = qs.every(q => { const info = csKpInfo(q.kpId); const range = EC_MODULE_RANGES[q.module] || []; return info && range.includes(info.chapter) && info.chapter === q.chapter && info.kp === q.kp; });
  const zms = KB.math;
  return {
    zmathChapters: zms.map(c => [c.name, c.kps.length]),
    zmathHf: zms.flatMap(c => c.kps.filter(k => k.hf).map(k => k.name)),
    zmathDup: zms.flatMap(c => c.kps.map(k => k.id)).length - new Set(zms.flatMap(c => c.kps.map(k => k.id))).size,
    zmathParts: [...new Set(zms.map(c => c.part))],
    csCount: cs.length,
    chapters: cs.map(c => [c.name, c.part, c.kps.length]),
    dupCh: cs.length - new Set(cs.map(c => c.name)).size,
    dupKp: cs.flatMap(c => c.kps.map(k => k.id)).length - new Set(cs.flatMap(c => c.kps.map(k => k.id))).size,
    hf: cs.flatMap(c => c.kps.filter(k => k.hf).map(k => k.name)),
    treeMatches: JSON.stringify(tree.chapters.map(c => [c.name, c.part, c.kps.map(k => k.name)])) === JSON.stringify(cs.map(c => [c.name, c.part, c.kps.map(k => k.name)])),
    kpCount: kps.length, lessonCount: lessons.length,
    lessonsValid: kps.every(k => { const l = electronicLesson(k.id); return l && isElectronicLessonValid(l, k.id) && l.chapterId === k.id.replace(/-kp-\d+$/, "") && l.title === k.name && l.explanation.length > 30; }),
    mosLesson: (electronicLesson("cs-ch-4-kp-2") || {}).explanation || "",
    syncDesign: (electronicLesson("cs-ch-17-kp-3") || {}).explanation || "",
    aliasOk: (() => { const a = electronicLesson("cs-ch-10-kp-3"), b = electronicLesson("cs-ch-8-kp-7"); return !!a && !!b && a.id === "cs-ch-10-kp-3" && a.title === "正弦波振荡电路（信号产生电路）" && a.explanation === b.explanation; })(),
    qCount: qs.length, qValid: qs.every(q => isElectronicQuestionValid(q)),
    qIds: qs.map(q => q.id), qModules: qs.reduce((m, q) => (m[q.module] = (m[q.module] || 0) + 1, m), {}),
    moduleRangesOk, questionsInRange,
    droppedEc1: qs.some(q => q.id.startsWith("eq-ec1-")),
  };
});
assert.deepEqual(zsb.zmathChapters, [
  ["第一章 函数与极限", 8], ["第二章 导数与微分", 5], ["第三章 微分中值定理与导数的应用", 6], ["第四章 不定积分", 2], ["第五章 定积分", 4], ["第六章 定积分的应用", 2], ["第七章 微分方程", 7], ["第八章 向量代数与空间解析几何", 6], ["第九章 多元函数微分法及其应用", 7], ["第十章 重积分", 4], ["第十一章 曲线积分与曲面积分", 2], ["第十二章 无穷级数", 5],
]);
assert.equal(zsb.zmathChapters.reduce((n, c) => n + c[1], 0), 58);
assert.equal(zsb.zmathDup, 0);
assert.deepEqual(zsb.zmathParts, ["高等数学"]);
assert.equal(zsb.zmathHf.length, 21);
for (const name of ["函数的奇偶性", "函数（或数列）极限", "函数的连续性", "各类函数的导数", "导数的几何意义", "洛必达法则", "函数的单调性与极值", "曲线的凹凸性与拐点", "原函数、不定积分及导数的关系", "不定积分的计算", "定积分的概念及性质", "积分上限的函数及其导数", "定积分的计算", "反常积分", "可分离变量的微分方程", "二阶常系数齐次线性微分方程", "初等函数的偏导数与全微分", "高阶偏导数", "二重积分的计算", "常数项级数的概念和基本性质", "级数敛散性的判定"]) {
  assert.ok(zsb.zmathHf.includes(name), "专升本高数缺少高频考点：" + name);
}
for (const name of ["求函数的定义域", "导数的定义", "微分中值定理", "二重积分的性质", "对弧长的曲线积分", "向量的概念"]) {
  assert.ok(!zsb.zmathHf.includes(name), "专升本高数不应标为高频：" + name);
}
assert.equal(zsb.csCount, 17);
assert.equal(zsb.dupCh, 0);
assert.equal(zsb.dupKp, 0);
assert.equal(zsb.kpCount, 78);
assert.equal(zsb.lessonCount, 78);
assert.equal(zsb.treeMatches, true);
assert.deepEqual(zsb.chapters.map(c => c[0]), ["第一章 绪论", "第二章 运算放大器", "第三章 二极管及其基本电路", "第四章 场效应晶体管及其放大电路", "第五章 双极型三极管（BJT）及其放大电路", "第六章 频率响应", "第七章 模拟集成电路", "第八章 反馈放大电路", "第九章 功率放大电路", "第十章 信号处理与信号产生电路", "第十一章 直流稳压电源", "第十二章 数字逻辑概论", "第十三章 逻辑代数与硬件描述语言基础", "第十四章 逻辑门电路", "第十五章 组合逻辑电路", "第十六章 锁存器和触发器", "第十七章 时序逻辑电路"]);
assert.deepEqual(zsb.chapters.map(c => c[2]), [3, 3, 5, 6, 7, 4, 4, 7, 5, 5, 3, 4, 5, 6, 4, 3, 4]);
assert.deepEqual(zsb.chapters.filter(c => c[1] === "模拟部分").length, 11);
assert.deepEqual(zsb.chapters.filter(c => c[1] === "数字部分").length, 6);
assert.equal(zsb.hf.length, 22);
for (const name of ["基本线性运放电路", "二极管", "二极管的基本电路及其分析", "MOSFET 基本共源极放大电路", "小信号模型分析法", "基本共射极放大电路", "BJT 放大电路的分析方法", "深度负反馈条件下的近似计算", "乙类双电源互补对称功率放大电路", "低通滤波器", "逻辑函数的化简法", "基本 CMOS 逻辑门电路", "TTL 逻辑门电路", "组合逻辑电路的分析", "组合逻辑电路的设计", "触发器", "同步时序逻辑电路的分析", "同步时序逻辑电路的设计"]) {
  assert.ok(zsb.hf.includes(name), "缺少高频知识点：" + name);
}
assert.equal(zsb.lessonsValid, true, "存在缺失或不合法的讲义");
assert.match(zsb.mosLesson, /分压/);
assert.match(zsb.syncDesign, /状态化简/);
assert.equal(zsb.aliasOk, true);
assert.equal(zsb.qCount, 21);
assert.equal(zsb.qValid, true);
assert.deepEqual(zsb.qModules, { ec2: 4, ec3: 4, ec1: 2, ec4: 1, ec6: 2, ec7: 4, ec8: 4 });
assert.equal(zsb.moduleRangesOk, true);
assert.equal(zsb.questionsInRange, true);
assert.equal(zsb.droppedEc1, false);

// 3) 课程页面正常渲染 17 章，无横向溢出
await page.evaluate(() => { ui.view = "electronic"; render(); });
await page.waitForTimeout(250);
assert.equal(await page.locator(".ec-chapter").count(), 17);
const courseText = await page.locator("#main").textContent();
assert.match(courseText, /第十七章 时序逻辑电路/);
assert.match(courseText, /\/ 78/);
assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2), false);

// 4) 打开新章节的讲义，内容来自新编写的讲义而非旧电路基础
await page.locator('[data-act="ecOpenLesson"][data-k="cs-ch-4-kp-2"]').click();
await page.waitForSelector("#sheet .sheet");
const sheetText = await page.locator("#sheet").textContent();
assert.match(sheetText, /电子技术基础 · MOSFET 基本共源极放大电路/);
assert.match(sheetText, /分压式偏置/);
assert.match(sheetText, /基础例题/);
assert.doesNotMatch(sheetText, /后续阶段补充/);
await page.locator('#sheet [data-act="close"]').first().click();
await page.waitForTimeout(100);

assert.deepEqual(errors, []);
await context.close();
await browser.close();
server.close();
console.log("phase6 kb textbook tests passed");
