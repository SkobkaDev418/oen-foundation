import { api, formatDate } from "../api.js";
import { escapeHtml } from "../core.js";
import { renderArticlePreview } from "../preview.js";

let root = null;
let queue = [];
let nextNumber = 11;
let selectedId = null;
let flash = "";

function renderErrorPanel(message) {
  root.innerHTML = `
    <section class="community-panel community-panel--narrow">
      <p class="section-kicker">Модерация</p>
      <h2>Раздел недоступен</h2>
      <p>${escapeHtml(message)}</p>
      <div class="form-actions">
        <a class="btn btn--primary" href="account.html">В кабинет</a>
      </div>
    </section>`;
}

function requestedLabel(submission) {
  return submission.requestedNumber
    ? `Желаемый номер: OEN-${String(submission.requestedNumber).padStart(3, "0")}`
    : "Номер не запрошен";
}

function previewFromSubmission(submission) {
  return {
    ...submission.content,
    index: submission.requestedNumber
      ? `OEN-${String(submission.requestedNumber).padStart(3, "0")}`
      : "OEN-???",
    author: submission.author,
  };
}

function listMarkup() {
  return queue
    .map(
      (submission) => `
        <button class="moderation-item${submission.id === selectedId ? " is-active" : ""}" type="button" data-submission-id="${submission.id}">
          <span class="moderation-item__title">${escapeHtml(submission.title || "Без названия")}</span>
          <span class="moderation-item__meta">${escapeHtml(submission.author)} · ${escapeHtml(formatDate(submission.submittedAt, true))}</span>
          <span class="moderation-item__number">${escapeHtml(requestedLabel(submission))}</span>
        </button>`
    )
    .join("");
}

function detailMarkup(submission) {
  const preview = renderArticlePreview(previewFromSubmission(submission));
  return `
    <div class="moderation-detail__head">
      <div>
        <p class="section-kicker">Досье #${submission.id}</p>
        <h2>${escapeHtml(submission.title || "Без названия")}</h2>
        <p class="community-muted">Автор: ${escapeHtml(submission.author)} · отправлено ${escapeHtml(formatDate(submission.submittedAt, true))}</p>
      </div>
      <div class="moderation-detail__requested">
        <span class="status-pill status-pill--submitted">На модерации</span>
        <span class="community-muted">${escapeHtml(requestedLabel(submission))}</span>
      </div>
    </div>
    <div class="moderation-preview">${preview}</div>
    <div class="moderation-actions">
      <h3>Решение</h3>
      <div class="moderation-approve">
        <div class="ui-field">
          <label class="ui-label" for="approve-number">Номер публикации</label>
          <input class="ui-input" id="approve-number" type="number" min="11" max="9999" value="${submission.requestedNumber || nextNumber}">
          <span class="ui-hint">Можно изменить вручную; следующий свободный — OEN-${String(nextNumber).padStart(3, "0")}.</span>
        </div>
        <button class="btn btn--primary" type="button" id="approve-button">Одобрить и опубликовать</button>
      </div>
      <details class="moderation-reject">
        <summary>Отклонить с комментарием</summary>
        <div class="ui-field">
          <label class="ui-label" for="reject-reason">Причина для автора</label>
          <textarea class="ui-textarea" id="reject-reason" rows="3" placeholder="Что нужно исправить или почему досье не проходит?"></textarea>
        </div>
        <button class="btn btn--ghost" type="button" id="reject-button">Отклонить</button>
      </details>
      <p class="form-message" id="moderation-message" role="alert" hidden></p>
    </div>`;
}

function renderQueue() {
  if (!queue.length) {
    root.innerHTML = `
      ${flash ? `<div class="form-message form-message--success" role="status">${escapeHtml(flash)}</div>` : ""}
      <section class="community-panel community-panel--narrow">
        <p class="section-kicker">Очередь</p>
        <h2>На модерации пусто</h2>
        <p>Сейчас нет досье, ожидающих решения. Новые заявки появятся здесь автоматически после отправки автором.</p>
        <div class="form-actions">
          <a class="btn btn--primary" href="account.html">В кабинет</a>
        </div>
      </section>`;
    return;
  }
  const current = queue.find((item) => item.id === selectedId) || queue[0];
  selectedId = current.id;
  root.innerHTML = `
    ${flash ? `<div class="form-message form-message--success" role="status">${escapeHtml(flash)}</div>` : ""}
    <div class="moderation-layout">
      <aside class="moderation-list" aria-label="Очередь модерации">
        <div class="moderation-list__head">
          <p class="section-kicker">Очередь</p>
          <span class="community-muted">${queue.length} на проверке</span>
        </div>
        <div class="moderation-items">${listMarkup()}</div>
      </aside>
      <section class="moderation-detail" aria-label="Выбранное досье">
        ${detailMarkup(current)}
      </section>
    </div>`;
  bindDetail(current);
  root.querySelectorAll("[data-submission-id]").forEach((button) => {
    button.addEventListener("click", () => {
      selectedId = Number(button.dataset.submissionId);
      flash = "";
      renderQueue();
    });
  });
}

function bindDetail(submission) {
  const message = root.querySelector("#moderation-message");
  root.querySelector("#approve-button")?.addEventListener("click", async () => {
    const raw = root.querySelector("#approve-number")?.value.trim() || "";
    const number = raw ? Number(raw) : null;
    if (raw && (!Number.isInteger(number) || number < 11 || number > 9999)) {
      message.hidden = false;
      message.className = "form-message form-message--error";
      message.textContent = "Номер должен быть целым числом от 11 до 9999.";
      return;
    }
    const button = root.querySelector("#approve-button");
    button.disabled = true;
    try {
      const data = await api(`/admin/articles/${submission.id}/approve`, {
        method: "POST",
        body: { number },
      });
      flash = `Досье одобрено и опубликовано как ${data.index}.`;
      await loadQueue();
    } catch (error) {
      message.hidden = false;
      message.className = "form-message form-message--error";
      message.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });

  root.querySelector("#reject-button")?.addEventListener("click", async () => {
    const reason = root.querySelector("#reject-reason")?.value.trim() || "";
    if (reason.length < 3) {
      message.hidden = false;
      message.className = "form-message form-message--error";
      message.textContent = "Укажите причину отклонения.";
      return;
    }
    const button = root.querySelector("#reject-button");
    button.disabled = true;
    try {
      await api(`/admin/articles/${submission.id}/reject`, {
        method: "POST",
        body: { reason },
      });
      flash = `Досье «${submission.title || "Без названия"}» отклонено.`;
      await loadQueue();
    } catch (error) {
      message.hidden = false;
      message.className = "form-message form-message--error";
      message.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });
}

async function loadQueue() {
  const data = await api("/admin/submissions");
  queue = data.submissions || [];
  nextNumber = data.nextNumber || 11;
  if (selectedId && !queue.some((item) => item.id === selectedId)) {
    selectedId = null;
  }
  renderQueue();
}

export async function init() {
  root = document.getElementById("moderation-root");
  if (!root) return;
  try {
    const me = await api("/auth/me");
    if (!me.user) {
      window.location.replace(`account.html?next=${encodeURIComponent("moderation.html")}`);
      return;
    }
    if (me.user.role !== "admin") {
      renderErrorPanel("Модерация доступна только администратору. Войдите под служебным аккаунтом.");
      return;
    }
    await loadQueue();
  } catch (error) {
    renderErrorPanel(error.message || "Не удалось загрузить очередь модерации.");
  }
}
