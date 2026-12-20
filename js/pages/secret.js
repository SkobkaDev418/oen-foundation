import {
  getSite,
  getClearance,
  getAccessLevel,
  loadDocs,
  escapeHtml,
  escapeAttr,
} from "../core.js";
import { renderAccessBadge, lockIcon } from "../components.js";

function breadcrumbs() {
  return `
    <nav class="breadcrumbs" aria-label="Хлебные крошки">
      <a href="index.html">Главная</a>
      <span aria-hidden="true">/</span>
      <span aria-current="page">Секретный архив</span>
    </nav>`;
}

function renderGate(site) {
  const level = getClearance();
  const current = getAccessLevel(level);
  const demoCode = site.demo?.accessCode || "KONTUR-0";
  return `
    ${breadcrumbs()}
    <div class="sealed-panel">
      <span class="stamp sealed-panel__stamp">ДОСТУП ОГРАНИЧЕН</span>
      <p class="section-kicker">Архив 0</p>
      <h1>Материалы не для общего реестра</h1>
      <p>Служебные записки, стенограммы и протоколы, которые не выдаются вместе с досье. Для просмотра требуется допуск не ниже 2 — Служебный.</p>
      <p>Коды допуска выдаются сотрудникам Фонда. Если у вас его нет, загляните в открытую часть реестра: некоторые ответы уже там.</p>
      <div class="hero__actions">
        <button class="btn btn--primary" type="button" data-open-access>Ввести код допуска</button>
        <a class="text-link" href="catalog.html">В реестр</a>
      </div>
      <p class="demo-hint">Демо-режим: код <button type="button" class="code-button" data-prefill-code="${escapeAttr(demoCode)}">${escapeHtml(demoCode)}</button> открывает полный доступ ко всем документам.</p>
      <p class="case-lock__clearance">Текущий допуск: ${current.level} — ${escapeHtml(current.label)}. Требуется допуск не ниже 2.</p>
    </div>`;
}

function renderTranscript(doc) {
  if (!Array.isArray(doc.lines) || !doc.lines.length) return "";
  const rows = doc.lines
    .map(
      (line) => `
        <tr>
          <td>${escapeHtml(line.time)}</td>
          <td class="speaker">${escapeHtml(line.speaker)}</td>
          <td>${escapeHtml(line.text)}</td>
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

function renderRegistry(doc) {
  if (!Array.isArray(doc.entries) || !doc.entries.length) return "";
  const rows = doc.entries
    .map(
      (entry) => `
        <tr>
          <td>${escapeHtml(entry.number)}</td>
          <td>${escapeHtml(entry.date)}</td>
          <td>${escapeHtml(entry.title)}</td>
          <td>${escapeHtml(entry.note)}</td>
        </tr>`
    )
    .join("");
  return `
    <div class="table-wrap">
      <table class="registry-table">
        <thead><tr><th>№</th><th>Дата</th><th>Объект</th><th>Основание</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
}

function renderDoc(doc, index) {
  const body = (doc.body || []).map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join("");
  const list = Array.isArray(doc.list)
    ? `<ul class="secret-doc__list">${doc.list.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`
    : "";
  const note = doc.note ? `<p class="secret-doc__note">${escapeHtml(doc.note)}</p>` : "";
  const signature = doc.signature
    ? `<p class="secret-doc__signature">${escapeHtml(doc.signature)}</p>`
    : "";

  return `
    <details class="secret-doc"${index === 0 ? " open" : ""}>
      <summary class="secret-doc__summary">
        <span class="secret-doc__docnum">${escapeHtml(doc.docNumber)}</span>
        <span class="secret-doc__title">${escapeHtml(doc.title)}</span>
        <span class="secret-doc__date">${escapeHtml(doc.date)}</span>
        ${renderAccessBadge(doc.access)}
      </summary>
      <div class="secret-doc__paper">
        <div class="secret-doc__paperhead">
          <div>
            <p class="secret-doc__kind">${escapeHtml(doc.subtitle)} · ${escapeHtml(doc.docNumber)}</p>
            <h2 class="secret-doc__papertitle">${escapeHtml(doc.title)}</h2>
          </div>
          <span class="stamp secret-doc__stamp">${escapeHtml(doc.stamp)}</span>
        </div>
        <div class="secret-doc__body">${body}</div>
        ${list}
        ${renderTranscript(doc)}
        ${renderRegistry(doc)}
        ${note}
        ${signature}
      </div>
    </details>`;
}

function renderLocked(docs, clearance, site) {
  if (!docs.length) return "";
  const byLevel = new Map();
  for (const doc of docs) {
    byLevel.set(doc.access, (byLevel.get(doc.access) || 0) + 1);
  }
  const levels = [...byLevel.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([level, count]) => {
      const info = getAccessLevel(level);
      return `
        <div class="secret-sealed__level">
          <span>Документов уровня ${level}: ${count}</span>
          <span>Требуется допуск ${level} — ${escapeHtml(info.label)}</span>
        </div>`;
    })
    .join("");

  return `
    <div class="secret-sealed">
      <div class="secret-sealed__head">
        <div class="secret-sealed__title">${lockIcon(18)} Закрытые материалы</div>
        <span class="secret-sealed__meta">${docs.length} док.</span>
      </div>
      <p>Эти документы откроются после ввода кода более высокого допуска. Их названия не отображаются до получения доступа.</p>
      <div class="secret-sealed__levels">${levels}</div>
      <div>
        <button class="btn btn--small btn--ghost" type="button" data-open-access>Повысить допуск</button>
      </div>
      <p>Текущий допуск: ${clearance} — ${escapeHtml(getAccessLevel(clearance).label)}.</p>
    </div>`;
}

export async function init() {
  const root = document.getElementById("secret-root");
  if (!root) return;

  const site = getSite();
  const clearance = getClearance();

  if (clearance < 2) {
    root.innerHTML = renderGate(site);
    return;
  }

  const docs = await loadDocs();
  if (!Array.isArray(docs) || docs.length === 0) {
    root.innerHTML = `${breadcrumbs()}<p class="notice">Архив 0 пуст. Документы ещё не добавлены.</p>`;
    return;
  }

  const current = getAccessLevel(clearance);
  const sortedDocs = [...docs].sort((a, b) => b.access - a.access);
  const unlocked = sortedDocs.filter((doc) => doc.access <= clearance);
  const locked = sortedDocs.filter((doc) => doc.access > clearance);

  const header = `
    ${breadcrumbs()}
    <section class="secret-hero">
      <p class="section-kicker">Архив 0</p>
      <h1>Секретный архив</h1>
      <p class="secret-hero__lead">Документы, которые не выдаются вместе с досье: служебные записки, протоколы и стенограммы. Не пересказывать. Не копировать. Не читать вслух.</p>
      <div class="secret-toolbar">
        <span class="clearance-pill">Допуск ${clearance} · ${escapeHtml(current.label)}</span>
        <span class="secret-toolbar__meta">Открыто ${unlocked.length} из ${docs.length} документов</span>
        <button class="text-link" type="button" data-reset-clearance>Завершить сеанс</button>
      </div>
    </section>`;

  const list = unlocked.length
    ? unlocked.map((doc, index) => renderDoc(doc, index)).join("")
    : '<p class="notice">На этом уровне допуска документов нет.</p>';

  root.innerHTML = `
    ${header}
    <section aria-label="Документы архива">
      <div class="secret-list-head">
        <h2>Документы</h2>
        <p>Архив 0 · ${escapeHtml(site.org.name)}</p>
      </div>
      ${list}
      ${renderLocked(locked, clearance, site)}
    </section>`;
}
