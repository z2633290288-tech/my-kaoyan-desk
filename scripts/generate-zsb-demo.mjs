// 生成专升本演示测试数据：用当前应用代码真实创建记录，再按备份格式导出。
// 依赖：npm install --no-save --package-lock=false playwright@1.56.1 && npx playwright install chromium
// 运行：node scripts/generate-zsb-demo.mjs
// 输出：test-data/zsb-demo-<YYYY-MM-DD>.json
import { launchBrowser } from "../tests/browser-helper.mjs";
import { createServer } from "node:http";
import { readFile, writeFile, unlink, readdir } from "node:fs/promises";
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
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, acceptDownloads: true });
const page = await context.newPage();
const errors = [];
page.on("pageerror", e => errors.push(String(e)));
await page.goto(url);
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
await page.waitForTimeout(400);
await page.evaluate(() => { const q = document.querySelector(".quote"); if (q) q.click(); });
await page.waitForTimeout(300);

const date = await page.evaluate(() => today());
const backup = await page.evaluate(async () => {
  const day = n => addDays(today(), n);
  const now = Date.now();

  // 1) 切到专升本 + 韩山师范学院主题，填好 2028 考试日期与配置
  saveS({ mode: "zsb", theme: "hstc", examDate: "2028-03-25", startDate: addDays(today(), -31), targets: { math: 70, eng: 70, pol: 70, cs: 140 }, school: "韩山师范学院", major: "电子信息工程", dailyGoalMin: 480, favSubj: "math", dark: false, homeView: "home", fontScale: 1 });
  applyMode("zsb");
  applyTheme();
  const cfg = examConfig("zsb");
  saveExamConfig("zsb", {
    ...cfg, region: "广东省", examType: "普通专升本统一考试", targetYear: 2028, examDate: "2028-03-25",
    targetMajor: "电子信息工程", policyStatus: "等待2028年官方政策公布",
    subjects: [
      { id: "pol", name: "政治理论", full: 100, target: 70 },
      { id: "eng", name: "英语", full: 100, target: 70 },
      { id: "math", name: "高等数学", full: 100, target: 70 },
      { id: "cs", name: "电子技术基础", full: 200, target: 140 },
    ],
  });
  for (const k of ["juniorMajor", "household"]) { const c = examConfig("zsb"); if (k in c) { delete c[k]; DB.put("examConfigs", c); } }
  ensureModeDefaults();
  try { ensureElectronicLessons(); } catch (e) {}
  ensureElectronicQuestions();

  // 2) 学习记录（近 7 天，共 10 条）
  const sessions = [
    ["demo-s1", "math", 0, 90, "高数极限与连续", "08:30"],
    ["demo-s2", "eng", 0, 55, "英语阅读两篇", "10:20"],
    ["demo-s3", "cs", 0, 80, "二极管与三极管复习", "14:10"],
    ["demo-s4", "pol", 0, 60, "政治选择题 30 道", "19:30"],
    ["demo-s5", "math", -1, 75, "函数专题错题", "19:30"],
    ["demo-s6", "cs", -1, 100, "三极管与放大电路", "15:00"],
    ["demo-s7", "eng", -2, 45, "核心词汇", "08:00"],
    ["demo-s8", "math", -3, 70, "极限计算", "20:00"],
    ["demo-s9", "cs", -4, 65, "逻辑门与组合逻辑", "16:30"],
    ["demo-s10", "pol", -5, 50, "政治基础", "09:40"],
  ];
  sessions.forEach(([id, subj, off, minutes, note, from], i) => DB.put("sessions", { id, subj, date: day(off), minutes, note, from, startedAt: now - (i + 2) * 3600000, createdAt: now - (i + 2) * 3600000, updatedAt: now }));

  // 3) 今日待办（6 条今天 + 1 条昨天，共 7 条）
  const todos = [
    ["demo-t1", "高数极限专题 20 题", "math", 0, false, 60, 2, "极限计算", 0],
    ["demo-t2", "英语阅读 2 篇", "eng", 0, false, 45, 1, "阅读理解", 0],
    ["demo-t3", "电子技术二极管复习", "cs", 0, false, 50, 2, "二极管", 0],
    ["demo-t4", "政治选择题 30 道", "pol", 0, false, 35, 1, "选择题", 0],
    ["demo-t5", "背单词 50 个", "eng", 0, true, 30, 1, "核心词汇", 1],
    ["demo-t6", "整理错题本", "math", -1, false, 40, 2, "错题整理", 0],
    ["demo-t7", "模拟测验一套", "cs", 0, false, 120, 2, "模拟考试", 0],
  ];
  todos.forEach(([id, title, subj, off, done, estimateMin, priority, kp, pomos]) => DB.put("todos", { id, title, subj, date: day(off), done, estimateMin, priority, kp, pomos, auto: false, createdAt: now - 3600000, updatedAt: now }));

  // 4) 拍题错题（4 条）
  const mistakes = [
    { id: "demo-m1", subj: "math", title: "极限计算：等价无穷小替换", note: "注意替换条件，先判断是否同阶。", imp: 2, redo: 3, mastered: false, stage: 3, nextReview: day(0) },
    { id: "demo-m2", subj: "cs", title: "二极管导通判断", note: "先判断假设导通还是截止，再验证。", imp: 2, redo: 2, mastered: false, stage: 2, nextReview: day(0) },
    { id: "demo-m3", subj: "eng", title: "阅读理解干扰项", note: "定位原文，不要凭常识选。", imp: 1, redo: 2, mastered: false, stage: 1, nextReview: day(0) },
    { id: "demo-m4", subj: "pol", title: "政治选择题易错点", note: "区分“根本原因”和“直接原因”。", imp: 1, redo: 2, mastered: true, stage: 0, nextReview: day(7) },
  ];
  mistakes.forEach((m, i) => DB.put("mistakes", { ...m, createdAt: now - 86400000 * 3 + i, updatedAt: now }));

  // 5) 套卷成绩（4 条）
  const exams = [
    ["demo-exam-1", "真题", "math", "2025", 72, 180, -19, "测试数据"],
    ["demo-exam-2", "真题", "math", "2026", 81, 180, -12, "测试数据"],
    ["demo-exam-3", "真题", "cs", "2024", 68, 180, -10, "测试数据"],
    ["demo-exam-4", "真题", "cs", "2025", 79, 180, -5, "测试数据"],
  ];
  exams.forEach(([id, type, subj, year, score, minutes, off, note]) => DB.put("exams", { id, type, subj, year, score, minutes, date: day(off), note, createdAt: now - 86400000 * 10, updatedAt: now }));

  // 6) 记忆卡片（5 张，均到期）
  const cards = [
    ["demo-c1", "math", "formula", "函数与极限", "极限计算", "sin x / x → ?", "x→0 时 sin x / x → 1"],
    ["demo-c2", "eng", "concept", "核心词汇", "高频词汇", "essential", "必要的、本质的"],
    ["demo-c3", "cs", "formula", "第三章 二极管及其基本电路", "PN 结的形成及特性", "硅二极管正向导通压降", "约 0.7V"],
    ["demo-c4", "pol", "concept", "马克思主义基本原理", "马克思主义哲学", "实践的基本形式", "物质生产实践"],
    ["demo-c5", "cs", "pitfall", "第五章 双极型三极管（BJT）及其放大电路", "基本共射极放大电路", "静态工作点的作用", "让三极管工作在合适区域"],
  ];
  cards.forEach(([id, subj, kind, chapter, kp, front, back], i) => DB.put("cards", { id, subj, kind, chapter, kp, front, back, nextReview: day(0), reviewStage: 0, reviewLog: [], createdAt: now - 86400000 * 2 + i, updatedAt: now }));

  // 7) 知识点进度（6 条，覆盖四科与新课程）
  const progresses = [
    ["cs-ch-1-kp-1", 3, -1, undefined], ["cs-ch-1-kp-2", 2, -1, day(0)],
    ["cs-ch-2-kp-1", 1, -1, day(0)], ["math-ch-1-kp-1", 2, -1, day(0)],
    ["eng-ch-1-kp-1", 3, -1, undefined], ["pol-ch-1-kp-1", 1, -1, day(0)],
  ];
  progresses.forEach(([id, status, learnedOff, nextReview], i) => DB.put("progress", { id, status, stage: 0, ...(nextReview ? { nextReview } : {}), learnedAt: day(learnedOff), ...(status === 3 ? { masteredAt: day(learnedOff) } : {}), createdAt: now + i, updatedAt: now + i }));

  // 8) 每日学习计划（1 条）与学习目标（1 条）
  DB.put("studyPlans", { id: "demo-plan-1", date: day(0), subj: "math", chapter: "函数与极限", kp: "极限计算", minutes: 60, goal: "完成高数极限专题", repeat: "none", weekday: 0, createdAt: now, updatedAt: now });
  DB.put("studyGoals", { id: "goalCfg", dailyMinutes: 480, weeklyMinutes: 3000, subjectMinutes: { math: 120, eng: 90, pol: 90, cs: 180 }, subjectPriority: { math: 2, eng: 1, pol: 1, cs: 2 }, dailyQuestions: 30, dailyCards: 20, updatedAt: now, createdAt: now });

  // 9) 自编题（5 道）与题库错题（4 道）
  const demoQuestions = [
    { id: "demo-q1", subj: "math", type: "single", chapter: "函数与极限", kp: "极限计算", difficulty: "basic", stem: "当 x→0 时，sin x 与 x 的关系是？", options: ["A. 同阶无穷小", "B. 高阶无穷小", "C. 低阶无穷小", "D. 无关"], answer: "A", analysis: "sin x / x → 1，因此 sin x 与 x 是同阶无穷小。", source: "测试题", favorite: false },
    { id: "demo-q2", subj: "eng", type: "single", chapter: "核心词汇", kp: "高频词汇", difficulty: "basic", stem: "Choose the closest meaning of “essential”.", options: ["A. 必要的", "B. 可选的", "C. 暂时的", "D. 无关的"], answer: "A", analysis: "essential 表示“必要的、本质的”。", source: "测试题", favorite: true },
    { id: "demo-q3", subj: "pol", type: "single", chapter: "马克思主义基本原理", kp: "马克思主义哲学", difficulty: "medium", stem: "下列选项中，属于实践基本形式的是？", options: ["A. 物质生产实践", "B. 纯粹思维活动", "C. 主观想象", "D. 个人幻想"], answer: "A", analysis: "物质生产实践是实践的基本形式。", source: "测试题", favorite: false },
    { id: "demo-q4", subj: "cs", type: "single", chapter: "第三章 二极管及其基本电路", kp: "二极管", difficulty: "basic", stem: "硅二极管正向导通时，两端电压约为？", options: ["A. 0.7V", "B. 0.3V", "C. 5V", "D. 12V"], answer: "A", analysis: "硅二极管正向导通压降约为 0.7V。", source: "测试题", favorite: false },
    { id: "demo-q5", subj: "cs", type: "single", chapter: "第五章 双极型三极管（BJT）及其放大电路", kp: "基本共射极放大电路", difficulty: "medium", stem: "共射放大电路静态工作点的主要作用是？", options: ["A. 使三极管工作在合适区域", "B. 提高电源电压", "C. 减小输入电阻", "D. 让信号失真更大"], answer: "A", analysis: "合适的静态工作点可以避免截止和饱和失真。", source: "测试题", favorite: true },
  ];
  demoQuestions.forEach(q => DB.put("questions", { ...q, createdAt: now, updatedAt: now }));
  const qById = id => questionById(id);
  recordWrongAttempt(qById("demo-q1"), false, "B", "practice");
  recordWrongAttempt(qById("demo-q1"), false, "B", "practice");
  recordWrongAttempt(qById("demo-q1"), true, "A", "practice");
  recordWrongAttempt(qById("demo-q2"), false, "B", "practice");
  recordWrongAttempt(qById("demo-q4"), false, "B", "practice");
  recordWrongAttempt(qById("demo-q4"), false, "B", "practice");
  recordWrongAttempt(qById("demo-q5"), false, "B", "practice");
  recordWrongAttempt(qById("demo-q5"), true, "A", "practice");

  // 10) 电子技术模拟考试历史（用当前真实考试流程生成题目快照与成绩）
  const form = {
    ...examFormDefaults(), name: "专升本电子技术模拟测一", subject: "cs", minutes: 30, fullScore: 100,
    counts: { single: 3, multi: 1, judge: 2, fill: 3, calc: 2, short: 0 }, random: false, chapter: "all", kpId: "all", manualMode: false,
  };
  const examRec = startElectronicExam(form);
  if (!examRec) throw new Error("生成电子技术模拟考试失败");
  const ids = examRec.questionIds;
  ids.forEach((id, i) => {
    const q = examRec.snapshots[id];
    if (i === ids.length - 1) return; // 留 1 题未答，便于查看未答统计
    if (i === 3 || i === 8) {
      examRec.answers[id] = q.type === "judge" ? (q.answer === "正确" ? "错误" : "正确") : (String(q.answer) === "B" ? "A" : "B");
    } else examRec.answers[id] = q.answer;
  });
  examRec.startedAt = now - 28 * 60000; examRec.lastTickAt = now - 8 * 60000;
  submitElectronicExam(examRec, false);

  // 11) 资料与院校示例（2 条）
  DB.put("materials", { id: "demo-mat-1", subj: "math", phase: "基础", name: "高数错题整理", status: 0, createdAt: now, updatedAt: now });
  DB.put("schools", { id: "demo-school-1", year: "2028", name: "示例本科院校", line: 380, apply: "2028-04", admit: "2028-06", createdAt: now, updatedAt: now });

  // 12) 弱项快照（若考试提交尚未生成，则补一条）
  try { weakSaveSnapshot(); } catch (e) {}

  await DB.flush();

  const docs = {};
  DB.cols.forEach(c => { docs[c] = DB.rawAll(c).filter(o => backupAllowed(c, o)); });
  const out = { app: "kaoyan-desk", version: 1, exportedAt: new Date().toISOString(), docs, photos: [] };
  // 按真实导出的 JSON 文本做一次自检（JSON 序列化会把共享引用展开成独立对象）
  const plain = JSON.parse(JSON.stringify(out));
  validateBackup(plain);
  return plain;
});

const outFile = join(root, "test-data", `zsb-demo-${date}.json`);
await writeFile(outFile, JSON.stringify(backup), "utf8");
// 清理旧的日期版本，只保留最新一份
const files = (await readdir(join(root, "test-data"))).filter(f => /^zsb-demo-\d{4}-\d{2}-\d{2}\.json$/.test(f) && f !== `zsb-demo-${date}.json`);
for (const f of files) await unlink(join(root, "test-data", f));
const counts = Object.fromEntries(Object.entries(backup.docs).map(([k, v]) => [k, v.length]));
console.log(JSON.stringify({ file: outFile, date, counts, skippedOldFiles: files, errors }, null, 1));
await browser.close();
server.close();
if (errors.length) process.exit(1);
