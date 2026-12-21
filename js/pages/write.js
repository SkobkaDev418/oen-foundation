import { api, uploadImage } from "../api.js";
import { getSite, getEntities, sortClasses, escapeHtml, escapeAttr } from "../core.js";
import { renderArticlePreview } from "../preview.js";

let root = null;
let siteData = null;
let currentUser = null;
let article = null;
let currentId = null;
let proposalMode = false;
let proposalTargetId = null;
let uploadBusy = false;
let dirty = false;
let previewTimer = 0;
const MAX_ATTACHMENTS = 10;

function setMessage(message, tone = "error") {
  const element = root?.querySelector("#editor-message");
  if (!element) return;
  element.textContent = message || "";
  element.className = `form-message${message ? ` form-message--${tone}` : ""}`;
  element.hidden = !message;
}

function optionsForClasses(selected) {
  return sortClasses(siteData.classes)
    .map(
      (cls) =>
        `<option value="${escapeAttr(cls.key)}"${cls.key === selected ? " selected" : ""}>${escapeHtml(cls.name)} — ${escapeHtml(cls.nameEn)}</option>`
    )
    .join("");
}

function optionsForAccess(selected) {
  return [...siteData.accessLevels]
    .sort((a, b) => Number(a.level) - Number(b.level))
    .map(
      (item) =>
        `<option value="${escapeAttr(item.level)}"${Number(item.level) === Number(selected) ? " selected" : ""}>Допуск ${escapeHtml(item.level)} — ${escapeHtml(item.label)}</option>`
    )
    .join("");
}

function incidentRowMarkup(incident = {}) {
  return `
    <article class="editor-incident">
      <div class="editor-repeater-head">
        <strong>Инцидент</strong>
        <button class="text-link" type="button" data-remove-incident>Удалить</button>
      </div>
      <div class="ui-grid ui-grid--three">
        <div class="ui-field">
          <label class="ui-label">Код</label>
          <input class="ui-input" data-field="code" type="text" value="${escapeAttr(incident.code || "")}" placeholder="Инцидент 011/1">
        </div>
        <div class="ui-field">
          <label class="ui-label">Дата</label>
          <input class="ui-input" data-field="date" type="text" value="${escapeAttr(incident.date || "")}" placeholder="21.12.2026">
        </div>
        <div class="ui-field">
          <label class="ui-label">Название</label>
          <input class="ui-input" data-field="title" type="text" value="${escapeAttr(incident.title || "")}" placeholder="Первый контакт">
        </div>
      </div>
      <div class="ui-field">
        <label class="ui-label">Текст инцидента</label>
        <textarea class="ui-textarea" data-field="text" rows="4">${escapeHtml(incident.text || "")}</textarea>
      </div>
      <div class="ui-grid ui-grid--two">
        <div class="ui-field">
          <label class="ui-label">Протокол</label>
          <textarea class="ui-textarea" data-field="protocol" rows="3">${escapeHtml(incident.protocol || "")}</textarea>
        </div>
        <div class="ui-field">
          <label class="ui-label">Итог</label>
          <textarea class="ui-textarea" data-field="result" rows="3">${escapeHtml(incident.result || "")}</textarea>
        </div>
      </div>
    </article>`;
}

function addendumRowMarkup(addendum = {}) {
  return `
    <article class="editor-addendum">
      <div class="editor-repeater-head">
        <strong>Дополнение</strong>
        <button class="text-link" type="button" data-remove-addendum>Удалить</button>
      </div>
      <div class="ui-grid ui-grid--two">
        <div class="ui-field">
          <label class="ui-label">Название</label>
          <input class="ui-input" data-field="title" type="text" value="${escapeAttr(addendum.title || "")}" placeholder="Примечание куратора">
        </div>
        <div class="ui-field">
          <label class="ui-label">Допуск</label>
          <select class="ui-select" data-field="access">${optionsForAccess(addendum.access || 2)}</select>
        </div>
      </div>
      <div class="ui-field">
        <label class="ui-label">Текст дополнения</label>
        <textarea class="ui-textarea" data-field="text" rows="4" placeholder="Абзацы разделяйте пустой строкой.">${escapeHtml((addendum.text || []).join("\n\n"))}</textarea>
      </div>
    </article>`;
}

function attachmentRowMarkup(attachment = {}) {
  const src = attachment.src || "";
  const caption = attachment.caption || "";
  const alt = attachment.alt || "";
  const credit = attachment.credit || "";
  const access = attachment.access || 2;
  const available = attachment.available !== false;
  return `
    <article class="editor-attachment" data-src="${escapeAttr(src)}" data-available="${available ? "true" : "false"}">
      <div class="editor-repeater-head">
        <strong>Фотоматериал</strong>
        <button class="text-link" type="button" data-remove-attachment>Удалить</button>
      </div>
      <div class="editor-attachment__body">
        <div class="editor-attachment__preview">
          ${src ? `<img src="${escapeAttr(src)}" alt="${escapeAttr(alt || caption)}" loading="lazy">` : '<span>Файл не загружен</span>'}
        </div>
        <div class="editor-attachment__fields">
          <div class="ui-field">
            <label class="ui-label">Подпись к фото</label>
            <textarea class="ui-textarea" data-field="caption" rows="2" placeholder="Что видно на снимке">${escapeHtml(caption)}</textarea>
          </div>
          <div class="ui-field">
            <label class="ui-label">Допуск</label>
            <select class="ui-select" data-field="access">${optionsForAccess(access)}</select>
          </div>
          <input type="hidden" data-field="alt" value="${escapeAttr(alt)}">
          <input type="hidden" data-field="credit" value="${escapeAttr(credit)}">
        </div>
      </div>
    </article>`;
}

function listFromText(value, splitByBlankLine = false) {
  return String(value || "")
    .split(splitByBlankLine ? /\n\s*\n/ : /\n/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function collectIncidents() {
  return [...root.querySelectorAll(".editor-incident")].map((card) => {
    const value = (field) => card.querySelector(`[data-field="${field}"]`)?.value.trim() || "";
    return {
      code: value("code"),
      date: value("date"),
      title: value("title"),
      text: value("text"),
      protocol: value("protocol"),
      result: value("result"),
    };
  });
}

function collectAddenda() {
  return [...root.querySelectorAll(".editor-addendum")].map((card) => {
    const value = (field) => card.querySelector(`[data-field="${field}"]`)?.value.trim() || "";
    return {
      title: value("title"),
      access: Number(card.querySelector('[data-field="access"]')?.value || 1),
      text: listFromText(value("text"), true),
    };
  });
}

function collectAttachments() {
  return [...root.querySelectorAll(".editor-attachment")].map((card) => {
    const field = (name) => card.querySelector(`[data-field="${name}"]`)?.value.trim() || "";
    return {
      type: "photo",
      src: card.dataset.src || "",
      alt: field("alt"),
      caption: field("caption"),
      credit: field("credit"),
      access: Number(card.querySelector('[data-field="access"]')?.value || 2),
      available: card.dataset.available !== "false",
    };
  });
}

function collectData() {
  const form = root.querySelector("#editor-form");
  if (!form) return {};
  const field = (name) => form.elements[name]?.value.trim() || "";
  const requestedRaw = field("requestedNumber");
  const requestedNumber = requestedRaw ? Number(requestedRaw) : null;
  return {
    title: field("title"),
    summary: field("summary"),
    classKey: form.elements.classKey?.value || "shift",
    access: Number(form.elements.access?.value || 1),
    tags: field("tags")
      .split(/[,\n]/)
      .map((tag) => tag.trim().replace(/^#/, ""))
      .filter(Boolean),
    status: field("status"),
    discovered: field("discovered"),
    location: field("location"),
    curator: field("curator"),
    coverStory: field("coverStory"),
    description: listFromText(form.elements.description?.value || "", true),
    containment: listFromText(form.elements.containment?.value || "", false),
    incidents: collectIncidents(),
    addenda: collectAddenda(),
    attachments: collectAttachments(),
    requestedNumber: Number.isFinite(requestedNumber) ? requestedNumber : null,
  };
}

function previewEntity() {
  const data = collectData();
  const index = article?.number || proposalMode
    ? article.index
    : data.requestedNumber
      ? `OEN-${String(data.requestedNumber).padStart(3, "0")}`
      : "OEN-???";
  return {
    ...data,
    index,
    author: proposalMode ? article?.author || "" : currentUser?.username || "",
    listed: true,
  };
}

function updatePreview() {
  const target = root?.querySelector("#editor-preview");
  if (!target) return;
  target.innerHTML = renderArticlePreview(previewEntity());
}

function schedulePreview() {
  dirty = true;
  window.clearTimeout(previewTimer);
  previewTimer = window.setTimeout(updatePreview, 180);
}

function renderEditorPage() {
  const content = article?.content || {};
  const isEditing = Boolean(article);
  const rejectedNote =
    article?.status === "rejected" && article.moderationNote
      ? `<div class="editor-note editor-note--rejected"><strong>Досье отклонено.</strong> ${escapeHtml(article.moderationNote)} Исправьте текст и отправьте снова.</div>`
      : "";
  const proposalNote = proposalMode
    ? `<div class="editor-note"><strong>Предложенная правка.</strong> Она не изменит опубликованную версию, пока модератор не одобрит изменения.</div>`
    : "";
  const title = content.title || "";
  const summary = content.summary || "";
  const status = content.status || "Активен";
  const discovered = content.discovered || "";
  const location = content.location || "";
  const curator = content.curator || `Куратор — ${currentUser.username}`;
  const coverStory = content.coverStory || "";
  const tags = (content.tags || []).join(", ");
  const description = (content.description || []).join("\n\n");
  const containment = (content.containment || []).join("\n");
  const requestedNumber = article?.requestedNumber || "";
  const passportGridClass = proposalMode ? "ui-grid ui-grid--two" : "ui-grid ui-grid--three";

  root.innerHTML = `
    ${rejectedNote}
    ${proposalNote}
    <div class="editor-layout">
      <div class="editor-main">
        <form id="editor-form" class="editor-form" novalidate>
          <section class="editor-card">
            <header class="editor-card__head">
              <p class="section-kicker">01 / Паспорт</p>
              <h2>${proposalMode ? `Правка досье ${escapeHtml(article.index)}` : isEditing ? "Редактирование досье" : "Новое досье"}</h2>
              <p>Метаданные, которые попадут в шапку и боковую панель.</p>
            </header>
            <div class="ui-field">
              <label class="ui-label" for="article-title">Название</label>
              <input class="ui-input" id="article-title" name="title" type="text" value="${escapeAttr(title)}" placeholder="Например: Тихий гость" required>
            </div>
            <div class="ui-field">
              <label class="ui-label" for="article-summary">Краткое описание</label>
              <textarea class="ui-textarea" id="article-summary" name="summary" rows="3" placeholder="Одно-два предложения для карточки в реестре.">${escapeHtml(summary)}</textarea>
            </div>
            <div class="${passportGridClass}">
              <div class="ui-field">
                <label class="ui-label" for="article-class">Класс угрозы</label>
                <select class="ui-select" id="article-class" name="classKey">${optionsForClasses(content.classKey || "shift")}</select>
              </div>
              <div class="ui-field">
                <label class="ui-label" for="article-access">Допуск</label>
                <select class="ui-select" id="article-access" name="access">${optionsForAccess(content.access || 1)}</select>
              </div>
              ${
                proposalMode
                  ? ""
                  : `<div class="ui-field">
                       <label class="ui-label" for="article-requested-number">Желаемый номер</label>
                       <input class="ui-input" id="article-requested-number" name="requestedNumber" type="number" min="11" max="9999" value="${escapeAttr(requestedNumber)}" placeholder="авто">
                       <span class="ui-hint">Необязательно: номер присвоит модератор.</span>
                     </div>`
              }
            </div>
            <div class="ui-grid ui-grid--two">
              <div class="ui-field">
                <label class="ui-label" for="article-tags">Метки</label>
                <input class="ui-input" id="article-tags" name="tags" type="text" value="${escapeAttr(tags)}" placeholder="дверь, шум, наблюдение">
              </div>
              <div class="ui-field">
                <label class="ui-label" for="article-status">Статус</label>
                <input class="ui-input" id="article-status" name="status" type="text" value="${escapeAttr(status)}" placeholder="Активен">
              </div>
            </div>
            <div class="ui-grid ui-grid--three">
              <div class="ui-field">
                <label class="ui-label" for="article-discovered">Обнаружен</label>
                <input class="ui-input" id="article-discovered" name="discovered" type="text" value="${escapeAttr(discovered)}" placeholder="21 декабря 2026">
              </div>
              <div class="ui-field">
                <label class="ui-label" for="article-location">Место</label>
                <input class="ui-input" id="article-location" name="location" type="text" value="${escapeAttr(location)}" placeholder="Ольховск, сектор B">
              </div>
              <div class="ui-field">
                <label class="ui-label" for="article-curator">Куратор</label>
                <input class="ui-input" id="article-curator" name="curator" type="text" value="${escapeAttr(curator)}" placeholder="Куратор — имя">
              </div>
            </div>
            <div class="ui-field">
              <label class="ui-label" for="article-cover-story">Легенда прикрытия</label>
              <input class="ui-input" id="article-cover-story" name="coverStory" type="text" value="${escapeAttr(coverStory)}" placeholder="Официальная версия событий.">
            </div>
          </section>

          <section class="editor-card">
            <header class="editor-card__head">
              <p class="section-kicker">02 / Описание</p>
              <h2>Что это такое</h2>
              <p>Основной текст досье. Абзацы разделяйте пустой строкой.</p>
            </header>
            <div class="ui-field">
              <label class="ui-label" for="article-description">Описание</label>
              <textarea class="ui-textarea" id="article-description" name="description" rows="11" placeholder="OEN-011 — ...">${escapeHtml(description)}</textarea>
            </div>
          </section>

          <section class="editor-card">
            <header class="editor-card__head">
              <p class="section-kicker">03 / Содержание</p>
              <h2>Условия содержания</h2>
              <p>Одно условие — одна строка. Модератор проверит формулировки перед публикацией.</p>
            </header>
            <div class="ui-field">
              <label class="ui-label" for="article-containment">Условия содержания</label>
              <textarea class="ui-textarea" id="article-containment" name="containment" rows="7" placeholder="Не подходить ближе трёх метров.&#10;Хранить в закрытом контуре.">${escapeHtml(containment)}</textarea>
            </div>
          </section>

          <section class="editor-card">
            <header class="editor-card__head">
              <p class="section-kicker">04 / Инциденты</p>
              <h2>Протоколы инцидентов</h2>
              <p>Необязательно. Добавьте записи, если хотите показать историю объекта.</p>
            </header>
            <div id="incidents-list" class="editor-repeater-list">
              ${(content.incidents || []).map(incidentRowMarkup).join("")}
            </div>
            <button class="btn btn--ghost btn--small" id="add-incident" type="button">Добавить инцидент</button>
          </section>

          <section class="editor-card">
            <header class="editor-card__head">
              <p class="section-kicker">05 / Дополнения</p>
              <h2>Дополнения</h2>
              <p>Необязательно. Служебные записки, показания и примечания.</p>
            </header>
            <div id="addenda-list" class="editor-repeater-list">
              ${(content.addenda || []).map(addendumRowMarkup).join("")}
            </div>
            <button class="btn btn--ghost btn--small" id="add-addendum" type="button">Добавить дополнение</button>
          </section>

          <section class="editor-card">
            <header class="editor-card__head">
              <p class="section-kicker">06 / Фотоматериалы</p>
              <h2>Фотографии</h2>
              <p>Можно добавить несколько снимков. Подпись обязательна у каждой фотографии.</p>
            </header>
            <div id="attachments-list" class="editor-repeater-list">
              ${(content.attachments || []).map(attachmentRowMarkup).join("")}
            </div>
            <div class="editor-upload">
              <label class="btn btn--ghost btn--small" for="attachment-files">Добавить фото</label>
              <input class="editor-upload__input" id="attachment-files" type="file" accept="image/jpeg,image/png,image/webp" multiple>
              <span class="ui-hint">JPG, PNG или WebP, до 8 МБ за файл. Подписи можно изменить после загрузки.</span>
            </div>
          </section>

          <p class="form-message" id="editor-message" role="status" hidden></p>
          <div class="editor-actions">
            ${
              proposalMode
                ? `<a class="btn btn--ghost" href="entity.html?id=${escapeAttr(article.id)}">К досье</a>
                   <a class="btn btn--ghost" href="history.html?id=${escapeAttr(article.id)}">История</a>
                   <button class="btn btn--primary" id="save-draft" type="submit">Отправить правку</button>`
                : `<a class="btn btn--ghost" href="account.html">В кабинет</a>
                   <button class="btn btn--primary" id="save-draft" type="submit">Сохранить черновик</button>
                   <button class="btn btn--ghost" id="submit-moderation" type="button">Отправить на модерацию</button>`
            }
          </div>
        </form>
      </div>

      <aside class="editor-preview-wrap" aria-label="Предпросмотр досье">
        <div class="editor-preview-bar">
          <span>Предпросмотр</span>
          <span>без цензуры</span>
        </div>
        <div id="editor-preview" class="editor-preview"></div>
      </aside>
    </div>`;
}

function setSaving(saving) {
  root.querySelectorAll("#save-draft, #submit-moderation").forEach((button) => {
    button.disabled = saving;
  });
  const fileInput = root.querySelector("#attachment-files");
  if (fileInput) fileInput.disabled = saving || uploadBusy;
}

async function persist(submit) {
  const form = root.querySelector("#editor-form");
  if (!form) return;
  const data = collectData();
  setMessage("");
  setSaving(true);
  try {
    if (proposalMode) {
      delete data.requestedNumber;
      await api("/edits", {
        method: "POST",
        body: { targetId: proposalTargetId, ...data },
      });
      dirty = false;
      setMessage("Правка отправлена на модерацию. После одобрения она появится в истории досье.", "success");
      window.setTimeout(() => {
        window.location.href = "account.html";
      }, 700);
      return;
    }
    const response = currentId
      ? await api(`/articles/${currentId}`, { method: "PUT", body: data })
      : await api("/articles", { method: "POST", body: data });
    currentId = response.article.id;
    article = response.article;
    if (submit) {
      await api(`/articles/${currentId}/submit`, { method: "POST", body: {} });
      dirty = false;
      setMessage("Досье отправлено на модерацию. Перенаправляем в кабинет…", "success");
      window.setTimeout(() => {
        window.location.href = "account.html";
      }, 650);
      return;
    }
    dirty = false;
    window.history.replaceState(null, "", `write.html?id=${currentId}`);
    setMessage("Черновик сохранён.", "success");
    updatePreview();
  } catch (error) {
    setMessage(error.message || "Не удалось сохранить досье.");
  } finally {
    setSaving(false);
  }
}

function bindEvents() {
  const form = root.querySelector("#editor-form");
  if (!form) return;
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    persist(false);
  });
  form.addEventListener("input", schedulePreview);
  form.addEventListener("change", schedulePreview);
  root.querySelector("#submit-moderation")?.addEventListener("click", () => persist(true));

  root.querySelector("#add-incident")?.addEventListener("click", () => {
    root.querySelector("#incidents-list")?.insertAdjacentHTML("beforeend", incidentRowMarkup());
    schedulePreview();
  });
  root.querySelector("#add-addendum")?.addEventListener("click", () => {
    root.querySelector("#addenda-list")?.insertAdjacentHTML("beforeend", addendumRowMarkup());
    schedulePreview();
  });
  root.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    if (target.closest("[data-remove-incident]")) {
      target.closest(".editor-incident")?.remove();
      schedulePreview();
    }
    if (target.closest("[data-remove-addendum]")) {
      target.closest(".editor-addendum")?.remove();
      schedulePreview();
    }
    if (target.closest("[data-remove-attachment]")) {
      target.closest(".editor-attachment")?.remove();
      schedulePreview();
    }
  });

  const fileInput = root.querySelector("#attachment-files");
  fileInput?.addEventListener("change", async () => {
    const files = [...fileInput.files];
    if (!files.length || uploadBusy) return;
    uploadBusy = true;
    fileInput.disabled = true;
    try {
      let added = 0;
      for (const file of files) {
        if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
          setMessage("Можно загрузить только JPG, PNG или WebP.");
          continue;
        }
        if (file.size > 8 * 1024 * 1024) {
          setMessage("Фотография больше 8 МБ. Уменьшите файл и попробуйте снова.");
          continue;
        }
        const currentCount = root.querySelectorAll(".editor-attachment").length;
        if (currentCount >= MAX_ATTACHMENTS) {
          setMessage(`К досье можно прикрепить не больше ${MAX_ATTACHMENTS} фотографий.`);
          break;
        }
        try {
          setMessage("Загружаем фотографию…", "success");
          const upload = await uploadImage(file);
          root.querySelector("#attachments-list")?.insertAdjacentHTML(
            "beforeend",
            attachmentRowMarkup({
              src: upload.url,
              caption: "",
              alt: "",
              credit: `Фото: ${currentUser.username}`,
              access: Number(root.querySelector("#article-access")?.value || 2),
              available: true,
            })
          );
          added += 1;
          schedulePreview();
        } catch (error) {
          setMessage(error.message || "Не удалось загрузить фотографию.");
        }
      }
      if (added) {
        setMessage("Фото загружены. Добавьте подписи к снимкам.", "success");
        const lastCaption = [...root.querySelectorAll(".editor-attachment")].at(-1)?.querySelector('[data-field="caption"]');
        lastCaption?.focus();
      }
    } finally {
      uploadBusy = false;
      fileInput.value = "";
      fileInput.disabled = false;
      updatePreview();
    }
  });

  window.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      persist(false);
    }
  });
  window.addEventListener("beforeunload", (event) => {
    if (!dirty) return;
    event.preventDefault();
    event.returnValue = "";
  });
}

function renderUnavailable(message) {
  root.innerHTML = `
    <section class="community-panel community-panel--narrow">
      <p class="section-kicker">Редактор</p>
      <h2>Досье недоступно</h2>
      <p>${escapeHtml(message)}</p>
      <div class="form-actions">
        <a class="btn btn--primary" href="account.html">Вернуться в кабинет</a>
      </div>
    </section>`;
}

export async function init() {
  root = document.getElementById("editor-root");
  if (!root) return;
  siteData = getSite();
  const isEditPage = document.body.dataset.page === "edit";
  try {
    const me = await api("/auth/me");
    if (!me.user) {
      const currentPage = isEditPage ? "edit.html" : "write.html";
      window.location.replace(
        `account.html?next=${encodeURIComponent(`${currentPage}${window.location.search}`)}`
      );
      return;
    }
    currentUser = me.user;
    const params = new URLSearchParams(window.location.search);
    const idParam = params.get("id");
    if (isEditPage) {
      const targetId = (idParam || "").trim().toLowerCase();
      if (!targetId) {
        renderUnavailable("Не указано досье для правки.");
        return;
      }
      const target = getEntities().find(
        (entity) =>
          String(entity.id || "").toLowerCase() === targetId ||
          String(entity.index || "").toLowerCase() === targetId
      );
      if (!target) {
        renderUnavailable("Опубликованное досье не найдено. Возможно, оно ещё не опубликовано.");
        return;
      }
      proposalMode = true;
      proposalTargetId = target.id;
      article = {
        id: target.id,
        index: target.index,
        number: Number(String(target.index || "").replace(/^OEN-/, "")) || null,
        status: "published",
        author: target.author || "",
        content: {
          title: target.title || "",
          summary: target.summary || "",
          classKey: target.classKey || "shift",
          access: Number(target.access || 1),
          tags: target.tags || [],
          status: target.status || "Активен",
          discovered: target.discovered || "",
          location: target.location || "",
          curator: target.curator || "",
          coverStory: target.coverStory || "",
          description: target.description || [],
          containment: target.containment || [],
          incidents: target.incidents || [],
          addenda: target.addenda || [],
          attachments: target.attachments || [],
        },
      };
      currentId = null;
      document.title = `Правка ${target.index || target.id} — OEN Foundation`;
    } else if (idParam) {
      const data = await api(`/articles/${encodeURIComponent(idParam)}`);
      article = data.article;
      currentId = article.id;
      if (article.author !== currentUser.username && currentUser.role !== "admin") {
        renderUnavailable("Чужое досье недоступно для редактирования.");
        return;
      }
      if (article.status !== "draft" && article.status !== "rejected") {
        renderUnavailable("Досье уже отправлено или опубликовано и недоступно для правки.");
        return;
      }
    }
    renderEditorPage();
    bindEvents();
    updatePreview();
  } catch (error) {
    renderUnavailable(error.message || "Не удалось загрузить редактор.");
  }
}
