import { getSite, getListedEntities, formatCount, sortEntitiesByIndex } from "../core.js";
import { renderClassList, renderEntityCard } from "../components.js";

export function init() {
  const site = getSite();
  const entities = getListedEntities();

  const setText = (id, value) => {
    const element = document.getElementById(id);
    if (element) element.textContent = value;
  };

  setText("stat-cases", formatCount(entities.length));
  setText("stat-classes", formatCount(site.classes.length));
  setText("stat-contours", formatCount(site.stats.sealedContours));
  setText("stat-explanations", formatCount(site.stats.explanations));

  const featured = entities.filter((entity) => entity.featured);
  const cards = sortEntitiesByIndex(featured.length ? featured : entities).slice(0, 4);
  const grid = document.getElementById("featured-cases");
  if (grid) {
    grid.innerHTML = cards.length
      ? cards.map(renderEntityCard).join("")
      : '<p class="notice">Реестр пуст. Объекты ещё не добавлены в архив.</p>';
  }

  const classList = document.getElementById("class-list");
  if (classList) classList.innerHTML = renderClassList(site, entities);
}
