import {
  getSite,
  getEntities,
  getListedEntities,
  getClearance,
  getAccessLevel,
  getClass,
  sortClasses,
  sortEntitiesByIndex,
  entityOrder,
  similarEntities,
  relatedEntities,
  escapeHtml,
  escapeAttr,
} from "../core.js";
import {
  renderAccessBadge,
  renderClassBadge,
  renderTagList,
} from "../components.js";
import { redactText, gapBetween, levelGapWord } from "../redact.js";

function breadcrumbs(entity) {
  const current = entity
    ? `<span aria-current="page">${escapeHtml(entity.index)}</span>`
    : '<span aria-current="page">Объект не найден</span>';
  return `
    <nav class="breadcrumbs" aria-label="Хлебные крошки">
      <a href="index.html">Главная</a>
      <span aria-hidden="true">/</span>
      <a href="catalog.html">Реестр</a>
      <span aria-hidden="true">/</span>
      ${current}
    </nav>`;
}

function renderNotFound() {
  return `
    ${breadcrumbs(null)}
    <div class="case-lock">
      <span class="stamp case-lock__stamp">ОБЪЕКТ НЕ НАЙДЕН</span>
      <h2>В реестре нет такого номера</h2>
      <p>Досье не найдено. Возможно, объект был изъят из реестра, переименован или никогда не существовал.</p>
      <p>Не пытайтесь искать его по памяти. В архиве остаются только те записи, которые не были изъяты.</p>
      <div class="case-lock__actions">
        <a class="btn btn--primary" href="catalog.html">Вернуться в реестр</a>
        <a class="text-link" href="index.html">На главную</a>
      </div>
      <p class="case-lock__clearance">Если вы уверены, что объект существует, сообщите номер сотруднику Архива.</p>
    </div>`;
}

function renderRedactionBanner(gap) {
  if (gap <= 0) return "";
  return `
    <div class="redaction-banner" role="note">
      <span class="redaction-banner__symbol" aria-hidden="true">█</span>
      <div class="redaction-banner__body">
        <strong>Документ выше вашего допуска на ${levelGapWord(gap)}.</strong>
        <span>Часть слов заменена блоками █. Остальной текст остаётся читаемым; чем больше разрыв, тем плотнее цензура.</span>
      </div>
      <button class="text-link" type="button" data-open-access>Повысить допуск <span aria-hidden="true">→</span></button>
    </div>`;
}

function renderIncident(incident, gap, seedPrefix) {
  const rt = (text, field) => redactText(text, gap, `${seedPrefix}:${field}`).html;
  return `
    <article class="incident">
      <div class="incident__meta">
        <span class="incident__code">${escapeHtml(incident.code)}</span>
        <time>${escapeHtml(incident.date)}</time>
      </div>
      <h3 class="incident__title">${escapeHtml(incident.title)}</h3>
      <p>${rt(incident.text, "text")}</p>
      <div class="incident__protocol">
        <strong>Протокол</strong>
        ${rt(incident.protocol, "protocol")}
      </div>
      <p class="incident__result"><strong>Итог:</strong> ${rt(incident.result, "result")}</p>
    </article>`;
}

function renderAddenda(entity, clearance) {
  const addenda = entity.addenda || [];
  if (!addenda.length) return "";
  const clearanceValue = Number(clearance);

  const items = addenda
    .map((addendum, index) => {
      const gap = gapBetween(addendum.access, clearanceValue);
      const paragraphs = (addendum.text || [])
        .map(
          (paragraph, paragraphIndex) =>
            `<p>${redactText(paragraph, gap, `${entity.id}:addendum:${index}:${paragraphIndex}`).html}</p>`
        )
        .join("");
      const note =
        gap > 0
          ? `<p class="redaction-note">Цензура: документ выше вашего допуска на ${levelGapWord(gap)}.</p>`
          : "";
      return `
        <article class="addendum${gap > 0 ? " addendum--redacted" : ""}">
          <div class="addendum__head">
            <h3 class="addendum__title">${escapeHtml(addendum.title)}</h3>
            ${renderAccessBadge(addendum.access)}
          </div>
          ${note}
          <div class="addendum__body">${paragraphs}</div>
        </article>`;
    })
    .join("");

  return `
    <section class="dossier__section">
      <h2 class="dossier__heading"><span class="dossier__num">04</span>Дополнения</h2>
      <div class="addenda">${items}</div>
    </section>`;
}

function renderAttachments(entity, clearance) {
  const attachments = Array.isArray(entity.attachments) ? entity.attachments : [];
  if (!attachments.length) return "";

  const clearanceValue = Number(clearance);
  const items = attachments
    .map((attachment, index) => {
      const access = Number(attachment.access ?? entity.access);
      const allowed = clearanceValue >= access;
      const available = attachment.available !== false;
      const src = attachment.src || "";
      const alt = attachment.alt || `Фотоматериал ${entity.index}`;
      const caption = attachment.caption || "";
      const credit = attachment.credit || "";
      const typeLabel = attachment.type === "photo" ? "Фотофиксация" : "Материал";

      let media;
      if (!allowed) {
        media = `
          <div class="evidence__placeholder evidence__placeholder--locked" role="img" aria-label="Фотоматериал закрыт: требуется допуск ${access}">
            <span>Доступ ограничен</span>
            <small>Фотофиксация доступна с допуска ${access}</small>
          </div>`;
      } else if (!available || !src) {
        media = `
          <div class="evidence__placeholder" role="img" aria-label="Фотоматериал ещё не прикреплён">
            <span>Материал не прикреплён</span>
            <small>Место зарезервировано под фотоматериал</small>
          </div>`;
      } else {
        media = `
          <a class="evidence__link" href="${escapeAttr(src)}" target="_blank" rel="noopener" aria-label="Открыть фотоматериал в полном размере">
            <img class="evidence__image" src="${escapeAttr(src)}" alt="${escapeAttr(alt)}" loading="lazy">
          </a>`;
      }

      const figureCaption =
        allowed && (caption || credit)
          ? `<figcaption class="evidence__caption">
              ${caption ? `<span>${escapeHtml(caption)}</span>` : ""}
              ${credit ? `<small>${escapeHtml(credit)}</small>` : ""}
            </figcaption>`
          : "";

      return `
        <figure class="evidence" id="attachment-${index + 1}">
          <div class="evidence__bar">
            <span>${escapeHtml(typeLabel)} · ${escapeHtml(entity.index)}</span>
            ${renderAccessBadge(access)}
          </div>
          <div class="evidence__media">${media}</div>
          ${figureCaption}
        </figure>`;
    })
    .join("");

  return `<section class="evidence-list" aria-label="Прикреплённые материалы">${items}</section>`;
}

function renderSections(entity, clearance) {
  const clearanceValue = Number(clearance);
  const baseGap = gapBetween(entity.access, clearanceValue);
  const description = (entity.description || [])
    .map(
      (paragraph, index) =>
        `<p${index === 0 ? ' class="dossier__lead"' : ""}>${redactText(paragraph, baseGap, `${entity.id}:description:${index}`).html}</p>`
    )
    .join("");
  const containment = (entity.containment || [])
    .map(
      (item, index) =>
        `<li><span class="protocol-list__text">${redactText(item, baseGap, `${entity.id}:containment:${index}`).html}</span></li>`
    )
    .join("");
  const incidents = (entity.incidents || [])
    .map((incident, index) => renderIncident(incident, baseGap, `${entity.id}:incident:${index}`))
    .join("");

  return `
    <section class="dossier__section">
      <h2 class="dossier__heading"><span class="dossier__num">01</span>Описание</h2>
      <div class="dossier__prose">${description}</div>
    </section>
    <section class="dossier__section">
      <h2 class="dossier__heading"><span class="dossier__num">02</span>Условия содержания</h2>
      <ol class="protocol-list">${containment}</ol>
    </section>
    <section class="dossier__section">
      <h2 class="dossier__heading"><span class="dossier__num">03</span>Протоколы инцидентов</h2>
      ${incidents || '<p class="dossier__empty">Инциденты не приложены.</p>'}
    </section>
    ${renderAddenda(entity, clearanceValue)}`;
}

function renderAside(entity, site) {
  const clearance = getClearance();
  const current = getAccessLevel(clearance);
  const required = getAccessLevel(entity.access);
  const cls = getClass(entity.classKey);
  const explicitRelated = relatedEntities(entity);
  const related = explicitRelated.length ? explicitRelated : similarEntities(entity, 3);
  const relatedTitle = explicitRelated.length ? "Связанные объекты" : "Похожие объекты";

  const scale = sortClasses(site.classes)
    .map((item) => {
      const isCurrent = item.key === entity.classKey;
      return `
        <li class="threat-scale__item${isCurrent ? " is-current" : ""}" style="--class-color:${escapeAttr(item.color)}">
          <a href="catalog.html?class=${encodeURIComponent(item.key)}">${escapeHtml(item.name)} <span>· ${escapeHtml(item.nameEn)}</span></a>
        </li>`;
    })
    .join("");

  const relatedMarkup = related.length
    ? `
      <section class="side-panel" aria-label="${escapeAttr(relatedTitle)}">
        <h2 class="side-panel__kicker">${escapeHtml(relatedTitle)}</h2>
        <div class="related-list">
          ${related
            .map(
              (item) => `
                <a class="related-list__item" href="entity.html?id=${encodeURIComponent(item.id)}">
                  <span>${escapeHtml(item.index)}</span>
                  <span>${escapeHtml(item.title)}</span>
                </a>`
            )
            .join("")}
        </div>
      </section>`
    : "";

  const clearanceHint =
    clearance < 4
      ? '<button class="btn btn--small btn--ghost" type="button" data-open-access>Повысить допуск</button>'
      : "<p>У вас полный допуск Фонда.</p>";

  return `
    <aside class="case-aside">
      <section class="side-panel" aria-label="Шкала угрозы">
        <h2 class="side-panel__kicker">Шкала угрозы</h2>
        <ol class="threat-scale">${scale}</ol>
        <p>Текущий класс: ${escapeHtml(cls.name)} — ${escapeHtml(cls.nameEn)}.</p>
      </section>
      <section class="side-panel" aria-label="Допуск">
        <h2 class="side-panel__kicker">Допуск</h2>
        <p>Ваш уровень: ${current.level} — ${escapeHtml(current.label)}.</p>
        <p>Для полного досье требуется: ${required.level} — ${escapeHtml(required.label)}.</p>
        ${clearanceHint}
      </section>
      ${relatedMarkup}
    </aside>`;
}

function renderCase(entity, site) {
  const clearance = getClearance();
  const gap = gapBetween(entity.access, clearance);
  const cls = getClass(entity.classKey);
  const classVar = `--class-color:${escapeAttr(cls.color)}`;
  const caseHero = `
    <section class="case-hero" style="${classVar}">
      <div class="case-hero__top">
        ${breadcrumbs(entity)}
        <div class="case-hero__badges">
          ${renderClassBadge(entity)}
          ${renderAccessBadge(entity.access)}
          <span class="badge">${escapeHtml(entity.status)}</span>
          <button class="btn btn--small btn--ghost case-share" type="button" data-share-entity>Поделиться</button>
        </div>
      </div>
      <p class="case-hero__index">${escapeHtml(entity.index)}</p>
      <h1 class="case-hero__title">${escapeHtml(entity.title)}</h1>
      <p class="case-hero__summary">${escapeHtml(entity.summary)}</p>
      ${renderTagList(entity.tags)}
      ${entity.author ? `<p class="case-hero__author">Автор досье: <strong>${escapeHtml(entity.author)}</strong></p>` : ""}
      <div class="case-hero__actions">
        <a class="btn btn--small btn--ghost" href="edit.html?id=${escapeAttr(entity.id)}">Предложить правку</a>
        <a class="btn btn--small btn--ghost" href="history.html?id=${escapeAttr(entity.id)}">История правок</a>
      </div>
    </section>`;

  const meta = `
    <dl class="case-meta">
      <div><dt>Статус</dt><dd>${escapeHtml(entity.status)}</dd></div>
      <div><dt>Обнаружен</dt><dd>${escapeHtml(entity.discovered)}</dd></div>
      <div><dt>Место</dt><dd>${escapeHtml(entity.location)}</dd></div>
      <div><dt>Куратор</dt><dd>${escapeHtml(entity.curator)}</dd></div>
      <div class="case-meta__wide"><dt>Легенда прикрытия</dt><dd>${escapeHtml(entity.coverStory)}</dd></div>
    </dl>`;

  const dossier = `
    <article class="dossier" style="${classVar}">
      <header class="dossier__head">
        <span>${escapeHtml(site.org.name)} · закрытый архив</span>
        <span class="dossier__code">Досье ${escapeHtml(entity.index)}</span>
      </header>
      ${renderAttachments(entity, clearance)}
      ${renderSections(entity, clearance)}
      <footer class="dossier__foot">
        <span>Архив ${escapeHtml(site.org.name)} · ${escapeHtml(entity.index)}</span>
        <span>Копирование без допуска запрещено</span>
      </footer>
    </article>`;

  return (
    caseHero +
    meta +
    renderRedactionBanner(gap) +
    `<div class="case-layout">${dossier}${renderAside(entity, site)}</div>` +
    renderPager(entity)
  );
}

function renderPager(entity) {
  const listed = sortEntitiesByIndex(getListedEntities());
  if (!listed.length) return "";

  const position = listed.findIndex((item) => item.id === entity.id);
  const order = entityOrder(entity);
  let previous;
  let next;
  if (position >= 0) {
    previous = listed[(position - 1 + listed.length) % listed.length];
    next = listed[(position + 1) % listed.length];
  } else {
    previous = [...listed].reverse().find((item) => entityOrder(item) < order) || listed[listed.length - 1];
    next = listed.find((item) => entityOrder(item) > order) || listed[0];
  }

  const link = (item, direction) => `
    <a class="case-pager__item case-pager__item--${direction}" href="entity.html?id=${encodeURIComponent(item.id)}">
      <span class="case-pager__hint">${direction === "prev" ? "← Предыдущее досье" : "Следующее досье →"}</span>
      <span class="case-pager__title">${escapeHtml(item.index)} · ${escapeHtml(item.title)}</span>
    </a>`;

  return `
    <nav class="case-pager" aria-label="Навигация по реестру">
      ${link(previous, "prev")}
      <button class="btn btn--ghost case-pager__random" type="button" data-random-entity>Случайная статья</button>
      ${link(next, "next")}
    </nav>`;
}

function setupShare(root, entity) {
  const button = root.querySelector("[data-share-entity]");
  if (!button) return;
  const label = button.textContent;
  let resetTimer = 0;
  button.addEventListener("click", async () => {
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({
          title: `${entity.index} «${entity.title}» — OEN Foundation`,
          text: entity.summary,
          url,
        });
        return;
      }
      await navigator.clipboard.writeText(url);
      button.textContent = "Ссылка скопирована";
      window.clearTimeout(resetTimer);
      resetTimer = window.setTimeout(() => {
        button.textContent = label;
      }, 2400);
    } catch (error) {
      if (error?.name === "AbortError") return;
      window.prompt("Скопируйте ссылку на досье:", url);
    }
  });
}

export async function init() {
  const root = document.getElementById("entity-root");
  if (!root) return;

  const site = getSite();
  const entities = getEntities();
  const query = (new URLSearchParams(window.location.search).get("id") || "").trim().toLowerCase();
  const entity = entities.find(
    (item) => item.id.toLowerCase() === query || item.index.toLowerCase() === query
  );

  if (!entity) {
    document.title = "Объект не найден — OEN Foundation";
    root.innerHTML = renderNotFound();
    return;
  }

  const shareTitle = `${entity.index} «${entity.title}» — OEN Foundation`;
  const shareDescription = `${entity.index} «${entity.title}»: ${entity.summary}`;
  document.title = shareTitle;
  const setMeta = (selector, value) => {
    const element = document.querySelector(selector);
    if (element) element.setAttribute("content", value);
  };
  setMeta('meta[name="description"]', shareDescription);
  setMeta('meta[property="og:title"]', shareTitle);
  setMeta('meta[property="og:description"]', shareDescription);
  setMeta('meta[name="twitter:title"]', shareTitle);
  setMeta('meta[name="twitter:description"]', shareDescription);
  root.innerHTML = renderCase(entity, site);
  setupShare(root, entity);
}
