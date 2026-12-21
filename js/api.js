/**
 * Тонкая обёртка над JSON API OEN Foundation.
 * Сессия живёт в HttpOnly cookie, мутирующие запросы помечаются
 * служебным заголовком для защиты от CSRF.
 */

const API_BASE = "/api";

export class ApiError extends Error {
  constructor(message, status = 0, data = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.data = data;
  }
}

export async function api(path, options = {}) {
  const method = (options.method || "GET").toUpperCase();
  const headers = { Accept: "application/json", ...(options.headers || {}) };
  let body;
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.body);
  }
  if (method !== "GET" && method !== "HEAD") {
    headers["X-OEN-Request"] = "1";
  }

  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body,
      credentials: "same-origin",
      cache: "no-store",
    });
  } catch {
    throw new ApiError("Сервер недоступен. Попробуйте позже.", 0);
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  if (!response.ok) {
    throw new ApiError(
      data?.error || `Ошибка запроса (${response.status}).`,
      response.status,
      data
    );
  }
  return data;
}

export async function uploadImage(file) {
  const headers = {
    Accept: "application/json",
    "Content-Type": file.type || "application/octet-stream",
    "X-OEN-Request": "1",
  };
  let response;
  try {
    response = await fetch(`${API_BASE}/uploads`, {
      method: "POST",
      headers,
      body: file,
      credentials: "same-origin",
      cache: "no-store",
    });
  } catch {
    throw new ApiError("Сервер недоступен. Попробуйте позже.", 0);
  }
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  if (!response.ok) {
    throw new ApiError(
      data?.error || `Не удалось загрузить файл (${response.status}).`,
      response.status,
      data
    );
  }
  return data.upload;
}

export function formatDate(value, withTime = false) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  const options = withTime
    ? { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }
    : { day: "2-digit", month: "2-digit", year: "numeric" };
  try {
    return new Intl.DateTimeFormat("ru-RU", options).format(date);
  } catch {
    return date.toLocaleString();
  }
}

export function safeNextPath(value) {
  if (!value) return null;
  if (!/^(write|edit|moderation)\.html(?:\?.*)?$/.test(value)) return null;
  return value;
}
