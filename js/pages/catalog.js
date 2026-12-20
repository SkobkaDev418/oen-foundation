import {
  getSite,
  getEntities,
  getListedEntities,
  getClearance,
  getAccessLevel,
  getClass,
  sortClasses,
  entityOrder,
  normalizeSearch,
  pluralize,
  escapeHtml,
  classCounts,
} from "../core.js";
import { renderEntityCard } from "../components.js";

const SORT_VALUES = new Set(["index", "class", "title", "access-asc", "access-desc"]);
const OBJECT_FORMS = ["объект", "объекта", "объектов"];

function readInitialState(site) {
  const params = new URLSearchParams(window.location.search);
  const classKeys = new Set(["all", ...site.classes.map((item) => item.key)]);
  const accessValues = new Set(["all", ...site.accessLevels.map((item) => String(item.level))]);
  const sort = params.get("sort") || "index";
  const access = params.get("access") || "all";
  const classKey = params.get("class") || "all";
  return {
    q: params.get("q") || "",
    classKey: classKeys.has(classKey) ? classKey : "all",
    access: accessValues.has(access) ? access : "all",
    sort: SORT_VALUES.has(sort) ? sort : "index",
  };
}

function searchableText(entity) {
  const cls = getClass(entity.classKey);
  const parts = [
    entity.index,
    entity.title,
    entity.summary,
    entity.location,
    entity.status,
    entity.coverStory,
    ...(entity.tags || []),
    cls.name,
    cls.nameEn,
  ];

  // Закрытые материалы не участвуют в поиске, пока у пользователя нет допуска.
  const clearance = getClearance();
  if (clearance >= entity.access) {
    parts.push(...(entity.description || []), ...(entity.containment || []));
    for (const incident of entity.incidents || []) {
      parts.push(incident.title, incident.text, incident.protocol, incident.result);
    }
    for (const addendum of entity.addenda || []) {
      if (clearance >= addendum.access) {
        parts.push(addendum.title, ...(addendum.text || []));
      }
    }
  }
  return normalizeSearch(parts.filter(Boolean).join(" "));
}

function revealsHidden(entity, normalizedQuery) {
  if (entity.listed !== false) return true;
  return (entity.discovery || []).some((term) => {
    const normalizedTerm = normalizeSearch(term);
    return normalizedTerm && normalizedQuery.includes(normalizedTerm);
  });
}

export function init() {
  const site = getSite();
  const allEntities = getEntities();
  const listedEntities = getListedEntities();
  const state = readInitialState(site);
  const counts = classCounts(listedEntities);

  const searchInput = document.getElementById("catalog-search");
  const searchClear = document.getElementById("search-clear");
  const classChips = document.getElementById("class-chips");
  const accessFilter = document.getElementById("access-filter");
  const sortFilter = document.getElementById("sort-filter");
  const resetFilters = document.getElementById("reset-filters");
  const emptyReset = document.getElementById("empty-reset");
  const grid = document.getElementById("catalog-grid");
  const emptyState = document.getElementById("empty-state");
  const resultCount = document.getElementById("result-count");
  const catalogTotal = document.getElementById("catalog-total");
  const clearanceText = document.getElementById("catalog-clearance-text");

  const objectsWord = pluralize(listedEntities.length, OBJECT_FORMS);
  if (catalogTotal) catalogTotal.textContent = `В реестре ${listedEntities.length} ${objectsWord}`;

  // Фильтр по уровню допуска.
  if (accessFilter) {
    accessFilter.innerHTML = [
      '<option value="all">Любой</option>',
      ...[...site.accessLevels]
        .sort((a, b) => Number(a.level) - Number(b.level))
        .map(
          (item) =>
            `<option value="${escapeHtml(item.level)}">Допуск ${escapeHtml(item.level)} — ${escapeHtml(item.label)}</option>`
        ),
    ].join("");
    accessFilter.value = state.access;
  }

  // Чипы классов.
  if (classChips) {
    const allChip = `<button class="chip" type="button" data-class="all" aria-pressed="false">Все <span class="chip__count">${listedEntities.length}</span></button>`;
    const classChipMarkup = sortClasses(site.classes)
      .map((cls) => {
        const count = counts[cls.key] || 0;
        return `<button class="chip" type="button" data-class="${escapeHtml(cls.key)}" aria-pressed="false" style="--chip-color:${escapeHtml(cls.color)}"><span class="chip__dot" aria-hidden="true"></span>${escapeHtml(cls.name)} <span class="chip__count">${count}</span></button>`;
      })
      .join("");
    classChips.innerHTML = allChip + classChipMarkup;
  }

  if (searchInput) searchInput.value = state.q;
  if (searchClear) searchClear.hidden = !state.q;
  if (sortFilter) sortFilter.value = state.sort;

  function syncControls() {
    if (searchInput && searchInput.value !== state.q) searchInput.value = state.q;
    if (searchClear) searchClear.hidden = !state.q;
    if (accessFilter) accessFilter.value = state.access;
    if (sortFilter) sortFilter.value = state.sort;
    classChips?.querySelectorAll("button[data-class]").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.class === state.classKey));
    });
  }

  function filteredEntities() {
    const normalizedQuery = normalizeSearch(state.q);
    const tokens = normalizedQuery.split(/\s+/).filter(Boolean);
    const pool = allEntities.filter(
      (entity) => entity.listed !== false || (tokens.length > 0 && revealsHidden(entity, normalizedQuery))
    );
    const list = pool.filter((entity) => {
      if (state.classKey !== "all" && entity.classKey !== state.classKey) return false;
      if (state.access !== "all" && String(entity.access) !== state.access) return false;
      if (!tokens.length) return true;
      const haystack = searchableText(entity);
      return tokens.every((token) => haystack.includes(token));
    });

    const sorted = [...list];
    switch (state.sort) {
      case "class":
        sorted.sort(
          (a, b) =>
            Number(getClass(a.classKey).order) - Number(getClass(b.classKey).order) ||
            entityOrder(a) - entityOrder(b)
        );
        break;
      case "title":
        sorted.sort((a, b) => a.title.localeCompare(b.title, "ru"));
        break;
      case "access-asc":
        sorted.sort((a, b) => a.access - b.access || entityOrder(a) - entityOrder(b));
        break;
      case "access-desc":
        sorted.sort((a, b) => b.access - a.access || entityOrder(a) - entityOrder(b));
        break;
      case "index":
      default:
        sorted.sort((a, b) => entityOrder(a) - entityOrder(b));
        break;
    }
    return sorted;
  }

  function syncUrl() {
    const params = new URLSearchParams();
    if (state.q.trim()) params.set("q", state.q.trim());
    if (state.classKey !== "all") params.set("class", state.classKey);
    if (state.access !== "all") params.set("access", state.access);
    if (state.sort !== "index") params.set("sort", state.sort);
    const query = params.toString();
    window.history.replaceState(null, "", query ? `${window.location.pathname}?${query}` : window.location.pathname);
  }

  function render() {
    if (!grid) return;
    const result = filteredEntities();
    grid.innerHTML = result.map(renderEntityCard).join("");
    if (emptyState) emptyState.hidden = result.length > 0;
    if (resultCount) {
      const hiddenCount = result.filter((entity) => entity.listed === false).length;
      const totalForCount = listedEntities.length + hiddenCount;
      resultCount.textContent = `Показано ${result.length} из ${totalForCount} ${pluralize(totalForCount, OBJECT_FORMS)}`;
    }
    syncControls();
  }

  function renderClearanceNote() {
    if (!clearanceText) return;
    const level = getClearance();
    const info = getAccessLevel(level);
    const unavailable = listedEntities.filter((entity) => entity.access > level).length;
    clearanceText.textContent = `Ваш допуск: ${level} — ${info.label}. ${
      unavailable ? `Досье с цензурой: ${unavailable}.` : "Все досье открыты полностью."
    }`;
  }

  function resetAll() {
    state.q = "";
    state.classKey = "all";
    state.access = "all";
    state.sort = "index";
    syncControls();
    render();
    syncUrl();
    searchInput?.focus();
  }

  searchInput?.addEventListener("input", () => {
    state.q = searchInput.value;
    render();
    syncUrl();
  });

  searchClear?.addEventListener("click", () => {
    state.q = "";
    if (searchInput) {
      searchInput.value = "";
      searchInput.focus();
    }
    render();
    syncUrl();
  });

  classChips?.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-class]");
    if (!button) return;
    state.classKey = button.dataset.class;
    render();
    syncUrl();
  });

  accessFilter?.addEventListener("change", () => {
    state.access = accessFilter.value;
    render();
    syncUrl();
  });

  sortFilter?.addEventListener("change", () => {
    state.sort = sortFilter.value;
    render();
    syncUrl();
  });

  resetFilters?.addEventListener("click", resetAll);
  emptyReset?.addEventListener("click", resetAll);

  renderClearanceNote();
  syncControls();
  render();
}
