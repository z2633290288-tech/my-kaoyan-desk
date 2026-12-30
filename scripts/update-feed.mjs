// 生成自动更新清单 update.json，并把安卓安装包放进 download/ 目录（随 GitHub Pages 一起发布）。
// 用法：node scripts/update-feed.mjs --apk <安装包路径> --notes <每行一条更新说明的文本文件>
// 说明：APK 复制为 download/kaoyan-desk-arm64-<version>.apk（带版本号，避免 Pages CDN / jsDelivr 缓存旧包），
//       旧版本 APK 会从 download/ 清理；update.json 写入版本号、发布时间、更新说明、安装包地址（url + mirrors 多线路）/大小/SHA-256。
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
const version = pkg.version;
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error("package.json 版本号格式不对: " + version);
const args = process.argv.slice(2);
const opt = k => { const i = args.indexOf("--" + k); return i >= 0 ? args[i + 1] : ""; };
const apk = opt("apk");
const notesFile = opt("notes");
if (!apk) { console.error("用法: node scripts/update-feed.mjs --apk <apk路径> [--notes <说明文件>]"); process.exit(1); }
const notes = notesFile ? readFileSync(resolve(notesFile), "utf8").split(/\r?\n/).map(s => s.trim()).filter(Boolean) : [];
const dir = resolve(root, "download");
mkdirSync(dir, { recursive: true });
const name = `kaoyan-desk-arm64-${version}.apk`;
for (const f of readdirSync(dir)) if (/^kaoyan-desk-arm64-.*\.apk$/.test(f) && f !== name) rmSync(resolve(dir, f));
const dest = resolve(dir, name);
const src = resolve(apk);
if (src !== dest) copyFileSync(src, dest);
const buf = readFileSync(dest);
const sha256 = createHash("sha256").update(buf).digest("hex");
// 安装包下载线路：主线路用 jsDelivr（gcore 节点，国内通常比 GitHub Pages 快），
// 其余 jsDelivr 节点备用，最后是 GitHub Pages 兜底；应用端会先测速再挑最快的一条。
// 文件名带版本号，新版本是新路径，不会被 jsDelivr 缓存成旧包。
const ghPath = `z2633290288-tech/my-kaoyan-desk@main/download/${name}`;
const mirrors = [
  `https://gcore.jsdelivr.net/gh/${ghPath}`,
  `https://fastly.jsdelivr.net/gh/${ghPath}`,
  `https://cdn.jsdelivr.net/gh/${ghPath}`,
  `https://z2633290288-tech.github.io/my-kaoyan-desk/download/${name}`,
];
const feed = {
  app: "kaoyan-desk",
  version,
  releasedAt: new Date().toISOString(),
  notes,
  android: { url: mirrors[0], mirrors: mirrors.slice(1), size: buf.length, sha256 },
};
writeFileSync(resolve(root, "update.json"), JSON.stringify(feed, null, 2) + "\n");
console.log(`update.json: v${version} · ${buf.length} B · ${sha256}`);
console.log(`apk: ${dest}`);
