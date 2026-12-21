#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use base64::{engine::general_purpose::STANDARD, Engine};
use rusqlite::{params, Connection, OptionalExtension};
use std::{path::Path, sync::Mutex};
use tauri::{Manager, State};

struct Store(Mutex<Connection>);
type Reply<T> = Result<T, String>;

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
    if !matches!(bucket.as_str(), "docs" | "photos") || id.is_empty() {
        return Err("Invalid record".into());
    }
    let db = state.0.lock().map_err(|_| "Database busy")?;
    store(&db,&bucket,&id,&item).map_err(|e| e.to_string())
}

#[tauri::command]
fn import_items(state: State<'_, Store>, items: Vec<(String, String, String)>) -> Reply<()> {
    if items.iter().any(|(bucket, id, _)| {
        !matches!(bucket.as_str(), "docs" | "photos") || id.is_empty()
    }) {
        return Err("Invalid record".into());
    }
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

#[tauri::command]
fn list_items(state: State<'_, Store>, bucket: String) -> Reply<Vec<String>> {
    let db = state.0.lock().map_err(|_| "Database busy")?;
    let mut stmt = db.prepare("SELECT item FROM items WHERE bucket=?1 ORDER BY rowid")
        .map_err(|e| e.to_string())?;
    let rows = stmt.query_map([bucket], |row| row.get(0)).map_err(|e| e.to_string())?;
    rows.collect::<rusqlite::Result<_>>().map_err(|e| e.to_string())
}

#[tauri::command]
fn read_photo(state: State<'_, Store>, id: String) -> Reply<Option<String>> {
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
#[tauri::command]
async fn export_file(name: String, content: String) -> Reply<bool> {
    let ext = name.rsplit('.').next().unwrap_or("");
    if !matches!(ext,"pdf"|"html"|"json"|"png") || name.contains(['/', '\\', ':', '\0']) {
        return Err("Invalid export name".into());
    }
    let bytes = STANDARD.decode(content).map_err(|_| "Invalid file data")?;
    let file = rfd::AsyncFileDialog::new().set_title("保存到电脑")
        .add_filter(ext.to_uppercase(), &[ext]).set_file_name(&name).save_file().await;
    let Some(file) = file else { return Ok(false) };
    if !file.path().extension().and_then(|e|e.to_str()).is_some_and(|e|e.eq_ignore_ascii_case(ext)) {
        return Err("Please keep the original extension".into());
    }
    file.write(&bytes).await.map_err(|e| e.to_string())?;
    Ok(true)
}

fn main() {
    tauri::Builder::default()
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            app.manage(Store(Mutex::new(open_db(&dir.join("study.sqlite3"))?)));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![write_item,import_items,list_items,read_photo,clear_photos,export_file])
        .run(tauri::generate_context!())
        .expect("Unable to launch Kaoyan Desk");
}

#[cfg(test)]
mod tests {
    use super::*;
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
