import {
  getSite,
  getClearance,
  getAccessLevel,
  loadDocs,
  escapeHtml,
} from "../core.js";
import { renderAccessBadge } from "../components.js";
import { redactText, gapBetween, levelGapWord } from "../redact.js";

function breadcrumbs() {
  return `
    <nav class="breadcrumbs" aria-label="Хлебные крошки">
      <a href="index.html">Главная</a>
      <span aria-hidden="true">/</span>
      <span aria-current="page">Секретный архив</span>
    </nav>`;
}

function renderTranscript(doc, gap) {
  if (!Array.isArray(doc.lines) || !doc.lines.length) return "";
  const rows = doc.lines
    .map(
      (line, index) => `
        <tr>
          <td>${escapeHtml(line.time)}</td>
          <td class="speaker">${escapeHtml(line.speaker)}</td>
          <td>${redactText(line.text, gap, `${doc.id}:line:${index}:text`).html}</td>
        </tr>`
    )
    .join("");
  return `
    <div class="table-wrap">
      <table class="transcript">
        <thead><tr><th>Время</th><th>Кто</th><th>Реплика</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
}

function renderRegistry(doc, gap) {
  if (!Array.isArray(doc.entries) || !doc.entries.length) return "";
  const rows = doc.entries
    .map((entry, index) => {
      const number = entry.entityId
        ? `<a class="registry-link" href="entity.html?id=${encodeURIComponent(entry.entityId)}">${escapeHtml(entry.number)}</a>`
        : escapeHtml(entry.number);
      return `
        <tr>
          <td>${number}</td>
          <td>${escapeHtml(entry.date)}</td>
          <td>${redactText(entry.title, gap, `${doc.id}:entry:${index}:title`).html}</td>
          <td>${redactText(entry.note, gap, `${doc.id}:entry:${index}:note`).html}</td>
        </tr>`;
    })
    .join("");
  return `
    <div class="table-wrap">
      <table class="registry-table">
        <thead><tr><th>№</th><th>Дата</th><th>Объект</th><th>Основание</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
}

function renderDoc(doc, index, clearance) {
  const gap = gapBetween(doc.access, clearance);
  const body = (doc.body || [])
    .map(
      (paragraph, paragraphIndex) =>
        `<p>${redactText(paragraph, gap, `${doc.id}:body:${paragraphIndex}`).html}</p>`
    )
    .join("");
  const list = Array.isArray(doc.list)
    ? `<ul class="secret-doc__list">${doc.list
        .map(
          (item, itemIndex) =>
            `<li>${redactText(item, gap, `${doc.id}:list:${itemIndex}`).html}</li>`
        )
        .join("")}</ul>`
    : "";
  const note = doc.note
    ? `<p class="secret-doc__note">${redactText(doc.note, gap, `${doc.id}:note`).html}</p>`
    : "";
  const signature = doc.signature
    ? `<p class="secret-doc__signature">${escapeHtml(doc.signature)}</p>`
    : "";
  const redactionNote =
    gap > 0
      ? `<p class="redaction-note">Цензура: документ выше вашего допуска на ${levelGapWord(gap)}. Часть слов заменена блоками █.</p>`
      : "";

  return `
    <details class="secret-doc${gap > 0 ? " secret-doc--redacted" : ""}"${index === 0 ? " open" : ""}>
      <summary class="secret-doc__summary">
        <span class="secret-doc__docnum">${escapeHtml(doc.docNumber)}</span>
        <span class="secret-doc__title">${escapeHtml(doc.title)}</span>
        <span class="secret-doc__date">${escapeHtml(doc.date)}</span>
        ${renderAccessBadge(doc.access)}
        ${gap > 0 ? '<span class="redaction-pill">с цензурой</span>' : ""}
      </summary>
      <div class="secret-doc__paper">
        <div class="secret-doc__paperhead">
          <div>
            <p class="secret-doc__kind">${escapeHtml(doc.subtitle)} · ${escapeHtml(doc.docNumber)}</p>
            <h2 class="secret-doc__papertitle">${escapeHtml(doc.title)}</h2>
          </div>
          <span class="stamp secret-doc__stamp">${escapeHtml(doc.stamp)}</span>
        </div>
        ${redactionNote}
        <div class="secret-doc__body">${body}</div>
        ${list}
        ${renderTranscript(doc, gap)}
        ${renderRegistry(doc, gap)}
        ${note}
        ${signature}
      </div>
    </details>`;
}

function renderRedactionBanner(redactedCount) {
  if (redactedCount <= 0) return "";
  return `
    <div class="redaction-banner" role="note">
      <span class="redaction-banner__symbol" aria-hidden="true">█</span>
      <div class="redaction-banner__body">
        <strong>Часть документов выше вашего допуска.</strong>
        <span>Их текст отображён с цензурой: некоторые слова заменены блоками █. Чем больше разрыв уровней, тем плотнее цензура.</span>
      </div>
      <button class="text-link" type="button" data-open-access>Повысить допуск <span aria-hidden="true">→</span></button>
    </div>`;
}

export async function init() {
  const root = document.getElementById("secret-root");
  if (!root) return;

  const site = getSite();
  const clearance = getClearance();
  const current = getAccessLevel(clearance);
  const docs = await loadDocs();

  if (!Array.isArray(docs) || docs.length === 0) {
    root.innerHTML = `${breadcrumbs()}<p class="notice">Архив 0 пуст. Документы ещё не добавлены.</p>`;
    return;
  }

  const sortedDocs = [...docs].sort((a, b) => b.access - a.access);
  const fullDocs = sortedDocs.filter((doc) => doc.access <= clearance).length;
  const redactedDocs = sortedDocs.length - fullDocs;

  const header = `
    ${breadcrumbs()}
    <section class="secret-hero">
      <p class="section-kicker">Архив 0</p>
      <h1>Секретный архив</h1>
      <p class="secret-hero__lead">Документы, которые не выдаются вместе с досье: служебные записки, протоколы и стенограммы. Не пересказывать. Не копировать. Не читать вслух.</p>
      <div class="secret-toolbar">
        <span class="clearance-pill">Допуск ${clearance} · ${escapeHtml(current.label)}</span>
        <span class="secret-toolbar__meta">Без цензуры: ${fullDocs} из ${sortedDocs.length}${redactedDocs ? ` · с цензурой: ${redactedDocs}` : ""}</span>
        <button class="text-link" type="button" data-reset-clearance>Завершить сеанс</button>
      </div>
    </section>`;

  const list = sortedDocs.map((doc, index) => renderDoc(doc, index, clearance)).join("");

  root.innerHTML = `
    ${header}
    ${renderRedactionBanner(redactedDocs)}
    <section aria-label="Документы архива">
      <div class="secret-list-head">
        <h2>Документы</h2>
        <p>Архив 0 · ${escapeHtml(site.org.name)}</p>
      </div>
      ${list}
    </section>`;
}
