//! 同一 Wi-Fi 下的局域网直传（手机 ↔ 平板）。
//!
//! 没有账号、没有中转服务器：两台设备各自在本机起一个临时 HTTP 服务，
//! 通过 UDP 广播互相发现；记录合并与冲突判断仍由页面里的 JS 完成，
//! 这里只负责传输、确认握手、照片的读写与配对会话令牌。

use crate::{store, valid_record_id, validate_photo_item, Reply, Store};
use rusqlite::{Connection, OptionalExtension};
use serde_json::{json, Map, Value};
use std::collections::{HashMap, HashSet};
use std::io::{Read, Write};
use std::net::{IpAddr, Ipv4Addr, SocketAddr, TcpListener, TcpStream, UdpSocket};
use std::sync::atomic::{AtomicBool, AtomicU16, AtomicU64, Ordering};
use std::sync::{mpsc, Arc, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager, State};

const DISCOVERY_PORT: u16 = 48765;
const PROBE: &[u8] = b"KDSYNC?";
const MAX_HTTP_HEAD: usize = 16 * 1024;
const MAX_SYNC_BODY: usize = 160 * 1024 * 1024;
const MAX_RESPONSE_BYTES: usize = 200 * 1024 * 1024;
const SYNC_WAIT: Duration = Duration::from_secs(120);
const GRANT_TTL: Duration = Duration::from_secs(600);
const MAX_PEER_PHOTOS: usize = 20_000;
const MAX_NAME_CHARS: usize = 24;

struct LanServer {
    port: u16,
    running: Arc<AtomicBool>,
}

struct LanPending {
    id: String,
    payload: String,
    taken: bool,
    tx: mpsc::SyncSender<String>,
}

struct LanGrant {
    up: HashSet<String>,
    down: HashSet<String>,
    expires: Instant,
}

pub struct LanState {
    identity: Arc<Mutex<(String, String)>>,
    current_port: Arc<AtomicU16>,
    pending: Arc<Mutex<Option<LanPending>>>,
    grants: Arc<Mutex<HashMap<String, LanGrant>>>,
    wake: Arc<AtomicBool>,
    udp_started: Mutex<bool>,
    server: Mutex<Option<LanServer>>,
}

impl LanState {
    pub fn new() -> Self {
        Self {
            identity: Arc::new(Mutex::new((String::new(), String::new()))),
            current_port: Arc::new(AtomicU16::new(0)),
            pending: Arc::new(Mutex::new(None)),
            grants: Arc::new(Mutex::new(HashMap::new())),
            wake: Arc::new(AtomicBool::new(false)),
            udp_started: Mutex::new(false),
            server: Mutex::new(None),
        }
    }
}

#[derive(Clone)]
struct Shared {
    app: AppHandle,
    identity: Arc<Mutex<(String, String)>>,
    pending: Arc<Mutex<Option<LanPending>>>,
    grants: Arc<Mutex<HashMap<String, LanGrant>>>,
    wake: Arc<AtomicBool>,
}

fn random_token() -> String {
    use std::collections::hash_map::RandomState;
    use std::hash::{BuildHasher, Hasher};
    static COUNTER: AtomicU64 = AtomicU64::new(0);
    let mut out = String::with_capacity(32);
    for round in 0..2u32 {
        let mut h = RandomState::new().build_hasher();
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        h.write_u128(nanos);
        h.write_u64(COUNTER.fetch_add(1, Ordering::Relaxed));
        h.write_u32(round);
        out.push_str(&format!("{:016x}", h.finish()));
    }
    out
}

fn local_ipv4() -> Option<Ipv4Addr> {
    let sock = UdpSocket::bind(("0.0.0.0", 0)).ok()?;
    sock.connect(("8.8.8.8", 80)).ok()?;
    match sock.local_addr().ok()?.ip() {
        IpAddr::V4(v4) if !v4.is_loopback() && !v4.is_unspecified() => Some(v4),
        _ => None,
    }
}

fn find_head_end(buf: &[u8]) -> Option<usize> {
    buf.windows(4).position(|w| w == b"\r\n\r\n").map(|p| p + 4)
}

fn header_value<'a>(head: &'a str, name: &str) -> Option<&'a str> {
    for line in head.split("\r\n").skip(1) {
        if let Some((k, v)) = line.split_once(':') {
            if k.trim().eq_ignore_ascii_case(name) {
                return Some(v.trim());
            }
        }
    }
    None
}

fn read_http_request(
    stream: &mut TcpStream,
    max_body: usize,
) -> Result<(String, String, Vec<u8>), String> {
    let mut buf = Vec::new();
    let mut tmp = [0u8; 8192];
    let mut head_end = None;
    while head_end.is_none() {
        let n = stream
            .read(&mut tmp)
            .map_err(|e| format!("读取请求失败：{e}"))?;
        if n == 0 {
            return Err("请求不完整".into());
        }
        buf.extend_from_slice(&tmp[..n]);
        head_end = find_head_end(&buf);
        if head_end.is_none() && buf.len() > MAX_HTTP_HEAD {
            return Err("请求头过大".into());
        }
    }
    let head_end = head_end.unwrap();
    if head_end > MAX_HTTP_HEAD {
        return Err("请求头过大".into());
    }
    let head = String::from_utf8_lossy(&buf[..head_end]).to_string();
    let first = head.split("\r\n").next().ok_or("请求格式不对")?;
    let mut parts = first.split_whitespace();
    let method = parts.next().unwrap_or("").to_ascii_uppercase();
    let target = parts.next().unwrap_or("");
    let path = target.split('?').next().unwrap_or("").to_string();
    let len: usize = header_value(&head, "content-length")
        .unwrap_or("0")
        .parse()
        .map_err(|_| "请求长度不对")?;
    if len > max_body {
        return Err("数据太大".into());
    }
    let mut body = buf[head_end..].to_vec();
    while body.len() < len {
        let want = (len - body.len()).min(tmp.len());
        let n = stream
            .read(&mut tmp[..want])
            .map_err(|e| format!("读取请求内容失败：{e}"))?;
        if n == 0 {
            return Err("请求不完整".into());
        }
        body.extend_from_slice(&tmp[..n]);
    }
    body.truncate(len);
    Ok((method, path, body))
}

fn write_json(stream: &mut TcpStream, status: u16, value: &Value) -> Result<(), String> {
    let reason = match status {
        200 => "OK",
        400 => "Bad Request",
        403 => "Forbidden",
        404 => "Not Found",
        405 => "Method Not Allowed",
        408 => "Request Timeout",
        409 => "Conflict",
        413 => "Payload Too Large",
        500 => "Internal Server Error",
        _ => "Error",
    };
    let body = value.to_string();
    let head = format!(
        "HTTP/1.1 {status} {reason}\r\nContent-Type: application/json; charset=utf-8\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n",
        body.len()
    );
    stream
        .write_all(head.as_bytes())
        .and_then(|_| stream.write_all(body.as_bytes()))
        .and_then(|_| stream.flush())
        .map_err(|e| e.to_string())
}

fn err_json(stream: &mut TcpStream, status: u16, msg: &str) {
    let _ = write_json(stream, status, &json!({ "ok": false, "error": msg }));
}

fn lan_path_ok(path: &str) -> bool {
    matches!(path, "/sync" | "/photos" | "/fetch_photos" | "/nudge")
}

fn http_post_impl(
    ip: &str,
    port: u16,
    path: &str,
    body: &str,
    timeout: Duration,
) -> Result<String, String> {
    if !lan_path_ok(path) {
        return Err("不支持的接口".into());
    }
    let ip_addr: IpAddr = ip.parse().map_err(|_| "对方地址不对".to_string())?;
    if port == 0 {
        return Err("对方端口不对".into());
    }
    let addr = SocketAddr::new(ip_addr, port);
    let mut stream = TcpStream::connect_timeout(&addr, Duration::from_secs(4)).map_err(|_| {
        "连不上对方设备，请确认两台设备在同一 Wi-Fi、对方页面仍打开且未被系统限制".to_string()
    })?;
    let _ = stream.set_nodelay(true);
    let _ = stream.set_write_timeout(Some(Duration::from_secs(30)));
    let _ = stream.set_read_timeout(Some(timeout));
    let head = format!(
        "POST {path} HTTP/1.1\r\nHost: {ip}:{port}\r\nContent-Type: application/json; charset=utf-8\r\nAccept: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
        body.len()
    );
    stream
        .write_all(head.as_bytes())
        .and_then(|_| stream.write_all(body.as_bytes()))
        .and_then(|_| stream.flush())
        .map_err(|_| "发送同步数据失败".to_string())?;
    let mut buf = Vec::new();
    let mut tmp = [0u8; 16384];
    loop {
        let n = stream.read(&mut tmp).map_err(|e| {
            if matches!(
                e.kind(),
                std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut
            ) {
                if path == "/sync" {
                    "等待对方响应超时，请确认对方已点允许且页面未关闭".to_string()
                } else {
                    "接收对方响应超时".to_string()
                }
            } else {
                format!("接收对方响应失败：{e}")
            }
        })?;
        if n == 0 {
            break;
        }
        buf.extend_from_slice(&tmp[..n]);
        if buf.len() > MAX_RESPONSE_BYTES {
            return Err("对方返回的数据太大".into());
        }
    }
    let head_end = find_head_end(&buf).ok_or("对方返回的数据不完整")?;
    let head = String::from_utf8_lossy(&buf[..head_end]);
    let status: u16 = head
        .split_whitespace()
        .nth(1)
        .and_then(|s| s.parse().ok())
        .unwrap_or(0);
    let body_len: usize = header_value(&head, "content-length")
        .and_then(|v| v.parse().ok())
        .unwrap_or(buf.len() - head_end);
    let end = (head_end + body_len).min(buf.len());
    let text = String::from_utf8_lossy(&buf[head_end..end]).to_string();
    if text.trim().is_empty() {
        return Err(format!("对方没有返回内容（HTTP {status}）"));
    }
    Ok(text)
}

fn load_photo_data(db: &Connection, id: &str) -> Option<String> {
    let row: Option<String> = db
        .query_row(
            "SELECT item FROM items WHERE bucket='photos' AND id=?1",
            [id],
            |r| r.get(0),
        )
        .optional()
        .ok()
        .flatten();
    let value: Value = serde_json::from_str(&row?).ok()?;
    if value.get("id").and_then(Value::as_str) != Some(id) {
        return None;
    }
    value.get("data").and_then(Value::as_str).map(|s| s.to_string())
}

fn parse_device(device: &Value) -> Option<(String, String)> {
    let obj = device.as_object()?;
    let id = obj.get("id")?.as_str()?;
    let name = obj.get("name")?.as_str()?.trim();
    if !valid_record_id(id) || name.is_empty() || name.chars().count() > MAX_NAME_CHARS {
        return None;
    }
    Some((id.to_string(), name.to_string()))
}

fn clear_pending(shared: &Shared, req_id: &str) {
    if let Ok(mut pending) = shared.pending.lock() {
        if pending.as_ref().map(|p| p.id == req_id) == Some(true) {
            *pending = None;
        }
    }
}

fn handle_sync(stream: &mut TcpStream, shared: &Shared, body: Vec<u8>) {
    let mut req: Value = match serde_json::from_slice(&body) {
        Ok(Value::Object(map)) => Value::Object(map),
        _ => return err_json(stream, 400, "同步数据格式不对"),
    };
    if req.get("app").and_then(Value::as_str) != Some("kaoyan-desk")
        || req.get("kind").and_then(Value::as_str) != Some("lan-sync")
    {
        return err_json(stream, 400, "同步数据格式不对");
    }
    if req.get("device").and_then(parse_device).is_none() {
        return err_json(stream, 400, "设备信息不合法");
    }
    if req.get("docs").map(Value::is_object) != Some(true) {
        return err_json(stream, 400, "同步数据缺少记录");
    }
    if req.get("secret").and_then(Value::as_str).is_none() {
        return err_json(stream, 400, "同步凭据格式不对");
    }
    let Some(photo_values) = req.get("photoIds").and_then(Value::as_array) else {
        return err_json(stream, 400, "同步数据缺少照片列表");
    };
    if photo_values.len() > MAX_PEER_PHOTOS {
        return err_json(stream, 400, "照片数量超过上限");
    }
    let mut client_photos: HashSet<String> = HashSet::new();
    for v in photo_values {
        let Some(id) = v.as_str() else {
            return err_json(stream, 400, "照片编号不合法");
        };
        if !valid_record_id(id) {
            return err_json(stream, 400, "照片编号不合法");
        }
        client_photos.insert(id.to_string());
    }

    let req_id = random_token();
    let (tx, rx) = mpsc::sync_channel::<String>(1);
    if let Some(obj) = req.as_object_mut() {
        obj.insert("requestId".to_string(), json!(req_id));
    }
    let payload = req.to_string();
    if payload.len() > MAX_SYNC_BODY {
        return err_json(stream, 413, "同步数据太大");
    }
    {
        let mut pending = match shared.pending.lock() {
            Ok(g) => g,
            Err(_) => return err_json(stream, 500, "局域网服务状态异常"),
        };
        if pending.is_some() {
            return err_json(stream, 409, "对方正在处理另一个同步请求，请稍后再试");
        }
        *pending = Some(LanPending {
            id: req_id.clone(),
            payload,
            taken: false,
            tx,
        });
    }

    let decision = match rx.recv_timeout(SYNC_WAIT) {
        Ok(d) => d,
        Err(mpsc::RecvTimeoutError::Timeout) => {
            clear_pending(shared, &req_id);
            return err_json(stream, 408, "等待对方允许超时，请确认对方页面仍打开");
        }
        Err(mpsc::RecvTimeoutError::Disconnected) => {
            clear_pending(shared, &req_id);
            return err_json(stream, 409, "同步已取消");
        }
    };

    let dec: Value = match serde_json::from_str(&decision) {
        Ok(v) => v,
        Err(_) => return err_json(stream, 400, "同步回复格式不对"),
    };
    if dec.get("allow").and_then(Value::as_bool) != Some(true) {
        let msg = dec
            .get("error")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or("对方拒绝了本次同步");
        return err_json(stream, 403, msg);
    }
    let Some(docs) = dec.get("docs").filter(|v| v.is_object()) else {
        return err_json(stream, 400, "对方没有返回合并后的记录");
    };
    let Some(secret) = dec
        .get("secret")
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty() && s.len() <= 128)
    else {
        return err_json(stream, 400, "同步凭据缺失");
    };
    let Some(host_values) = dec.get("photoIds").and_then(Value::as_array) else {
        return err_json(stream, 400, "同步回复缺少照片列表");
    };
    if host_values.len() > MAX_PEER_PHOTOS {
        return err_json(stream, 400, "照片数量超过上限");
    }
    let mut host_photos: HashSet<String> = HashSet::new();
    for v in host_values {
        if let Some(id) = v.as_str() {
            if valid_record_id(id) {
                host_photos.insert(id.to_string());
            }
        }
    }
    let up: HashSet<String> = client_photos.difference(&host_photos).cloned().collect();
    let down: HashSet<String> = host_photos.difference(&client_photos).cloned().collect();
    let token = random_token();
    {
        let mut grants = match shared.grants.lock() {
            Ok(g) => g,
            Err(_) => return err_json(stream, 500, "局域网服务状态异常"),
        };
        let now = Instant::now();
        grants.retain(|_, g| g.expires > now);
        if grants.len() > 32 {
            grants.clear();
        }
        grants.insert(
            token.clone(),
            LanGrant {
                up,
                down,
                expires: now + GRANT_TTL,
            },
        );
    }
    let (my_id, my_name) = shared
        .identity
        .lock()
        .map(|g| g.clone())
        .unwrap_or((String::new(), String::new()));
    let resp = json!({
        "ok": true,
        "app": "kaoyan-desk",
        "kind": "lan-sync",
        "v": 1,
        "docs": docs,
        "photoIds": host_values,
        "secret": secret,
        "token": token,
        "device": { "id": my_id, "name": my_name }
    });
    let _ = write_json(stream, 200, &resp);
}

fn handle_fetch_photos(stream: &mut TcpStream, shared: &Shared, body: Vec<u8>) {
    let req: Value = match serde_json::from_slice(&body) {
        Ok(v) => v,
        Err(_) => return err_json(stream, 400, "请求格式不对"),
    };
    let Some(token) = req.get("token").and_then(Value::as_str) else {
        return err_json(stream, 400, "缺少同步令牌");
    };
    let Some(id_values) = req.get("ids").and_then(Value::as_array) else {
        return err_json(stream, 400, "缺少照片编号");
    };
    if id_values.is_empty() || id_values.len() > 32 {
        return err_json(stream, 400, "照片批次不对");
    }
    let mut ids = Vec::new();
    for v in id_values {
        let Some(id) = v.as_str() else {
            return err_json(stream, 400, "照片编号不合法");
        };
        if !valid_record_id(id) {
            return err_json(stream, 400, "照片编号不合法");
        }
        ids.push(id.to_string());
    }
    {
        let grants = match shared.grants.lock() {
            Ok(g) => g,
            Err(_) => return err_json(stream, 500, "局域网服务状态异常"),
        };
        let Some(grant) = grants.get(token) else {
            return err_json(stream, 403, "同步会话已过期，请重新同步");
        };
        if grant.expires <= Instant::now() {
            return err_json(stream, 403, "同步会话已超时，请重新同步");
        }
        if ids.iter().any(|id| !grant.down.contains(id)) {
            return err_json(stream, 403, "请求的照片不在本次同步范围内");
        }
    }
    let store_state = shared.app.state::<Store>();
    let db = match store_state.0.lock() {
        Ok(g) => g,
        Err(_) => return err_json(stream, 500, "本机数据库忙"),
    };
    let mut photos = Map::new();
    for id in &ids {
        if let Some(data) = load_photo_data(&db, id) {
            photos.insert(id.clone(), Value::String(data));
        }
    }
    drop(db);
    let _ = write_json(stream, 200, &json!({ "ok": true, "photos": photos }));
}

fn handle_upload_photos(stream: &mut TcpStream, shared: &Shared, body: Vec<u8>) {
    let req: Value = match serde_json::from_slice(&body) {
        Ok(v) => v,
        Err(_) => return err_json(stream, 400, "请求格式不对"),
    };
    let Some(token) = req.get("token").and_then(Value::as_str) else {
        return err_json(stream, 400, "缺少同步令牌");
    };
    let Some(photo_values) = req.get("photos").and_then(Value::as_object) else {
        return err_json(stream, 400, "缺少照片内容");
    };
    if photo_values.is_empty() || photo_values.len() > 32 {
        return err_json(stream, 400, "照片批次不对");
    }
    let grant_snapshot: HashSet<String> = {
        let grants = match shared.grants.lock() {
            Ok(g) => g,
            Err(_) => return err_json(stream, 500, "局域网服务状态异常"),
        };
        let Some(grant) = grants.get(token) else {
            return err_json(stream, 403, "同步会话已过期，请重新同步");
        };
        if grant.expires <= Instant::now() {
            return err_json(stream, 403, "同步会话已超时，请重新同步");
        }
        grant.up.clone()
    };
    let mut items: Vec<(String, String)> = Vec::new();
    for (id, value) in photo_values {
        if !valid_record_id(id) {
            return err_json(stream, 400, "照片编号不合法");
        }
        if !grant_snapshot.contains(id) {
            return err_json(stream, 403, "上传的照片不在本次同步范围内");
        }
        let Some(data) = value.as_str() else {
            return err_json(stream, 400, "照片数据不合法");
        };
        let item = json!({ "id": id, "data": data }).to_string();
        if let Err(e) = validate_photo_item(id, &item) {
            return err_json(stream, 400, &e);
        }
        items.push((id.clone(), item));
    }
    let store_state = shared.app.state::<Store>();
    let mut db = match store_state.0.lock() {
        Ok(g) => g,
        Err(_) => return err_json(stream, 500, "本机数据库忙"),
    };
    let tx = match db.transaction() {
        Ok(t) => t,
        Err(_) => return err_json(stream, 500, "本机数据库忙"),
    };
    for (id, item) in &items {
        if store(&tx, "photos", id, item).is_err() {
            return err_json(stream, 500, "保存照片失败");
        }
    }
    if tx.commit().is_err() {
        return err_json(stream, 500, "保存照片失败");
    }
    drop(db);
    let _ = write_json(stream, 200, &json!({ "ok": true, "saved": items.len() }));
}

fn handle_connection(mut stream: TcpStream, shared: Shared) {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(30)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(30)));
    let (method, path, body) = match read_http_request(&mut stream, MAX_SYNC_BODY) {
        Ok(x) => x,
        Err(e) => {
            err_json(&mut stream, 400, &e);
            return;
        }
    };
    match (method.as_str(), path.as_str()) {
        ("POST", "/sync") => handle_sync(&mut stream, &shared, body),
        ("POST", "/fetch_photos") => handle_fetch_photos(&mut stream, &shared, body),
        ("POST", "/photos") => handle_upload_photos(&mut stream, &shared, body),
        ("POST", "/nudge") => {
            shared.wake.store(true, Ordering::SeqCst);
            let _ = write_json(&mut stream, 200, &json!({ "ok": true }));
        }
        (_, "/sync") | (_, "/fetch_photos") | (_, "/photos") | (_, "/nudge") => {
            err_json(&mut stream, 405, "请求方式不对")
        }
        _ => err_json(&mut stream, 404, "接口不存在"),
    }
}

fn spawn_responder(
    identity: Arc<Mutex<(String, String)>>,
    current_port: Arc<AtomicU16>,
) -> Result<(), String> {
    let sock = UdpSocket::bind(("0.0.0.0", DISCOVERY_PORT))
        .map_err(|_| "局域网发现端口被占用，请关闭其他同类应用后重试".to_string())?;
    let _ = sock.set_read_timeout(Some(Duration::from_millis(400)));
    std::thread::spawn(move || {
        let mut buf = [0u8; 256];
        loop {
            match sock.recv_from(&mut buf) {
                Ok((n, src)) => {
                    if &buf[..n] != PROBE {
                        continue;
                    }
                    let port = current_port.load(Ordering::SeqCst);
                    if port == 0 {
                        continue;
                    }
                    let (id, name) = match identity.lock() {
                        Ok(g) => g.clone(),
                        Err(_) => continue,
                    };
                    let reply = json!({
                        "app": "kaoyan-desk",
                        "kind": "lan-peer",
                        "v": 1,
                        "id": id,
                        "name": name,
                        "port": port
                    })
                    .to_string();
                    let _ = sock.send_to(reply.as_bytes(), src);
                }
                Err(e)
                    if matches!(
                        e.kind(),
                        std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut
                    ) =>
                {
                    continue;
                }
                Err(_) => std::thread::sleep(Duration::from_millis(200)),
            }
        }
    });
    Ok(())
}

fn spawn_server(app: AppHandle, state: &LanState) -> Result<u16, String> {
    let mut guard = state.server.lock().map_err(|_| "局域网服务状态异常")?;
    if let Some(server) = guard.as_ref() {
        if server.running.load(Ordering::SeqCst) {
            return Ok(server.port);
        }
    }
    let listener =
        TcpListener::bind(("0.0.0.0", 0)).map_err(|e| format!("无法启动局域网服务：{e}"))?;
    let port = listener
        .local_addr()
        .map_err(|e| e.to_string())?
        .port();
    let running = Arc::new(AtomicBool::new(true));
    let shared = Shared {
        app,
        identity: state.identity.clone(),
        pending: state.pending.clone(),
        grants: state.grants.clone(),
        wake: state.wake.clone(),
    };
    state.current_port.store(port, Ordering::SeqCst);
    let running_thread = running.clone();
    std::thread::spawn(move || {
        for incoming in listener.incoming() {
            if !running_thread.load(Ordering::SeqCst) {
                break;
            }
            match incoming {
                Ok(stream) => {
                    let shared = shared.clone();
                    std::thread::spawn(move || handle_connection(stream, shared));
                }
                Err(_) => {
                    if !running_thread.load(Ordering::SeqCst) {
                        break;
                    }
                }
            }
        }
    });
    *guard = Some(LanServer { port, running });
    Ok(port)
}

fn discover_impl(identity: &Arc<Mutex<(String, String)>>) -> Result<String, String> {
    let self_id = identity.lock().map(|g| g.0.clone()).unwrap_or_default();
    let sock = UdpSocket::bind(("0.0.0.0", 0)).map_err(|_| "无法开始搜索设备".to_string())?;
    let _ = sock.set_broadcast(true);
    let _ = sock.set_read_timeout(Some(Duration::from_millis(220)));
    let mut targets: Vec<SocketAddr> =
        vec![SocketAddr::from(([255, 255, 255, 255], DISCOVERY_PORT))];
    if let Some(ip) = local_ipv4() {
        let o = ip.octets();
        let subnet = SocketAddr::from(([o[0], o[1], o[2], 255], DISCOVERY_PORT));
        if !targets.contains(&subnet) {
            targets.push(subnet);
        }
    }
    // 本机回环只用于自测；真实设备会按自身设备标识过滤，不会把自己列出来。
    let loopback = SocketAddr::from(([127, 0, 0, 1], DISCOVERY_PORT));
    if !targets.contains(&loopback) {
        targets.push(loopback);
    }
    let start = Instant::now();
    let deadline = start + Duration::from_millis(1700);
    let mut last_probe = start - Duration::from_secs(1);
    let mut seen: HashSet<String> = HashSet::new();
    let mut peers: Vec<Value> = Vec::new();
    let mut buf = [0u8; 1024];
    while Instant::now() < deadline {
        if last_probe.elapsed() >= Duration::from_millis(350) {
            for target in &targets {
                let _ = sock.send_to(PROBE, target);
            }
            last_probe = Instant::now();
        }
        match sock.recv_from(&mut buf) {
            Ok((n, src)) => {
                if n == 0 {
                    continue;
                }
                let Ok(value) = serde_json::from_slice::<Value>(&buf[..n]) else {
                    continue;
                };
                if value.get("app").and_then(Value::as_str) != Some("kaoyan-desk")
                    || value.get("kind").and_then(Value::as_str) != Some("lan-peer")
                {
                    continue;
                }
                let Some(id) = value
                    .get("id")
                    .and_then(Value::as_str)
                    .filter(|s| valid_record_id(s))
                else {
                    continue;
                };
                if id == self_id {
                    continue;
                }
                let Some(port) = value
                    .get("port")
                    .and_then(Value::as_u64)
                    .filter(|p| *p > 0 && *p <= 65535)
                else {
                    continue;
                };
                let name = value
                    .get("name")
                    .and_then(Value::as_str)
                    .unwrap_or("未命名设备")
                    .chars()
                    .take(32)
                    .collect::<String>();
                if !seen.insert(id.to_string()) {
                    continue;
                }
                let ip = match src.ip() {
                    IpAddr::V4(v4) => v4.to_string(),
                    IpAddr::V6(v6) => format!("::ffff:{v6}"),
                };
                peers.push(json!({
                    "id": id,
                    "name": name,
                    "ip": ip,
                    "port": port
                }));
            }
            Err(e)
                if matches!(
                    e.kind(),
                    std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut
                ) => {}
            Err(_) => break,
        }
    }
    Ok(Value::Array(peers).to_string())
}

#[tauri::command]
pub fn lan_start(
    app: AppHandle,
    state: State<'_, LanState>,
    id: String,
    name: String,
) -> Reply<u16> {
    if !valid_record_id(&id) {
        return Err("设备标识不合法".into());
    }
    let name = name.trim();
    if name.is_empty() || name.chars().count() > MAX_NAME_CHARS {
        return Err("设备名称需要 1～24 个字".into());
    }
    *state.identity.lock().map_err(|_| "局域网服务状态异常")? = (id, name.to_string());
    {
        let mut started = state.udp_started.lock().map_err(|_| "局域网服务状态异常")?;
        if !*started {
            spawn_responder(state.identity.clone(), state.current_port.clone())?;
            *started = true;
        }
    }
    spawn_server(app, &state)
}

#[tauri::command]
pub fn lan_stop(state: State<'_, LanState>) -> Reply<()> {
    state.current_port.store(0, Ordering::SeqCst);
    if let Ok(mut pending) = state.pending.lock() {
        if let Some(req) = pending.take() {
            let _ = req
                .tx
                .send(json!({"allow": false, "error": "对方已停止查找设备"}).to_string());
        }
    }
    if let Ok(mut grants) = state.grants.lock() {
        grants.clear();
    }
    state.wake.store(false, Ordering::SeqCst);
    let mut guard = state.server.lock().map_err(|_| "局域网服务状态异常")?;
    if let Some(server) = guard.take() {
        server.running.store(false, Ordering::SeqCst);
        let _ = TcpStream::connect_timeout(
            &SocketAddr::from(([127, 0, 0, 1], server.port)),
            Duration::from_millis(500),
        );
    }
    Ok(())
}

#[tauri::command]
pub fn lan_host_poll(state: State<'_, LanState>) -> Reply<Option<String>> {
    let mut pending = state.pending.lock().map_err(|_| "局域网服务状态异常")?;
    if let Some(req) = pending.as_mut() {
        if !req.taken {
            req.taken = true;
            return Ok(Some(req.payload.clone()));
        }
    }
    Ok(None)
}

#[tauri::command]
pub fn lan_host_reply(state: State<'_, LanState>, req_id: String, decision: String) -> Reply<()> {
    if decision.len() > MAX_RESPONSE_BYTES {
        return Err("同步回复太大".into());
    }
    let mut pending = state.pending.lock().map_err(|_| "局域网服务状态异常")?;
    if pending.as_ref().map(|p| p.id == req_id) != Some(true) {
        return Err("同步请求已失效".into());
    }
    let req = pending.take().unwrap();
    req.tx.send(decision).map_err(|_| "对方已断开".to_string())?;
    Ok(())
}

#[tauri::command]
pub async fn lan_discover(state: State<'_, LanState>) -> Reply<String> {
    let identity = state.identity.clone();
    tauri::async_runtime::spawn_blocking(move || discover_impl(&identity))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn lan_post(ip: String, port: u16, path: String, body: String) -> Reply<String> {
    if !lan_path_ok(&path) {
        return Err("不支持的接口".into());
    }
    if body.len() > MAX_SYNC_BODY {
        return Err("要发送的数据太大".into());
    }
    let timeout = if path == "/sync" {
        Duration::from_secs(140)
    } else {
        Duration::from_secs(60)
    };
    tauri::async_runtime::spawn_blocking(move || http_post_impl(&ip, port, &path, &body, timeout))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn lan_wake_take(state: State<'_, LanState>) -> bool {
    state.wake.swap(false, Ordering::SeqCst)
}

fn list_photo_ids(db: &Connection) -> Reply<Vec<String>> {
    let mut stmt = db
        .prepare("SELECT id FROM items WHERE bucket='photos'")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |row| row.get::<_, String>(0))
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for id in rows.flatten() {
        if id != "theme-bg" && valid_record_id(&id) {
            out.push(id);
        }
    }
    Ok(out)
}

#[tauri::command]
pub fn lan_photo_ids(state: State<'_, Store>) -> Reply<Vec<String>> {
    let db = state.0.lock().map_err(|_| "Database busy")?;
    list_photo_ids(&db)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;

    #[test]
    fn parses_http_headers() {
        let raw = b"POST /sync?x=1 HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Length: 5\r\n\r\nhello";
        let head_end = find_head_end(raw).unwrap();
        let head = String::from_utf8_lossy(&raw[..head_end]).to_string();
        assert_eq!(header_value(&head, "content-length"), Some("5"));
        assert_eq!(header_value(&head, "host"), Some("127.0.0.1"));
        assert!(lan_path_ok("/sync") && lan_path_ok("/photos") && lan_path_ok("/fetch_photos") && lan_path_ok("/nudge"));
        assert!(!lan_path_ok("/other"));
        let _ = Cursor::new(raw);
    }

    #[test]
    fn http_post_round_trip() {
        let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let port = listener.local_addr().unwrap().port();
        let handle = std::thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let (method, path, body) = read_http_request(&mut stream, 1024).unwrap();
            assert_eq!(method, "POST");
            assert_eq!(path, "/sync");
            assert_eq!(String::from_utf8(body).unwrap(), "{\"ok\":1}");
            let _ = write_json(&mut stream, 200, &json!({"ok": true, "value": 42}));
        });
        let out = http_post_impl(
            "127.0.0.1",
            port,
            "/sync",
            "{\"ok\":1}",
            Duration::from_secs(5),
        )
        .unwrap();
        let value: Value = serde_json::from_str(&out).unwrap();
        assert_eq!(value.get("value").and_then(Value::as_u64), Some(42));
        handle.join().unwrap();
    }

    #[test]
    fn rejects_bad_post_targets() {
        assert!(http_post_impl("127.0.0.1", 1, "/nope", "{}", Duration::from_secs(1)).is_err());
        assert!(http_post_impl("not-an-ip", 1, "/sync", "{}", Duration::from_secs(1)).is_err());
    }

    #[test]
    fn loads_photo_data_from_store() {
        let path = std::env::temp_dir().join(format!(
            "kaoyan-lan-photo-test-{}.sqlite",
            std::process::id()
        ));
        let db = crate::open_db(&path).unwrap();
        let png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nQAAAABJRU5ErkJggg==";
        let item = json!({"id": "p1", "data": png}).to_string();
        assert!(validate_photo_item("p1", &item).is_ok());
        store(&db, "photos", "p1", &item).unwrap();
        assert_eq!(load_photo_data(&db, "p1").as_deref(), Some(png));
        assert!(load_photo_data(&db, "missing").is_none());
        drop(db);
        std::fs::remove_file(path).unwrap();
    }

    #[test]
    fn udp_responder_and_discovery_round_trip() {
        let responder_id = Arc::new(Mutex::new(("lan-test-a".to_string(), "测试手机".to_string())));
        let port = Arc::new(AtomicU16::new(0));
        spawn_responder(responder_id, port.clone()).unwrap();
        port.store(52123, Ordering::SeqCst);
        let seeker = Arc::new(Mutex::new(("lan-test-b".to_string(), "测试平板".to_string())));
        let raw = discover_impl(&seeker).unwrap();
        let list: Value = serde_json::from_str(&raw).unwrap();
        let found = list.as_array().unwrap().iter().any(|p| {
            p.get("id").and_then(Value::as_str) == Some("lan-test-a")
                && p.get("name").and_then(Value::as_str) == Some("测试手机")
                && p.get("port").and_then(Value::as_u64) == Some(52123)
        });
        assert!(found, "discovered: {raw}");
    }

    #[test]
    fn lists_photo_ids_without_theme_background() {
        let path = std::env::temp_dir().join(format!(
            "kaoyan-lan-photo-ids-{}.sqlite",
            std::process::id()
        ));
        let db = crate::open_db(&path).unwrap();
        let png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nQAAAABJRU5ErkJggg==";
        for id in ["p1", "p2", "theme-bg"] {
            store(&db, "photos", id, &json!({"id": id, "data": png}).to_string()).unwrap();
        }
        let mut ids = list_photo_ids(&db).unwrap();
        ids.sort();
        assert_eq!(ids, vec!["p1".to_string(), "p2".to_string()]);
        assert!(valid_record_id("p1"));
        drop(db);
        std::fs::remove_file(path).unwrap();
    }

    #[test]
    fn accepts_newer_doc_collections_and_tokens() {
        assert!(crate::valid_docs_id("weakSnapshots/w1").is_some());
        assert!(crate::valid_docs_id("planAdjustments/a1").is_some());
        let a = random_token();
        let b = random_token();
        assert_eq!(a.len(), 32);
        assert_ne!(a, b);
    }
}
