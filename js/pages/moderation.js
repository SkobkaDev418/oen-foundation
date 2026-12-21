import { api, formatDate } from "../api.js";
import { escapeHtml, escapeAttr } from "../core.js";
import { renderArticlePreview } from "../preview.js";
import { renderContentDiff } from "../diff.js";

let root = null;
let queue = [];
let edits = [];
let nextNumber = 11;
let selectedId = null;
let selectedEditId = null;
let tab = "submissions";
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

function editListMarkup() {
  return edits
    .map(
      (edit) => `
        <button class="moderation-item${edit.id === selectedEditId ? " is-active" : ""}" type="button" data-edit-id="${edit.id}">
          <span class="moderation-item__title">${escapeHtml(edit.targetTitle || "Без названия")}</span>
          <span class="moderation-item__meta">${escapeHtml(edit.author)} · ${escapeHtml(formatDate(edit.createdAt, true))}</span>
          <span class="moderation-item__number">Правка · ${escapeHtml(String(edit.targetId).toUpperCase())}</span>
        </button>`
    )
    .join("");
}

function editDetailMarkup(edit) {
  const targetId = String(edit.targetId || "").toLowerCase();
  const index = String(edit.targetId || "").toUpperCase();
  const diff = renderContentDiff(edit.currentContent, edit.content);
  const preview = renderArticlePreview({
    ...edit.content,
    index,
    author: edit.author,
  });
  return `
    <div class="moderation-detail__head">
      <div>
        <p class="section-kicker">Правка ${escapeHtml(index)}</p>
        <h2>${escapeHtml(edit.targetTitle || "Без названия")}</h2>
        <p class="community-muted">Предложил: ${escapeHtml(edit.author)} · ${escapeHtml(formatDate(edit.createdAt, true))}</p>
      </div>
      <div class="moderation-detail__requested">
        <span class="status-pill status-pill--submitted">Правка</span>
        <span class="community-muted">Текущая версия не изменится до одобрения</span>
      </div>
    </div>
    <div class="moderation-edit-links">
      <a class="text-link" href="entity.html?id=${escapeAttr(targetId)}">Открыть текущее досье</a>
      <a class="text-link" href="history.html?id=${escapeAttr(targetId)}">История правок</a>
    </div>
    <section class="moderation-diff" aria-label="Изменения в правке">
      <h3>Что изменилось</h3>
      ${diff}
    </section>
    <details class="moderation-edit-preview">
      <summary>Предпросмотр предложенной версии</summary>
      <div class="moderation-preview">${preview}</div>
    </details>
    <div class="moderation-actions">
      <h3>Решение</h3>
      <div class="moderation-approve">
        <button class="btn btn--primary" type="button" id="edit-approve-button">Одобрить правку</button>
      </div>
      <details class="moderation-reject">
        <summary>Отклонить с комментарием</summary>
        <div class="ui-field">
          <label class="ui-label" for="edit-reject-reason">Причина для автора правки</label>
          <textarea class="ui-textarea" id="edit-reject-reason" rows="3" placeholder="Что нужно исправить или почему правка не проходит?"></textarea>
        </div>
        <button class="btn btn--ghost" type="button" id="edit-reject-button">Отклонить</button>
      </details>
      <p class="form-message" id="edit-moderation-message" role="alert" hidden></p>
    </div>`;
}

function tabsMarkup() {
  return `
    <div class="moderation-tabs" role="tablist" aria-label="Очереди модерации">
      <button class="moderation-tab${tab === "submissions" ? " is-active" : ""}" type="button" role="tab" aria-selected="${tab === "submissions"}" data-tab="submissions">
        Новые досье <span>${queue.length}</span>
      </button>
      <button class="moderation-tab${tab === "edits" ? " is-active" : ""}" type="button" role="tab" aria-selected="${tab === "edits"}" data-tab="edits">
        Правки <span>${edits.length}</span>
      </button>
    </div>`;
}

function emptyState(title, text) {
  return `
    <section class="community-panel community-panel--narrow">
      <p class="section-kicker">Очередь</p>
      <h2>${escapeHtml(title)}</h2>
      <p>${escapeHtml(text)}</p>
      <div class="form-actions">
        <a class="btn btn--primary" href="account.html">В кабинет</a>
      </div>
    </section>`;
}

function renderQueueContent() {
  if (!queue.length) {
    return emptyState("На модерации пусто", "Сейчас нет досье, ожидающих решения. Новые заявки появятся здесь автоматически после отправки автором.");
  }
  const current = queue.find((item) => item.id === selectedId) || queue[0];
  selectedId = current.id;
  return `
    <div class="moderation-layout">
      <aside class="moderation-list" aria-label="Очередь модерации">
        <div class="moderation-list__head">
          <p class="section-kicker">Очередь досье</p>
          <span class="community-muted">${queue.length} на проверке</span>
        </div>
        <div class="moderation-items">${listMarkup()}</div>
      </aside>
      <section class="moderation-detail" aria-label="Выбранное досье">
        ${detailMarkup(current)}
      </section>
    </div>`;
}

function renderEditsContent() {
  if (!edits.length) {
    return emptyState("Правок нет", "Зарегистрированные пользователи ещё не предложили изменений к опубликованным досье.");
  }
  const current = edits.find((item) => item.id === selectedEditId) || edits[0];
  selectedEditId = current.id;
  return `
    <div class="moderation-layout">
      <aside class="moderation-list" aria-label="Очередь правок">
        <div class="moderation-list__head">
          <p class="section-kicker">Очередь правок</p>
          <span class="community-muted">${edits.length} на проверке</span>
        </div>
        <div class="moderation-items">${editListMarkup()}</div>
      </aside>
      <section class="moderation-detail" aria-label="Выбранная правка">
        ${editDetailMarkup(current)}
      </section>
    </div>`;
}

function renderScreen() {
  root.innerHTML = `
    ${flash ? `<div class="form-message form-message--success" role="status">${escapeHtml(flash)}</div>` : ""}
    ${tabsMarkup()}
    ${tab === "edits" ? renderEditsContent() : renderQueueContent()}`;
  root.querySelectorAll("[data-tab]").forEach((button) => {
    button.addEventListener("click", () => {
      tab = button.dataset.tab === "edits" ? "edits" : "submissions";
      flash = "";
      renderScreen();
    });
  });
  root.querySelectorAll("[data-submission-id]").forEach((button) => {
    button.addEventListener("click", () => {
      selectedId = Number(button.dataset.submissionId);
      flash = "";
      renderScreen();
    });
  });
  root.querySelectorAll("[data-edit-id]").forEach((button) => {
    button.addEventListener("click", () => {
      selectedEditId = Number(button.dataset.editId);
      flash = "";
      renderScreen();
    });
  });
  if (tab === "edits") {
    const currentEdit = edits.find((item) => item.id === selectedEditId);
    if (currentEdit) bindEditDetail(currentEdit);
  } else {
    const currentSubmission = queue.find((item) => item.id === selectedId);
    if (currentSubmission) bindDetail(currentSubmission);
  }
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
      await loadAll();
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
      await loadAll();
    } catch (error) {
      message.hidden = false;
      message.className = "form-message form-message--error";
      message.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });
}

function bindEditDetail(edit) {
  const message = root.querySelector("#edit-moderation-message");
  root.querySelector("#edit-approve-button")?.addEventListener("click", async () => {
    const button = root.querySelector("#edit-approve-button");
    button.disabled = true;
    try {
      await api(`/admin/edits/${edit.id}/approve`, { method: "POST", body: {} });
      flash = `Правка досье ${String(edit.targetId).toUpperCase()} одобрена и опубликована.`;
      await loadAll();
    } catch (error) {
      message.hidden = false;
      message.className = "form-message form-message--error";
      message.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });

  root.querySelector("#edit-reject-button")?.addEventListener("click", async () => {
    const reason = root.querySelector("#edit-reject-reason")?.value.trim() || "";
    if (reason.length < 3) {
      message.hidden = false;
      message.className = "form-message form-message--error";
      message.textContent = "Укажите причину отклонения.";
      return;
    }
    const button = root.querySelector("#edit-reject-button");
    button.disabled = true;
    try {
      await api(`/admin/edits/${edit.id}/reject`, {
        method: "POST",
        body: { reason },
      });
      flash = `Правка досье ${String(edit.targetId).toUpperCase()} отклонена.`;
      await loadAll();
    } catch (error) {
      message.hidden = false;
      message.className = "form-message form-message--error";
      message.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });
}

async function loadAll() {
  const [submissions, editData] = await Promise.all([
    api("/admin/submissions"),
    api("/admin/edits"),
  ]);
  queue = submissions.submissions || [];
  nextNumber = submissions.nextNumber || 11;
  edits = editData.edits || [];
  if (selectedId && !queue.some((item) => item.id === selectedId)) {
    selectedId = null;
  }
  if (selectedEditId && !edits.some((item) => item.id === selectedEditId)) {
    selectedEditId = null;
  }
  renderScreen();
}

export async function init() {
  root = document.getElementById("moderation-root");
  if (!root) return;
  const requestedTab = new URLSearchParams(window.location.search).get("tab");
  if (requestedTab === "edits") tab = "edits";
  try {
    const me = await api("/auth/me");
    if (!me.user) {
      window.location.replace("account.html?next=moderation.html");
      return;
    }
    if (me.user.role !== "admin") {
      renderErrorPanel("Модерация доступна только администратору. Войдите под служебным аккаунтом.");
      return;
    }
    await loadAll();
    if (!requestedTab && !queue.length && edits.length) {
      tab = "edits";
      renderScreen();
    }
  } catch (error) {
    renderErrorPanel(error.message || "Не удалось загрузить очередь модерации.");
  }
}
