/**
 * OEN Foundation — цензура по уровню допуска.
 *
 * Чем больше разница между требуемым допуском документа и текущим,
 * тем большая доля слов заменяется блоками █. Служебные слова,
 * ключевые термины и короткие слова сохраняются, чтобы текст
 * оставался читаемым и смысл угадывался.
 */

import { escapeHtml } from "./core.js";

const WORD_RE = /[A-Za-zА-Яа-яЁё]+/g;

// Доли слов, которые цензурируются, в зависимости от разрыва уровней (1–3).
const REDACTION_RATES = [0, 0.24, 0.36, 0.46];

const PRESERVE = new Set(
  [
    // Бренд и ключевые сущности Фонда
    "oen",
    "оэн",
    "foundation",
    "фонд",
    "фонда",
    "фонду",
    "фондом",
    "фонде",
    "фонды",
    "фондов",
    "фондам",
    "фондами",
    "фондах",
    "объект",
    "объекта",
    "объекту",
    "объектом",
    "объекте",
    "объекты",
    "объектов",
    "объектам",
    "объектами",
    "объектах",
    "контур",
    "контура",
    "контуру",
    "контуром",
    "контуре",
    "контуры",
    "контуров",
    "контурам",
    "контурами",
    "контурах",
    "досье",
    "допуск",
    "допуска",
    "допуску",
    "допуском",
    "допуске",
    "допуски",
    "допусков",
    "уровень",
    "уровня",
    "уровню",
    "уровнем",
    "уровне",
    "уровни",
    "уровней",
    "архив",
    "архива",
    "архиву",
    "архивом",
    "архиве",
    "архивы",
    "архивов",
    "протокол",
    "протокола",
    "протоколу",
    "протоколом",
    "протоколе",
    "протоколы",
    "протоколов",
    "инцидент",
    "инцидента",
    "инциденту",
    "инцидентом",
    "инциденте",
    "инциденты",
    "инцидентов",
    "сектор",
    "сектора",
    "сектору",
    "сектором",
    "секторе",
    "секторы",
    "секторов",

    // Служебные слова и местоимения: без них текст рассыпается.
    "который",
    "которая",
    "которое",
    "которые",
    "которого",
    "которой",
    "которых",
    "котором",
    "которую",
    "только",
    "чтобы",
    "потому",
    "поэтому",
    "если",
    "когда",
    "после",
    "перед",
    "через",
    "между",
    "около",
    "вокруг",
    "вместо",
    "кроме",
    "также",
    "такой",
    "такая",
    "такое",
    "такие",
    "такого",
    "таком",
    "этого",
    "этой",
    "этом",
    "этих",
    "этот",
    "эти",
    "своих",
    "своей",
    "своего",
    "свои",
    "свою",
    "своим",
    "будет",
    "будут",
    "были",
    "было",
    "быть",
    "может",
    "могут",
    "можно",
    "нужно",
    "нельзя",
    "очень",
    "более",
    "менее",
    "всегда",
    "иногда",
    "теперь",
    "тогда",
    "даже",
    "почти",
    "снова",
    "среди",
    "вдоль",
    "возле",
    "сверх",
    "внутри",
    "снаружи",
    "напротив",
    "впервые",
    "другой",
    "другая",
    "другое",
    "другие",
    "каждый",
    "каждая",
    "каждое",
    "каждые",
    "самый",
    "самая",
    "самое",
    "самые",
    "какой",
    "какая",
    "какое",
    "какие",
    "зачем",
    "почему",
    "сколько",
    "столько",
    "никто",
    "ничто",
    "нечего",
    "некому",
  ].map((word) => word.replace(/ё/g, "е"))
);

function hashString(value) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function mulberry32(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function isEligible(word) {
  const lower = word.toLowerCase().replace(/ё/g, "е");
  if (lower.length <= 3) return false;
  if (PRESERVE.has(lower)) return false;
  // Аббревиатуры и обозначения вроде OEN, Фонд, ЗАКРЫТО не трогаем.
  if (word === word.toUpperCase() && word.length <= 8) return false;
  return true;
}

function countWords(text) {
  return (String(text ?? "").match(WORD_RE) || []).length;
}

/**
 * @param {string} text — исходный текст
 * @param {number} gap — на сколько уровней документ выше текущего допуска
 * @param {string} seed — стабильный ключ поля, чтобы цензура не менялась при перезагрузке
 * @returns {{html: string, redacted: number, total: number, percent: number}}
 */
export function redactText(text, gap, seed = "oen") {
  const raw = String(text ?? "");
  const gapLevel = Math.max(0, Math.min(3, Number(gap) || 0));

  if (gapLevel === 0) {
    const total = countWords(raw);
    return { html: escapeHtml(raw), redacted: 0, total, percent: 0 };
  }

  const rate = REDACTION_RATES[gapLevel];
  const random = mulberry32(hashString(seed));
  let html = "";
  let lastIndex = 0;
  let total = 0;
  let redacted = 0;

  for (const match of raw.matchAll(WORD_RE)) {
    const word = match[0];
    html += escapeHtml(raw.slice(lastIndex, match.index));
    total += 1;

    // Случайное число расходуется для каждого слова, чтобы при снижении
    // цензуры раскрывались именно те слова, которые были скрыты, а не другие.
    const roll = random();
    if (isEligible(word) && roll < rate) {
      redacted += 1;
      const blocks = "█".repeat(Math.min(12, Math.max(2, word.length)));
      html += `<span class="redacted" role="img" aria-label="скрытый фрагмент">${blocks}</span>`;
    } else {
      html += escapeHtml(word);
    }
    lastIndex = match.index + word.length;
  }

  html += escapeHtml(raw.slice(lastIndex));

  return {
    html,
    redacted,
    total,
    percent: total ? Math.round((redacted / total) * 100) : 0,
  };
}

export function gapBetween(required, current) {
  return Math.max(0, Number(required) - Number(current));
}

export function levelGapWord(gap) {
  if (gap === 1) return "1 уровень";
  if (gap === 2 || gap === 3) return `${gap} уровня`;
  return `${gap} уровней`;
}
