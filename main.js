(() => {
  const root = document.documentElement;
  const storageKey = "taal";
  const languages = ["nl", "en"];
  let chosen = false;

  function storedLanguage() {
    try {
      return localStorage.getItem(storageKey);
    } catch {
      return null;
    }
  }

  function setLanguage(language) {
    root.lang = language;
    document.querySelectorAll("[data-lang]").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.lang === language));
    });
  }

  // Na een eigen keuze mag ?lang= in het adres die keuze niet meer overschrijven.
  function removeLanguageFromUrl() {
    const url = new URL(location.href);
    if (!url.searchParams.has("lang")) return;
    url.searchParams.delete("lang");
    history.replaceState(history.state, "", url);
  }

  function showView() {
    const view = location.hash === "#menu" ? "menu" : "soon";
    const changed = root.dataset.view !== view;
    root.dataset.view = view;
    return changed;
  }

  function changeView() {
    if (chosen) removeLanguageFromUrl();
    if (!showView()) return;
    const target = root.dataset.view === "menu" ? "[data-menu-title]" : "[data-open-menu]";
    document.querySelector(target).focus();
  }

  // Direct uitvoeren, zodat de verkeerde taal of het verkeerde scherm niet opflitst.
  const requested = new URLSearchParams(location.search).get("lang");
  const initial = [requested, storedLanguage()].find((value) => languages.includes(value)) || "nl";
  root.lang = initial;
  showView();

  document.addEventListener("DOMContentLoaded", () => {
    setLanguage(initial);

    document.querySelectorAll("[data-lang]").forEach((button) => {
      button.addEventListener("click", () => {
        chosen = true;
        setLanguage(button.dataset.lang);
        try {
          localStorage.setItem(storageKey, button.dataset.lang);
        } catch {
          // Opslag is geblokkeerd: de keuze geldt dan alleen voor dit bezoek.
        }
        removeLanguageFromUrl();
      });
    });

    document.querySelector("[data-open-menu]").addEventListener("click", (event) => {
      event.preventDefault();
      if (root.dataset.view === "menu") return;
      history.pushState({ fromSite: true }, "", "#menu");
      changeView();
    });

    document.querySelector("[data-back]").addEventListener("click", (event) => {
      event.preventDefault();
      if (history.state && history.state.fromSite) {
        history.back();
      } else {
        history.replaceState(null, "", location.pathname + location.search);
        changeView();
      }
    });

    window.addEventListener("popstate", changeView);
  });
})();
