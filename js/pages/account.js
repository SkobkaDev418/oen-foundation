import { api, formatDate, safeNextPath } from "../api.js";
import { escapeHtml } from "../core.js";

const STATUS_LABELS = {
  draft: "Черновик",
  submitted: "На модерации",
  rejected: "Отклонено",
  published: "Опубликовано",
};

const EDIT_STATUS_LABELS = {
  pending: "На модерации",
  approved: "Одобрено",
  rejected: "Отклонено",
};

const EDIT_STATUS_TONES = {
  pending: "submitted",
  approved: "published",
  rejected: "rejected",
};

let root = null;

function setMessage(element, message, tone = "error") {
  if (!element) return;
  element.textContent = message || "";
  element.className = `form-message${message ? ` form-message--${tone}` : ""}`;
  element.hidden = !message;
}

function roleLabel(role) {
  return role === "admin" ? "Модератор" : "Автор";
}

function renderFatal(error) {
  root.innerHTML = `
    <section class="community-panel community-panel--narrow">
      <p class="section-kicker">Сбой связи</p>
      <h2>Кабинет недоступен</h2>
      <p>${escapeHtml(error?.message || "Не удалось связаться с сервером аккаунтов.")}</p>
      <div class="form-actions">
        <a class="btn btn--primary" href="index.html">На главную</a>
      </div>
    </section>`;
}

function renderSetup(status, next) {
  if (!status.setupAvailable) {
    root.innerHTML = `
      <section class="community-panel community-panel--narrow">
        <p class="section-kicker">Первый запуск</p>
        <h2>Нужна настройка сервера</h2>
        <p>Аккаунт администратора ещё не создан, но код первичной настройки не задан. Проверьте конфигурацию бэкенда.</p>
      </section>`;
    return;
  }
  root.innerHTML = `
    <section class="community-panel community-panel--narrow">
      <p class="section-kicker">Первый запуск</p>
      <h2>Создайте администратора</h2>
      <p>Это одноразовый шаг. Введите код первичной настройки и данные будущего модератора. После создания код перестанет действовать.</p>
      <form id="setup-form" class="community-form" novalidate>
        <div class="ui-field">
          <label class="ui-label" for="setup-token">Код первичной настройки</label>
          <input class="ui-input" id="setup-token" name="token" type="password" autocomplete="off" required>
        </div>
        <div class="ui-field">
          <label class="ui-label" for="setup-username">Имя администратора</label>
          <input class="ui-input" id="setup-username" name="username" type="text" autocomplete="username" required minlength="3" maxlength="24" value="Skobka">
        </div>
        <div class="ui-grid ui-grid--two">
          <div class="ui-field">
            <label class="ui-label" for="setup-password">Пароль</label>
            <input class="ui-input" id="setup-password" name="password" type="password" autocomplete="new-password" required minlength="8" maxlength="128">
          </div>
          <div class="ui-field">
            <label class="ui-label" for="setup-password-confirm">Повторите пароль</label>
            <input class="ui-input" id="setup-password-confirm" name="passwordConfirm" type="password" autocomplete="new-password" required minlength="8" maxlength="128">
          </div>
        </div>
        <p class="form-message" id="setup-message" role="alert" hidden></p>
        <div class="form-actions">
          <button class="btn btn--primary" type="submit">Создать администратора</button>
        </div>
      </form>
    </section>`;

  const form = root.querySelector("#setup-form");
  const message = root.querySelector("#setup-message");
  form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const token = form.elements.token.value.trim();
    const username = form.elements.username.value.trim();
    const password = form.elements.password.value;
    const passwordConfirm = form.elements.passwordConfirm.value;
    if (!token || !username || !password) {
      setMessage(message, "Заполните все поля.");
      return;
    }
    if (password !== passwordConfirm) {
      setMessage(message, "Пароли не совпадают.");
      return;
    }
    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true;
    setMessage(message, "");
    try {
      const data = await api("/setup/admin", {
        method: "POST",
        body: { token, username, password },
      });
      if (next) {
        window.location.href = next;
        return;
      }
      await renderDashboard(data.user);
    } catch (error) {
      setMessage(message, error.message);
    } finally {
      submit.disabled = false;
    }
  });
}

function renderAuth(activeMode, next) {
  const isRegister = activeMode === "register";
  root.innerHTML = `
    <section class="community-panel community-panel--narrow auth-panel">
      <p class="section-kicker">Терминал авторов</p>
      <h2>${isRegister ? "Регистрация" : "Вход в кабинет"}</h2>
      <p class="community-lead">${
        isRegister
          ? "Создайте аккаунт, чтобы писать досье и отправлять их на модерацию."
          : "Введите имя и пароль, чтобы открыть свои досье и черновики."
      }</p>
      <div class="auth-tabs" role="tablist" aria-label="Вход или регистрация">
        <button class="auth-tab${isRegister ? "" : " is-active"}" type="button" data-auth-mode="login" role="tab" aria-selected="${!isRegister}">Вход</button>
        <button class="auth-tab${isRegister ? " is-active" : ""}" type="button" data-auth-mode="register" role="tab" aria-selected="${isRegister}">Регистрация</button>
      </div>
      <form id="auth-form" class="community-form" novalidate>
        <div class="ui-field">
          <label class="ui-label" for="auth-username">Имя пользователя</label>
          <input class="ui-input" id="auth-username" name="username" type="text" autocomplete="username" required minlength="3" maxlength="24" spellcheck="false">
        </div>
        <div class="ui-field">
          <label class="ui-label" for="auth-password">Пароль</label>
          <input class="ui-input" id="auth-password" name="password" type="password" autocomplete="${isRegister ? "new-password" : "current-password"}" required minlength="8" maxlength="128">
        </div>
        ${
          isRegister
            ? `<div class="ui-field">
                <label class="ui-label" for="auth-password-confirm">Повторите пароль</label>
                <input class="ui-input" id="auth-password-confirm" name="passwordConfirm" type="password" autocomplete="new-password" required minlength="8" maxlength="128">
              </div>`
            : ""
        }
        <p class="form-message" id="auth-message" role="alert" hidden></p>
        <div class="form-actions">
          <button class="btn btn--primary" type="submit">${isRegister ? "Создать аккаунт" : "Войти"}</button>
        </div>
      </form>
      <p class="community-fineprint">Аккаунт нужен только для авторства и модерации. Пароль хранится на сервере в виде криптографического хеша и не возвращается через API.</p>
    </section>`;

  root.querySelectorAll("[data-auth-mode]").forEach((button) => {
    button.addEventListener("click", () => renderAuth(button.dataset.authMode, next));
  });

  const form = root.querySelector("#auth-form");
  const message = root.querySelector("#auth-message");
  form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const username = form.elements.username.value.trim();
    const password = form.elements.password.value;
    if (!username || !password) {
      setMessage(message, "Введите имя и пароль.");
      return;
    }
    if (isRegister && password !== form.elements.passwordConfirm.value) {
      setMessage(message, "Пароли не совпадают.");
      return;
    }
    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true;
    setMessage(message, "");
    try {
      const data = await api(isRegister ? "/auth/register" : "/auth/login", {
        method: "POST",
        body: { username, password },
      });
      if (next) {
        window.location.href = next;
        return;
      }
      await renderDashboard(data.user);
    } catch (error) {
      setMessage(message, error.message);
    } finally {
      submit.disabled = false;
    }
  });
}

function articleRowMarkup(article) {
  const status = article.status;
  const label = STATUS_LABELS[status] || status;
  const number = article.number
    ? `OEN-${String(article.number).padStart(3, "0")}`
    : article.requestedNumber
      ? `желаемый OEN-${String(article.requestedNumber).padStart(3, "0")}`
      : "номер ещё не присвоен";
  const title = escapeHtml(article.title || "Без названия");
  const titleMarkup =
    status === "published" && article.index
      ? `<a href="entity.html?id=${encodeURIComponent(article.index)}">${title}</a>`
      : title;
  const actions =
    status === "draft" || status === "rejected"
      ? `<a class="text-link" href="write.html?id=${article.id}">${status === "rejected" ? "Исправить" : "Открыть редактор"}</a>`
      : status === "published" && article.index
        ? `<a class="text-link" href="entity.html?id=${encodeURIComponent(`oen-${String(article.number).padStart(3, "0")}`)}">Открыть досье <span aria-hidden="true">→</span></a>`
        : '<span class="community-muted">Ожидает решения модератора</span>';
  const note =
    status === "rejected" && article.moderationNote
      ? `<p class="dossier-row__note"><strong>Комментарий модератора:</strong> ${escapeHtml(article.moderationNote)}</p>`
      : "";
  return `
    <article class="dossier-row">
      <div class="dossier-row__head">
        <span class="status-pill status-pill--${escapeHtml(status)}">${escapeHtml(label)}</span>
        <span class="dossier-row__number">${escapeHtml(number)}</span>
      </div>
      <h3 class="dossier-row__title">${titleMarkup}</h3>
      <p class="dossier-row__meta">Обновлено ${escapeHtml(formatDate(article.updatedAt, true))}${
        article.submittedAt ? ` · отправлено ${escapeHtml(formatDate(article.submittedAt, true))}` : ""
      }</p>
      ${note}
      <div class="dossier-row__actions">${actions}</div>
    </article>`;
}

function editRowMarkup(edit) {
  const status = edit.status;
  const label = EDIT_STATUS_LABELS[status] || status;
  const tone = EDIT_STATUS_TONES[status] || "draft";
  const targetId = String(edit.targetId || "").toLowerCase();
  const title = escapeHtml(edit.title || "Без названия");
  const noTarget = status === "pending" ? 'Ожидает решения модератора' : "";
  const note =
    status === "rejected" && edit.moderationNote
      ? `<p class="dossier-row__note"><strong>Комментарий модератора:</strong> ${escapeHtml(edit.moderationNote)}</p>`
      : "";
  const actions =
    status === "approved"
      ? `<a class="text-link" href="history.html?id=${encodeURIComponent(targetId)}">Открыть историю <span aria-hidden="true">→</span></a>`
      : status === "rejected"
        ? `<a class="text-link" href="edit.html?id=${encodeURIComponent(targetId)}">Исправить и предложить снова</a>`
        : `<span class="community-muted">${escapeHtml(noTarget)}</span>`;
  return `
    <article class="dossier-row">
      <div class="dossier-row__head">
        <span class="status-pill status-pill--${tone}">${escapeHtml(label)}</span>
        <span class="dossier-row__number">${escapeHtml(targetId.toUpperCase())}</span>
      </div>
      <h3 class="dossier-row__title">${title}</h3>
      <p class="dossier-row__meta">Отправлено ${escapeHtml(formatDate(edit.createdAt, true))}${
        edit.decidedAt ? ` · решение ${escapeHtml(formatDate(edit.decidedAt, true))}` : ""
      }</p>
      ${note}
      <div class="dossier-row__actions">${actions}</div>
    </article>`;
}

async function renderDashboard(user) {
  let articles = [];
  let loadError = "";
  let edits = [];
  let editsError = "";
  try {
    const data = await api("/articles/mine");
    articles = data.articles || [];
  } catch (error) {
    loadError = error.message;
  }
  try {
    const data = await api("/edits/mine");
    edits = data.edits || [];
  } catch (error) {
    editsError = error.message;
  }

  const isAdmin = user.role === "admin";
  root.innerHTML = `
    <div class="dashboard-layout">
      <section class="community-panel dashboard-panel">
        <div class="dashboard-head">
          <div>
            <p class="section-kicker">Личный терминал</p>
            <h2>Здравствуйте, ${escapeHtml(user.username)}</h2>
            <p class="community-lead"><span class="status-pill status-pill--${isAdmin ? "published" : "draft"}">${escapeHtml(roleLabel(user.role))}</span> Здесь ваши черновики, отправленные досье и опубликованные работы.</p>
          </div>
          <div class="dashboard-actions">
            <a class="btn btn--primary" href="write.html">Написать статью <span aria-hidden="true">→</span></a>
            ${isAdmin ? '<a class="btn btn--ghost" href="moderation.html">Модерация</a>' : ""}
            <button class="btn btn--ghost" type="button" id="logout-button">Выйти</button>
          </div>
        </div>
        ${
          loadError
            ? `<p class="form-message form-message--error">${escapeHtml(loadError)}</p>`
            : `<div class="dossier-list">${
                articles.length
                  ? articles.map(articleRowMarkup).join("")
                  : '<div class="empty-state empty-state--inline"><span class="empty-state__mark" aria-hidden="true">+</span><h3>Пока ни одной статьи</h3><p>Начните с черновика: опишите объект, условия содержания и при желании добавьте инциденты.</p><a class="btn btn--primary" href="write.html">Создать досье</a></div>'
              }</div>`
        }
        <div class="dashboard-edits">
          <div class="dashboard-edits__head">
            <p class="section-kicker">Вики-правки</p>
            <h3>Мои предложенные правки</h3>
            <p class="community-fineprint">Изменения чужих досье попадают в модерацию и не меняют статью до одобрения.</p>
          </div>
          ${
            editsError
              ? `<p class="form-message form-message--error">${escapeHtml(editsError)}</p>`
              : edits.length
                ? `<div class="dossier-list">${edits.map(editRowMarkup).join("")}</div>`
                : '<p class="notice notice--inline">Вы ещё не предлагали правок. Откройте любое досье и нажмите «Предложить правку».</p>'
          }
        </div>
      </section>

      <section class="community-panel">
        <p class="section-kicker">Настройки</p>
        <h2>Сменить пароль</h2>
        <details class="account-details">
          <summary>Открыть форму смены пароля</summary>
          <form id="password-form" class="community-form" novalidate>
            <div class="ui-field">
              <label class="ui-label" for="current-password">Текущий пароль</label>
              <input class="ui-input" id="current-password" name="currentPassword" type="password" autocomplete="current-password" required>
            </div>
            <div class="ui-field">
              <label class="ui-label" for="new-password">Новый пароль</label>
              <input class="ui-input" id="new-password" name="newPassword" type="password" autocomplete="new-password" required minlength="8" maxlength="128">
            </div>
            <div class="ui-field">
              <label class="ui-label" for="new-password-confirm">Повторите новый пароль</label>
              <input class="ui-input" id="new-password-confirm" name="newPasswordConfirm" type="password" autocomplete="new-password" required minlength="8" maxlength="128">
            </div>
            <p class="form-message" id="password-message" role="alert" hidden></p>
            <div class="form-actions">
              <button class="btn btn--ghost" type="submit">Изменить пароль</button>
            </div>
          </form>
        </details>
        <p class="community-fineprint">Пароль можно сменить в любой момент. После смены остальные сессии этого аккаунта закрываются.</p>
      </section>
    </div>`;

  root.querySelector("#logout-button")?.addEventListener("click", async () => {
    await api("/auth/logout", { method: "POST", body: {} });
    renderAuth("login", null);
  });

  const passwordForm = root.querySelector("#password-form");
  const passwordMessage = root.querySelector("#password-message");
  passwordForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const currentPassword = passwordForm.elements.currentPassword.value;
    const newPassword = passwordForm.elements.newPassword.value;
    if (newPassword !== passwordForm.elements.newPasswordConfirm.value) {
      setMessage(passwordMessage, "Новые пароли не совпадают.");
      return;
    }
    const submit = passwordForm.querySelector('button[type="submit"]');
    submit.disabled = true;
    setMessage(passwordMessage, "");
    try {
      await api("/auth/change-password", {
        method: "POST",
        body: { currentPassword, newPassword },
      });
      setMessage(passwordMessage, "Пароль изменён. Остальные сессии закрыты.", "success");
      passwordForm.reset();
    } catch (error) {
      setMessage(passwordMessage, error.message);
    } finally {
      submit.disabled = false;
    }
  });
}

export async function init() {
  root = document.getElementById("account-root");
  if (!root) return;
  const params = new URLSearchParams(window.location.search);
  const next = safeNextPath(params.get("next"));
  const requestedMode = params.get("mode") === "register" ? "register" : "login";

  try {
    const status = await api("/setup/status");
    if (status.needsAdmin) {
      renderSetup(status, next);
      return;
    }
    const data = await api("/auth/me");
    if (data.user) {
      await renderDashboard(data.user);
    } else {
      renderAuth(requestedMode, next);
    }
  } catch (error) {
    renderFatal(error);
  }
}
