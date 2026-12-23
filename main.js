(() => {
  const root = document.documentElement;
  const config = window.MAXS_CONFIG || {};
  const languageKey = "taal";
  const cacheKey = "laatste";
  const languages = ["nl", "en"];
  const days = {
    nl: ["ZO", "MA", "DI", "WO", "DO", "VR", "ZA"],
    en: ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"],
  };
  const messages = {
    full: ["Het event is vol.", "This event is fully booked."],
    too_few: [
      "Er zijn niet genoeg plekken over voor dit aantal personen.",
      "There aren’t enough places left for this number of people.",
    ],
    duplicate: [
      "Dit e-mailadres staat al op de lijst.",
      "This email address is already on the list.",
    ],
    invalid: [
      "Controleer je naam, je e-mailadres en het aantal personen (1 t/m 6).",
      "Please check your name, email address and number of people (1 to 6).",
    ],
    closed: ["Aanmelden is gesloten.", "Sign-up is closed."],
    invalid_updates: [
      "Controleer je e-mailadres en vink het vakje aan.",
      "Please check your email address and tick the box.",
    ],
    busy: ["Dat lukt nu even niet. Probeer het later opnieuw.", "That didn’t work. Please try again later."],
    offline: ["Geen verbinding. Probeer het opnieuw.", "No connection. Please try again."],
  };

  const $ = (selector) => document.querySelector(selector);
  const all = (selector) => document.querySelectorAll(selector);
  const params = new URLSearchParams(location.search);
  let chosenLanguage = false;
  let currentEvent = null;

  function read(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  function write(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Opslag is geblokkeerd: de site werkt ook zonder.
    }
  }

  // Zet tekst in twee talen neer. Altijd als gewone tekst, nooit als HTML.
  function setText(element, nl, en) {
    const parts = [["nl", nl], ["en", en]].map(([language, text]) => {
      const span = document.createElement("span");
      span.lang = language;
      span.textContent = text;
      return span;
    });
    element.replaceChildren(...parts);
  }

  function setField(name, nl, en = nl) {
    all(`[data-field="${name}"]`).forEach((element) => setText(element, nl, en));
  }

  function setLanguage(language) {
    root.lang = language;
    all("[data-lang]").forEach((button) => {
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

  // Schermen: soon, event, aanmelden en menu.
  function requestedView() {
    if (location.hash === "#menu") return "menu";
    if (location.hash === "#aanmelden" && currentEvent) return "aanmelden";
    return currentEvent ? "event" : "soon";
  }

  function changeView() {
    if (chosenLanguage) removeLanguageFromUrl();
    const previous = root.dataset.view;
    const view = requestedView();
    if (view === previous) return;
    root.dataset.view = view;
    if (previous === "aanmelden") resetForm();
    window.scrollTo(0, 0);
    const title = $(`[data-title="${view}"]`);
    const opener = [...all(`[data-open="${previous}"]`)].find((element) => element.offsetParent);
    (title || opener)?.focus({ preventScroll: true });
  }

  async function call(name, body, timeout) {
    const response = await fetch(`${config.url}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: { apikey: config.key, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeout),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  }

  // Het beheer toont een voorbeeld in een kader op dezelfde site. Buiten het beheer werkt dit niet.
  function readPreview() {
    if (!params.has("voorbeeld") || window.parent === window) return null;
    try {
      return JSON.parse(sessionStorage.getItem("voorbeeld"));
    } catch {
      return null;
    }
  }

  function readCache() {
    try {
      const cached = JSON.parse(read(cacheKey));
      return cached && { ...cached, event: null };
    } catch {
      return null;
    }
  }

  const preview = readPreview();

  async function loadSite() {
    if (preview) return preview;
    if (!config.url || !config.key) return null;
    try {
      const site = await call("get_site", {}, 4000);
      const { popup_number, runclub_nl, runclub_en } = site;
      write(cacheKey, JSON.stringify({ popup_number, runclub_nl, runclub_en }));
      return site;
    } catch {
      return readCache();
    }
  }

  function showSite(site) {
    const event = site.event;
    const number = event ? event.number : site.popup_number;
    $("[data-number]").textContent = String(number).padStart(2, "0");
    all("[data-runclub]").forEach((line, index) => {
      setText(line, site.runclub_nl[index], site.runclub_en[index]);
    });
    if (!event) return;

    const [year, month, day] = event.date.split("-").map(Number);
    const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
    const date = event.date.slice(8) + "." + event.date.slice(5, 7);
    setField("date", `${days.nl[weekday]} ${date}`, `${days.en[weekday]} ${date}`);
    setField("venue", event.venue);
    setField("address", `${event.street}, ${event.city}`);
    if (event.map_url.startsWith("https://")) $('a[data-field="address"]').href = event.map_url;
    if (event.price) setField("price", event.price);
    if (event.menu_nl || event.menu_en) {
      setField("menu", event.menu_nl || event.menu_en, event.menu_en || event.menu_nl);
      root.toggleAttribute("data-menu", true);
    }
    root.toggleAttribute("data-event", true);
    root.toggleAttribute("data-full", event.full);
    root.dataset.theme = event.theme;
    const background = getComputedStyle(root).getPropertyValue("--bg").trim();
    $('meta[name="theme-color"]').content = background;
    currentEvent = event;
    if (event.full) showPart("updates");
  }

  function showMessage(form, key) {
    const element = form.querySelector("[data-message]");
    if (key) setText(element, ...messages[key]);
    else element.replaceChildren();
  }

  // Toont een van de delen van het aanmeldscherm: form, done, updates of updates-done.
  function showPart(name) {
    ["form", "done", "updates", "updates-done"].forEach((part) => {
      $(`[data-${part}]`).hidden = part !== name;
    });
  }

  function resetForm() {
    const form = $("[data-form]");
    const updates = $("[data-updates]");
    showMessage(form, null);
    showMessage(updates, null);
    if (form.hidden) form.reset();
    updates.reset();
    showPart(currentEvent.full ? "updates" : "form");
  }

  // Geen plek meer: vraag of we iemand op de hoogte mogen houden.
  function offerUpdates(email) {
    currentEvent.full = true;
    root.toggleAttribute("data-full", true);
    $("[data-updates]").elements.email.value = email;
    showPart("updates");
    window.scrollTo(0, 0);
    $("[data-lead]").focus({ preventScroll: true });
  }

  const isEmail = (value) => /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(value.trim());

  // Markeert foute velden, meldt dat en zet de cursor in het eerste foute veld.
  function isValid(form, checks, key) {
    checks.forEach(([input, valid]) => input.setAttribute("aria-invalid", String(!valid)));
    const wrong = checks.find(([, valid]) => !valid);
    showMessage(form, wrong ? key : null);
    wrong?.[0].focus();
    return !wrong;
  }

  async function send(button, name, body) {
    if (preview) return "ok";
    button.disabled = true;
    try {
      return await call(name, body, 10000);
    } catch {
      return "offline";
    } finally {
      button.disabled = false;
    }
  }

  function finish(part) {
    showPart(part);
    $(`[data-${part}]`).focus();
  }

  async function submitForm(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const { name, email, guests, controle } = form.elements;
    const button = form.querySelector("button");
    if (button.disabled) return;

    const valid = isValid(form, [
      [name, name.value.trim() !== ""],
      [email, isEmail(email.value)],
      [guests, /^[1-6]$/.test(guests.value.trim())],
    ], "invalid");
    if (!valid) return;

    const result = await send(button, "sign_up", {
      p_event: currentEvent.id,
      p_name: name.value,
      p_email: email.value,
      p_guests: Number(guests.value),
      p_language: root.lang,
      p_check: controle.value,
    });
    if (result === "ok") finish("done");
    else if (result === "full") offerUpdates(email.value);
    else showMessage(form, messages[result] ? result : "invalid");
  }

  async function submitUpdates(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const { email, akkoord, controle } = form.elements;
    const button = form.querySelector("button");
    if (button.disabled) return;

    const valid = isValid(form, [
      [email, isEmail(email.value)],
      [akkoord, akkoord.checked],
    ], "invalid_updates");
    if (!valid) return;

    const result = await send(button, "stay_informed", {
      p_email: email.value,
      p_language: root.lang,
      p_consent: akkoord.checked,
      p_check: controle.value,
    });
    if (result === "ok") finish("updates-done");
    else showMessage(form, result === "busy" || result === "offline" ? result : "invalid_updates");
  }

  // Openingsanimatie: alleen bij het eerste bezoek in dit tabblad, op "Soon" en het eventscherm.
  function canOpen() {
    if (preview || ["#menu", "#aanmelden"].includes(location.hash)) return false;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
    try {
      return !sessionStorage.getItem("opening");
    } catch {
      return true; // Opslag is geblokkeerd: de animatie speelt dan bij elk bezoek.
    }
  }

  function startOpening() {
    try {
      sessionStorage.setItem("opening", "1");
    } catch {
      // Opslag is geblokkeerd.
    }
    const events = ["click", "keydown", "wheel", "touchmove", "popstate"];
    const stop = () => {
      root.classList.remove("opening");
      events.forEach((name) => removeEventListener(name, stop));
    };
    root.classList.add("opening");
    events.forEach((name) => addEventListener(name, stop, { passive: true }));
    setTimeout(stop, 6200);
  }

  // Direct uitvoeren, zodat de verkeerde taal of het verkeerde scherm niet opflitst.
  const initial = [params.get("lang"), read(languageKey)].find((value) => languages.includes(value)) || "nl";
  root.lang = initial;
  root.dataset.view = "soon";
  const waiting = Boolean(preview || (config.url && config.key));
  if (waiting) root.toggleAttribute("data-loading", true);
  else root.dataset.view = requestedView();
  const loading = loadSite();

  // De opening wacht even tot bekend is of er een event is, zodat het logo niet halverwege
  // van maat of kleur verandert. Duurt dat te lang, dan begint het logo alvast.
  const beginOpening = () => {
    if (!root.classList.contains("opening-wait")) return;
    // Browsers laden een pagina soms al onzichtbaar. Begin pas als iemand echt kijkt.
    if (document.hidden) {
      document.addEventListener("visibilitychange", beginOpening, { once: true });
      return;
    }
    root.classList.remove("opening-wait");
    startOpening();
  };
  if (canOpen()) root.classList.add("opening-wait");
  if (waiting) setTimeout(beginOpening, 1500);
  else beginOpening();

  document.addEventListener("DOMContentLoaded", async () => {
    setLanguage(initial);

    all("[data-lang]").forEach((button) => {
      button.addEventListener("click", () => {
        chosenLanguage = true;
        setLanguage(button.dataset.lang);
        write(languageKey, button.dataset.lang);
        removeLanguageFromUrl();
      });
    });

    all("[data-open]").forEach((link) => {
      link.addEventListener("click", (event) => {
        event.preventDefault();
        const view = link.dataset.open;
        if (root.dataset.view === view) return;
        history.pushState({ fromSite: true }, "", `#${view}`);
        changeView();
      });
    });

    all("[data-back]").forEach((link) => {
      link.addEventListener("click", (event) => {
        event.preventDefault();
        if (history.state && history.state.fromSite) {
          history.back();
        } else {
          history.replaceState(null, "", location.pathname + location.search);
          changeView();
        }
      });
    });

    window.addEventListener("popstate", changeView);
    $("[data-form]").addEventListener("submit", submitForm);
    $("[data-updates]").addEventListener("submit", submitUpdates);

    if (!waiting) return;
    try {
      const site = await loading;
      if (site) showSite(site);
    } catch {
      // Onverwachte gegevens: dan blijft "Soon" staan.
    }
    root.dataset.view = requestedView();
    root.removeAttribute("data-loading");
    beginOpening();
  });
})();
