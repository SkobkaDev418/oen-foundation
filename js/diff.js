/**
 * Простой текстовый diff для вики-правок.
 * Досье разворачивается в подписанные строки, затем считается LCS.
 */

import { getClass, escapeHtml } from "./core.js";

function pushLine(lines, label, value) {
  const text = String(value ?? "").trim();
  if (text) lines.push(`${label}: ${text}`);
}

export function flattenContent(content) {
  if (!content) return [];
  const lines = [];
  pushLine(lines, "Название", content.title);
  pushLine(lines, "Краткое описание", content.summary);
  pushLine(lines, "Класс", getClass(content.classKey)?.name || content.classKey);
  pushLine(lines, "Допуск", content.access);
  pushLine(lines, "Статус", content.status);
  pushLine(lines, "Обнаружен", content.discovered);
  pushLine(lines, "Место", content.location);
  pushLine(lines, "Куратор", content.curator);
  pushLine(lines, "Легенда прикрытия", content.coverStory);
  const tags = (content.tags || []).filter(Boolean);
  if (tags.length) pushLine(lines, "Метки", tags.join(", "));
  (content.description || []).forEach((paragraph, index) =>
    pushLine(lines, `Описание · абзац ${index + 1}`, paragraph)
  );
  (content.containment || []).forEach((item, index) =>
    pushLine(lines, `Условие содержания ${index + 1}`, item)
  );
  (content.incidents || []).forEach((incident, index) => {
    const prefix = `Инцидент ${index + 1}`;
    pushLine(lines, `${prefix} · код`, incident.code);
    pushLine(lines, `${prefix} · дата`, incident.date);
    pushLine(lines, `${prefix} · название`, incident.title);
    pushLine(lines, `${prefix} · текст`, incident.text);
    pushLine(lines, `${prefix} · протокол`, incident.protocol);
    pushLine(lines, `${prefix} · итог`, incident.result);
  });
  (content.addenda || []).forEach((addendum, index) => {
    const prefix = `Дополнение ${index + 1}`;
    pushLine(lines, `${prefix} · название`, addendum.title);
    pushLine(lines, `${prefix} · допуск`, addendum.access);
    (addendum.text || []).forEach((paragraph, paragraphIndex) =>
      pushLine(lines, `${prefix} · абзац ${paragraphIndex + 1}`, paragraph)
    );
  });
  (content.attachments || []).forEach((attachment, index) => {
    const prefix = `Фото ${index + 1}`;
    pushLine(lines, `${prefix} · подпись`, attachment.caption);
    pushLine(lines, `${prefix} · файл`, attachment.src);
    pushLine(lines, `${prefix} · источник`, attachment.credit);
    pushLine(lines, `${prefix} · допуск`, attachment.access);
    pushLine(lines, `${prefix} · доступно`, attachment.available === false ? "нет" : "да");
  });
  return lines;
}

export function diffLines(oldLines, newLines) {
  const before = Array.isArray(oldLines) ? oldLines : [];
  const after = Array.isArray(newLines) ? newLines : [];
  const rows = before.length + 1;
  const cols = after.length + 1;
  if (rows * cols > 2_000_000) {
    return [
      ...before.map((text) => ({ type: "removed", text })),
      ...after.map((text) => ({ type: "added", text })),
    ];
  }
  const table = Array.from({ length: rows }, () => new Uint32Array(cols));
  for (let i = before.length - 1; i >= 0; i -= 1) {
    for (let j = after.length - 1; j >= 0; j -= 1) {
      table[i][j] =
        before[i] === after[j]
          ? table[i + 1][j + 1] + 1
          : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  const operations = [];
  let i = 0;
  let j = 0;
  while (i < before.length && j < after.length) {
    if (before[i] === after[j]) {
      operations.push({ type: "same", text: before[i] });
      i += 1;
      j += 1;
    } else if (table[i + 1][j] >= table[i][j + 1]) {
      operations.push({ type: "removed", text: before[i] });
      i += 1;
    } else {
      operations.push({ type: "added", text: after[j] });
      j += 1;
    }
  }
  while (i < before.length) {
    operations.push({ type: "removed", text: before[i] });
    i += 1;
  }
  while (j < after.length) {
    operations.push({ type: "added", text: after[j] });
    j += 1;
  }
  return operations;
}

export function renderContentDiff(oldContent, newContent) {
  const oldLines = flattenContent(oldContent);
  const newLines = flattenContent(newContent);
  const operations = diffLines(oldLines, newLines);
  const changed = operations.filter((operation) => operation.type !== "same");
  if (!changed.length) {
    return '<p class="diff__empty">Изменений нет.</p>';
  }
  const lines = changed
    .map((operation) => {
      const sign = operation.type === "added" ? "+" : "−";
      const tone = operation.type === "added" ? "added" : "removed";
      return `<div class="diff__line diff__line--${tone}"><span class="diff__sign" aria-hidden="true">${sign}</span><span class="diff__text">${escapeHtml(operation.text)}</span></div>`;
    })
    .join("");
  return `<div class="diff" role="group" aria-label="Изменения в досье">${lines}</div>`;
}
