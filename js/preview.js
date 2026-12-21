/**
 * Предпросмотр авторского досье. Не применяет цензуру допуска:
 * автор и модератор должны видеть полный текст перед публикацией.
 */

import { getClass, getSite, escapeHtml, escapeAttr } from "./core.js";
import { renderAccessBadge, renderClassBadge } from "./components.js";

function renderTags(tags) {
  if (!tags?.length) return "";
  return `<ul class="tag-list">${tags
    .map((tag) => `<li>${escapeHtml(tag)}</li>`)
    .join("")}</ul>`;
}

function renderMeta(label, value) {
  if (!value) return "";
  return `<div class="preview-meta__item"><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`;
}

function renderIncident(incident) {
  return `
    <article class="incident">
      <div class="incident__meta">
        <span class="incident__code">${escapeHtml(incident.code || "Инцидент")}</span>
        <span>${escapeHtml(incident.date || "дата не указана")}</span>
      </div>
      <h3 class="incident__title">${escapeHtml(incident.title || "Без названия")}</h3>
      ${incident.text ? `<p>${escapeHtml(incident.text)}</p>` : ""}
      ${incident.protocol ? `<div class="incident__protocol"><strong>Протокол</strong>${escapeHtml(incident.protocol)}</div>` : ""}
      ${incident.result ? `<p class="incident__result"><strong>Итог:</strong> ${escapeHtml(incident.result)}</p>` : ""}
    </article>`;
}

function renderAddendum(addendum) {
  return `
    <article class="addendum">
      <div class="addendum__head">
        <h3 class="addendum__title">${escapeHtml(addendum.title || "Дополнение")}</h3>
        ${renderAccessBadge(Number(addendum.access) || 1)}
      </div>
      <div class="addendum__body">
        ${(addendum.text || []).length
          ? addendum.text.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join("")
          : '<p class="preview-empty">Текст дополнения не заполнен.</p>'}
      </div>
    </article>`;
}

function renderAttachment(attachment, index, fallbackIndex) {
  const src = attachment.src || "";
  const available = attachment.available !== false;
  const alt = attachment.alt || attachment.caption || `Фотоматериал ${fallbackIndex}`;
  const media =
    available && src
      ? `<a class="evidence__link" href="${escapeAttr(src)}" target="_blank" rel="noopener" aria-label="Открыть фотоматериал в полном размере">
           <img class="evidence__image" src="${escapeAttr(src)}" alt="${escapeAttr(alt)}" loading="lazy">
         </a>`
      : `<div class="evidence__placeholder" role="img" aria-label="Фотоматериал ещё не прикреплён">
           <span>Материал не прикреплён</span>
           <small>Место зарезервировано под фотоматериал</small>
         </div>`;
  return `
    <figure class="evidence">
      <div class="evidence__bar">
        <span>Фотофиксация · ${escapeHtml(fallbackIndex)}</span>
        ${renderAccessBadge(Number(attachment.access) || 1)}
      </div>
      <div class="evidence__media">${media}</div>
      ${
        available && (attachment.caption || attachment.credit)
          ? `<figcaption class="evidence__caption">
               ${attachment.caption ? `<span>${escapeHtml(attachment.caption)}</span>` : ""}
               ${attachment.credit ? `<small>${escapeHtml(attachment.credit)}</small>` : ""}
             </figcaption>`
          : ""
      }
    </figure>`;
}

export function renderArticlePreview(entity) {
  const site = getSite();
  const cls = getClass(entity.classKey);
  const classColor = escapeAttr(cls.color || "#b63328");
  const title = entity.title?.trim() || "Без названия";
  const index = entity.index || "OEN-???";
  const summary = entity.summary?.trim() || "Краткое описание пока не заполнено.";
  const description = (entity.description || []).filter(Boolean);
  const containment = (entity.containment || []).filter(Boolean);
  const incidents = (entity.incidents || []).filter(
    (incident) =>
      incident.code || incident.date || incident.title || incident.text || incident.protocol || incident.result
  );
  const addenda = (entity.addenda || []).filter(
    (addendum) => addendum.title || (addendum.text || []).some(Boolean)
  );
  const attachments = Array.isArray(entity.attachments) ? entity.attachments : [];

  const descriptionMarkup = description.length
    ? description
        .map(
          (paragraph, position) =>
            `<p${position === 0 ? ' class="dossier__lead"' : ""}>${escapeHtml(paragraph)}</p>`
        )
        .join("")
    : '<p class="preview-empty">Описание пока не заполнено.</p>';
  const containmentMarkup = containment.length
    ? `<ol class="protocol-list">${containment
        .map((item) => `<li><span class="protocol-list__text">${escapeHtml(item)}</span></li>`)
        .join("")}</ol>`
    : '<p class="preview-empty">Условия содержания пока не заполнены.</p>';

  let section = 1;
  const attachmentsSection = attachments.length
    ? `
      <section class="dossier__section">
        <h2 class="dossier__heading">Фотоматериалы</h2>
        <div class="evidence-list">${attachments
          .map((attachment, index) => renderAttachment(attachment, index, index + 1))
          .join("")}</div>
      </section>`
    : "";
  const descriptionSection = `
    <section class="dossier__section">
      <h2 class="dossier__heading"><span class="dossier__num">${String(section++).padStart(2, "0")}</span>Описание</h2>
      <div class="dossier__prose">${descriptionMarkup}</div>
    </section>`;
  const containmentSection = `
    <section class="dossier__section">
      <h2 class="dossier__heading"><span class="dossier__num">${String(section++).padStart(2, "0")}</span>Условия содержания</h2>
      ${containmentMarkup}
    </section>`;
  const incidentsSection = incidents.length
    ? `
      <section class="dossier__section">
        <h2 class="dossier__heading"><span class="dossier__num">${String(section++).padStart(2, "0")}</span>Протоколы инцидентов</h2>
        ${incidents.map(renderIncident).join("")}
      </section>`
    : "";
  const addendaSection = addenda.length
    ? `
      <section class="dossier__section">
        <h2 class="dossier__heading"><span class="dossier__num">${String(section++).padStart(2, "0")}</span>Дополнения</h2>
        <div class="addenda">${addenda.map(renderAddendum).join("")}</div>
      </section>`
    : "";

  return `
    <article class="dossier preview-dossier" style="--class-color:${classColor}">
      <header class="dossier__head">
        <span>${escapeHtml(site.org.name)} · предпросмотр</span>
        <span class="dossier__code">${escapeHtml(index)}</span>
      </header>
      <div class="preview-hero">
        <div class="preview-badges">
          ${renderClassBadge(entity)}
          ${renderAccessBadge(entity.access)}
          ${entity.status ? `<span class="badge">${escapeHtml(entity.status)}</span>` : ""}
        </div>
        <p class="preview-index">${escapeHtml(index)}</p>
        <h1 class="preview-title">${escapeHtml(title)}</h1>
        <p class="preview-summary">${escapeHtml(summary)}</p>
        ${entity.author ? `<p class="preview-author">Автор: ${escapeHtml(entity.author)}</p>` : ""}
        ${renderTags(entity.tags || [])}
      </div>
      <dl class="preview-meta">
        ${renderMeta("Статус", entity.status)}
        ${renderMeta("Обнаружен", entity.discovered)}
        ${renderMeta("Место", entity.location)}
      ${renderMeta("Куратор", entity.curator)}
      ${renderMeta("Легенда прикрытия", entity.coverStory)}
      </dl>
      ${attachmentsSection}
      ${descriptionSection}
      ${containmentSection}
      ${incidentsSection}
      ${addendaSection}
    </article>`;
}
