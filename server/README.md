# OEN Foundation — Rust-бэкенд

Лёгкий HTTP API для аккаунтов, редактора досье, загрузки фотографий,
вики-правок и модерации. Один бинарник, без Python/Node-рантайма; статический
сайт по-прежнему раздаёт Nginx.

## Стек

- Rust + `tiny_http` (без async-рантайма);
- SQLite через `rusqlite` (bundled);
- Argon2 для паролей, случайные HttpOnly-сессии, CSRF-заголовок для мутаций;
- JSON-файлы `user-articles.json` и `base-overrides.json` для публикации;
- загрузка JPG/PNG/WebP до 8 МБ без внешнего хранилища.

## Локальный запуск

Для локальной разработки можно включить раздачу статики тем же процессом:

```bash
CARGO_HOME=/path/to/cargo-home \
OEN_HOST=127.0.0.1 OEN_PORT=4174 OEN_SERVE_STATIC=1 \
OEN_STATIC_ROOT=/path/to/foundation \
OEN_DB_PATH=/path/to/foundation/.test/archive.sqlite3 \
OEN_PUBLIC_ARTICLES_PATH=/path/to/foundation/data/user-articles.json \
OEN_BASE_OVERRIDES_PATH=/path/to/foundation/data/base-overrides.json \
OEN_UPLOADS_DIR=/path/to/foundation/data/uploads \
OEN_ADMIN_SETUP_TOKEN=dev-token \
cargo run --manifest-path server/Cargo.toml
```

Откройте `/account.html`, введите `dev-token` и создайте первого администратора.

## Переменные окружения

См. `oen-backend.env.example`. Основные:

- `OEN_PORT` — локальный порт API (по умолчанию `8765`);
- `OEN_DB_PATH` — путь к SQLite-базе;
- `OEN_PUBLIC_ARTICLES_PATH` — JSON с опубликованными авторскими досье;
- `OEN_BASE_OVERRIDES_PATH` — JSON с одобренными правками базовых досье;
- `OEN_UPLOADS_DIR` — каталог загруженных фотографий;
- `OEN_BASE_ENTITIES_JSON`, `OEN_SITE_JSON` — исходные данные сайта;
- `OEN_ADMIN_SETUP_TOKEN` — одноразовый код для создания первого администратора;
- `OEN_SERVE_STATIC=1` — только для локальной разработки.

## Маршруты API

- `GET /api/health`, `GET /api/setup/status`;
- `POST /api/setup/admin`, `/api/auth/register`, `/api/auth/login`, `/api/auth/logout`,
  `/api/auth/change-password`, `GET /api/auth/me`;
- `GET /api/articles/mine`, `POST /api/articles`, `GET|PUT /api/articles/:id`,
  `POST /api/articles/:id/submit`;
- `POST /api/uploads` — загрузка фотографии (сырой JPG/PNG/WebP);
- `POST /api/edits`, `GET /api/edits/mine` — предложить правку и посмотреть свои;
- `GET /api/admin/edits`, `POST /api/admin/edits/:id/approve|reject` — очередь правок;
- `GET /api/public/revisions/:target` — история версий досье;
- `GET /api/admin/submissions`, `POST /api/admin/articles/:id/approve`,
  `POST /api/admin/articles/:id/reject`, `POST /api/admin/rebuild`.

Все мутирующие запросы требуют заголовок `X-OEN-Request: 1`.

## Продакшен

1. Собрать `cargo build --release`.
2. Положить бинарник в `/opt/oen-backend/oen-backend`.
3. Создать `/etc/oen-backend.env` c `OEN_ADMIN_SETUP_TOKEN` и путями.
4. Создать `/var/lib/oen` с владельцем `www-data`.
5. Установить `oen-backend.service`, выполнить `systemctl daemon-reload` и
   `systemctl enable --now oen-backend`.
6. В Nginx проксировать `/api/` на `127.0.0.1:8765` и отдавать
   `/data/user-articles.json` из `/var/lib/oen/user-articles.json`,
   `/data/base-overrides.json` из `/var/lib/oen/base-overrides.json`,
   `/uploads/` из `/var/lib/oen/uploads/` (alias). Для загрузки фото поднять
   `client_max_body_size` до 12m.

После первого запуска откройте `/account.html` и создайте администратора кодом
из `OEN_ADMIN_SETUP_TOKEN`.
