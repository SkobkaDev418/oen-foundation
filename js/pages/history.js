import { api, formatDate } from "../api.js";
import { getEntities, escapeHtml, escapeAttr } from "../core.js";
import { renderContentDiff } from "../diff.js";

function contentFromEntity(entity) {
  return {
    title: entity.title || "",
    summary: entity.summary || "",
    classKey: entity.classKey || "shift",
    access: Number(entity.access || 1),
    tags: entity.tags || [],
    status: entity.status || "",
    discovered: entity.discovered || "",
    location: entity.location || "",
    curator: entity.curator || "",
    coverStory: entity.coverStory || "",
    description: entity.description || [],
    containment: entity.containment || [],
    incidents: entity.incidents || [],
    addenda: entity.addenda || [],
    attachments: entity.attachments || [],
  };
}

function sourceLabel(source) {
  if (source === "create") return "Создание досье";
  if (source === "edit") return "Правка";
  if (source === "base") return "Исходная запись";
  return "Версия";
}

function showUnavailable(message) {
  const root = document.getElementById("history-root");
  if (!root) return;
  root.innerHTML = `
    <section class="community-panel community-panel--narrow">
      <p class="section-kicker">История правок</p>
      <h2>История недоступна</h2>
      <p>${escapeHtml(message)}</p>
      <div class="form-actions">
        <a class="btn btn--primary" href="catalog.html">В реестр</a>
      </div>
    </section>`;
}

export async function init() {
  const root = document.getElementById("history-root");
  if (!root) return;
  const targetId = (new URLSearchParams(window.location.search).get("id") || "").trim().toLowerCase();
  if (!targetId) {
    showUnavailable("Не указано досье.");
    return;
  }
  const target = getEntities().find(
    (entity) =>
      String(entity.id || "").toLowerCase() === targetId ||
      String(entity.index || "").toLowerCase() === targetId
  );
  if (!target) {
    showUnavailable("Досье не найдено.");
    return;
  }

  try {
    const [response, baseResponse] = await Promise.all([
      api(`/public/revisions/${encodeURIComponent(target.id)}`),
      fetch("data/entities.json", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .catch(() => null),
    ]);
    const revisions = Array.isArray(response.revisions) ? response.revisions : [];
    const baseEntity = Array.isArray(baseResponse)
      ? baseResponse.find(
          (entity) =>
            String(entity.id || "").toLowerCase() === String(target.id).toLowerCase() ||
            String(entity.index || "").toLowerCase() === String(target.index).toLowerCase()
        )
      : null;

    const timeline = [];
    if (baseEntity) {
      timeline.push({
        source: "base",
        author: baseEntity.author || "Skobka",
        createdAt: null,
        content: contentFromEntity(baseEntity),
      });
    }
    revisions.forEach((revision) => timeline.push(revision));

    let previous = null;
    const entries = timeline
      .map((entry) => {
        const isBase = entry.source === "base";
        const diff = isBase ? "" : renderContentDiff(previous, entry.content);
        previous = entry.content;
        return `
          <article class="history-entry history-entry--${escapeAttr(entry.source)}">
            <header class="history-entry__head">
              <div class="history-entry__who">
                <span class="history-entry__author">${escapeHtml(entry.author || "Неизвестный")}</span>
                <span class="history-entry__source">${escapeHtml(sourceLabel(entry.source))}</span>
              </div>
              ${entry.createdAt ? `<time class="history-entry__date" datetime="${escapeAttr(entry.createdAt)}">${escapeHtml(formatDate(entry.createdAt, true))}</time>` : '<span class="history-entry__date">исходная запись</span>'}
            </header>
            ${
              isBase
                ? `<p class="history-entry__initial">Исходная версия архива. Автор записи — ${escapeHtml(entry.author || "Skobka")}.</p>`
                : diff
            }
          </article>`;
      })
      .join("");

    root.innerHTML = `
      <section class="community-panel history-panel">
        <header class="history-panel__head">
          <div>
            <p class="section-kicker">${escapeHtml(target.index || target.id)}</p>
            <h2>${escapeHtml(target.title || "Без названия")}</h2>
            <p class="history-panel__meta">Автор досье: <strong>${escapeHtml(target.author || "не указан")}</strong></p>
          </div>
          <div class="form-actions">
            <a class="btn btn--ghost" href="entity.html?id=${escapeAttr(target.id)}">К досье</a>
            <a class="btn btn--primary" href="edit.html?id=${escapeAttr(target.id)}">Предложить правку</a>
          </div>
        </header>
        <p class="ui-hint history-panel__hint">История хранит версии и показывает изменения построчно — почти как git blame, только для досье.</p>
        ${
          timeline.length
            ? `<div class="history-timeline">${entries}</div>`
            : '<p class="notice">Правок пока нет. Текущая версия — исходная.</p>'
        }
      </section>`;
    document.title = `${target.index || target.id} · история правок — OEN Foundation`;
  } catch (error) {
    showUnavailable(error.message || "Не удалось загрузить историю правок.");
  }
}
