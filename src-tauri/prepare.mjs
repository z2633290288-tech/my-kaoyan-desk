import {readFileSync,writeFileSync,copyFileSync,mkdirSync} from "node:fs";
import {fileURLToPath} from "node:url";
import assert from "node:assert/strict";
process.chdir(fileURLToPath(new URL(".",import.meta.url)));
if(process.env.KAOYAN_PREPARED==="1") process.exit(0);
const read=p=>readFileSync(p,"utf8").replaceAll("\r\n","\n");
let html=read("../index.html");
function patch(from,to,value) {
  const a=html.indexOf(from), b=html.indexOf(to,a+from.length);
  assert(a>=0 && b>a,"Web source changed: "+from);
  html=html.slice(0,a)+value+"\n"+html.slice(b);
}
patch("async function saveBlob(name, blob)","function loadScript(","");
patch("const DB = (() => {","const DEFAULT_SETTINGS",read("desktop.js"));
patch("  let saved = false;\n  try { const dl = window.claude", "function validateBackup(data)",`  const result = await saveBlob(name,new Blob([json],{type:"application/json"}));
  if (result) toast(result==="ok"?"已导出备份":"已取消导出");
}`);
patch("  // 部署到自己的网址后","})();","");
html=html.replace('location.protocol.startsWith("http") && !/claude\\.(ai|site)|claudeusercontent/.test(location.host)', 'DB.persistent')
  .replace("数据保存在浏览器中","数据保存在本机独立 SQLite 数据库中")
  .replace("同步密码和加密口令只保存在当前页面的内存中，不写入本机数据库、备份或浏览器存储；刷新或关闭后需要重新输入。","同步密码和加密口令只保存在当前内存中，不写入本机数据库或备份；重启后需要重新输入。")
  .replace("当前是预览页面，不能同步。用云开发给你的网址打开学习台，就能在这里登录同步。","本机存储不可用，暂时停止同步。")
  .replace("预览页面里不能同步，请用云开发给你的网址打开学习台","本机存储不可用，暂时停止同步")
  .replace('await DB.init();','try { await DB.init(); } catch { document.body.textContent="无法读取学习数据库。请检查磁盘空间和应用数据目录权限。"; return; }')
  .replace('在手机和 iPad 上使用','手机版与数据迁移')
  .replace('用手机打开这个页面的链接。','请单独部署网页，在手机上访问自己的 HTTPS 网址。');
assert(html.includes("const canSync = () => DB.persistent"));
assert(!html.includes("indexedDB.open") && !html.includes("serviceWorker.register"));
assert(html.includes('const CB_DEFAULT_ENV')===false);
const i=html.indexOf('<script>\n"use strict";'), end=html.lastIndexOf("</script>");
assert(i>0 && end>i);
const script=html.slice(i+8,end);
new Function(script);
html=html.slice(0,i)+'<script src="app.js"></script>'+html.slice(end+9);
mkdirSync("web/lib",{recursive:true});
for(const asset of ["icon.svg","LICENSE","THIRD_PARTY_NOTICES.txt","lib/cloudbase.js","lib/html2canvas.min.js","lib/jspdf.umd.min.js"])copyFileSync("../"+asset,"web/"+asset);
writeFileSync("web/app.js",script);
writeFileSync("web/index.html",html);
