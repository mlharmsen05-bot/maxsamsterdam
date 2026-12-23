(() => {
  const languages = ["nl", "en"];

  function stored() {
    try {
      return localStorage.getItem("taal");
    } catch {
      return null;
    }
  }

  function setLanguage(language) {
    document.documentElement.lang = language;
    document.querySelectorAll("[data-lang]").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.lang === language));
    });
  }

  const requested = new URLSearchParams(location.search).get("lang");
  const initial = [requested, stored()].find((value) => languages.includes(value)) || "nl";
  document.documentElement.lang = initial;

  document.addEventListener("DOMContentLoaded", () => {
    setLanguage(initial);
    document.querySelectorAll("[data-lang]").forEach((button) => {
      button.addEventListener("click", () => {
        setLanguage(button.dataset.lang);
        try {
          localStorage.setItem("taal", button.dataset.lang);
        } catch {
          // Opslag is geblokkeerd: de keuze geldt dan alleen voor dit bezoek.
        }
        const url = new URL(location.href);
        url.searchParams.delete("lang");
        history.replaceState(null, "", url);
      });
    });
  });
})();
