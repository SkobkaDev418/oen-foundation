/**
 * OEN Foundation — оболочка внутреннего терминала:
 * шапка, подвал, тема, мобильное меню и диалог допуска.
 */

import {
  getSite,
  getListedEntities,
  getClearance,
  setClearance,
  setTheme,
  getAccessLevel,
  accessSummary,
  findAccessByCode,
  formatToday,
  escapeHtml,
} from "./core.js";

const NAV_ITEMS = [
  { id: "home", href: "index.html", label: "Главная" },
  { id: "catalog", href: "catalog.html", label: "Реестр" },
  { id: "about", href: "about.html", label: "Устав" },
  { id: "secret", href: "secret.html", label: "Секретный архив" },
];

const SUN_ICON = `
  <svg class="theme-toggle__icon theme-toggle__icon--sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true">
    <circle cx="12" cy="12" r="4"></circle>
    <path d="M12 2v2M12 20v2M4.93 4.93l1.42 1.42M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.42-1.42M17.66 6.34l1.41-1.41"></path>
  </svg>`;

const MOON_ICON = `
  <svg class="theme-toggle__icon theme-toggle__icon--moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true">
    <path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a7 7 0 1 0 11 11Z"></path>
  </svg>`;

let dialogElement = null;
let headerElement = null;

function navMarkup(activeId) {
  return NAV_ITEMS.map((item) => {
    const current = item.id === activeId ? ' aria-current="page"' : "";
    return `<a class="nav__link" href="${item.href}" data-nav="${item.id}"${current}>${item.label}</a>`;
  }).join("");
}

function footerNavMarkup() {
  return NAV_ITEMS.map((item) => `<li><a href="${item.href}">${item.label}</a></li>`).join("");
}

function renderHeader() {
  const site = getSite();
  const entities = getListedEntities();
  const page = document.body.dataset.page || "home";
  const activeId = page === "entity" ? "catalog" : page;
  const level = getClearance();
  const levelInfo = getAccessLevel(level);

  return `
    <header class="site-header" aria-label="Шапка терминала">
      <a class="skip-link" href="#main">Перейти к содержимому</a>
      <div class="topline">
        <div class="container topline__inner">
          <span class="topline__live"><span class="live-dot" aria-hidden="true"></span>Закрытый терминал OEN</span>
          <span class="topline__item">Объектов в реестре: ${entities.length}</span>
          <span class="topline__item">Контуров замкнуто: ${escapeHtml(site.stats.sealedContours)}</span>
          <span class="topline__item">Объяснений: ${escapeHtml(site.stats.explanations)}</span>
          <span class="topline__date" data-today></span>
        </div>
      </div>
      <div class="header-bar">
        <div class="container header-bar__inner">
          <a class="brand" href="index.html" aria-label="OEN Foundation — на главную">
            <span class="brand__mark" aria-hidden="true"><span>OEN</span></span>
            <span class="brand__text">
              <span class="brand__name">OEN Foundation</span>
              <span class="brand__sub">Observe. Archive. Keep.</span>
            </span>
          </a>
          <nav class="nav" id="primary-nav" aria-label="Основная навигация">
            ${navMarkup(activeId)}
          </nav>
          <div class="header-tools">
            <button class="icon-btn theme-toggle" type="button" data-theme-toggle aria-label="Сменить тему">
              ${SUN_ICON}
              ${MOON_ICON}
            </button>
            <button class="clearance-chip" type="button" data-open-access aria-haspopup="dialog" aria-label="${escapeHtml(accessSummary(level))}. Нажмите, чтобы изменить допуск.">
              <span class="clearance-chip__dot" aria-hidden="true"></span>
              <span>Допуск ${level}</span>
            </button>
            <button class="menu-btn" type="button" data-menu-toggle aria-controls="primary-nav" aria-expanded="false" aria-label="Открыть меню">
              <span></span><span></span><span></span>
            </button>
          </div>
        </div>
      </div>
    </header>`;
}

function renderFooter() {
  const site = getSite();
  const levels = [...site.accessLevels]
    .sort((a, b) => Number(a.level) - Number(b.level))
    .map((item) => `<strong>Допуск ${item.level}</strong> — ${escapeHtml(item.label)}`)
    .join("<br>");
  const year = new Date().getFullYear();

  return `
    <footer class="site-footer">
      <div class="container footer__grid">
        <div class="footer__brand-col">
          <div class="footer__brand">
            <span class="brand__mark" aria-hidden="true"><span>OEN</span></span>
            <span class="brand__text">
              <span class="brand__name">OEN Foundation</span>
              <span class="brand__sub">Observe. Archive. Keep.</span>
            </span>
          </div>
          <p class="footer__motto">${escapeHtml(site.org.mottoRu)}</p>
          <p class="footer__desc">${escapeHtml(site.org.tagline)}</p>
        </div>
        <div>
          <p class="footer__title">Терминал</p>
          <ul class="footer__nav">${footerNavMarkup()}</ul>
        </div>
        <div>
          <p class="footer__title">Служебное</p>
          <p class="footer__note">${levels}</p>
          <p class="footer__note" style="margin-top: 0.85rem">${escapeHtml(site.demo.note)}</p>
        </div>
      </div>
      <div class="footer__bottom container">
        <span>© ${year} ${escapeHtml(site.org.name)} · ${escapeHtml(site.org.status)}</span>
        <span class="footer__disclaimer">${escapeHtml(site.disclaimer)}</span>
      </div>
    </footer>`;
}

function renderDialog() {
  const demoCode = getSite().demo?.accessCode || "KONTUR-0";
  return `
    <dialog class="access-dialog" id="access-dialog" aria-labelledby="access-dialog-title">
      <div class="access-dialog__inner">
        <button class="access-dialog__close" type="button" data-dialog-close aria-label="Закрыть окно">×</button>
        <p class="section-kicker">Проверка допуска</p>
        <h2 id="access-dialog-title">Служебный код</h2>
        <p class="access-dialog__lead">Введите код допуска. Он указан в служебной документации; для демонстрации используйте код ниже. Чем выше допуск, тем меньше слов скрыто блоками █.</p>
        <form id="access-form" novalidate>
          <div class="field">
            <label class="field__label" for="access-code">Код допуска</label>
            <input class="field__input" id="access-code" name="code" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-describedby="access-error access-demo">
            <p class="field__error" id="access-error" role="alert"></p>
          </div>
          <div class="access-dialog__actions">
            <button class="btn btn--primary" type="submit">Подтвердить</button>
            <button class="text-link" type="button" data-dialog-close>Отмена</button>
          </div>
        </form>
        <p class="access-dialog__demo" id="access-demo">Демо-режим: нажмите <button type="button" class="code-button" data-prefill-code="${escapeHtml(demoCode)}">${escapeHtml(demoCode)}</button>, чтобы подставить код в поле. Уровни допуска имитируются в браузере.</p>
        <p class="access-dialog__meta" id="access-current"></p>
        <p class="access-dialog__meta"><button type="button" class="code-button" data-reset-clearance hidden>Сбросить допуск</button></p>
      </div>
    </dialog>`;
}

function setThemeColor(theme) {
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", theme === "light" ? "#d9d2c3" : "#11110f");
}

function updateThemeButton(button) {
  if (!button) return;
  const dark = (document.documentElement.dataset.theme || "dark") === "dark";
  button.setAttribute("aria-label", dark ? "Включить светлую тему" : "Включить тёмную тему");
}

function openAccessDialog(prefill) {
  if (!dialogElement) return;
  const input = dialogElement.querySelector("#access-code");
  const error = dialogElement.querySelector("#access-error");
  const current = dialogElement.querySelector("#access-current");
  const reset = dialogElement.querySelector("[data-reset-clearance]");
  if (!input) return;

  error.textContent = "";
  input.removeAttribute("aria-invalid");
  input.value = typeof prefill === "string" ? prefill : "";
  current.textContent = `Текущий допуск: ${accessSummary(getClearance())}.`;
  reset.hidden = getClearance() <= 1;

  if (!dialogElement.open) dialogElement.showModal();
  requestAnimationFrame(() => {
    input.focus();
    input.select();
  });
}

function closeMenu() {
  if (!headerElement) return;
  headerElement.classList.remove("is-menu-open");
  const toggle = headerElement.querySelector("[data-menu-toggle]");
  if (toggle) {
    toggle.setAttribute("aria-expanded", "false");
    toggle.setAttribute("aria-label", "Открыть меню");
  }
}

function handleMenuToggle() {
  if (!headerElement) return;
  const open = headerElement.classList.toggle("is-menu-open");
  const toggle = headerElement.querySelector("[data-menu-toggle]");
  if (toggle) {
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "Закрыть меню" : "Открыть меню");
  }
}

function setupAccessForm() {
  if (!dialogElement) return;
  const form = dialogElement.querySelector("#access-form");
  const input = dialogElement.querySelector("#access-code");
  const error = dialogElement.querySelector("#access-error");

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const value = input.value.trim();
    if (!value) {
      error.textContent = "Введите код допуска.";
      input.setAttribute("aria-invalid", "true");
      input.focus();
      return;
    }
    const match = findAccessByCode(value);
    if (!match) {
      error.textContent = "Код не распознан. Проверьте раскладку и дефисы.";
      input.setAttribute("aria-invalid", "true");
      input.focus();
      input.select();
      return;
    }
    setClearance(match.level);
    dialogElement.close();
    window.location.reload();
  });

  input.addEventListener("input", () => {
    if (error.textContent) error.textContent = "";
    input.removeAttribute("aria-invalid");
  });

  dialogElement.addEventListener("click", (event) => {
    if (event.target === dialogElement) dialogElement.close();
  });

  dialogElement.addEventListener("close", () => {
    input.removeAttribute("aria-invalid");
    if (error) error.textContent = "";
  });
}

export function initLayout() {
  const headerHost = document.getElementById("site-header");
  const footerHost = document.getElementById("site-footer");
  if (headerHost) headerHost.innerHTML = renderHeader();
  if (footerHost) footerHost.innerHTML = renderFooter();

  if (!document.querySelector(".vhs-overlay")) {
    document.body.insertAdjacentHTML(
      "beforeend",
      '<div class="vhs-overlay" aria-hidden="true"><span class="vhs-overlay__tracking"></span></div>'
    );
  }

  headerElement = document.querySelector(".site-header");

  if (!document.getElementById("access-dialog")) {
    document.body.insertAdjacentHTML("beforeend", renderDialog());
  }
  dialogElement = document.getElementById("access-dialog");
  setupAccessForm();

  const themeButton = headerElement?.querySelector("[data-theme-toggle]");
  updateThemeButton(themeButton);
  themeButton?.addEventListener("click", () => {
    const next = (document.documentElement.dataset.theme || "dark") === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    setTheme(next);
    setThemeColor(next);
    updateThemeButton(themeButton);
  });

  headerElement?.querySelector("[data-menu-toggle]")?.addEventListener("click", handleMenuToggle);
  headerElement?.querySelectorAll(".nav__link").forEach((link) => {
    link.addEventListener("click", closeMenu);
  });

  document.querySelectorAll("[data-today]").forEach((element) => {
    element.textContent = formatToday();
  });

  const onScroll = () => {
    headerElement?.classList.toggle("is-scrolled", window.scrollY > 8);
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  window.addEventListener("resize", () => {
    if (window.innerWidth > 980) closeMenu();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeMenu();
  });

  document.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;

    if (headerElement?.classList.contains("is-menu-open") && !target.closest(".site-header")) {
      closeMenu();
    }

    const reset = target.closest("[data-reset-clearance]");
    if (reset) {
      event.preventDefault();
      setClearance(1);
      window.location.reload();
      return;
    }

    const close = target.closest("[data-dialog-close]");
    if (close) {
      event.preventDefault();
      dialogElement?.close();
      return;
    }

    const prefill = target.closest("[data-prefill-code]");
    if (prefill) {
      event.preventDefault();
      openAccessDialog(prefill.getAttribute("data-prefill-code") || "");
      return;
    }

    const opener = target.closest("[data-open-access]");
    if (opener) {
      event.preventDefault();
      openAccessDialog();
    }
  });
}
