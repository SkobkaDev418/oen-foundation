use argon2::password_hash::SaltString;
use argon2::{Argon2, PasswordHash, PasswordHasher, PasswordVerifier};
use chrono::{SecondsFormat, Utc};
use percent_encoding::percent_decode_str;
use rand::RngCore;
use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::env;
use std::fs::{self, OpenOptions};
use std::io::{Cursor, Read};
use std::os::unix::fs::OpenOptionsExt;
use std::path::{Component, Path, PathBuf};
use subtle::ConstantTimeEq;
use tiny_http::{Header, Request, Response, Server, StatusCode};

const SESSION_COOKIE: &str = "oen_session";
const SESSION_TTL_SECONDS: i64 = 30 * 24 * 60 * 60;
const MAX_BODY_BYTES: usize = 512 * 1024;
const MAX_IMAGE_BYTES: usize = 8 * 1024 * 1024;

type HttpResponse = Response<Cursor<Vec<u8>>>;
type ApiResult = Result<HttpResponse, (u16, String)>;
type Headers = HashMap<String, String>;

#[derive(Clone, Debug)]
struct Config {
    host: String,
    port: u16,
    db_path: PathBuf,
    base_entities_path: PathBuf,
    site_path: PathBuf,
    public_articles_path: PathBuf,
    base_overrides_path: PathBuf,
    uploads_dir: PathBuf,
    static_root: PathBuf,
    serve_static: bool,
    admin_setup_token: Option<String>,
}

impl Config {
    fn from_env() -> Self {
        let host = env::var("OEN_HOST").unwrap_or_else(|_| "127.0.0.1".to_string());
        let port = env::var("OEN_PORT")
            .ok()
            .and_then(|value| value.parse::<u16>().ok())
            .unwrap_or(8765);
        let static_root = PathBuf::from(
            env::var("OEN_STATIC_ROOT").unwrap_or_else(|_| "/var/www/oak-foundation".to_string()),
        );
        let db_path = PathBuf::from(
            env::var("OEN_DB_PATH")
                .unwrap_or_else(|_| "/var/lib/oen/archive.sqlite3".to_string()),
        );
        let base_entities_path = PathBuf::from(
            env::var("OEN_BASE_ENTITIES_JSON")
                .map(|value| value)
                .unwrap_or_else(|_| {
                    static_root
                        .join("data/entities.json")
                        .to_string_lossy()
                        .to_string()
                }),
        );
        let site_path = PathBuf::from(
            env::var("OEN_SITE_JSON")
                .map(|value| value)
                .unwrap_or_else(|_| {
                    static_root
                        .join("data/site.json")
                        .to_string_lossy()
                        .to_string()
                }),
        );
        let public_articles_path = PathBuf::from(
            env::var("OEN_PUBLIC_ARTICLES_PATH")
                .unwrap_or_else(|_| "/var/lib/oen/user-articles.json".to_string()),
        );
        let base_overrides_path = PathBuf::from(
            env::var("OEN_BASE_OVERRIDES_PATH")
                .unwrap_or_else(|_| "/var/lib/oen/base-overrides.json".to_string()),
        );
        let uploads_dir = PathBuf::from(
            env::var("OEN_UPLOADS_DIR").unwrap_or_else(|_| "/var/lib/oen/uploads".to_string()),
        );
        let serve_static = env::var("OEN_SERVE_STATIC")
            .map(|value| matches!(value.as_str(), "1" | "true" | "TRUE" | "yes"))
            .unwrap_or(false);
        let admin_setup_token = env::var("OEN_ADMIN_SETUP_TOKEN")
            .ok()
            .filter(|value| !value.trim().is_empty());

        Self {
            host,
            port,
            db_path,
            base_entities_path,
            site_path,
            public_articles_path,
            base_overrides_path,
            uploads_dir,
            static_root,
            serve_static,
            admin_setup_token,
        }
    }
}

struct State {
    config: Config,
    conn: Connection,
    base_numbers: HashSet<u32>,
    base_articles: HashMap<String, Value>,
    allowed_classes: HashSet<String>,
}

#[derive(Clone, Debug, Serialize)]
struct UserInfo {
    id: i64,
    username: String,
    role: String,
}

#[derive(Clone, Debug)]
struct ArticleRecord {
    id: i64,
    author_id: i64,
    status: String,
    title: String,
    data: String,
    requested_number: Option<i64>,
    number: Option<i64>,
    moderation_note: Option<String>,
    created_at: String,
    updated_at: String,
    submitted_at: Option<String>,
    published_at: Option<String>,
    rejected_at: Option<String>,
}

#[derive(Clone, Debug, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct Incident {
    #[serde(default)]
    code: String,
    #[serde(default)]
    date: String,
    #[serde(default)]
    title: String,
    #[serde(default)]
    text: String,
    #[serde(default)]
    protocol: String,
    #[serde(default)]
    result: String,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct Addendum {
    #[serde(default)]
    title: String,
    #[serde(default = "default_access")]
    access: u8,
    #[serde(default)]
    text: Vec<String>,
}

impl Default for Addendum {
    fn default() -> Self {
        Self {
            title: String::new(),
            access: default_access(),
            text: Vec::new(),
        }
    }
}

fn default_access() -> u8 {
    2
}

fn default_class_key() -> String {
    "shift".to_string()
}

fn default_status() -> String {
    "Активен".to_string()
}

fn default_attachment_type() -> String {
    "photo".to_string()
}

fn default_available() -> bool {
    true
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct Attachment {
    #[serde(rename = "type", default = "default_attachment_type")]
    kind: String,
    #[serde(default)]
    src: String,
    #[serde(default)]
    alt: String,
    #[serde(default)]
    caption: String,
    #[serde(default)]
    credit: String,
    #[serde(default = "default_access")]
    access: u8,
    #[serde(default = "default_available")]
    available: bool,
}

impl Default for Attachment {
    fn default() -> Self {
        Self {
            kind: default_attachment_type(),
            src: String::new(),
            alt: String::new(),
            caption: String::new(),
            credit: String::new(),
            access: default_access(),
            available: true,
        }
    }
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct ArticleContent {
    #[serde(default)]
    title: String,
    #[serde(default)]
    summary: String,
    #[serde(default = "default_class_key")]
    class_key: String,
    #[serde(default = "default_access")]
    access: u8,
    #[serde(default)]
    tags: Vec<String>,
    #[serde(default = "default_status")]
    status: String,
    #[serde(default)]
    discovered: String,
    #[serde(default)]
    location: String,
    #[serde(default)]
    curator: String,
    #[serde(default)]
    cover_story: String,
    #[serde(default)]
    description: Vec<String>,
    #[serde(default)]
    containment: Vec<String>,
    #[serde(default)]
    incidents: Vec<Incident>,
    #[serde(default)]
    addenda: Vec<Addendum>,
    #[serde(default)]
    attachments: Vec<Attachment>,
}

impl Default for ArticleContent {
    fn default() -> Self {
        Self {
            title: String::new(),
            summary: String::new(),
            class_key: default_class_key(),
            access: default_access(),
            tags: Vec::new(),
            status: default_status(),
            discovered: String::new(),
            location: String::new(),
            curator: String::new(),
            cover_story: String::new(),
            description: Vec::new(),
            containment: Vec::new(),
            incidents: Vec::new(),
            addenda: Vec::new(),
            attachments: Vec::new(),
        }
    }
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ArticlePayload {
    #[serde(flatten)]
    content: ArticleContent,
    #[serde(default)]
    requested_number: Option<u32>,
}

#[derive(Debug, Serialize)]
struct PublicArticle {
    id: String,
    index: String,
    listed: bool,
    featured: bool,
    author: String,
    #[serde(flatten)]
    content: ArticleContent,
    related: Vec<Value>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Credentials {
    #[serde(default)]
    username: String,
    #[serde(default)]
    password: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SetupPayload {
    #[serde(default)]
    token: String,
    #[serde(default)]
    username: String,
    #[serde(default)]
    password: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ChangePasswordPayload {
    #[serde(default)]
    current_password: String,
    #[serde(default)]
    new_password: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ApprovePayload {
    #[serde(default)]
    number: Option<u32>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RejectPayload {
    #[serde(default)]
    reason: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct EditPayload {
    #[serde(default)]
    target_id: String,
    #[serde(flatten)]
    content: ArticleContent,
}

#[derive(Clone, Debug)]
struct EditRecord {
    id: i64,
    target_id: String,
    author_id: i64,
    content: String,
    status: String,
    created_at: String,
    decided_at: Option<String>,
    moderation_note: Option<String>,
}

fn main() {
    if let Err(error) = run() {
        eprintln!("OEN backend fatal: {error}");
        std::process::exit(1);
    }
}

fn run() -> Result<(), Box<dyn std::error::Error>> {
    let config = Config::from_env();
    let conn = Connection::open(&config.db_path)?;
    init_db(&conn)?;
    fs::create_dir_all(&config.uploads_dir)?;
    let (base_articles, base_numbers) = load_base_articles(&config.base_entities_path)?;
    let allowed_classes = load_classes(&config.site_path)?;
    let state = State {
        config,
        conn,
        base_numbers,
        base_articles,
        allowed_classes,
    };

    regenerate_public_articles(&state.conn, &state.config.public_articles_path)
        .map_err(|error| std::io::Error::new(std::io::ErrorKind::Other, error))?;
    regenerate_base_overrides(
        &state.conn,
        &state.base_articles,
        &state.config.base_overrides_path,
    )
    .map_err(|error| std::io::Error::new(std::io::ErrorKind::Other, error))?;

    let address = format!("{}:{}", state.config.host, state.config.port);
    let server = Server::http(&address)
        .map_err(|error| std::io::Error::new(std::io::ErrorKind::Other, error.to_string()))?;
    eprintln!("OEN backend listening on {address}");

    for request in server.incoming_requests() {
        handle_request(request, &state);
    }
    Ok(())
}

fn init_db(conn: &Connection) -> rusqlite::Result<()> {
    conn.execute_batch(
        r#"
        PRAGMA foreign_keys = ON;
        PRAGMA journal_mode = WAL;
        PRAGMA busy_timeout = 5000;

        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT NOT NULL,
            username_key TEXT NOT NULL UNIQUE,
            password_hash TEXT NOT NULL,
            role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS sessions (
            token_hash TEXT PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            created_at INTEGER NOT NULL,
            expires_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS articles (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            status TEXT NOT NULL CHECK (status IN ('draft', 'submitted', 'rejected', 'published')),
            title TEXT NOT NULL,
            data TEXT NOT NULL,
            requested_number INTEGER,
            number INTEGER UNIQUE,
            moderation_note TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            submitted_at TEXT,
            published_at TEXT,
            rejected_at TEXT
        );

        CREATE INDEX IF NOT EXISTS idx_articles_author ON articles(author_id, updated_at);
        CREATE INDEX IF NOT EXISTS idx_articles_status ON articles(status, submitted_at);
        CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

        CREATE TABLE IF NOT EXISTS base_overrides (
            target_id TEXT PRIMARY KEY,
            content TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS edit_proposals (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            target_id TEXT NOT NULL,
            author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            content TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending', 'approved', 'rejected')),
            created_at TEXT NOT NULL,
            decided_at TEXT,
            moderation_note TEXT
        );

        CREATE TABLE IF NOT EXISTS revisions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            target_id TEXT NOT NULL,
            author_id INTEGER,
            author_name TEXT NOT NULL,
            content TEXT NOT NULL,
            source TEXT NOT NULL CHECK (source IN ('create', 'edit', 'base')),
            edit_proposal_id INTEGER,
            created_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_edits_author ON edit_proposals(author_id, created_at);
        CREATE INDEX IF NOT EXISTS idx_edits_status ON edit_proposals(status, created_at);
        CREATE INDEX IF NOT EXISTS idx_revisions_target ON revisions(target_id, id);
        "#,
    )
}

fn load_base_articles(
    path: &Path,
) -> Result<(HashMap<String, Value>, HashSet<u32>), Box<dyn std::error::Error>> {
    let raw = fs::read(path)?;
    let value: Value = serde_json::from_slice(&raw)?;
    let mut numbers = HashSet::new();
    let mut articles = HashMap::new();
    if let Some(items) = value.as_array() {
        for item in items {
            if let Some(id) = item.get("id").and_then(Value::as_str) {
                articles.insert(id.to_ascii_lowercase(), item.clone());
            }
            if let Some(index) = item.get("index").and_then(Value::as_str) {
                if let Some(number) = index
                    .strip_prefix("OEN-")
                    .and_then(|value| value.parse::<u32>().ok())
                {
                    numbers.insert(number);
                }
            }
        }
    }
    Ok((articles, numbers))
}

fn load_classes(path: &Path) -> Result<HashSet<String>, Box<dyn std::error::Error>> {
    let raw = fs::read(path)?;
    let value: Value = serde_json::from_slice(&raw)?;
    let mut classes = HashSet::new();
    if let Some(items) = value.get("classes").and_then(Value::as_array) {
        for item in items {
            if let Some(key) = item.get("key").and_then(Value::as_str) {
                classes.insert(key.to_string());
            }
        }
    }
    if classes.is_empty() {
        for fallback in ["registered", "perimeter", "shift", "breach", "zero"] {
            classes.insert(fallback.to_string());
        }
    }
    Ok(classes)
}

fn now_iso() -> String {
    Utc::now().to_rfc3339_opts(SecondsFormat::Secs, true)
}

fn now_timestamp() -> i64 {
    Utc::now().timestamp()
}

fn parse_json<T: DeserializeOwned>(body: &[u8]) -> Result<T, (u16, String)> {
    serde_json::from_slice(body).map_err(|_| (400, "Некорректный JSON.".to_string()))
}

fn internal<E: std::fmt::Display>(error: E) -> (u16, String) {
    eprintln!("internal error: {error}");
    (500, "Внутренняя ошибка сервера.".to_string())
}

fn fail<T>(status: u16, message: impl Into<String>) -> Result<T, (u16, String)> {
    Err((status, message.into()))
}

fn make_response(
    status: u16,
    content_type: &str,
    body: Vec<u8>,
    cookies: Vec<String>,
) -> HttpResponse {
    let mut response = Response::from_data(body)
        .with_status_code(StatusCode(status))
        .with_header(
            Header::from_bytes(b"Content-Type".as_slice(), content_type.as_bytes()).unwrap(),
        )
        .with_header(Header::from_bytes(b"Cache-Control".as_slice(), b"no-store".as_slice()).unwrap());
    for cookie in cookies {
        if let Ok(header) = Header::from_bytes(b"Set-Cookie".as_slice(), cookie.as_bytes()) {
            response.add_header(header);
        }
    }
    response
}

fn json_response(status: u16, payload: &Value, cookies: Vec<String>) -> HttpResponse {
    let body = serde_json::to_vec(payload)
        .unwrap_or_else(|_| r#"{"error":"Ошибка сериализации ответа."}"#.as_bytes().to_vec());
    make_response(
        status,
        "application/json; charset=utf-8",
        body,
        cookies,
    )
}

fn json_error(status: u16, message: &str) -> HttpResponse {
    json_response(status, &json!({ "error": message }), Vec::new())
}

fn handle_request(mut request: Request, state: &State) {
    let method = request.method().as_str().to_ascii_uppercase();
    let url = request.url().to_string();
    let headers = collect_headers(&request);
    let path = url.split('?').next().unwrap_or("/").to_string();
    let is_api = path == "/api" || path.starts_with("/api/");
    let needs_body = is_api && matches!(method.as_str(), "POST" | "PUT" | "PATCH" | "DELETE");
    let mut body = Vec::new();
    if needs_body {
        let limit = if path == "/api/uploads" {
            MAX_IMAGE_BYTES
        } else {
            MAX_BODY_BYTES
        };
        match read_body(&mut request, limit) {
            Ok(value) => body = value,
            Err((status, message)) => {
                let _ = request.respond(json_error(status, &message));
                return;
            }
        }
    }

    let response = if is_api {
        if matches!(method.as_str(), "POST" | "PUT" | "PATCH" | "DELETE")
            && header_value(&headers, "x-oen-request") != Some("1")
        {
            json_error(403, "Недостаточно данных запроса.")
        } else {
            match route_api(&method, &path, &headers, &body, state) {
                Ok(response) => response,
                Err((status, message)) => json_error(status, &message),
            }
        }
    } else if state.config.serve_static && (method == "GET" || method == "HEAD") {
        let static_response = if let Some(relative) = path.strip_prefix("/uploads/") {
            serve_static(&state.config.uploads_dir, relative)
        } else {
            serve_static(&state.config.static_root, &path)
        };
        static_response
            .unwrap_or_else(|| json_error(404, "Файл не найден."))
    } else {
        json_error(404, "Не найдено.")
    };

    let _ = request.respond(response);
}

fn collect_headers(request: &Request) -> Headers {
    let mut headers = Headers::new();
    for header in request.headers() {
        let name = header.field.as_str().as_str().to_ascii_lowercase();
        let value = header.value.as_str().to_string();
        headers
            .entry(name)
            .and_modify(|existing: &mut String| {
                existing.push_str("; ");
                existing.push_str(&value);
            })
            .or_insert(value);
    }
    headers
}

fn header_value<'a>(headers: &'a Headers, name: &str) -> Option<&'a str> {
    headers.get(name).map(String::as_str)
}

fn read_body(request: &mut Request, limit: usize) -> Result<Vec<u8>, (u16, String)> {
    let mut body = Vec::new();
    request
        .as_reader()
        .take((limit + 1) as u64)
        .read_to_end(&mut body)
        .map_err(|_| (400, "Не удалось прочитать тело запроса.".to_string()))?;
    if body.len() > limit {
        return fail(413, "Слишком большой запрос.");
    }
    Ok(body)
}

fn route_api(
    method: &str,
    path: &str,
    headers: &Headers,
    body: &[u8],
    state: &State,
) -> ApiResult {
    if method == "GET" && path == "/api/health" {
        return Ok(json_response(
            200,
            &json!({ "ok": true, "service": "oen-backend" }),
            Vec::new(),
        ));
    }
    if method == "GET" && path == "/api/setup/status" {
        return handle_setup_status(state);
    }
    if method == "POST" && path == "/api/setup/admin" {
        return handle_setup_admin(state, headers, body);
    }
    if method == "POST" && path == "/api/auth/register" {
        return handle_register(state, headers, body);
    }
    if method == "POST" && path == "/api/auth/login" {
        return handle_login(state, headers, body);
    }
    if method == "POST" && path == "/api/auth/logout" {
        return handle_logout(state, headers);
    }
    if method == "POST" && path == "/api/auth/change-password" {
        return handle_change_password(state, headers, body);
    }
    if method == "GET" && path == "/api/auth/me" {
        let user = current_user(&state.conn, headers);
        return Ok(json_response(200, &json!({ "user": user }), Vec::new()));
    }
    if method == "GET" && path == "/api/articles/mine" {
        return handle_my_articles(state, headers);
    }
    if method == "POST" && path == "/api/uploads" {
        return handle_upload(state, headers, body);
    }
    if method == "POST" && path == "/api/edits" {
        return handle_create_edit(state, headers, body);
    }
    if method == "GET" && path == "/api/edits/mine" {
        return handle_my_edits(state, headers);
    }
    if method == "POST" && path == "/api/articles" {
        return handle_create_article(state, headers, body);
    }
    if let Some(rest) = path.strip_prefix("/api/articles/") {
        let parts: Vec<&str> = rest.split('/').collect();
        if parts.len() == 1 {
            let id = match parse_id(parts[0]) {
                Some(value) => value,
                None => return fail(400, "Некорректный номер досье."),
            };
            if method == "GET" {
                return handle_get_article(state, headers, id);
            }
            if method == "PUT" {
                return handle_update_article(state, headers, body, id);
            }
        }
        if parts.len() == 2 && parts[1] == "submit" && method == "POST" {
            let id = match parse_id(parts[0]) {
                Some(value) => value,
                None => return fail(400, "Некорректный номер досье."),
            };
            return handle_submit_article(state, headers, id);
        }
    }
    if method == "GET" && path == "/api/admin/submissions" {
        return handle_admin_submissions(state, headers);
    }
    if method == "GET" && path == "/api/admin/edits" {
        return handle_admin_edits(state, headers);
    }
    if let Some(rest) = path.strip_prefix("/api/admin/edits/") {
        let parts: Vec<&str> = rest.split('/').collect();
        if parts.len() == 2 && method == "POST" {
            let id = match parse_id(parts[0]) {
                Some(value) => value,
                None => return fail(400, "Некорректный номер правки."),
            };
            if parts[1] == "approve" {
                return handle_approve_edit(state, headers, id);
            }
            if parts[1] == "reject" {
                return handle_reject_edit(state, headers, body, id);
            }
        }
    }
    if let Some(target) = path.strip_prefix("/api/public/revisions/") {
        if method == "GET" && !target.is_empty() && !target.contains('/') {
            return handle_public_revisions(state, target, headers);
        }
    }
    if let Some(rest) = path.strip_prefix("/api/admin/articles/") {
        let parts: Vec<&str> = rest.split('/').collect();
        if parts.len() == 2 && method == "POST" {
            let id = match parse_id(parts[0]) {
                Some(value) => value,
                None => return fail(400, "Некорректный номер досье."),
            };
            if parts[1] == "approve" {
                return handle_approve_article(state, headers, body, id);
            }
            if parts[1] == "reject" {
                return handle_reject_article(state, headers, body, id);
            }
        }
    }
    if method == "POST" && path == "/api/admin/rebuild" {
        return handle_admin_rebuild(state, headers);
    }

    fail(404, "Метод или адрес API не найден.")
}

fn parse_id(raw: &str) -> Option<i64> {
    raw.parse::<i64>().ok().filter(|id| *id > 0)
}

fn serve_static(root: &Path, request_path: &str) -> Option<HttpResponse> {
    let decoded = percent_decode_str(request_path)
        .decode_utf8_lossy()
        .to_string();
    let relative = decoded.trim_start_matches('/');
    let mut file_path = root.to_path_buf();
    for component in Path::new(relative).components() {
        match component {
            Component::Normal(part) => file_path.push(part),
            Component::CurDir => {}
            _ => return None,
        }
    }
    if file_path.is_dir() {
        file_path.push("index.html");
    }
    let body = fs::read(&file_path).ok()?;
    let content_type = match file_path.extension().and_then(|value| value.to_str()) {
        Some("html") => "text/html; charset=utf-8",
        Some("css") => "text/css; charset=utf-8",
        Some("js") | Some("mjs") => "text/javascript; charset=utf-8",
        Some("json") => "application/json; charset=utf-8",
        Some("svg") => "image/svg+xml",
        Some("png") => "image/png",
        Some("jpg") | Some("jpeg") => "image/jpeg",
        Some("webp") => "image/webp",
        Some("ico") => "image/x-icon",
        Some("woff2") => "font/woff2",
        Some("woff") => "font/woff",
        Some("txt") => "text/plain; charset=utf-8",
        _ => "application/octet-stream",
    };
    Some(make_response(200, content_type, body, Vec::new()))
}

/* -------------------------------------------------------------------------- */
/* Пользователи, пароли и сессии                                               */
/* -------------------------------------------------------------------------- */

fn hash_password(password: &str) -> Result<String, String> {
    let mut salt_bytes = [0u8; 16];
    rand::thread_rng().fill_bytes(&mut salt_bytes);
    let salt = SaltString::encode_b64(&salt_bytes).map_err(|error| error.to_string())?;
    Argon2::default()
        .hash_password(password.as_bytes(), &salt)
        .map(|hash| hash.to_string())
        .map_err(|error| error.to_string())
}

fn verify_password(password: &str, encoded: &str) -> bool {
    let Ok(parsed) = PasswordHash::new(encoded) else {
        return false;
    };
    Argon2::default()
        .verify_password(password.as_bytes(), &parsed)
        .is_ok()
}

fn validate_username(raw: &str) -> Result<String, (u16, String)> {
    let username = raw.trim();
    let length = username.chars().count();
    if !(3..=24).contains(&length) {
        return fail(400, "Имя пользователя должно быть от 3 до 24 символов.");
    }
    if username.chars().any(char::is_whitespace) {
        return fail(400, "В имени пользователя не должно быть пробелов.");
    }
    if username
        .chars()
        .any(|ch| !(ch.is_alphanumeric() || matches!(ch, '_' | '-' | '.')))
    {
        return fail(
            400,
            "В имени пользователя допустимы только буквы, цифры, точка, дефис и подчёркивание.",
        );
    }
    if !username
        .chars()
        .next()
        .map(|ch| ch.is_alphanumeric() || ch == '_')
        .unwrap_or(false)
        || !username
            .chars()
            .last()
            .map(|ch| ch.is_alphanumeric() || ch == '_')
            .unwrap_or(false)
    {
        return fail(400, "Имя пользователя должно начинаться и заканчиваться буквой, цифрой или подчёркиванием.");
    }
    Ok(username.to_string())
}

fn validate_password(password: &str) -> Result<(), (u16, String)> {
    let length = password.chars().count();
    if !(8..=128).contains(&length) {
        return fail(400, "Пароль должен быть от 8 до 128 символов.");
    }
    Ok(())
}

fn sha256_hex(value: &str) -> String {
    hex::encode(Sha256::digest(value.as_bytes()))
}

fn cookie_value(headers: &Headers, name: &str) -> Option<String> {
    let cookie_header = header_value(headers, "cookie")?;
    for part in cookie_header.split(';') {
        let mut pieces = part.trim().splitn(2, '=');
        let key = pieces.next()?.trim();
        if key == name {
            return pieces.next().map(|value| value.trim().to_string());
        }
    }
    None
}

fn is_secure_request(headers: &Headers) -> bool {
    matches!(
        header_value(headers, "x-forwarded-proto")
            .map(|value| value.to_ascii_lowercase())
            .as_deref(),
        Some("https")
    ) || matches!(
        header_value(headers, "x-forwarded-ssl"),
        Some("on") | Some("ON")
    )
}

fn session_cookie(token: &str, secure: bool) -> String {
    let mut cookie = format!(
        "{SESSION_COOKIE}={token}; Path=/; HttpOnly; SameSite=Lax; Max-Age={SESSION_TTL_SECONDS}"
    );
    if secure {
        cookie.push_str("; Secure");
    }
    cookie
}

fn clear_session_cookie(secure: bool) -> String {
    let mut cookie = format!(
        "{SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0"
    );
    if secure {
        cookie.push_str("; Secure");
    }
    cookie
}

fn create_session(conn: &Connection, user_id: i64) -> rusqlite::Result<String> {
    let mut token_bytes = [0u8; 32];
    rand::thread_rng().fill_bytes(&mut token_bytes);
    let token = hex::encode(token_bytes);
    let token_hash = sha256_hex(&token);
    let now = now_timestamp();
    let expires = now + SESSION_TTL_SECONDS;
    conn.execute("DELETE FROM sessions WHERE expires_at <= ?1", params![now])?;
    conn.execute(
        "INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?1, ?2, ?3, ?4)",
        params![token_hash, user_id, now, expires],
    )?;
    Ok(token)
}

fn current_user(conn: &Connection, headers: &Headers) -> Option<UserInfo> {
    let token = cookie_value(headers, SESSION_COOKIE)?;
    let token_hash = sha256_hex(&token);
    conn.query_row(
        "SELECT u.id, u.username, u.role
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ?1 AND s.expires_at > ?2",
        params![token_hash, now_timestamp()],
        |row| {
            Ok(UserInfo {
                id: row.get(0)?,
                username: row.get(1)?,
                role: row.get(2)?,
            })
        },
    )
    .optional()
    .ok()
    .flatten()
}

fn require_user(conn: &Connection, headers: &Headers) -> Result<UserInfo, (u16, String)> {
    current_user(conn, headers).ok_or((401, "Нужно войти в аккаунт.".to_string()))
}

fn require_admin(conn: &Connection, headers: &Headers) -> Result<UserInfo, (u16, String)> {
    let user = require_user(conn, headers)?;
    if user.role != "admin" {
        return fail(403, "Нужны права модератора.");
    }
    Ok(user)
}

fn admin_exists(conn: &Connection) -> rusqlite::Result<bool> {
    let count: i64 = conn.query_row(
        "SELECT COUNT(*) FROM users WHERE role = 'admin'",
        [],
        |row| row.get(0),
    )?;
    Ok(count > 0)
}

fn handle_setup_status(state: &State) -> ApiResult {
    let admin = admin_exists(&state.conn).map_err(internal)?;
    Ok(json_response(
        200,
        &json!({
            "needsAdmin": !admin,
            "setupAvailable": state.config.admin_setup_token.is_some()
        }),
        Vec::new(),
    ))
}

fn handle_setup_admin(state: &State, headers: &Headers, body: &[u8]) -> ApiResult {
    let payload: SetupPayload = parse_json(body)?;
    if admin_exists(&state.conn).map_err(internal)? {
        return fail(409, "Администратор уже создан.");
    }
    let expected = match state.config.admin_setup_token.as_deref() {
        Some(value) => value,
        None => return fail(403, "Первичная настройка недоступна."),
    };
    let provided = payload.token.trim();
    if expected.len() != provided.len()
        || !bool::from(expected.as_bytes().ct_eq(provided.as_bytes()))
    {
        return fail(403, "Неверный код первичной настройки.");
    }
    let username = validate_username(&payload.username)?;
    validate_password(&payload.password)?;
    let password_hash = hash_password(&payload.password).map_err(|error| (500, error))?;
    let now = now_iso();
    state
        .conn
        .execute(
            "INSERT INTO users (username, username_key, password_hash, role, created_at)
             VALUES (?1, ?2, ?3, 'admin', ?4)",
            params![username, username.to_lowercase(), password_hash, now],
        )
        .map_err(internal)?;
    let user = UserInfo {
        id: state.conn.last_insert_rowid(),
        username,
        role: "admin".to_string(),
    };
    let token = create_session(&state.conn, user.id).map_err(internal)?;
    Ok(json_response(
        201,
        &json!({ "user": user }),
        vec![session_cookie(&token, is_secure_request(headers))],
    ))
}

fn handle_register(state: &State, headers: &Headers, body: &[u8]) -> ApiResult {
    if !admin_exists(&state.conn).map_err(internal)? {
        return fail(503, "Сначала завершите настройку администратора.");
    }
    let payload: Credentials = parse_json(body)?;
    let username = validate_username(&payload.username)?;
    validate_password(&payload.password)?;
    let username_key = username.to_lowercase();
    let exists: i64 = state
        .conn
        .query_row(
            "SELECT COUNT(*) FROM users WHERE username_key = ?1",
            params![username_key],
            |row| row.get(0),
        )
        .map_err(internal)?;
    if exists > 0 {
        return fail(409, "Это имя пользователя уже занято.");
    }
    let password_hash = hash_password(&payload.password).map_err(|error| (500, error))?;
    let now = now_iso();
    state
        .conn
        .execute(
            "INSERT INTO users (username, username_key, password_hash, role, created_at)
             VALUES (?1, ?2, ?3, 'user', ?4)",
            params![username, username_key, password_hash, now],
        )
        .map_err(internal)?;
    let user = UserInfo {
        id: state.conn.last_insert_rowid(),
        username,
        role: "user".to_string(),
    };
    let token = create_session(&state.conn, user.id).map_err(internal)?;
    Ok(json_response(
        201,
        &json!({ "user": user }),
        vec![session_cookie(&token, is_secure_request(headers))],
    ))
}

fn handle_login(state: &State, headers: &Headers, body: &[u8]) -> ApiResult {
    let payload: Credentials = parse_json(body)?;
    let username_key = payload.username.trim().to_lowercase();
    let row = state
        .conn
        .query_row(
            "SELECT id, username, role, password_hash FROM users WHERE username_key = ?1",
            params![username_key],
            |row| {
                Ok((
                    row.get::<_, i64>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, String>(2)?,
                    row.get::<_, String>(3)?,
                ))
            },
        )
        .optional()
        .map_err(internal)?;
    let Some((id, username, role, password_hash)) = row else {
        return fail(401, "Неверное имя пользователя или пароль.");
    };
    if !verify_password(&payload.password, &password_hash) {
        return fail(401, "Неверное имя пользователя или пароль.");
    }
    let token = create_session(&state.conn, id).map_err(internal)?;
    let user = UserInfo { id, username, role };
    Ok(json_response(
        200,
        &json!({ "user": user }),
        vec![session_cookie(&token, is_secure_request(headers))],
    ))
}

fn handle_logout(state: &State, headers: &Headers) -> ApiResult {
    if let Some(token) = cookie_value(headers, SESSION_COOKIE) {
        let token_hash = sha256_hex(&token);
        state
            .conn
            .execute(
                "DELETE FROM sessions WHERE token_hash = ?1",
                params![token_hash],
            )
            .map_err(internal)?;
    }
    Ok(json_response(
        200,
        &json!({ "ok": true }),
        vec![clear_session_cookie(is_secure_request(headers))],
    ))
}

fn handle_change_password(
    state: &State,
    headers: &Headers,
    body: &[u8],
) -> ApiResult {
    let user = require_user(&state.conn, headers)?;
    let payload: ChangePasswordPayload = parse_json(body)?;
    validate_password(&payload.new_password)?;
    let current_hash: Option<String> = state
        .conn
        .query_row(
            "SELECT password_hash FROM users WHERE id = ?1",
            params![user.id],
            |row| row.get(0),
        )
        .optional()
        .map_err(internal)?;
    let Some(current_hash) = current_hash else {
        return fail(404, "Аккаунт не найден.");
    };
    if !verify_password(&payload.current_password, &current_hash) {
        return fail(401, "Текущий пароль неверен.");
    }
    let new_hash = hash_password(&payload.new_password).map_err(|error| (500, error))?;
    state
        .conn
        .execute(
            "UPDATE users SET password_hash = ?1 WHERE id = ?2",
            params![new_hash, user.id],
        )
        .map_err(internal)?;
    if let Some(token) = cookie_value(headers, SESSION_COOKIE) {
        let current_token_hash = sha256_hex(&token);
        state
            .conn
            .execute(
                "DELETE FROM sessions WHERE user_id = ?1 AND token_hash <> ?2",
                params![user.id, current_token_hash],
            )
            .map_err(internal)?;
    }
    Ok(json_response(200, &json!({ "ok": true }), Vec::new()))
}

/* -------------------------------------------------------------------------- */
/* Статьи, реестр и модерация                                                 */
/* -------------------------------------------------------------------------- */

fn get_article(conn: &Connection, id: i64) -> rusqlite::Result<Option<ArticleRecord>> {
    conn.query_row(
        "SELECT id, author_id, status, title, data, requested_number, number,
                moderation_note, created_at, updated_at, submitted_at, published_at, rejected_at
         FROM articles WHERE id = ?1",
        params![id],
        map_article_row,
    )
    .optional()
}

fn map_article_row(row: &Row<'_>) -> rusqlite::Result<ArticleRecord> {
    Ok(ArticleRecord {
        id: row.get(0)?,
        author_id: row.get(1)?,
        status: row.get(2)?,
        title: row.get(3)?,
        data: row.get(4)?,
        requested_number: row.get(5)?,
        number: row.get(6)?,
        moderation_note: row.get(7)?,
        created_at: row.get(8)?,
        updated_at: row.get(9)?,
        submitted_at: row.get(10)?,
        published_at: row.get(11)?,
        rejected_at: row.get(12)?,
    })
}

fn username_by_id(conn: &Connection, id: i64) -> rusqlite::Result<String> {
    conn.query_row(
        "SELECT username FROM users WHERE id = ?1",
        params![id],
        |row| row.get(0),
    )
}

fn parse_article(content: &str) -> Result<ArticleContent, (u16, String)> {
    serde_json::from_str::<ArticleContent>(content)
        .map_err(|_| (500, "Повреждены данные досье.".to_string()))
}

fn normalize_target_id(raw: &str) -> Option<String> {
    let id = raw.trim().to_ascii_lowercase();
    let number = id.strip_prefix("oen-")?.parse::<u32>().ok()?;
    if number == 0 {
        return None;
    }
    Some(id)
}

fn target_number_from_id(target_id: &str) -> Option<i64> {
    target_id
        .strip_prefix("oen-")
        .and_then(|value| value.parse::<i64>().ok())
        .filter(|number| *number >= 11)
}

fn get_published_article_by_number(
    conn: &Connection,
    number: i64,
) -> rusqlite::Result<Option<ArticleRecord>> {
    conn.query_row(
        "SELECT id, author_id, status, title, data, requested_number, number,
                moderation_note, created_at, updated_at, submitted_at, published_at, rejected_at
         FROM articles WHERE number = ?1 AND status = 'published'",
        params![number],
        map_article_row,
    )
    .optional()
}

fn base_current_content(
    state: &State,
    target_id: &str,
) -> Result<Option<ArticleContent>, (u16, String)> {
    let Some(base) = state.base_articles.get(target_id) else {
        return Ok(None);
    };
    let overridden: Option<String> = state
        .conn
        .query_row(
            "SELECT content FROM base_overrides WHERE target_id = ?1",
            params![target_id],
            |row| row.get(0),
        )
        .optional()
        .map_err(internal)?;
    if let Some(raw) = overridden {
        return Ok(Some(parse_article(&raw)?));
    }
    serde_json::from_value::<ArticleContent>(base.clone())
        .map(Some)
        .map_err(|_| (500, "Повреждены базовые данные досье.".to_string()))
}

fn current_published_content(
    state: &State,
    target_id: &str,
) -> Result<Option<ArticleContent>, (u16, String)> {
    if state.base_articles.contains_key(target_id) {
        return base_current_content(state, target_id);
    }
    let Some(number) = target_number_from_id(target_id) else {
        return Ok(None);
    };
    let record = get_published_article_by_number(&state.conn, number).map_err(internal)?;
    let Some(record) = record else {
        return Ok(None);
    };
    Ok(Some(parse_article(&record.data)?))
}

fn normalize_content(
    content: ArticleContent,
    strict: bool,
    allowed_classes: &HashSet<String>,
    username: &str,
) -> Result<ArticleContent, (u16, String)> {
    let mut result = ArticleContent {
        title: content.title.trim().to_string(),
        summary: content.summary.trim().to_string(),
        class_key: content.class_key.trim().to_string(),
        access: content.access,
        tags: Vec::new(),
        status: {
            let value = content.status.trim();
            if value.is_empty() {
                default_status()
            } else {
                value.to_string()
            }
        },
        discovered: {
            let value = content.discovered.trim();
            if value.is_empty() {
                "Не установлено".to_string()
            } else {
                value.to_string()
            }
        },
        location: {
            let value = content.location.trim();
            if value.is_empty() {
                "Не указано".to_string()
            } else {
                value.to_string()
            }
        },
        curator: {
            let value = content.curator.trim();
            if value.is_empty() {
                format!("Куратор — {username}")
            } else {
                value.to_string()
            }
        },
        cover_story: {
            let value = content.cover_story.trim();
            if value.is_empty() {
                "Сведения закрыты.".to_string()
            } else {
                value.to_string()
            }
        },
        description: Vec::new(),
        containment: Vec::new(),
        incidents: Vec::new(),
        addenda: Vec::new(),
        attachments: Vec::new(),
    };

    if result.class_key.is_empty() {
        result.class_key = default_class_key();
    }
    if !allowed_classes.contains(&result.class_key) {
        return fail(400, "Неизвестный класс угрозы.");
    }
    if !(1..=4).contains(&result.access) {
        return fail(400, "Допуск должен быть от 1 до 4.");
    }
    if result.title.chars().count() > 140 {
        return fail(400, "Название слишком длинное.");
    }
    if result.summary.chars().count() > 900 {
        return fail(400, "Краткое описание слишком длинное.");
    }
    if result.status.chars().count() > 120
        || result.discovered.chars().count() > 160
        || result.location.chars().count() > 400
        || result.curator.chars().count() > 200
        || result.cover_story.chars().count() > 1200
    {
        return fail(400, "Одно из полей паспорта слишком длинное.");
    }
    if strict {
        if result.title.chars().count() < 3 {
            return fail(400, "Укажите название досье (минимум 3 символа).");
        }
        if result.summary.chars().count() < 10 {
            return fail(400, "Добавьте краткое описание (минимум 10 символов).");
        }
    }

    let mut seen_tags = HashSet::new();
    for raw_tag in content.tags {
        let tag = raw_tag.trim().trim_start_matches('#').to_string();
        if tag.is_empty() {
            continue;
        }
        if tag.chars().count() > 32 {
            return fail(400, "Метка слишком длинная.");
        }
        let key = tag.to_lowercase();
        if seen_tags.insert(key) {
            result.tags.push(tag);
        }
        if result.tags.len() >= 12 {
            break;
        }
    }

    for paragraph in content.description {
        let text = paragraph.trim().to_string();
        if text.is_empty() {
            continue;
        }
        if text.chars().count() > 6000 {
            return fail(400, "Один из абзацев описания слишком длинный.");
        }
        result.description.push(text);
        if result.description.len() > 40 {
            return fail(400, "Слишком много абзацев описания.");
        }
    }
    for item in content.containment {
        let text = item.trim().to_string();
        if text.is_empty() {
            continue;
        }
        if text.chars().count() > 3000 {
            return fail(400, "Одно из условий содержания слишком длинное.");
        }
        result.containment.push(text);
        if result.containment.len() > 40 {
            return fail(400, "Слишком много условий содержания.");
        }
    }
    if strict {
        if result.description.is_empty() {
            return fail(400, "Добавьте хотя бы один абзац описания.");
        }
        if result.containment.is_empty() {
            return fail(400, "Добавьте хотя бы одно условие содержания.");
        }
    }

    for incident in content.incidents {
        let incident = Incident {
            code: incident.code.trim().to_string(),
            date: incident.date.trim().to_string(),
            title: incident.title.trim().to_string(),
            text: incident.text.trim().to_string(),
            protocol: incident.protocol.trim().to_string(),
            result: incident.result.trim().to_string(),
        };
        if incident.code.is_empty()
            && incident.date.is_empty()
            && incident.title.is_empty()
            && incident.text.is_empty()
            && incident.protocol.is_empty()
            && incident.result.is_empty()
        {
            continue;
        }
        if incident.code.chars().count() > 60
            || incident.date.chars().count() > 60
            || incident.title.chars().count() > 180
            || incident.text.chars().count() > 6000
            || incident.protocol.chars().count() > 3000
            || incident.result.chars().count() > 3000
        {
            return fail(400, "Один из инцидентов слишком длинный.");
        }
        result.incidents.push(incident);
        if result.incidents.len() > 20 {
            return fail(400, "Слишком много инцидентов.");
        }
    }

    for (index, addendum) in content.addenda.into_iter().enumerate() {
        let title = addendum.title.trim().to_string();
        let mut paragraphs = Vec::new();
        for paragraph in addendum.text {
            let text = paragraph.trim().to_string();
            if text.is_empty() {
                continue;
            }
            if text.chars().count() > 6000 {
                return fail(400, "Один из абзацев дополнения слишком длинный.");
            }
            paragraphs.push(text);
            if paragraphs.len() > 20 {
                return fail(400, "Слишком много абзацев в дополнении.");
            }
        }
        if title.is_empty() && paragraphs.is_empty() {
            continue;
        }
        if title.chars().count() > 180 {
            return fail(400, "Название дополнения слишком длинное.");
        }
        if !(1..=4).contains(&addendum.access) {
            return fail(400, "Допуск дополнения должен быть от 1 до 4.");
        }
        result.addenda.push(Addendum {
            title: if title.is_empty() {
                format!("Дополнение {}", index + 1)
            } else {
                title
            },
            access: addendum.access,
            text: paragraphs,
        });
        if result.addenda.len() > 20 {
            return fail(400, "Слишком много дополнений.");
        }
    }

    if content.attachments.len() > 10 {
        return fail(400, "К одному досье можно прикрепить не больше 10 фотографий.");
    }
    for attachment in content.attachments {
        let kind = attachment.kind.trim();
        let kind = if kind.is_empty() { "photo" } else { kind };
        if kind != "photo" {
            return fail(400, "Поддерживаются только фотоиллюстрации.");
        }
        let src = attachment.src.trim().to_string();
        if src.is_empty() {
            return fail(400, "Не указан файл фотографии.");
        }
        if !is_safe_attachment_src(&src) {
            return fail(400, "Недопустимый адрес фотографии.");
        }
        let caption = attachment.caption.trim().to_string();
        if caption.chars().count() > 400 {
            return fail(400, "Подпись к фотографии слишком длинная.");
        }
        if strict && caption.is_empty() {
            return fail(400, "Добавьте подпись к каждой фотографии.");
        }
        let mut alt = attachment.alt.trim().to_string();
        if alt.is_empty() {
            alt = caption.clone();
        }
        if alt.chars().count() > 500 {
            return fail(400, "Альтернативный текст фотографии слишком длинный.");
        }
        let credit = {
            let value = attachment.credit.trim();
            if value.is_empty() {
                format!("Фото: {username}")
            } else {
                value.to_string()
            }
        };
        if credit.chars().count() > 300 {
            return fail(400, "Подпись источника фотографии слишком длинная.");
        }
        if !(1..=4).contains(&attachment.access) {
            return fail(400, "Допуск фотографии должен быть от 1 до 4.");
        }
        result.attachments.push(Attachment {
            kind: "photo".to_string(),
            src,
            alt,
            caption,
            credit,
            access: attachment.access,
            available: attachment.available,
        });
    }

    Ok(result)
}

fn is_safe_attachment_src(src: &str) -> bool {
    if !(src.starts_with("/uploads/") || src.starts_with("/assets/")) {
        return false;
    }
    if src.contains("..") || src.contains('\\') || src.contains('"') || src.contains('\'') {
        return false;
    }
    src.chars()
        .all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '/' | '_' | '-' | '.'))
}

fn validate_attachment_files(
    content: &ArticleContent,
    uploads_dir: &Path,
) -> Result<(), (u16, String)> {
    for attachment in &content.attachments {
        if let Some(name) = attachment.src.strip_prefix("/uploads/") {
            if name.contains('/') || !uploads_dir.join(name).is_file() {
                return fail(400, "Один из файлов фотографий не найден. Загрузите его заново.");
            }
        }
    }
    Ok(())
}

fn requested_number_to_store(
    value: Option<u32>,
    conn: &Connection,
    base_numbers: &HashSet<u32>,
    exclude_id: Option<i64>,
) -> Result<Option<i64>, (u16, String)> {
    let Some(number) = value else {
        return Ok(None);
    };
    if !(11..=9999).contains(&number) || base_numbers.contains(&number) {
        return fail(400, "Номер должен быть от OEN-011 и не совпадать с базовыми записями.");
    }
    if !number_is_free(conn, base_numbers, number as i64, exclude_id).map_err(internal)? {
        return fail(409, "Этот номер уже опубликован. Выберите другой.");
    }
    Ok(Some(number as i64))
}

fn number_is_free(
    conn: &Connection,
    base_numbers: &HashSet<u32>,
    number: i64,
    exclude_id: Option<i64>,
) -> rusqlite::Result<bool> {
    if number < 11 || base_numbers.contains(&(number as u32)) {
        return Ok(false);
    }
    let exclude = exclude_id.unwrap_or(0);
    let count: i64 = conn.query_row(
        "SELECT COUNT(*) FROM articles
         WHERE status = 'published' AND number = ?1 AND id <> ?2",
        params![number, exclude],
        |row| row.get(0),
    )?;
    Ok(count == 0)
}

fn next_free_number(conn: &Connection, base_numbers: &HashSet<u32>) -> rusqlite::Result<i64> {
    let base_max = base_numbers.iter().copied().max().unwrap_or(0) as i64;
    let published_max: Option<i64> = conn.query_row(
        "SELECT MAX(number) FROM articles WHERE status = 'published'",
        [],
        |row| row.get(0),
    )?;
    let max = base_max.max(published_max.unwrap_or(0)).max(10);
    Ok(max + 1)
}

fn format_index(number: i64) -> String {
    format!("OEN-{:03}", number)
}

fn format_public_id(number: i64) -> String {
    format!("oen-{:03}", number)
}

fn article_detail_json(conn: &Connection, record: &ArticleRecord) -> Result<Value, (u16, String)> {
    let content = parse_article(&record.data)?;
    let author = username_by_id(conn, record.author_id).map_err(internal)?;
    Ok(json!({
        "id": record.id,
        "status": record.status,
        "title": record.title,
        "requestedNumber": record.requested_number,
        "number": record.number,
        "index": record.number.map(format_index),
        "moderationNote": record.moderation_note,
        "createdAt": record.created_at,
        "updatedAt": record.updated_at,
        "submittedAt": record.submitted_at,
        "publishedAt": record.published_at,
        "rejectedAt": record.rejected_at,
        "author": author,
        "content": content
    }))
}

fn article_list_json(record: &ArticleRecord) -> Value {
    json!({
        "id": record.id,
        "status": record.status,
        "title": record.title,
        "requestedNumber": record.requested_number,
        "number": record.number,
        "index": record.number.map(format_index),
        "moderationNote": record.moderation_note,
        "createdAt": record.created_at,
        "updatedAt": record.updated_at,
        "submittedAt": record.submitted_at,
        "publishedAt": record.published_at,
        "rejectedAt": record.rejected_at
    })
}

fn list_owned_articles(conn: &Connection, author_id: i64) -> rusqlite::Result<Vec<ArticleRecord>> {
    let mut statement = conn.prepare(
        "SELECT id, author_id, status, title, data, requested_number, number,
                moderation_note, created_at, updated_at, submitted_at, published_at, rejected_at
         FROM articles WHERE author_id = ?1 ORDER BY updated_at DESC, id DESC",
    )?;
    let rows = statement.query_map(params![author_id], map_article_row)?;
    rows.collect()
}

fn list_submitted_articles(conn: &Connection) -> rusqlite::Result<Vec<ArticleRecord>> {
    let mut statement = conn.prepare(
        "SELECT id, author_id, status, title, data, requested_number, number,
                moderation_note, created_at, updated_at, submitted_at, published_at, rejected_at
         FROM articles WHERE status = 'submitted' ORDER BY submitted_at ASC, id ASC",
    )?;
    let rows = statement.query_map([], map_article_row)?;
    rows.collect()
}

fn list_published_articles(conn: &Connection) -> rusqlite::Result<Vec<ArticleRecord>> {
    let mut statement = conn.prepare(
        "SELECT id, author_id, status, title, data, requested_number, number,
                moderation_note, created_at, updated_at, submitted_at, published_at, rejected_at
         FROM articles WHERE status = 'published' ORDER BY number ASC",
    )?;
    let rows = statement.query_map([], map_article_row)?;
    rows.collect()
}

fn map_edit_row(row: &Row<'_>) -> rusqlite::Result<EditRecord> {
    Ok(EditRecord {
        id: row.get(0)?,
        target_id: row.get(1)?,
        author_id: row.get(2)?,
        content: row.get(3)?,
        status: row.get(4)?,
        created_at: row.get(5)?,
        decided_at: row.get(6)?,
        moderation_note: row.get(7)?,
    })
}

fn get_edit(conn: &Connection, id: i64) -> rusqlite::Result<Option<EditRecord>> {
    conn.query_row(
        "SELECT id, target_id, author_id, content, status, created_at, decided_at,
                moderation_note
         FROM edit_proposals WHERE id = ?1",
        params![id],
        map_edit_row,
    )
    .optional()
}

fn list_pending_edits(conn: &Connection) -> rusqlite::Result<Vec<EditRecord>> {
    let mut statement = conn.prepare(
        "SELECT id, target_id, author_id, content, status, created_at, decided_at,
                moderation_note
         FROM edit_proposals WHERE status = 'pending' ORDER BY created_at ASC, id ASC",
    )?;
    let rows = statement.query_map([], map_edit_row)?;
    rows.collect()
}

fn list_user_edits(conn: &Connection, author_id: i64) -> rusqlite::Result<Vec<EditRecord>> {
    let mut statement = conn.prepare(
        "SELECT id, target_id, author_id, content, status, created_at, decided_at,
                moderation_note
         FROM edit_proposals WHERE author_id = ?1 ORDER BY created_at DESC, id DESC",
    )?;
    let rows = statement.query_map(params![author_id], map_edit_row)?;
    rows.collect()
}

fn insert_revision(
    conn: &Connection,
    target_id: &str,
    author_id: Option<i64>,
    author_name: &str,
    content: &str,
    source: &str,
    edit_proposal_id: Option<i64>,
    created_at: &str,
) -> rusqlite::Result<()> {
    conn.execute(
        "INSERT INTO revisions
            (target_id, author_id, author_name, content, source, edit_proposal_id, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![
            target_id,
            author_id,
            author_name,
            content,
            source,
            edit_proposal_id,
            created_at
        ],
    )?;
    Ok(())
}

fn regenerate_public_articles(conn: &Connection, path: &Path) -> Result<(), String> {
    let records = list_published_articles(conn).map_err(|error| error.to_string())?;
    let mut public_articles = Vec::new();
    for record in records {
        let Some(number) = record.number else {
            continue;
        };
        let content = parse_article(&record.data)
            .map_err(|(_, message)| format!("{}: {}", record.id, message))?;
        let author = username_by_id(conn, record.author_id).map_err(|error| error.to_string())?;
        public_articles.push(PublicArticle {
            id: format_public_id(number),
            index: format_index(number),
            listed: true,
            featured: false,
            author,
            content,
            related: Vec::new(),
        });
    }
    write_json_atomic(path, &public_articles)
}

fn regenerate_base_overrides(
    conn: &Connection,
    base_articles: &HashMap<String, Value>,
    path: &Path,
) -> Result<(), String> {
    let mut statement = conn
        .prepare("SELECT target_id, content FROM base_overrides ORDER BY target_id")
        .map_err(|error| error.to_string())?;
    let rows = statement
        .query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })
        .map_err(|error| error.to_string())?;
    let mut overrides = Vec::new();
    for row in rows {
        let (target_id, raw) = row.map_err(|error| error.to_string())?;
        let Some(base) = base_articles.get(&target_id) else {
            continue;
        };
        let Ok(content) = serde_json::from_str::<ArticleContent>(&raw) else {
            continue;
        };
        let content_value = serde_json::to_value(&content).map_err(|error| error.to_string())?;
        let mut object = base.clone();
        if let (Some(target), Some(source)) =
            (object.as_object_mut(), content_value.as_object())
        {
            for (key, value) in source {
                target.insert(key.clone(), value.clone());
            }
        }
        overrides.push(object);
    }
    write_json_atomic(path, &overrides)
}

fn write_json_atomic<T: Serialize>(path: &Path, value: &T) -> Result<(), String> {
    let body = serde_json::to_vec_pretty(value).map_err(|error| error.to_string())?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }
    let temp_path = path.with_extension("json.tmp");
    let mut file = OpenOptions::new()
        .create(true)
        .truncate(true)
        .write(true)
        .mode(0o644)
        .open(&temp_path)
        .map_err(|error| error.to_string())?;
    use std::io::Write;
    file.write_all(&body).map_err(|error| error.to_string())?;
    file.write_all(b"\n").map_err(|error| error.to_string())?;
    file.sync_all().map_err(|error| error.to_string())?;
    drop(file);
    fs::rename(&temp_path, path).map_err(|error| error.to_string())?;
    Ok(())
}

fn save_article(
    state: &State,
    user: &UserInfo,
    payload: ArticlePayload,
    existing: Option<&ArticleRecord>,
) -> Result<ArticleContent, (u16, String)> {
    let content = normalize_content(
        payload.content,
        false,
        &state.allowed_classes,
        &user.username,
    )?;
    validate_attachment_files(&content, &state.config.uploads_dir)?;
    let exclude_id = existing.map(|record| record.id);
    let requested = requested_number_to_store(
        payload.requested_number,
        &state.conn,
        &state.base_numbers,
        exclude_id,
    )?;
    let data = serde_json::to_string(&content).map_err(internal)?;
    let title = if content.title.is_empty() {
        "Без названия".to_string()
    } else {
        content.title.clone()
    };
    let now = now_iso();
    match existing {
        Some(record) => {
            state
                .conn
                .execute(
                    "UPDATE articles
                     SET title = ?1, data = ?2, requested_number = ?3, updated_at = ?4
                     WHERE id = ?5",
                    params![title, data, requested, now, record.id],
                )
                .map_err(internal)?;
        }
        None => {
            state
                .conn
                .execute(
                    "INSERT INTO articles
                        (author_id, status, title, data, requested_number, created_at, updated_at)
                     VALUES (?1, 'draft', ?2, ?3, ?4, ?5, ?6)",
                    params![user.id, title, data, requested, now, now],
                )
                .map_err(internal)?;
        }
    }
    Ok(content)
}

fn handle_my_articles(state: &State, headers: &Headers) -> ApiResult {
    let user = require_user(&state.conn, headers)?;
    let records = list_owned_articles(&state.conn, user.id).map_err(internal)?;
    let articles: Vec<Value> = records.iter().map(article_list_json).collect();
    Ok(json_response(200, &json!({ "articles": articles }), Vec::new()))
}

fn handle_create_article(state: &State, headers: &Headers, body: &[u8]) -> ApiResult {
    let user = require_user(&state.conn, headers)?;
    let payload: ArticlePayload = parse_json(body)?;
    save_article(state, &user, payload, None)?;
    let id = state.conn.last_insert_rowid();
    let record = get_article(&state.conn, id)
        .map_err(internal)?
        .ok_or((500, "Досье не сохранилось.".to_string()))?;
    let article = article_detail_json(&state.conn, &record)?;
    Ok(json_response(201, &json!({ "article": article }), Vec::new()))
}

fn handle_update_article(
    state: &State,
    headers: &Headers,
    body: &[u8],
    id: i64,
) -> ApiResult {
    let user = require_user(&state.conn, headers)?;
    let record = get_article(&state.conn, id).map_err(internal)?;
    let Some(record) = record else {
        return fail(404, "Досье не найдено.");
    };
    if record.author_id != user.id {
        return fail(404, "Досье не найдено.");
    }
    if record.status != "draft" && record.status != "rejected" {
        return fail(409, "Досье уже отправлено или опубликовано и недоступно для правки.");
    }
    let payload: ArticlePayload = parse_json(body)?;
    save_article(state, &user, payload, Some(&record))?;
    let updated = get_article(&state.conn, id)
        .map_err(internal)?
        .ok_or((500, "Досье не найдено после сохранения.".to_string()))?;
    let article = article_detail_json(&state.conn, &updated)?;
    Ok(json_response(200, &json!({ "article": article }), Vec::new()))
}

fn handle_get_article(state: &State, headers: &Headers, id: i64) -> ApiResult {
    let user = require_user(&state.conn, headers)?;
    let record = get_article(&state.conn, id).map_err(internal)?;
    let Some(record) = record else {
        return fail(404, "Досье не найдено.");
    };
    if record.author_id != user.id && user.role != "admin" {
        return fail(404, "Досье не найдено.");
    }
    let article = article_detail_json(&state.conn, &record)?;
    Ok(json_response(200, &json!({ "article": article }), Vec::new()))
}

fn handle_submit_article(state: &State, headers: &Headers, id: i64) -> ApiResult {
    let user = require_user(&state.conn, headers)?;
    let record = get_article(&state.conn, id).map_err(internal)?;
    let Some(record) = record else {
        return fail(404, "Досье не найдено.");
    };
    if record.author_id != user.id {
        return fail(404, "Досье не найдено.");
    }
    if record.status != "draft" && record.status != "rejected" {
        return fail(409, "Досье уже отправлено или опубликовано.");
    }
    let content = parse_article(&record.data)?;
    let normalized = normalize_content(
        content,
        true,
        &state.allowed_classes,
        &user.username,
    )?;
    validate_attachment_files(&normalized, &state.config.uploads_dir)?;
    let requested = if let Some(number) = record.requested_number {
        requested_number_to_store(Some(number as u32), &state.conn, &state.base_numbers, Some(id))?
    } else {
        None
    };
    let title = if normalized.title.is_empty() {
        "Без названия".to_string()
    } else {
        normalized.title.clone()
    };
    let data = serde_json::to_string(&normalized).map_err(internal)?;
    let now = now_iso();
    state
        .conn
        .execute(
            "UPDATE articles
             SET title = ?1, data = ?2, requested_number = ?3, status = 'submitted',
                 submitted_at = ?4, updated_at = ?4, moderation_note = NULL, rejected_at = NULL
             WHERE id = ?5",
            params![title, data, requested, now, id],
        )
        .map_err(internal)?;
    let updated = get_article(&state.conn, id)
        .map_err(internal)?
        .ok_or((500, "Досье не найдено после отправки.".to_string()))?;
    let article = article_detail_json(&state.conn, &updated)?;
    Ok(json_response(200, &json!({ "article": article }), Vec::new()))
}

fn handle_admin_submissions(state: &State, headers: &Headers) -> ApiResult {
    require_admin(&state.conn, headers)?;
    let records = list_submitted_articles(&state.conn).map_err(internal)?;
    let mut submissions = Vec::new();
    for record in records {
        let article = article_detail_json(&state.conn, &record)?;
        submissions.push(article);
    }
    let next_number = next_free_number(&state.conn, &state.base_numbers).map_err(internal)?;
    Ok(json_response(
        200,
        &json!({ "submissions": submissions, "nextNumber": next_number }),
        Vec::new(),
    ))
}

fn handle_approve_article(
    state: &State,
    headers: &Headers,
    body: &[u8],
    id: i64,
) -> ApiResult {
    require_admin(&state.conn, headers)?;
    let record = get_article(&state.conn, id).map_err(internal)?;
    let Some(record) = record else {
        return fail(404, "Досье не найдено.");
    };
    if record.status != "submitted" {
        return fail(409, "Досье не находится на модерации.");
    }
    let payload: ApprovePayload = if body.is_empty() {
        ApprovePayload { number: None }
    } else {
        parse_json(body)?
    };
    let number = if let Some(number) = payload.number {
        if !(11..=9999).contains(&number) || state.base_numbers.contains(&number) {
            return fail(400, "Номер должен быть от OEN-011 и не совпадать с базовыми записями.");
        }
        if !number_is_free(&state.conn, &state.base_numbers, number as i64, Some(id)).map_err(internal)? {
            return fail(409, "Этот номер уже занят.");
        }
        number as i64
    } else if let Some(number) = record.requested_number {
        if !number_is_free(&state.conn, &state.base_numbers, number, Some(id)).map_err(internal)? {
            return fail(409, "Желаемый номер уже занят. Укажите другой.");
        }
        number
    } else {
        next_free_number(&state.conn, &state.base_numbers).map_err(internal)?
    };
    let now = now_iso();
    state
        .conn
        .execute(
            "UPDATE articles
             SET status = 'published', number = ?1, published_at = ?2, updated_at = ?2,
                 moderation_note = NULL, rejected_at = NULL
             WHERE id = ?3",
            params![number, now, id],
        )
        .map_err(internal)?;
    let author_name = username_by_id(&state.conn, record.author_id).map_err(internal)?;
    state
        .conn
        .execute(
            "INSERT INTO revisions
                (target_id, author_id, author_name, content, source, created_at)
             VALUES (?1, ?2, ?3, ?4, 'create', ?5)",
            params![
                format_public_id(number),
                record.author_id,
                author_name,
                record.data,
                now
            ],
        )
        .map_err(internal)?;
    regenerate_public_articles(&state.conn, &state.config.public_articles_path)
        .map_err(|error| (500, error))?;
    Ok(json_response(
        200,
        &json!({ "ok": true, "number": number, "index": format_index(number) }),
        Vec::new(),
    ))
}

fn handle_reject_article(
    state: &State,
    headers: &Headers,
    body: &[u8],
    id: i64,
) -> ApiResult {
    require_admin(&state.conn, headers)?;
    let record = get_article(&state.conn, id).map_err(internal)?;
    let Some(record) = record else {
        return fail(404, "Досье не найдено.");
    };
    if record.status != "submitted" {
        return fail(409, "Досье не находится на модерации.");
    }
    let payload: RejectPayload = parse_json(body)?;
    let reason = payload.reason.trim();
    if reason.chars().count() < 3 {
        return fail(400, "Укажите причину отклонения.");
    }
    if reason.chars().count() > 1000 {
        return fail(400, "Причина отклонения слишком длинная.");
    }
    let now = now_iso();
    state
        .conn
        .execute(
            "UPDATE articles
             SET status = 'rejected', moderation_note = ?1, rejected_at = ?2, updated_at = ?3
             WHERE id = ?4",
            params![reason, now, now, id],
        )
        .map_err(internal)?;
    Ok(json_response(200, &json!({ "ok": true }), Vec::new()))
}

fn handle_admin_rebuild(state: &State, headers: &Headers) -> ApiResult {
    require_admin(&state.conn, headers)?;
    regenerate_public_articles(&state.conn, &state.config.public_articles_path)
        .map_err(|error| (500, error))?;
    regenerate_base_overrides(
        &state.conn,
        &state.base_articles,
        &state.config.base_overrides_path,
    )
    .map_err(|error| (500, error))?;
    Ok(json_response(200, &json!({ "ok": true }), Vec::new()))
}

/* -------------------------------------------------------------------------- */
/* Фотографии, вики-правки и ревизии                                          */
/* -------------------------------------------------------------------------- */

fn handle_upload(state: &State, headers: &Headers, body: &[u8]) -> ApiResult {
    require_user(&state.conn, headers)?;
    if body.is_empty() {
        return fail(400, "Пустой файл фотографии.");
    }
    if body.len() > MAX_IMAGE_BYTES {
        return fail(413, "Фотография больше 8 МБ.");
    }
    let content_type = header_value(headers, "content-type")
        .unwrap_or("")
        .split(';')
        .next()
        .unwrap_or("")
        .trim()
        .to_ascii_lowercase();
    let (extension, mime) = match content_type.as_str() {
        "image/jpeg" => ("jpg", "image/jpeg"),
        "image/png" => ("png", "image/png"),
        "image/webp" => ("webp", "image/webp"),
        _ => return fail(415, "Можно загрузить только JPG, PNG или WebP."),
    };
    let valid_signature = match extension {
        "jpg" => body.len() >= 3 && body[0] == 0xFF && body[1] == 0xD8 && body[2] == 0xFF,
        "png" => {
            body.len() >= 8
                && body[..8] == [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]
        }
        "webp" => {
            body.len() >= 12 && &body[0..4] == b"RIFF" && &body[8..12] == b"WEBP"
        }
        _ => false,
    };
    if !valid_signature {
        return fail(400, "Файл не похож на изображение.");
    }
    fs::create_dir_all(&state.config.uploads_dir).map_err(internal)?;
    let mut random = [0u8; 16];
    rand::thread_rng().fill_bytes(&mut random);
    let filename = format!("{}.{}", hex::encode(random), extension);
    let path = state.config.uploads_dir.join(&filename);
    use std::io::Write;
    let mut file = OpenOptions::new()
        .create(true)
        .truncate(true)
        .write(true)
        .mode(0o644)
        .open(&path)
        .map_err(internal)?;
    file.write_all(body).map_err(internal)?;
    file.sync_all().map_err(internal)?;
    Ok(json_response(
        201,
        &json!({
            "upload": {
                "url": format!("/uploads/{filename}"),
                "mime": mime,
                "size": body.len()
            }
        }),
        Vec::new(),
    ))
}

fn handle_create_edit(state: &State, headers: &Headers, body: &[u8]) -> ApiResult {
    let user = require_user(&state.conn, headers)?;
    let payload: EditPayload = parse_json(body)?;
    let target_id = match normalize_target_id(&payload.target_id) {
        Some(value) => value,
        None => return fail(400, "Некорректный идентификатор досье."),
    };
    let current = match current_published_content(state, &target_id)? {
        Some(value) => value,
        None => return fail(404, "Опубликованное досье не найдено."),
    };
    let content = normalize_content(
        payload.content,
        true,
        &state.allowed_classes,
        &user.username,
    )?;
    validate_attachment_files(&content, &state.config.uploads_dir)?;
    let current_value = serde_json::to_value(&current).map_err(internal)?;
    let proposed_value = serde_json::to_value(&content).map_err(internal)?;
    if current_value == proposed_value {
        return fail(400, "Вы не изменили досье.");
    }
    let pending: i64 = state
        .conn
        .query_row(
            "SELECT COUNT(*) FROM edit_proposals
             WHERE target_id = ?1 AND author_id = ?2 AND status = 'pending'",
            params![target_id, user.id],
            |row| row.get(0),
        )
        .map_err(internal)?;
    if pending > 0 {
        return fail(409, "У вас уже есть предложенная правка этого досье на модерации.");
    }
    let data = serde_json::to_string(&content).map_err(internal)?;
    let now = now_iso();
    state
        .conn
        .execute(
            "INSERT INTO edit_proposals (target_id, author_id, content, created_at)
             VALUES (?1, ?2, ?3, ?4)",
            params![target_id, user.id, data, now],
        )
        .map_err(internal)?;
    let id = state.conn.last_insert_rowid();
    Ok(json_response(
        201,
        &json!({
            "edit": {
                "id": id,
                "targetId": target_id,
                "status": "pending",
                "createdAt": now
            }
        }),
        Vec::new(),
    ))
}

fn handle_my_edits(state: &State, headers: &Headers) -> ApiResult {
    let user = require_user(&state.conn, headers)?;
    let edits = list_user_edits(&state.conn, user.id).map_err(internal)?;
    let mut items = Vec::new();
    for edit in edits {
        let proposed = parse_article(&edit.content)?;
        items.push(json!({
            "id": edit.id,
            "targetId": edit.target_id,
            "title": proposed.title,
            "status": edit.status,
            "createdAt": edit.created_at,
            "decidedAt": edit.decided_at,
            "moderationNote": edit.moderation_note
        }));
    }
    Ok(json_response(200, &json!({ "edits": items }), Vec::new()))
}

fn handle_admin_edits(state: &State, headers: &Headers) -> ApiResult {
    require_admin(&state.conn, headers)?;
    let edits = list_pending_edits(&state.conn).map_err(internal)?;
    let mut items = Vec::new();
    for edit in edits {
        let proposed = parse_article(&edit.content)?;
        let current = current_published_content(state, &edit.target_id)?;
        let Some(current) = current else {
            continue;
        };
        let author = username_by_id(&state.conn, edit.author_id).map_err(internal)?;
        items.push(json!({
            "id": edit.id,
            "targetId": edit.target_id,
            "targetTitle": current.title,
            "author": author,
            "createdAt": edit.created_at,
            "content": proposed,
            "currentContent": current
        }));
    }
    Ok(json_response(200, &json!({ "edits": items }), Vec::new()))
}

fn handle_approve_edit(state: &State, headers: &Headers, id: i64) -> ApiResult {
    require_admin(&state.conn, headers)?;
    let edit = get_edit(&state.conn, id).map_err(internal)?;
    let Some(edit) = edit else {
        return fail(404, "Правка не найдена.");
    };
    if edit.status != "pending" {
        return fail(409, "Правка уже обработана.");
    }
    let content = parse_article(&edit.content)?;
    let now = now_iso();
    if state.base_articles.contains_key(&edit.target_id) {
        state
            .conn
            .execute(
                "INSERT INTO base_overrides (target_id, content, updated_at)
                 VALUES (?1, ?2, ?3)
                 ON CONFLICT(target_id) DO UPDATE SET
                    content = excluded.content, updated_at = excluded.updated_at",
                params![edit.target_id, edit.content, now],
            )
            .map_err(internal)?;
    } else {
        let Some(number) = target_number_from_id(&edit.target_id) else {
            return fail(404, "Досье не найдено.");
        };
        let Some(record) = get_published_article_by_number(&state.conn, number).map_err(internal)?
        else {
            return fail(404, "Опубликованное досье не найдено.");
        };
        let title = if content.title.is_empty() {
            "Без названия".to_string()
        } else {
            content.title.clone()
        };
        let data = serde_json::to_string(&content).map_err(internal)?;
        state
            .conn
            .execute(
                "UPDATE articles SET title = ?1, data = ?2, updated_at = ?3 WHERE id = ?4",
                params![title, data, now, record.id],
            )
            .map_err(internal)?;
    }
    let author_name = username_by_id(&state.conn, edit.author_id).map_err(internal)?;
    insert_revision(
        &state.conn,
        &edit.target_id,
        Some(edit.author_id),
        &author_name,
        &edit.content,
        "edit",
        Some(edit.id),
        &now,
    )
    .map_err(internal)?;
    state
        .conn
        .execute(
            "UPDATE edit_proposals SET status = 'approved', decided_at = ?1 WHERE id = ?2",
            params![now, edit.id],
        )
        .map_err(internal)?;
    regenerate_public_articles(&state.conn, &state.config.public_articles_path)
        .map_err(|error| (500, error))?;
    regenerate_base_overrides(
        &state.conn,
        &state.base_articles,
        &state.config.base_overrides_path,
    )
    .map_err(|error| (500, error))?;
    Ok(json_response(
        200,
        &json!({
            "ok": true,
            "targetId": edit.target_id,
            "index": edit.target_id.to_uppercase()
        }),
        Vec::new(),
    ))
}

fn handle_reject_edit(
    state: &State,
    headers: &Headers,
    body: &[u8],
    id: i64,
) -> ApiResult {
    require_admin(&state.conn, headers)?;
    let edit = get_edit(&state.conn, id).map_err(internal)?;
    let Some(edit) = edit else {
        return fail(404, "Правка не найдена.");
    };
    if edit.status != "pending" {
        return fail(409, "Правка уже обработана.");
    }
    let payload: RejectPayload = parse_json(body)?;
    let reason = payload.reason.trim();
    if reason.chars().count() < 3 {
        return fail(400, "Укажите причину отклонения.");
    }
    if reason.chars().count() > 1000 {
        return fail(400, "Причина отклонения слишком длинная.");
    }
    let now = now_iso();
    state
        .conn
        .execute(
            "UPDATE edit_proposals
             SET status = 'rejected', moderation_note = ?1, decided_at = ?2
             WHERE id = ?3",
            params![reason, now, edit.id],
        )
        .map_err(internal)?;
    Ok(json_response(200, &json!({ "ok": true }), Vec::new()))
}

fn handle_public_revisions(state: &State, target_raw: &str, _headers: &Headers) -> ApiResult {
    let target_id = match normalize_target_id(target_raw) {
        Some(value) => value,
        None => return fail(400, "Некорректный идентификатор досье."),
    };
    let current = current_published_content(state, &target_id)?;
    let mut statement = state
        .conn
        .prepare(
            "SELECT id, author_name, content, source, created_at
             FROM revisions WHERE target_id = ?1 ORDER BY id ASC",
        )
        .map_err(internal)?;
    let rows = statement
        .query_map(params![target_id], |row| {
            Ok((
                row.get::<_, i64>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, String>(3)?,
                row.get::<_, String>(4)?,
            ))
        })
        .map_err(internal)?;
    let mut revisions = Vec::new();
    for row in rows {
        let (id, author, raw, source, created_at) = row.map_err(internal)?;
        let content = parse_article(&raw)?;
        revisions.push(json!({
            "id": id,
            "author": author,
            "createdAt": created_at,
            "source": source,
            "content": content
        }));
    }
    if current.is_none() && revisions.is_empty() {
        return fail(404, "Досье не найдено.");
    }
    Ok(json_response(
        200,
        &json!({ "targetId": target_id, "revisions": revisions }),
        Vec::new(),
    ))
}
