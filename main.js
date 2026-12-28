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
  const numbers = {
    nl: ["Eén", "Twee", "Drie", "Vier", "Vijf", "Zes", "Zeven", "Acht", "Negen", "Tien", "Elf", "Twaalf"],
    en: ["One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"],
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
      "Controleer je naam, je e-mailadres en het aantal personen (#).",
      "Please check your name, email address and number of people (#).",
    ],
    no_consent: [
      "Vink het vakje onder allergieën aan, of maak het veld leeg.",
      "Please tick the box below allergies, or clear the field.",
    ],
    invalid_address: [
      "Vul je straat met huisnummer, postcode en plaats in, of haal het vinkje bij de welkomstkaart weg.",
      "Please enter your street and number, postcode and city, or untick the welcome card.",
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

  // Ontbreekt een van beide talen, dan verschijnt de andere.
  function setOptional(name, nl, en) {
    if (nl || en) setField(name, nl || en, en || nl);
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
    countView();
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

  const maxGuests = (event) => event.max_guests || 6;

  // De gangen, met alleen een omschrijving als die is ingevuld.
  function showMenu(menu) {
    const line = (className, nl, en) => {
      const element = document.createElement("p");
      element.className = className;
      setText(element, nl || en, en || nl);
      return element;
    };
    $("[data-courses]").replaceChildren(...menu.courses.map((course) => {
      const item = document.createElement("li");
      item.append(line("course", course.name_nl, course.name_en));
      if (course.description_nl || course.description_en) {
        item.append(line("course-description", course.description_nl, course.description_en));
      }
      return item;
    }));
    const count = menu.courses.length;
    const words = numbers.nl[count - 1] ? [numbers.nl[count - 1], numbers.en[count - 1]] : [count, count];
    setField("course-count", `${words[0]} ${count === 1 ? "gang" : "gangen"}`, `${words[1]} ${count === 1 ? "course" : "courses"}`);
    setOptional("note", menu.note_nl, menu.note_en);
    setOptional("allergy", menu.allergy_nl, menu.allergy_en);
    root.toggleAttribute("data-menu", true);
  }

  function showSite(site) {
    const event = site.event;
    const number = event ? event.number : site.popup_number;
    $("[data-number]").textContent = String(number).padStart(2, "0");
    all("[data-runclub]").forEach((line, index) => {
      const [nl, en] = [site.runclub_nl[index].trim(), site.runclub_en[index].trim()];
      setText(line, nl || en, en || nl);
      line.hidden = !nl && !en;
    });
    if (!event) return;

    const [year, month, day] = event.date.split("-").map(Number);
    const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
    const date = event.date.slice(8) + "." + event.date.slice(5, 7);
    setField("date", `${days.nl[weekday]} ${date}`, `${days.en[weekday]} ${date}`);
    setField("venue", event.venue);
    setField("address", `${event.street}, ${event.city}`);
    if (event.map_url.startsWith("https://")) $('a[data-field="address"]').href = event.map_url;
    if (event.price_nl || event.price_en) setOptional("price", event.price_nl, event.price_en);
    else setOptional("price", event.price);
    if (event.menu) showMenu(event.menu);
    $("#personen").max = maxGuests(event);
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
    const max = currentEvent ? maxGuests(currentEvent) : 6;
    const range = max === 1 ? ["1", "1"] : [`1 t/m ${max}`, `1 to ${max}`];
    if (key) setText(element, ...messages[key].map((text, index) => text.replace("#", range[index])));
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
    showAllergyConsent();
    showAddress();
    updates.reset();
    showPart(currentEvent.full ? "updates" : "form");
  }

  // Het vakje voor toestemming verschijnt pas als er iets bij allergieën staat, en staat dan altijd uit.
  function showAllergyConsent() {
    const { allergies, allergies_consent: consent } = $("[data-form]").elements;
    const filled = allergies.value.trim() !== "";
    $("[data-allergy-consent]").hidden = !filled;
    consent.required = filled;
    if (!filled) {
      consent.checked = false;
      consent.removeAttribute("aria-invalid");
    }
  }

  // De adresvelden verschijnen pas als iemand een kaart wil. Zonder vinkje gaat er geen adres mee.
  function showAddress() {
    const { card, street, postal_code: postalCode, city } = $("[data-form]").elements;
    $("[data-address]").hidden = !card.checked;
    $("[data-digital]").hidden = card.checked;
    [street, postalCode, city].forEach((input) => {
      input.required = card.checked;
      if (card.checked) return;
      input.value = "";
      input.removeAttribute("aria-invalid");
    });
  }

  function clearPrivateFields() {
    $("[data-form]").elements.allergies.value = "";
    showAllergyConsent();
    $("#kaart").checked = false;
    showAddress();
  }

  // Geen plek meer: vraag of we iemand op de hoogte mogen houden.
  function offerUpdates(email) {
    clearPrivateFields();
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

  // Zonder onzichtbare tekens, die de database weigert.
  const clean = (input) => input.value.replace(/[\u0000-\u001f\u007f-\u009f]/g, " ");

  async function submitForm(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const { name, email, guests, allergies, allergies_consent: consent, controle } = form.elements;
    const { card, street, postal_code: postalCode, city } = form.elements;
    const button = form.querySelector("button");
    if (button.disabled) return;

    const valid = isValid(form, [
      [name, name.value.trim() !== ""],
      [email, isEmail(email.value)],
      [guests, /^[1-6]$/.test(guests.value.trim()) && Number(guests.value) <= maxGuests(currentEvent)],
    ], "invalid") && isValid(form, [
      [consent, consent.checked || allergies.value.trim() === ""],
    ], "no_consent") && isValid(form, [street, postalCode, city].map((input) => (
      [input, !card.checked || input.value.trim() !== ""]
    )), "invalid_address");
    if (!valid) return;

    const result = await send(button, card.checked ? "join_event_with_address" : "join_event", {
      p_event: currentEvent.id,
      p_name: name.value,
      p_email: email.value,
      p_guests: Number(guests.value),
      p_language: root.lang,
      p_check: controle.value,
      p_allergies: clean(allergies),
      p_allergies_consent: consent.checked,
      ...(card.checked ? { p_street: clean(street), p_postal_code: clean(postalCode), p_city: clean(city) } : {}),
    });
    if (result === "ok") {
      clearPrivateFields();
      countAction("aangemeld");
      if (comparesMenu) countAction("event_aangemeld");
      if (counted.has("event_menu")) countAction("aangemeld_na_menu");
      finish("done");
    } else if (result === "full") {
      countAction("te_laat");
      offerUpdates(email.value);
    } else showMessage(form, messages[result] ? result : "invalid");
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
    if (result === "ok") {
      countAction("mailinglijst");
      finish("updates-done");
    } else showMessage(form, result === "busy" || result === "offline" ? result : "invalid_updates");
  }

  // Tellen: alleen totalen per dag, zonder cookies en zonder iets over de bezoeker te bewaren.
  // Niet voor de beheerder, het voorbeeld in het beheer en automatische browsers.
  const counting = Boolean(config.url && config.key) && !preview && !navigator.webdriver && !read("beheer-sessie");
  const counted = new Set();

  // Een eenvoudig verzoek dat ook aankomt als iemand de site net verlaat.
  function sendCount(name, body) {
    if (!counting) return;
    fetch(`${config.url}/rest/v1/rpc/${name}?apikey=${encodeURIComponent(config.key)}`, {
      method: "POST",
      mode: "no-cors",
      credentials: "omit",
      keepalive: true,
      body: new URLSearchParams(body),
    }).catch(() => {});
  }

  // Elke actie telt hoogstens één keer per bezoek.
  function countAction(...names) {
    names.filter((name) => !counted.has(name)).forEach((name) => {
      counted.add(name);
      sendCount("count_action", { p_action: name });
    });
  }

  function findSource() {
    const via = params.get("via");
    if (via) {
      const known = ["instagram", "facebook", "tiktok", "whatsapp", "google", "qr"];
      return known.includes(via.toLowerCase()) ? via.toLowerCase() : "anders";
    }
    let host = "";
    try {
      host = new URL(document.referrer).hostname;
    } catch {
      // Geen vorige pagina bekend.
    }
    const sources = [
      ["instagram", /(^|\.)instagram\.com$/],
      ["facebook", /(^|\.)(facebook\.com|fb\.com|fb\.me)$/],
      ["tiktok", /(^|\.)tiktok\.com$/],
      ["whatsapp", /(^|\.)(whatsapp\.com|wa\.me)$/],
      ["google", /(^|\.)google\.[a-z.]+$/],
      ["zoekmachine", /(^|\.)(bing\.com|duckduckgo\.com|ecosia\.org|yahoo\.com|startpage\.com|qwant\.com)$/],
    ];
    const source = sources.find(([, pattern]) => pattern.test(host));
    if (source) return source[0];
    if (/Instagram/.test(navigator.userAgent)) return "instagram";
    return host ? "anders" : "direct";
  }

  function findDevice() {
    if (!matchMedia("(pointer: coarse)").matches) return "computer";
    return Math.min(screen.width, screen.height) >= 700 ? "tablet" : "telefoon";
  }

  // Vernieuwen, teruggaan en terugkomen van een andere pagina van deze site tellen niet als nieuw bezoek.
  function isNewVisit() {
    const navigation = performance.getEntriesByType("navigation")[0];
    const isNew = !navigation || !["reload", "back_forward"].includes(navigation.type);
    return isNew && !document.referrer.startsWith(location.origin + "/");
  }

  function whenVisible(action) {
    if (document.hidden) document.addEventListener("visibilitychange", () => whenVisible(action), { once: true });
    else action();
  }

  function countVisit() {
    if (isNewVisit()) {
      sendCount("count_visit", { p_source: findSource(), p_device: findDevice(), p_language: root.lang });
    }
    // Zonder ?via= in het adres telt een doorgestuurde link niet als dezelfde bron.
    if (params.has("via")) {
      const url = new URL(location.href);
      url.searchParams.delete("via");
      history.replaceState(history.state, "", url);
    }
  }

  // Voor de vraag of het menu helpt bij het aanmelden: alleen nieuwe bezoeken, als er plek is en er echt een menu staat.
  let comparesMenu = false;

  function startMenuComparison() {
    comparesMenu = Boolean(currentEvent && !currentEvent.full && currentEvent.menu) && isNewVisit();
    if (comparesMenu) whenVisible(() => countAction("event_open"));
  }

  function countView() {
    if (root.dataset.view === "menu") {
      countAction("menu");
      if (comparesMenu && !counted.has("aangemeld")) whenVisible(() => countAction("event_menu"));
    }
    if (root.dataset.view === "aanmelden") countAction(currentEvent.full ? "op_de_hoogte" : "aanmelden");
  }

  function countClick(event) {
    const target = event.target.closest?.("a[href], button");
    if (!target || event.button > 1) return;
    const href = target.getAttribute("href") || "";
    if (href.endsWith("/maxs.runclub")) {
      countAction("klik", "instagram", "runclub", target.classList.contains("button") ? "runclub_knop" : "runclub_link");
    } else if (href.endsWith("/maxs.amsterdam")) {
      countAction("klik", "instagram", "amsterdam_link");
    } else if (target.dataset.field === "address") {
      countAction("klik", "kaart");
    } else if (target.dataset.lang) {
      countAction("klik", "taal");
    } else if (target.dataset.open) {
      countAction("klik");
      if (target.classList.contains("button-menu") && comparesMenu) countAction("menu_knop");
    }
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
    setTimeout(stop, 3600);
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
    $("#allergie").addEventListener("input", showAllergyConsent);
    showAllergyConsent();
    $("#kaart").addEventListener("change", showAddress);
    showAddress();
    $("[data-updates]").addEventListener("submit", submitUpdates);

    document.addEventListener("click", countClick, { capture: true });
    document.addEventListener("auxclick", countClick, { capture: true });
    whenVisible(countVisit);

    if (!waiting) return;
    try {
      const site = await loading;
      if (site) showSite(site);
    } catch {
      // Onverwachte gegevens: dan blijft "Soon" staan.
    }
    root.dataset.view = requestedView();
    root.removeAttribute("data-loading");
    startMenuComparison();
    countView();
    beginOpening();
  });
})();
