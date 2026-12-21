/**
 * OEN Foundation — общее ядро.
 * Здесь только данные, доступы и небольшие утилиты; никакой вёрстки.
 */

const CLEARANCE_KEY = "oen-clearance";
const THEME_KEY = "oen-theme";

const state = {
  site: null,
  entities: null,
  docs: null,
  sitePromise: null,
  entitiesPromise: null,
  docsPromise: null,
};

async function fetchJson(path) {
  const response = await fetch(path, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`Не удалось загрузить ${path}: HTTP ${response.status}`);
  }
  return response.json();
}

export async function loadSite() {
  if (state.site) return state.site;
  if (!state.sitePromise) {
    state.sitePromise = fetchJson("data/site.json").then((data) => {
      state.site = data;
      return data;
    });
  }
  return state.sitePromise;
}

export async function loadEntities() {
  if (state.entities) return state.entities;
  if (!state.entitiesPromise) {
    state.entitiesPromise = Promise.all([
      fetchJson("data/entities.json"),
      fetchJson("data/base-overrides.json").catch(() => []),
      fetchJson("data/user-articles.json").catch(() => []),
    ]).then(([base, overrides, extra]) => {
      const map = new Map();
      for (const list of [base, overrides, extra]) {
        if (!Array.isArray(list)) continue;
        for (const entity of list) {
          if (entity?.id) map.set(entity.id, entity);
        }
      }
      state.entities = [...map.values()].sort((a, b) => entityOrder(a) - entityOrder(b));
      return state.entities;
    });
  }
  return state.entitiesPromise;
}

export async function loadDocs() {
  if (state.docs) return state.docs;
  if (!state.docsPromise) {
    state.docsPromise = fetchJson("data/secret-documents.json").then((data) => {
      state.docs = Array.isArray(data) ? data : [];
      return state.docs;
    });
  }
  return state.docsPromise;
}

export async function loadCore() {
  const [site, entities] = await Promise.all([loadSite(), loadEntities()]);
  return { site, entities };
}

export function getSite() {
  if (!state.site) throw new Error("Данные сайта ещё не загружены");
  return state.site;
}

export function getEntities() {
  if (!state.entities) throw new Error("Реестр дел ещё не загружен");
  return state.entities;
}

export function getListedEntities() {
  return getEntities().filter((entity) => entity.listed !== false);
}

export function getRandomListedEntity(excludeId = "") {
  const listed = getListedEntities();
  const pool =
    excludeId && listed.length > 1
      ? listed.filter((entity) => entity.id !== excludeId)
      : listed;
  if (!pool.length) return null;
  return pool[Math.floor(Math.random() * pool.length)];
}

/* -------------------------------------------------------------------------- */
/* Допуск и тема                                                              */
/* -------------------------------------------------------------------------- */

function readStorage(key) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key, value) {
  try {
    window.localStorage.setItem(key, String(value));
  } catch {
    /* Приватный режим или запрет хранилища: просто не сохраняем. */
  }
}

export function getClearance() {
  const raw = Number(readStorage(CLEARANCE_KEY));
  return Number.isInteger(raw) && raw >= 1 && raw <= 4 ? raw : 1;
}

export function setClearance(level) {
  const normalized = Number(level);
  if (!Number.isInteger(normalized) || normalized < 1 || normalized > 4) return;
  writeStorage(CLEARANCE_KEY, normalized);
}

export function getTheme() {
  const saved = readStorage(THEME_KEY);
  if (saved === "light" || saved === "dark") return saved;
  return "dark";
}

export function setTheme(theme) {
  writeStorage(THEME_KEY, theme === "light" ? "light" : "dark");
}

const CYRILLIC_TO_LATIN = {
  А: "A",
  Б: "B",
  В: "V",
  Г: "G",
  Д: "D",
  Е: "E",
  Ё: "E",
  Ж: "ZH",
  З: "Z",
  И: "I",
  Й: "I",
  К: "K",
  Л: "L",
  М: "M",
  Н: "N",
  О: "O",
  П: "P",
  Р: "R",
  С: "S",
  Т: "T",
  У: "U",
  Ф: "F",
  Х: "KH",
  Ц: "TS",
  Ч: "CH",
  Ш: "SH",
  Щ: "SHCH",
  Ъ: "",
  Ы: "Y",
  Ь: "",
  Э: "E",
  Ю: "YU",
  Я: "YA",
};

/**
 * Приводит код к единому виду: верхний регистр, транслитерация кириллицы,
 * без пробелов и разделителей.
 * Так «OEN-2», «oen 2» и «оэн-2» дают один и тот же код.
 */
export function normalizeCode(value) {
  return String(value ?? "")
    .trim()
    .toUpperCase()
    .split("")
    .map((char) => CYRILLIC_TO_LATIN[char] ?? char)
    .join("")
    .replace(/[\s\-_—–./\\]+/g, "");
}

export function findAccessByCode(value) {
  const normalized = normalizeCode(value);
  if (!normalized) return null;
  return (
    getSite().accessLevels.find(
      (item) => item.code && normalizeCode(item.code) === normalized
    ) || null
  );
}

export function getAccessLevel(level) {
  const numeric = Number(level);
  return (
    getSite().accessLevels.find((item) => Number(item.level) === numeric) || {
      level: numeric,
      label: "",
      description: "",
    }
  );
}

export function accessSummary(level) {
  const item = getAccessLevel(level);
  return `Допуск ${item.level}${item.label ? ` — ${item.label}` : ""}`;
}

/* -------------------------------------------------------------------------- */
/* Классы и порядок дел                                                       */
/* -------------------------------------------------------------------------- */

export function sortClasses(classes = getSite().classes) {
  return [...classes].sort((a, b) => Number(a.order) - Number(b.order));
}

export function getClass(key) {
  return (
    getSite().classes.find((item) => item.key === key) || {
      key,
      name: "Без класса",
      nameEn: "Unclassified",
      order: 99,
      color: "#b63328",
      description: "Класс не указан.",
    }
  );
}

export function entityOrder(entity) {
  const match = String(entity.index || "").match(/(\d+)\s*$/);
  return match ? Number(match[1]) : 0;
}

export function sortEntitiesByIndex(entities = getEntities()) {
  return [...entities].sort((a, b) => entityOrder(a) - entityOrder(b));
}

export function classCounts(entities = getEntities()) {
  const counts = {};
  for (const entity of entities) {
    counts[entity.classKey] = (counts[entity.classKey] || 0) + 1;
  }
  return counts;
}

export function relatedEntities(entity) {
  const ids = new Set(entity.related || []);
  return getEntities().filter((item) => ids.has(item.id));
}

export function similarEntities(entity, limit = 3) {
  const tags = new Set((entity.tags || []).map((tag) => normalizeSearch(tag)));
  return getListedEntities()
    .filter((item) => item.id !== entity.id)
    .map((item) => {
      const sharedTags = (item.tags || []).filter((tag) => tags.has(normalizeSearch(tag))).length;
      const sameClass = item.classKey === entity.classKey ? 1 : 0;
      return { item, score: sharedTags * 2 + sameClass };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || entityOrder(a.item) - entityOrder(b.item))
    .slice(0, limit)
    .map((entry) => entry.item);
}

/* -------------------------------------------------------------------------- */
/* Утилиты                                                                    */
/* -------------------------------------------------------------------------- */

export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => {
    switch (char) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      case "'":
        return "&#39;";
      default:
        return char;
    }
  });
}

export const escapeAttr = escapeHtml;

export function pluralize(count, forms) {
  const abs = Math.abs(Number(count)) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return forms[2];
  if (last > 1 && last < 5) return forms[1];
  if (last === 1) return forms[0];
  return forms[2];
}

export function countLabel(count, forms = ["дело", "дела", "дел"]) {
  return `${count} ${pluralize(count, forms)}`;
}

export function formatCount(value) {
  const number = Number(value) || 0;
  return number < 10 ? `0${number}` : String(number);
}

export function formatToday() {
  try {
    return new Intl.DateTimeFormat("ru-RU", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }).format(new Date());
  } catch {
    return "";
  }
}

export function normalizeSearch(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/ё/g, "е")
    .trim();
}

export function searchListedEntities(query, limit = 8) {
  const normalized = normalizeSearch(query);
  const tokens = normalized.split(/\s+/).filter(Boolean);
  if (!tokens.length) return [];

  return sortEntitiesByIndex(getListedEntities())
    .filter((entity) => {
      const cls = getClass(entity.classKey);
      const haystack = normalizeSearch(
        [
          entity.index,
          entity.title,
          entity.summary,
          entity.location,
          entity.status,
          entity.coverStory,
          ...(entity.tags || []),
          ...(entity.description || []),
          cls.name,
          cls.nameEn,
        ]
          .filter(Boolean)
          .join(" ")
      );
      return tokens.every((token) => haystack.includes(token));
    })
    .slice(0, limit);
}
