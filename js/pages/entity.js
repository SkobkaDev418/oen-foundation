import {
  getSite,
  getEntities,
  getClearance,
  getAccessLevel,
  getClass,
  sortClasses,
  relatedEntities,
  escapeHtml,
  escapeAttr,
} from "../core.js";
import {
  renderAccessBadge,
  renderClassBadge,
  renderTagList,
  lockIcon,
} from "../components.js";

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

function accessLabel(level) {
  const info = getAccessLevel(level);
  return `допуск ${info.level} — ${info.label}`;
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

function renderLocked(entity) {
  const required = getAccessLevel(entity.access);
  const current = getAccessLevel(getClearance());
  return `
    <div class="case-lock">
      <span class="stamp case-lock__stamp">ДОСТУП ОГРАНИЧЕН</span>
      <div class="case-lock__icon">${lockIcon(28)}</div>
      <h2>Материалы объекта закрыты</h2>
      <p>Для ознакомления с описанием, условиями содержания и протоколами инцидентов требуется ${accessLabel(entity.access)}.</p>
      <p>Базовая часть досье открыта. Полный текст доступен сотрудникам Фонда с соответствующим кодом.</p>
      <div class="case-lock__actions">
        <button class="btn btn--primary" type="button" data-open-access>Ввести код допуска</button>
        <a class="text-link" href="secret.html">Архив 0</a>
      </div>
      <p class="case-lock__clearance">Ваш допуск: ${current.level} — ${escapeHtml(current.label)}. Требуется: ${required.level} — ${escapeHtml(required.label)}.</p>
    </div>`;
}

function renderIncident(incident) {
  return `
    <article class="incident">
      <div class="incident__meta">
        <span class="incident__code">${escapeHtml(incident.code)}</span>
        <time>${escapeHtml(incident.date)}</time>
      </div>
      <h3 class="incident__title">${escapeHtml(incident.title)}</h3>
      <p>${escapeHtml(incident.text)}</p>
      <div class="incident__protocol">
        <strong>Протокол</strong>
        ${escapeHtml(incident.protocol)}
      </div>
      <p class="incident__result"><strong>Итог:</strong> ${escapeHtml(incident.result)}</p>
    </article>`;
}

function renderAddenda(entity) {
  const clearance = getClearance();
  const addenda = entity.addenda || [];
  if (!addenda.length) return "";

  const items = addenda
    .map((addendum) => {
      const allowed = clearance >= addendum.access;
      if (allowed) {
        const paragraphs = (addendum.text || [])
          .map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`)
          .join("");
        return `
          <article class="addendum">
            <div class="addendum__head">
              <h3 class="addendum__title">${escapeHtml(addendum.title)}</h3>
              ${renderAccessBadge(addendum.access)}
            </div>
            <div class="addendum__body">${paragraphs}</div>
          </article>`;
      }
      const required = getAccessLevel(addendum.access);
      return `
        <article class="addendum addendum--locked">
          <div class="addendum__head">
            <h3 class="addendum__title">${escapeHtml(addendum.title)}</h3>
            ${renderAccessBadge(addendum.access)}
          </div>
          <p>
            <span class="addendum__lock-icon">${lockIcon(16)}</span>
            <strong>Требуется допуск ${required.level} — ${escapeHtml(required.label)}.</strong>
            Материал появится после повышения допуска.
          </p>
        </article>`;
    })
    .join("");

  return `
    <section class="dossier__section">
      <h2 class="dossier__heading"><span class="dossier__num">04</span>Дополнения</h2>
      <div class="addenda">${items}</div>
    </section>`;
}

function renderSections(entity) {
  const description = (entity.description || [])
    .map(
      (paragraph, index) =>
        `<p${index === 0 ? ' class="dossier__lead"' : ""}>${escapeHtml(paragraph)}</p>`
    )
    .join("");
  const containment = (entity.containment || [])
    .map((item) => `<li>${escapeHtml(item)}</li>`)
    .join("");
  const incidents = (entity.incidents || []).map(renderIncident).join("");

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
      ${incidents}
    </section>
    ${renderAddenda(entity)}`;
}

function renderAside(entity, site) {
  const clearance = getClearance();
  const current = getAccessLevel(clearance);
  const required = getAccessLevel(entity.access);
  const cls = getClass(entity.classKey);
  const related = relatedEntities(entity);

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
      <section class="side-panel" aria-label="Связанные объекты">
        <h2 class="side-panel__kicker">Связанные объекты</h2>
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
  const allowed = clearance >= entity.access;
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
        </div>
      </div>
      <p class="case-hero__index">${escapeHtml(entity.index)}</p>
      <h1 class="case-hero__title">${escapeHtml(entity.title)}</h1>
      <p class="case-hero__summary">${escapeHtml(entity.summary)}</p>
      ${renderTagList(entity.tags)}
    </section>`;

  const meta = `
    <dl class="case-meta">
      <div><dt>Статус</dt><dd>${escapeHtml(entity.status)}</dd></div>
      <div><dt>Обнаружен</dt><dd>${escapeHtml(entity.discovered)}</dd></div>
      <div><dt>Место</dt><dd>${escapeHtml(entity.location)}</dd></div>
      <div><dt>Куратор</dt><dd>${escapeHtml(entity.curator)}</dd></div>
      <div class="case-meta__wide"><dt>Легенда прикрытия</dt><dd>${escapeHtml(entity.coverStory)}</dd></div>
    </dl>`;

  if (!allowed) {
    return caseHero + meta + renderLocked(entity);
  }

  const dossier = `
    <article class="dossier" style="${classVar}">
      <header class="dossier__head">
        <span>${escapeHtml(site.org.name)} · закрытый архив</span>
        <span class="dossier__code">Досье ${escapeHtml(entity.index)}</span>
      </header>
      ${renderSections(entity)}
      <footer class="dossier__foot">
        <span>Архив ${escapeHtml(site.org.name)} · ${escapeHtml(entity.index)}</span>
        <span>Копирование без допуска запрещено</span>
      </footer>
    </article>`;

  return caseHero + meta + `<div class="case-layout">${dossier}${renderAside(entity, site)}</div>`;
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
    document.title = "Объект не найден — OAK Foundation";
    root.innerHTML = renderNotFound();
    return;
  }

  document.title = `${entity.index} «${entity.title}» — OAK Foundation`;
  root.innerHTML = renderCase(entity, site);
}
