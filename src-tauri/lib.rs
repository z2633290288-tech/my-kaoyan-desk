use base64::{engine::general_purpose::STANDARD, Engine};
use rusqlite::{params, Connection, OptionalExtension};
use serde_json::Value;
use std::{path::Path, sync::Mutex};
use tauri::{Manager, State};

mod lan;

struct Store(Mutex<Connection>);
type Reply<T> = Result<T, String>;

const DOC_COLLECTIONS: [&str; 23] = [
    "progress", "customKp", "mistakes", "exams", "sessions", "materials", "schools", "todos",
    "meta", "mentor", "questions", "quiz", "qWrong", "cards", "cardReviewLogs", "studyPlans", "studyGoals", "examConfigs", "knowledgeTrees", "knowledgeVersions", "electronicLessons",
    "weakSnapshots", "planAdjustments",
];
const MAX_ID_CHARS: usize = 128;
const MAX_RECORD_ITEM_BYTES: usize = 2 * 1024 * 1024;
const MAX_PHOTO_ITEM_BYTES: usize = 13 * 1024 * 1024;
const MAX_PHOTO_DATA_CHARS: usize = 12 * 1024 * 1024;
const MAX_BATCH_ITEMS: usize = 55_000;
const MAX_BATCH_BYTES: usize = 256 * 1024 * 1024;
const LIST_PAGE_DEFAULT: u32 = 1_000;
const LIST_PAGE_MAX: u32 = 5_000;
const MAX_EXPORT_BYTES: usize = 64 * 1024 * 1024;

fn valid_record_id(id: &str) -> bool {
    let len = id.chars().count();
    if len == 0 || len > MAX_ID_CHARS || id == "." || id.contains("..") {
        return false;
    }
    if matches!(id, "__proto__" | "prototype" | "constructor" | "then") {
        return false;
    }
    id.chars().all(|c| {
        let code = c as u32;
        code >= 0x20
            && code != 0x7f
            && !matches!(c, '\\' | '<' | '>' | '"' | '\'' | '&')
    })
}

fn valid_docs_id(id: &str) -> Option<(&str, &str)> {
    let (col, record_id) = id.split_once('/')?;
    if !DOC_COLLECTIONS.contains(&col) || !valid_record_id(record_id) {
        return None;
    }
    Some((col, record_id))
}

fn valid_json_value(value: &Value, depth: usize) -> bool {
    if depth > 8 {
        return false;
    }
    match value {
        Value::Null | Value::Bool(_) => true,
        Value::Number(n) => n.as_f64().is_some_and(f64::is_finite),
        Value::String(s) => s.chars().count() <= 200_000,
        Value::Array(items) => {
            items.len() <= 5_000 && items.iter().all(|v| valid_json_value(v, depth + 1))
        }
        Value::Object(object) => {
            object.len() <= 500
                && object.iter().all(|(key, v)| {
                    key.chars().count() <= 200
                        && !matches!(
                            key.as_str(),
                            "__proto__" | "prototype" | "constructor" | "then"
                        )
                        && valid_json_value(v, depth + 1)
                })
        }
    }
}

fn valid_base64_text(text: &str) -> bool {
    if text.is_empty() || text.len() % 4 == 1 {
        return false;
    }
    let mut padding = 0;
    for byte in text.bytes() {
        if byte == b'=' {
            padding += 1;
            if padding > 2 {
                return false;
            }
        } else if padding > 0
            || !(byte.is_ascii_alphanumeric() || byte == b'+' || byte == b'/')
        {
            return false;
        }
    }
    true
}

fn valid_photo_data(data: &str) -> bool {
    if data.chars().count() > MAX_PHOTO_DATA_CHARS {
        return false;
    }
    let Some((header, encoded)) = data.split_once(";base64,") else {
        return false;
    };
    let kind = match header {
        "data:image/jpeg" => "jpeg",
        "data:image/png" => "png",
        "data:image/webp" => "webp",
        "data:image/gif" => "gif",
        _ => return false,
    };
    if !valid_base64_text(encoded) {
        return false;
    }
    let head_len = encoded.len().min(24);
    let mut head = encoded[..head_len].to_string();
    while head.len() % 4 != 0 {
        head.push('=');
    }
    let Ok(bytes) = STANDARD.decode(head) else {
        return false;
    };
    match kind {
        "jpeg" => bytes.starts_with(&[0xFF, 0xD8, 0xFF]),
        "png" => bytes.starts_with(&[0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]),
        "gif" => bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a"),
        "webp" => bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP"),
        _ => false,
    }
}

fn validate_doc_item(id: &str, item: &str) -> Reply<()> {
    let (col, record_id) = valid_docs_id(id).ok_or_else(|| "Invalid record id".to_string())?;
    if item.len() > MAX_RECORD_ITEM_BYTES {
        return Err("Record too large".into());
    }
    let value: Value = serde_json::from_str(item).map_err(|_| "Invalid record data")?;
    let wrapper = value.as_object().ok_or("Invalid record data")?;
    if wrapper.len() != 2 || wrapper.get("col").and_then(Value::as_str) != Some(col) {
        return Err("Invalid record data".into());
    }
    let data = wrapper
        .get("data")
        .and_then(Value::as_object)
        .ok_or("Invalid record data")?;
    if data.get("id").and_then(Value::as_str) != Some(record_id) {
        return Err("Invalid record data".into());
    }
    if !valid_json_value(&Value::Object(data.clone()), 0) {
        return Err("Invalid record data".into());
    }
    Ok(())
}

fn validate_photo_item(id: &str, item: &str) -> Reply<()> {
    if !valid_record_id(id) {
        return Err("Invalid photo id".into());
    }
    if item.len() > MAX_PHOTO_ITEM_BYTES {
        return Err("Photo too large".into());
    }
    let value: Value = serde_json::from_str(item).map_err(|_| "Invalid photo data")?;
    let wrapper = value.as_object().ok_or("Invalid photo data")?;
    if wrapper.len() != 2 || wrapper.get("id").and_then(Value::as_str) != Some(id) {
        return Err("Invalid photo data".into());
    }
    let data = wrapper
        .get("data")
        .and_then(Value::as_str)
        .ok_or("Invalid photo data")?;
    if !valid_photo_data(data) {
        return Err("Invalid photo data".into());
    }
    Ok(())
}

fn validate_item(bucket: &str, id: &str, item: &str) -> Reply<()> {
    match bucket {
        "docs" => validate_doc_item(id, item),
        "photos" => validate_photo_item(id, item),
        _ => Err("Invalid bucket".into()),
    }
}
fn valid_bucket_id(bucket: &str, id: &str) -> bool {
    match bucket {
        "docs" => valid_docs_id(id).is_some(),
        "photos" => valid_record_id(id),
        _ => false,
    }
}

fn validate_import_items(items: &[(String, String, String)]) -> Reply<()> {
    if items.len() > MAX_BATCH_ITEMS {
        return Err("Batch too large".into());
    }
    let mut total_bytes = 0usize;
    for (bucket, id, item) in items {
        total_bytes = total_bytes
            .checked_add(item.len())
            .ok_or("Batch too large")?;
        if total_bytes > MAX_BATCH_BYTES {
            return Err("Batch too large".into());
        }
        validate_item(bucket, id, item)?;
    }
    Ok(())
}

fn open_db(path: &Path) -> rusqlite::Result<Connection> {
    let db = Connection::open(path)?;
    db.execute_batch("PRAGMA journal_mode=WAL;
        PRAGMA synchronous=FULL;
        PRAGMA busy_timeout=5000;
        CREATE TABLE IF NOT EXISTS items (
        bucket TEXT NOT NULL, id TEXT NOT NULL, item TEXT NOT NULL,
        PRIMARY KEY(bucket,id)
    )")?;
    Ok(db)
}

fn store(db: &Connection, bucket: &str, id: &str, item: &str) -> rusqlite::Result<()> {
    db.execute("INSERT OR REPLACE INTO items(bucket,id,item) VALUES(?1,?2,?3)",
               params![bucket,id,item])?;
    Ok(())
}

#[tauri::command]
fn write_item(state: State<'_, Store>, bucket: String, id: String, item: String) -> Reply<()> {
    validate_item(&bucket, &id, &item)?;
    let db = state.0.lock().map_err(|_| "Database busy")?;
    store(&db,&bucket,&id,&item).map_err(|e| e.to_string())
}

#[tauri::command]
fn delete_item(state: State<'_, Store>, bucket: String, id: String) -> Reply<()> {
    if !valid_bucket_id(&bucket, &id) {
        return Err("Invalid record".into());
    }
    let db = state.0.lock().map_err(|_| "Database busy")?;
    db.execute(
        "DELETE FROM items WHERE bucket=?1 AND id=?2",
        params![bucket, id],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn import_items(state: State<'_, Store>, items: Vec<(String, String, String)>) -> Reply<()> {
    validate_import_items(&items)?;
    let mut db = state.0.lock().map_err(|_| "Database busy")?;
    let tx = db.transaction().map_err(|e| e.to_string())?;
    {
        let mut stmt = tx
            .prepare("INSERT OR REPLACE INTO items(bucket,id,item) VALUES(?1,?2,?3)")
            .map_err(|e| e.to_string())?;
        for (bucket, id, item) in &items {
            stmt.execute(params![bucket, id, item])
                .map_err(|e| e.to_string())?;
        }
    }
    tx.commit().map_err(|e| e.to_string())?;
    Ok(())
}

fn list_items_page(
    db: &Connection,
    bucket: &str,
    offset: u32,
    limit: u32,
) -> rusqlite::Result<Vec<String>> {
    let mut stmt =
        db.prepare("SELECT item FROM items WHERE bucket=?1 ORDER BY rowid LIMIT ?2 OFFSET ?3")?;
    let rows = stmt.query_map(params![bucket, limit, offset], |row| row.get(0))?;
    rows.collect::<rusqlite::Result<_>>()
}

#[tauri::command]
fn list_items(
    state: State<'_, Store>,
    bucket: String,
    offset: Option<u32>,
    limit: Option<u32>,
) -> Reply<Vec<String>> {
    if !matches!(bucket.as_str(), "docs" | "photos") {
        return Err("Invalid bucket".into());
    }
    let offset = offset.unwrap_or(0);
    let limit = limit.unwrap_or(LIST_PAGE_DEFAULT).min(LIST_PAGE_MAX);
    let db = state.0.lock().map_err(|_| "Database busy")?;
    list_items_page(&db, &bucket, offset, limit).map_err(|e| e.to_string())
}

#[tauri::command]
fn read_photo(state: State<'_, Store>, id: String) -> Reply<Option<String>> {
    if !valid_record_id(&id) {
        return Err("Invalid photo id".into());
    }
    let db = state.0.lock().map_err(|_| "Database busy")?;
    db.query_row("SELECT item FROM items WHERE bucket='photos' AND id=?1",
                 [id], |row| row.get(0)).optional().map_err(|e| e.to_string())
}

#[tauri::command]
fn clear_photos(state: State<'_, Store>) -> Reply<()> {
    let db = state.0.lock().map_err(|_| "Database busy")?;
    db.execute("DELETE FROM items WHERE bucket='photos'",[]).map_err(|e| e.to_string())?;
    Ok(())
}

// Only the OS dialog can choose the destination. No filesystem access from JS.
#[cfg(not(target_os = "android"))]
#[tauri::command]
async fn export_file(name: String, content: String) -> Reply<bool> {
    let ext = name.rsplit('.').next().unwrap_or("");
    if !matches!(ext,"pdf"|"html"|"json"|"png") || name.contains(['/', '\\', ':', '\0']) {
        return Err("Invalid export name".into());
    }
    let max_bytes = if ext == "json" { MAX_BATCH_BYTES } else { MAX_EXPORT_BYTES };
    if content.len() > (max_bytes / 3).saturating_mul(4).saturating_add(16) {
        return Err("File too large".into());
    }
    let bytes = STANDARD.decode(content).map_err(|_| "Invalid file data")?;
    if bytes.len() > max_bytes {
        return Err("File too large".into());
    }
    let file = rfd::AsyncFileDialog::new().set_title("保存到电脑")
        .add_filter(ext.to_uppercase(), &[ext]).set_file_name(&name).save_file().await;
    let Some(file) = file else { return Ok(false) };
    if !file.path().extension().and_then(|e|e.to_str()).is_some_and(|e|e.eq_ignore_ascii_case(ext)) {
        return Err("Please keep the original extension".into());
    }
    file.write(&bytes).await.map_err(|e| e.to_string())?;
    Ok(true)
}

#[cfg(target_os = "android")]
#[tauri::command]
async fn export_file(_name: String, _content: String) -> Reply<bool> {
    Err("Android 版暂不支持直接保存导出文件".into())
}

// AI 识别（V1.6.36）：把用户在设置里配置的 OpenAI 兼容 chat/completions 接口转发一次。
// 只做透明代理：Key 与请求只来自本机用户配置，响应原样返回给前端做 JSON 校验。
#[tauri::command]
async fn ai_chat(
    base_url: String,
    api_key: String,
    model: String,
    system: Option<String>,
    prompt: String,
) -> Reply<String> {
    if !(base_url.starts_with("https://")
        || base_url.starts_with("http://127.0.0.1")
        || base_url.starts_with("http://localhost"))
    {
        return Err("接口地址必须是 https:// 开头".into());
    }
    if base_url.len() > 2_048 || model.len() > 200 || api_key.len() > 4_096 {
        return Err("AI 配置超出长度限制".into());
    }
    if prompt.is_empty() || prompt.len() > 200_000 {
        return Err("提示文本为空或超过 200KB".into());
    }
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(60))
        .connect_timeout(std::time::Duration::from_secs(15))
        .build()
        .map_err(|e| format!("AI 客户端初始化失败：{e}"))?;
    let mut messages = Vec::with_capacity(2);
    if let Some(sys) = system.filter(|s| !s.trim().is_empty()) {
        if sys.len() <= 32_000 {
            messages.push(serde_json::json!({"role": "system", "content": sys}));
        }
    }
    messages.push(serde_json::json!({"role": "user", "content": prompt}));
    let body = serde_json::json!({
        "model": model,
        "messages": messages,
        "temperature": 0.1,
        "max_tokens": 4000,
        "stream": false,
    });
    let resp = client
        .post(&base_url)
        .header("Authorization", format!("Bearer {api_key}"))
        .json(&body)
        .send()
        .await
        .map_err(|e| {
            if e.is_timeout() {
                "AI 接口超时（60 秒）".to_string()
            } else if e.is_connect() {
                "AI 接口连接失败，检查网络或接口地址".to_string()
            } else {
                format!("AI 请求失败：{e}")
            }
        })?;
    let status = resp.status();
    let data: Value = resp.json().await.map_err(|_| "AI 返回的不是 JSON".to_string())?;
    if !status.is_success() {
        let msg = data
            .get("error")
            .and_then(|e| e.get("message"))
            .and_then(Value::as_str)
            .or_else(|| data.get("message").and_then(Value::as_str))
            .unwrap_or("未知错误");
        return Err(format!("AI 接口错误 {status}：{msg}"));
    }
    let content = data
        .get("choices")
        .and_then(|c| c.get(0))
        .and_then(|c| c.get("message"))
        .and_then(|m| m.get("content"))
        .and_then(Value::as_str)
        .ok_or("AI 返回缺少内容")?;
    Ok(content.to_string())
}

#[cfg(target_os = "android")]
mod updater {
    use tauri::{
        plugin::{Builder, TauriPlugin},
        Runtime,
    };

    // 应用内更新：把 Kotlin 的 UpdaterPlugin 注册为 "updater" 插件，
    // 前端通过 plugin:updater|download / status / install 调用（权限见 capabilities/default.json）。
    pub fn init<R: Runtime>() -> TauriPlugin<R> {
        Builder::new("updater")
            .setup(|_app, api| {
                let _handle =
                    api.register_android_plugin("io.github.kaoyan_desk.study", "UpdaterPlugin")?;
                Ok(())
            })
            .build()
    }
}

#[cfg(target_os = "android")]
mod usage {
    use tauri::{
        plugin::{Builder, TauriPlugin},
        Runtime,
    };

    // 屏幕时间：把 Kotlin 的 UsagePlugin 注册为 "usage" 插件，
    // 前端通过 plugin:usage|permission / openSettings / daily / week 调用（权限见 capabilities/default.json）。
    pub fn init<R: Runtime>() -> TauriPlugin<R> {
        Builder::new("usage")
            .setup(|_app, api| {
                let _handle =
                    api.register_android_plugin("io.github.kaoyan_desk.study", "UsagePlugin")?;
                Ok(())
            })
            .build()
    }
}

#[cfg(target_os = "android")]
mod haptics {
    use tauri::{
        plugin::{Builder, TauriPlugin},
        Runtime,
    };

    // 原生震动：把 Kotlin 的 HapticsPlugin 注册为 "haptics" 插件，
    // 前端通过 plugin:haptics|vibrate / cancel 调用（权限见 capabilities/default.json）。
    pub fn init<R: Runtime>() -> TauriPlugin<R> {
        Builder::new("haptics")
            .setup(|_app, api| {
                let _handle =
                    api.register_android_plugin("io.github.kaoyan_desk.study", "HapticsPlugin")?;
                Ok(())
            })
            .build()
    }
}

#[cfg(target_os = "android")]
mod guard {
    use tauri::{
        plugin::{Builder, TauriPlugin},
        Runtime,
    };

    // 专注守护（V1.6.39）：把 Kotlin 的 GuardPlugin 注册为 "guard" 插件，
    // 前端通过 plugin:guard|policyAccess / openPolicyAccess / overlayGranted / openOverlay /
    // dnd / installedApps / startGuard / stopGuard 调用（权限见 capabilities/default.json）。
    pub fn init<R: Runtime>() -> TauriPlugin<R> {
        Builder::new("guard")
            .setup(|_app, api| {
                let _handle =
                    api.register_android_plugin("io.github.kaoyan_desk.study", "GuardPlugin")?;
                Ok(())
            })
            .build()
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[allow(unused_mut)]
    let mut builder = tauri::Builder::default();
    #[cfg(target_os = "android")]
    {
        builder = builder
            .plugin(updater::init())
            .plugin(usage::init())
            .plugin(haptics::init())
            .plugin(guard::init());
    }
    builder
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            app.manage(Store(Mutex::new(open_db(&dir.join("study.sqlite3"))?)));
            app.manage(lan::LanState::new());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            write_item,
            delete_item,
            import_items,
            list_items,
            read_photo,
            clear_photos,
            export_file,
            ai_chat,
            lan::lan_start,
            lan::lan_stop,
            lan::lan_host_poll,
            lan::lan_host_reply,
            lan::lan_discover,
            lan::lan_post,
            lan::lan_wake_take,
            lan::lan_photo_ids
        ])
        .run(tauri::generate_context!())
        .expect("Unable to launch Kaoyan Desk");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_ids_and_doc_items() {
        assert!(valid_record_id("math:泰勒公式"));
        assert!(valid_record_id("cs:I/O 接口"));
        assert!(valid_docs_id("progress/cs:I/O 接口").is_some());
        assert!(valid_docs_id("unknown/x").is_none());
        assert!(!valid_record_id(""));
        assert!(!valid_record_id("a\"b"));
        assert!(!valid_docs_id("todos/../x").is_some());
        assert!(valid_bucket_id("docs", "todos/x"));
        assert!(valid_bucket_id("photos", "p"));
        assert!(valid_docs_id("questions/q1").is_some());
        assert!(valid_docs_id("quiz/quiz1").is_some());
        assert!(valid_docs_id("qWrong/q1").is_some());
        assert!(valid_docs_id("cards/c1").is_some());
        assert!(valid_docs_id("cardReviewLogs/cl1").is_some());
        assert!(valid_docs_id("studyPlans/sp1").is_some());
        assert!(valid_docs_id("studyGoals/goalCfg").is_some());
        assert!(valid_docs_id("examConfigs/zsb").is_some());
        assert!(valid_docs_id("knowledgeTrees/cs").is_some());
        assert!(valid_docs_id("knowledgeVersions/ref-2028").is_some());
        assert!(valid_docs_id("electronicLessons/cs-ch-1-kp-1").is_some());
        assert!(!valid_bucket_id("other", "todos/x"));

        let valid = r#"{"col":"todos","data":{"id":"x","title":"<img src=x>"}}"#;
        assert!(validate_item("docs", "todos/x", valid).is_ok());
        let wrong_id = r#"{"col":"todos","data":{"id":"y","title":"x"}}"#;
        assert!(validate_item("docs", "todos/x", wrong_id).is_err());
        let wrong_col = r#"{"col":"mistakes","data":{"id":"x"}}"#;
        assert!(validate_item("docs", "todos/x", wrong_col).is_err());
        let unknown = r#"{"col":"todos","data":{"id":"x"}}"#;
        assert!(validate_item("other", "todos/x", unknown).is_err());
        let invalid_json = "not json";
        assert!(validate_item("docs", "todos/x", invalid_json).is_err());
    }

    #[test]
    fn validates_photo_items() {
        let png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nQAAAABJRU5ErkJggg==";
        let item = format!(r#"{{"id":"p","data":"{}"}}"#, png);
        assert!(validate_item("photos", "p", &item).is_ok());
        let svg = r#"{"id":"p","data":"data:image/svg+xml;base64,PHN2Zz4="}"#;
        assert!(validate_item("photos", "p", svg).is_err());
        let wrong_id = format!(r#"{{"id":"q","data":"{}"}}"#, png);
        assert!(validate_item("photos", "p", &wrong_id).is_err());
    }

    #[test]
    fn validates_batch_limits() {
        let valid = r#"{"col":"todos","data":{"id":"x","title":"x"}}"#;
        let items = vec![("docs".to_string(), "todos/x".to_string(), valid.to_string())];
        assert!(validate_import_items(&items).is_ok());
        let bad = vec![(
            "docs".to_string(),
            "todos/y".to_string(),
            r#"{"col":"todos","data":{"id":"x"}}"#.to_string(),
        )];
        assert!(validate_import_items(&bad).is_err());
        let huge = format!(
            r#"{{"col":"todos","data":{{"id":"x","note":"{}"}}}}"#,
            "a".repeat(200_001)
        );
        let too_long_value = vec![(
            "docs".to_string(),
            "todos/x".to_string(),
            huge,
        )];
        assert!(validate_import_items(&too_long_value).is_err());
    }

    #[test]
    fn pages_items_in_stable_order() {
        let path = std::env::temp_dir().join(format!(
            "kaoyan-page-test-{}.sqlite",
            std::process::id()
        ));
        let db = open_db(&path).unwrap();
        for i in 0..5 {
            store(
                &db,
                "docs",
                &format!("todos/t{i}"),
                &format!(r#"{{"col":"todos","data":{{"id":"t{i}"}}}}"#),
            )
            .unwrap();
        }
        let first = list_items_page(&db, "docs", 0, 2).unwrap();
        let second = list_items_page(&db, "docs", 2, 2).unwrap();
        let last = list_items_page(&db, "docs", 4, 2).unwrap();
        assert_eq!(first.len(), 2);
        assert_eq!(second.len(), 2);
        assert_eq!(last.len(), 1);
        assert_ne!(first[0], last[0]);
        drop(db);
        std::fs::remove_file(path).unwrap();
    }

    #[test]
    fn separate_buckets_and_reopen() {
        let path = std::env::temp_dir().join(format!("kaoyan-test-{}.sqlite",std::process::id()));
        let db=open_db(&path).unwrap();
        store(&db,"docs","t","first").unwrap();
        store(&db,"photos","t","image").unwrap();
        store(&db,"docs","t","updated").unwrap();
        drop(db);
        let db=open_db(&path).unwrap();
        let value = |b:&str| db.query_row("SELECT item FROM items WHERE bucket=?1 AND id='t'",[b],|row|row.get::<_,String>(0)).unwrap();
        assert_eq!(value("docs"),"updated");
        assert_eq!(value("photos"),"image");
        drop(db);
        std::fs::remove_file(path).unwrap();
    }
}
