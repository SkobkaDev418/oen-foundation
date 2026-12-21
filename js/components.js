/**
 * OEN Foundation — переиспользуемые фрагменты разметки.
 * Все данные экранируются: карточки и досье строятся из JSON.
 */

import {
  getClearance,
  getClass,
  getAccessLevel,
  escapeHtml,
  escapeAttr,
  classCounts,
  sortClasses,
  countLabel,
} from "./core.js";

export function renderAccessBadge(level) {
  const info = getAccessLevel(level);
  return `<span class="access-badge" data-access="${escapeAttr(level)}" title="${escapeAttr(info.label)}">Допуск ${escapeHtml(level)}</span>`;
}

export function renderClassBadge(entity) {
  const cls = getClass(entity.classKey);
  return `<span class="badge badge--class" style="--class-color:${escapeAttr(cls.color)}">${escapeHtml(cls.name)}</span>`;
}

export function lockIcon(size = 22) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="5" y="10" width="14" height="10" rx="1.5"></rect>
    <path d="M8 10V7a4 4 0 0 1 8 0v3"></path>
    <circle cx="12" cy="15" r="1.2" fill="currentColor" stroke="none"></circle>
  </svg>`;
}

export function renderTagList(tags) {
  return `<ul class="tag-list">${(tags || [])
    .map((tag) => `<li><a href="catalog.html?q=${encodeURIComponent(tag)}">${escapeHtml(tag)}</a></li>`)
    .join("")}</ul>`;
}

export function renderEntityCard(entity) {
  const cls = getClass(entity.classKey);
  const locked = getClearance() < entity.access;
  const href = `entity.html?id=${encodeURIComponent(entity.id)}`;
  const hidden = entity.listed === false;
  const topNote = hidden ? "ИЗЪЯТАЯ ЗАПИСЬ" : locked ? "ДОСТУП ОГРАНИЧЕН" : "ДОСЬЕ";

  return `
    <article class="case-card${locked ? " is-locked" : ""}" data-entity-id="${escapeAttr(entity.id)}" style="--class-color:${escapeAttr(cls.color)}">
      <div class="case-card__top">
        <span class="case-card__index">${escapeHtml(entity.index)}</span>
        <span class="case-card__latin">${topNote}</span>
      </div>
      <div class="case-card__body">
        <div class="case-card__badges">
          ${renderClassBadge(entity)}
          ${renderAccessBadge(entity.access)}
          ${locked ? '<span class="lock-flag">с цензурой</span>' : ""}
        </div>
        <h3 class="case-card__title"><a href="${href}">${escapeHtml(entity.title)}</a></h3>
        <p class="case-card__summary">${escapeHtml(entity.summary)}</p>
        ${renderTagList(entity.tags)}
        <div class="case-card__foot">
          <span class="case-card__status">${escapeHtml(entity.status)}</span>
          <a class="text-link case-card__link" href="${href}">Открыть досье <span aria-hidden="true">→</span></a>
        </div>
      </div>
    </article>`;
}

export function renderClassList(site, entities) {
  const counts = classCounts(entities);
  return sortClasses(site.classes)
    .map((cls) => {
      const count = counts[cls.key] || 0;
      return `
        <a class="class-row" href="catalog.html?class=${encodeURIComponent(cls.key)}" style="--class-color:${escapeAttr(cls.color)}">
          <span class="class-row__num">${String(cls.order).padStart(2, "0")}</span>
          <span class="class-row__name">${escapeHtml(cls.name)}<small>${escapeHtml(cls.nameEn)}</small></span>
          <span class="class-row__desc">${escapeHtml(cls.description)}</span>
          <span class="class-row__count">${escapeHtml(countLabel(count, ["объект", "объекта", "объектов"]))}</span>
          <span class="class-row__arrow" aria-hidden="true">→</span>
        </a>`;
    })
    .join("");
}
