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
    polHasMayuan: KB.pol.some(c => c.name === "马原"),
    polNoZsb: !KB.pol.some(c => c.name === "全面从严治党") && !KB.pol.some(c => c.name === "毛泽东思想及其历史地位"),
    engHasDaZuoWen: KB.eng.some(c => c.name.startsWith("大作文")), engNoZsb: !KB.eng.some(c => c.name === "语言运用·第二节（语法填空）"),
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
assert.equal(kaoyan.polHasMayuan, true, "考研政治应保持马原等原有章节");
assert.equal(kaoyan.polNoZsb, true, "专升本政治大纲不应出现在考研模式");
assert.equal(kaoyan.engHasDaZuoWen, true, "考研英语应保持大作文等原有章节");
assert.equal(kaoyan.engNoZsb, true, "专升本英语大纲不应出现在考研模式");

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
  const zpol = KB.pol, zeng = KB.eng;
  return {
    zpolChapters: zpol.map(c => [c.name, c.part, c.kps.length]),
    zpolParts: [...new Set(zpol.map(c => c.part))],
    zpolKpCount: zpol.reduce((n, c) => n + c.kps.length, 0),
    zpolDup: zpol.flatMap(c => c.kps.map(k => k.id)).length - new Set(zpol.flatMap(c => c.kps.map(k => k.id))).size,
    zpolAllNames: zpol.flatMap(c => c.kps.map(k => k.name)),
    zengChapters: zeng.map(c => [c.name, c.part, c.kps.length]),
    zengParts: [...new Set(zeng.map(c => c.part))],
    zengKpCount: zeng.reduce((n, c) => n + c.kps.length, 0),
    zengDup: zeng.flatMap(c => c.kps.map(k => k.id)).length - new Set(zeng.flatMap(c => c.kps.map(k => k.id))).size,
    zengAllNames: zeng.flatMap(c => c.kps.map(k => k.name)),
    zengHf: zeng.flatMap(c => c.kps.filter(k => k.hf)).length,
    zpolHf: zpol.flatMap(c => c.kps.filter(k => k.hf)).length,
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
assert.equal(zsb.zpolChapters.length, 29);
assert.deepEqual(zsb.zpolParts, ["毛泽东思想和中国特色社会主义理论体系概论（2023 年版）", "习近平新时代中国特色社会主义思想概论（2023 年版）", "时政与冲刺"]);
assert.equal(zsb.zpolKpCount, 97);
assert.equal(zsb.zpolDup, 0);
assert.equal(zsb.zpolHf, 0);
assert.deepEqual(zsb.zpolChapters.slice(0, 9).map(c => c[0]), [
  "马克思主义中国化时代化的历史进程与理论成果", "毛泽东思想及其历史地位", "新民主主义革命理论", "社会主义改造理论",
  "社会主义建设道路初步探索的理论成果", "中国特色社会主义理论体系的形成发展", "邓小平理论", "“三个代表”重要思想", "科学发展观",
]);
assert.deepEqual(zsb.zpolChapters.slice(9, 27).map(c => c[0]), [
  "习近平新时代中国特色社会主义思想形成与历史地位", "新时代坚持和发展中国特色社会主义", "以中国式现代化全面推进中华民族伟大复兴", "坚持党的全面领导",
  "坚持以人民为中心", "全面深化改革开放", "推动高质量发展", "社会主义现代化建设的教育、科技、人才战略", "发展全过程人民民主",
  "全面依法治国", "建设社会主义文化强国", "以保障和改善民生为重点加强社会建设", "建设社会主义生态文明", "维护和塑造国家安全",
  "建设巩固国防和强大人民军队", "坚持“一国两制”和推进祖国完全统一", "中国特色大国外交和推动构建人类命运共同体", "全面从严治党",
]);
assert.deepEqual(zsb.zpolChapters.slice(27).map(c => c[0]), ["时事政治", "主观题题型与答题方法"]);
assert.equal(zsb.zpolChapters.slice(0, 9).reduce((n, c) => n + c[2], 0), 29);
assert.equal(zsb.zpolChapters.slice(9, 27).reduce((n, c) => n + c[2], 0), 61);
assert.equal(zsb.zengChapters.length, 8);
assert.deepEqual(zsb.zengParts, ["考试范围（不含听力）", "基础能力", "试卷题型（不含听力）"]);
assert.equal(zsb.zengKpCount, 34);
assert.equal(zsb.zengDup, 0);
assert.equal(zsb.zengHf, 0);
assert.deepEqual(zsb.zengChapters.map(c => [c[0], c[2]]), [
  ["考试范围总览", 6],
  ["词汇基础", 3], ["语法基础", 6],
  ["阅读理解·第一节（四选一）", 5], ["阅读理解·第二节（七选五）", 3], ["语言运用·第一节（完形填空）", 4], ["语言运用·第二节（语法填空）", 3], ["应用文写作（约 100 词）", 4],
]);
assert.ok(zsb.zengAllNames.some(n => /认知 3000 个英语单词/.test(n)));
assert.ok(zsb.zengAllNames.some(n => /约 100 词简短应用文/.test(n)));
assert.ok(zsb.zengChapters.some(c => c[1] === "试卷题型（不含听力）"));
assert.ok(zsb.zengAllNames.includes("有提示词填空（时态、语态、非谓语、词性转换）"));
assert.ok(zsb.zengAllNames.includes("无提示词填空（冠词、介词、连词、代词）"));
assert.ok(!zsb.zengChapters.some(c => /翻译|听力理解|大作文|新题型/.test(c[0])), "专升本英语不应包含考研的翻译/大作文/听力");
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

// 5) 专升本知识库页：政治理论、英语显示新大纲，说明文字说明来源
await page.evaluate(() => { DB.put("meta", { id: "bulkSeen" }); ui.view = "kb"; ui.kbSubj = "pol"; ui.kbQuery = ""; ui.kbFilter = "all"; render(); });
await page.waitForSelector("#main .chapter");
const kbPol = await page.evaluate(() => ({ text: document.querySelector("#main").textContent, overflow: document.documentElement.scrollWidth > window.innerWidth + 2 }));
assert.match(kbPol.text, /专升本四科范围按 2026 年广东省普通专升本考试大纲整理/);
assert.match(kbPol.text, /马克思主义中国化时代化的历史进程与理论成果/);
assert.match(kbPol.text, /毛泽东思想和中国特色社会主义理论体系概论（2023 年版）/);
assert.match(kbPol.text, /习近平新时代中国特色社会主义思想概论（2023 年版）/);
assert.match(kbPol.text, /全面从严治党/);
assert.match(kbPol.text, /时事政治/);
assert.doesNotMatch(kbPol.text, /马克思主义基本原理/);
assert.equal(kbPol.overflow, false);
const polStats = await page.evaluate(() => subjStats("pol"));
assert.equal(polStats.n, 97);

await page.evaluate(() => { ui.kbSubj = "eng"; render(); });
await page.waitForTimeout(150);
const kbEng = await page.evaluate(() => ({
  text: document.querySelector("#main").textContent,
  no: [...document.querySelectorAll("#main .chapter .t")].map(x => x.textContent),
  overflow: document.documentElement.scrollWidth > window.innerWidth + 2,
}));
assert.match(kbEng.text, /阅读理解·第一节（四选一）/);
assert.match(kbEng.text, /语言运用·第二节（语法填空）/);
assert.match(kbEng.text, /试卷题型（不含听力）/);
assert.ok(!kbEng.no.some(t => /翻译|大作文|新题型/.test(t)), "专升本英语知识库不应出现翻译/大作文/新题型: " + kbEng.no.join(","));
assert.equal(kbEng.overflow, false);
const engStats = await page.evaluate(() => subjStats("eng"));
assert.equal(engStats.n, 34);

// 6) 设置页：专升本显示考试大纲参考（时间、参考书目、试卷结构），考研模式不显示
await page.evaluate(() => go("setup"));
await page.waitForSelector("#zsbSyllabus");
const syl = await page.evaluate(() => {
  const el = document.querySelector("#zsbSyllabus");
  const text = el.textContent;
  return { text, open: el.open, overflow: document.documentElement.scrollWidth > window.innerWidth + 2, rows: el.querySelectorAll("table tbody tr").length, tables: el.querySelectorAll("table").length };
});
assert.equal(syl.open, false, "考试大纲参考默认收起");
assert.match(syl.text, /考试大纲参考（2026 版）/);
assert.match(syl.text, /总分 500 分/);
assert.match(syl.text, /3 月 28 日（周六）至 29 日/);
assert.match(syl.text, /eea\.gd\.gov\.cn/);
for (const t of ["政治理论", "英语", "高等数学", "电子技术基础"]) assert.ok(syl.text.includes(t), "考试大纲缺少 " + t);
assert.match(syl.text, /120 分钟 · 满分 100 分/);
assert.match(syl.text, /150 分钟 · 满分 200 分/);
assert.match(syl.text, /毛泽东思想和中国特色社会主义理论体系概论》（2023 年版）/);
assert.match(syl.text, /高等职业教育专科英语课程标准（2021 年版）/);
assert.match(syl.text, /同济大学数学科学学院编：《高等数学》（第八版）/);
assert.match(syl.text, /9787040554199/);
assert.match(syl.text, /9787040556643/);
assert.match(syl.text, /辨析题2 题 × 7 分14 分|辨析题/);
assert.match(syl.text, /15 题 × 2 分/);
assert.match(syl.text, /20 题 × 3 分/);
assert.match(syl.text, /不含听力/);
assert.match(syl.text, /网络整理版/);
assert.equal(syl.tables, 4);
assert.equal(syl.rows, 6 + 5 + 4 + 4 + 4, "每个科目应有结构行 + 合计行");
assert.equal(syl.overflow, false);

// 展开大纲查看各科细节
await page.locator("#zsbSyllabus > summary").click();
await page.waitForTimeout(100);
assert.equal(await page.evaluate(() => document.querySelector("#zsbSyllabus").open), true);
await page.locator("#zsbSyllabus details.fold > summary").nth(1).click();
await page.waitForTimeout(100);
assert.equal(await page.evaluate(() => document.querySelectorAll("#zsbSyllabus details.fold")[1].open), true);
assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2), false, "展开考纲后手机宽度不应横向溢出");

// 考研模式：设置页不出现专升本考纲卡片
await page.evaluate(async () => { saveS({ mode: "kaoyan" }); applyMode("kaoyan"); await DB.flush(); go("setup"); });
await page.waitForTimeout(200);
assert.equal(await page.evaluate(() => !!document.querySelector("#zsbSyllabus")), false, "考研模式不应显示专升本考试大纲");

assert.deepEqual(errors, []);
await context.close();
await browser.close();
server.close();
console.log("phase6 kb textbook tests passed");
