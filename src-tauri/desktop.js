// This bridge is included only in the installed application.
const invokeDesk = window.__TAURI__.core.invoke;
const DB = (() => {
  const cols = ["progress","customKp","mistakes","exams","sessions","materials","schools","todos","meta","mentor","questions","quiz","qWrong","cards","cardReviewLogs","studyPlans","studyGoals","examConfigs","knowledgeTrees","knowledgeVersions","electronicLessons","weakSnapshots","planAdjustments"];
  const mem = Object.fromEntries(cols.map(c => [c, Object.create(null)]));
  const committed = Object.fromEntries(cols.map(c => [c, Object.create(null)]));
  const versions = Object.fromEntries(cols.map(c => [c, Object.create(null)]));
  let persistent = true;
  let writeChain = Promise.resolve();
  let writeError = null;
  let writeFailureSeq = 0;
  let notified = false;
  function showFailure(err) {
    const detail = err ? "（" + String(err.message || err).slice(0, 120) + "）" : "";
    let node = document.getElementById("storage-warning");
    if (!node) {
      node = document.createElement("div");
      node.id = "storage-warning";
      node.style.cssText = "position:fixed;inset:0 0 auto;z-index:999999;padding:16px;background:#941212;color:white";
      document.body.append(node);
    }
    node.textContent = "本机数据库读写失败。请先导出备份，检查剩余磁盘空间，暂勿退出或同步。" + detail;
    if (!node.querySelector("button")) {
      const retry = document.createElement("button");
      retry.textContent = "重新检查存储";
      retry.style.cssText = "margin-left:12px;padding:4px 8px;border:0;border-radius:6px;cursor:pointer";
      retry.onclick = () => { DB.healthCheck(); };
      node.append(retry);
    }
  }
  function failure(err) {
    persistent = false;
    showFailure(err);
    if (!notified) {
      notified = true;
      if (typeof toast === "function") { try { toast("保存失败：本机数据库写入失败"); } catch (e) {} }
    }
  }
  async function call(cmd, args) {
    try { return await invokeDesk(cmd, args); }
    catch (err) { failure(err); throw err; }
  }
  function snapshot(obj) { return JSON.parse(JSON.stringify(obj)); }
  function enqueue(task) {
    const run = writeChain.then(task);
    writeChain = run.catch(err => { writeError = err; writeFailureSeq++; failure(err); });
    return run;
  }
  function putRecord(col, obj) {
    if (!Object.hasOwn(mem, col) || !obj || !obj.id) throw Error("无效记录");
    mem[col][obj.id] = obj;
    const recordSnapshot = snapshot(obj);
    const version = (versions[col][obj.id] || 0) + 1;
    versions[col][obj.id] = version;
    const item = JSON.stringify({ col, data: recordSnapshot });
    const p = enqueue(async () => {
      try {
        await call("write_item", { bucket: "docs", id: col + "/" + obj.id, item });
        committed[col][obj.id] = recordSnapshot;
        if (versions[col][obj.id] === version) mem[col][obj.id] = snapshot(recordSnapshot);
      } catch (err) {
        if (versions[col][obj.id] === version) {
          const old = committed[col][obj.id];
          if (old) mem[col][obj.id] = snapshot(old); else delete mem[col][obj.id];
        }
        if (typeof render === "function") { try { render(); } catch (e) {} }
        throw err;
      }
    });
    return withSave(obj, p);
  }
  return {
    cols,
    async init() {
      const pageSize = 1000; let offset = 0;
      while (true) {
        const rows = await call("list_items", { bucket: "docs", offset, limit: pageSize });
        for (const row of rows) {
          try {
            const { col, data } = JSON.parse(row);
            if (Object.hasOwn(mem, col) && data && data.id) { mem[col][data.id] = data; committed[col][data.id] = snapshot(data); }
          } catch (e) { failure(e); }
        }
        if (rows.length < pageSize) break;
        offset += rows.length;
      }
    },
    get persistent() { return persistent; },
    all(col) { return Object.values(mem[col]).filter(x => !x.deleted); },
    raw(col) { return Object.values(mem[col]); },
    get(col, id) { const x = mem[col][id]; return x && !x.deleted ? x : null; },
    put(col, obj) { obj.id ||= uid(); obj.createdAt ||= Date.now(); obj.updatedAt = Date.now(); return putRecord(col, obj); },
    del(col, id) {
      const x = mem[col][id];
      if (!x) return;
      x.deleted = true; x.updatedAt = Date.now();
      return putRecord(col, x);
    },
    merge(col, obj) {
      const x = mem[col][obj.id];
      if (!x || (obj.updatedAt || 0) > (x.updatedAt || 0)) return putRecord(col, obj);
    },
    putRaw(col, obj) {
      if (!Object.hasOwn(mem, col) || !obj || !obj.id) throw new Error("无效记录");
      return putRecord(col, obj);
    },
    removeRaw(col, id) {
      if (!Object.hasOwn(mem, col)) return Promise.resolve();
      delete mem[col][id]; delete committed[col][id]; delete versions[col][id];
      return enqueue(() => call("delete_item", { bucket: "docs", id: col + "/" + id }));
    },
    async flush() {
      await writeChain;
      if (writeError) { const err = writeError; writeError = null; throw err; }
    },
    async healthCheck() {
      const probe = "health-probe-" + Date.now();
      const id = "meta/" + probe;
      const item = JSON.stringify({ col: "meta", data: { id: probe, createdAt: Date.now(), updatedAt: Date.now() } });
      try {
        await writeChain;
        const seqAtStart = writeFailureSeq;
        await enqueue(async () => {
          await call("write_item", { bucket: "docs", id, item });
          await call("delete_item", { bucket: "docs", id });
        });
        await writeChain;
        if (writeFailureSeq !== seqAtStart) throw writeError || new Error("写入队列在健康检查期间失败");
        persistent = true; writeError = null; notified = false;
        const node = document.getElementById("storage-warning"); if (node) node.remove();
        if (typeof toast === "function") toast("本机存储已恢复，可以继续保存");
        return true;
      } catch (err) { failure(err); return false; }
    },
    async importAll(records, photos) {
      const items = [];
      for (const r of records) items.push(["docs", r.col + "/" + r.obj.id, JSON.stringify({ col: r.col, data: snapshot(r.obj) })]);
      for (const p of photos) items.push(["photos", p.id, JSON.stringify({ id: p.id, data: p.data })]);
      await enqueue(() => call("import_items", { items }));
      for (const r of records) { mem[r.col][r.obj.id] = r.obj; committed[r.col][r.obj.id] = snapshot(r.obj); versions[r.col][r.obj.id] = (versions[r.col][r.obj.id] || 0) + 1; }
    },
    photoPut(id, data) {
      if (!isSafeRecordId(id)) return Promise.reject(new Error("图片编号不合法"));
      if (!isSafePhotoData(data)) return Promise.reject(new Error("图片数据不合法"));
      const item = JSON.stringify({ id, data });
      return enqueue(() => call("write_item", { bucket: "photos", id, item }));
    },
    async photoGet(id) {
      const row = await call("read_photo", { id });
      if (!row) return null;
      try { return JSON.parse(row).data; } catch (e) { failure(e); throw e; }
    },
    async photoAll() {
      const out = [];
      const pageSize = 1000; let offset = 0;
      while (true) {
        const rows = await call("list_items", { bucket: "photos", offset, limit: pageSize });
        for (const row of rows) {
          try { const p = JSON.parse(row); if (!p || !p.id || typeof p.data !== "string") throw new Error("Invalid photo record"); out.push(p); }
          catch (e) { failure(e); throw e; }
        }
        if (rows.length < pageSize) break;
        offset += rows.length;
      }
      return out;
    },
    photoClear() { return enqueue(() => call("clear_photos", {})); }
  };
})();
async function saveBlob(name, blob) {
  try {
    const data = await new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result.split(",")[1]);
      r.onerror = reject;
      r.readAsDataURL(blob);
    });
    return (await invokeDesk("export_file", { name, content: data })) ? "ok" : "declined";
  } catch { toast("导出失败，请保留原扩展名并检查存储空间"); return ""; }
}
