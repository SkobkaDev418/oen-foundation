import { loadCore } from "./core.js";
import { initLayout } from "./layout.js";

const page = document.body.dataset.page || "home";

function errorMarkup(title, text) {
  return `
    <div class="container">
      <div class="case-lock">
        <span class="stamp case-lock__stamp">СБОЙ ТЕРМИНАЛА</span>
        <h2>${title}</h2>
        <p>${text}</p>
        <div class="case-lock__actions">
          <button class="btn btn--primary" type="button" id="terminal-retry">Повторить загрузку</button>
        </div>
        <p class="case-lock__clearance">Проверьте соединение и подключение к данным терминала.</p>
      </div>
    </div>`;
}

function bindRetry() {
  document.getElementById("terminal-retry")?.addEventListener("click", () => {
    window.location.reload();
  });
}

function showError(target, title, text) {
  target.innerHTML = errorMarkup(title, text);
  bindRetry();
}

async function boot() {
  try {
    await loadCore();
  } catch (error) {
    console.error(error);
    const main = document.getElementById("main");
    if (main) {
      showError(
        main,
        "Не удалось открыть терминал",
        "Файлы архива не загрузились. Если вы открыли страницу как локальный файл, запустите её через веб-сервер."
      );
    }
    return;
  }

  try {
    initLayout();
  } catch (error) {
    console.error(error);
    const main = document.getElementById("main");
    if (main) showError(main, "Не удалось собрать терминал", "Оболочка архива не инициализирована. Повторите загрузку.");
    return;
  }

  try {
    switch (page) {
      case "home": {
        const module = await import("./pages/home.js");
        module.init();
        break;
      }
      case "catalog": {
        const module = await import("./pages/catalog.js");
        module.init();
        break;
      }
      case "entity": {
        const module = await import("./pages/entity.js");
        await module.init();
        break;
      }
      case "secret": {
        const module = await import("./pages/secret.js");
        await module.init();
        break;
      }
      case "about": {
        const module = await import("./pages/about.js");
        module.init();
        break;
      }
      case "account": {
        const module = await import("./pages/account.js");
        await module.init();
        break;
      }
      case "write": {
        const module = await import("./pages/write.js");
        await module.init();
        break;
      }
      case "edit": {
        const module = await import("./pages/write.js");
        await module.init();
        break;
      }
      case "history": {
        const module = await import("./pages/history.js");
        await module.init();
        break;
      }
      case "moderation": {
        const module = await import("./pages/moderation.js");
        await module.init();
        break;
      }
      default:
        break;
    }
  } catch (error) {
    console.error(error);
    const main = document.getElementById("main");
    if (main) showError(main, "Не удалось построить страницу", "Данные получены, но разметка страницы не собрана. Повторите загрузку.");
  }
}

boot();
