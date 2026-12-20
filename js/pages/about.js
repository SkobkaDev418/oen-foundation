import { getSite, getListedEntities, escapeHtml } from "../core.js";
import { renderClassList } from "../components.js";

export function init() {
  const site = getSite();
  const entities = getListedEntities();
  const { org } = site;

  const setText = (id, value) => {
    const element = document.getElementById(id);
    if (element) element.textContent = value;
  };

  setText("about-intro", org.intro);
  setText("about-history", org.history);

  const facts = [
    ["Полное название", org.name],
    ["Русское название", org.nameRu],
    ["Сокращение", org.short],
    ["Девиз", org.motto],
    ["Основан", org.founded],
    ["Сектор", org.sector],
    ["Статус", org.status],
  ];
  const factsList = document.getElementById("about-facts");
  if (factsList) {
    factsList.innerHTML = facts
      .map(
        ([label, value]) =>
          `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`
      )
      .join("");
  }

  const timeline = document.getElementById("about-timeline");
  if (timeline) {
    timeline.innerHTML = (site.timeline || [])
      .map(
        (item) => `
          <li class="timeline__item">
            <span class="timeline__year">${escapeHtml(item.year)}</span>
            <div class="timeline__content">
              <h3>${escapeHtml(item.title)}</h3>
              <p>${escapeHtml(item.text)}</p>
            </div>
          </li>`
      )
      .join("");
  }

  const structure = document.getElementById("about-structure");
  if (structure) {
    structure.innerHTML = (site.structure || [])
      .map(
        (item, index) => `
          <article class="structure-card">
            <span class="structure-card__num">${String(index + 1).padStart(2, "0")}</span>
            <h3 class="structure-card__name">${escapeHtml(item.name)}</h3>
            <p class="structure-card__desc">${escapeHtml(item.description)}</p>
          </article>`
      )
      .join("");
  }

  const rules = document.getElementById("about-rules");
  if (rules) {
    rules.innerHTML = (site.rules || [])
      .map((rule) => `<li>${escapeHtml(rule)}</li>`)
      .join("");
  }

  const classes = document.getElementById("about-classes");
  if (classes) classes.innerHTML = renderClassList(site, entities);

  const access = document.getElementById("about-access");
  if (access) {
    access.innerHTML = [...site.accessLevels]
      .sort((a, b) => Number(a.level) - Number(b.level))
      .map(
        (item) => `
          <article class="access-card" data-access="${escapeHtml(item.level)}">
            <div class="access-card__level">${escapeHtml(item.level)}</div>
            <div>
              <h4 class="access-card__label">${escapeHtml(item.label)}</h4>
              <p class="access-card__desc">${escapeHtml(item.description)}</p>
            </div>
          </article>`
      )
      .join("");
  }
}
