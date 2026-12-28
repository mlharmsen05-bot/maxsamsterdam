(() => {
  const config = window.MAXS_CONFIG || {};
  const sessionKey = "beheer-sessie";
  const themes = {
    blauw: "Blauw",
    donkerblauw: "Donkerblauw",
    helderblauw: "Helderblauw",
    lichtblauw: "Lichtblauw",
  };
  const errors = {
    capacity_too_low: "Het maximum kan niet lager zijn dan het aantal personen dat al is aangemeld.",
    not_found: "Dit event bestaat niet meer.",
    invalid_settings: "Een regel mag maximaal 60 tekens hebben.",
    invalid_courses: "Geef elke gang een naam in het Nederlands. Er kunnen hooguit 20 gangen in een menu.",
    events_number_key: "Dit pop-upnummer bestaat al.",
    events_map_url_check: "De kaartlink moet beginnen met https://.",
    events_check: "De eindtijd moet na de starttijd liggen.",
  };

  const screen = document.getElementById("scherm");
  const logoutButton = document.getElementById("uitloggen");
  let session = null;

  // Bouwt een element. Tekst komt er altijd als gewone tekst in, nooit als HTML.
  function el(tag, props = {}, ...children) {
    const element = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (key.startsWith("on")) element.addEventListener(key.slice(2), value);
      else if (key in element && key !== "list") element[key] = value;
      else element.setAttribute(key, value);
    }
    element.append(...children.filter((child) => child !== null));
    return element;
  }

  function show(...children) {
    document.body.classList.remove("dashboard");
    screen.replaceChildren(...children.filter((child) => child !== null));
    window.scrollTo(0, 0);
  }

  function saveSession(data) {
    session = data && {
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_at: Date.now() + (data.expires_in - 60) * 1000,
    };
    try {
      if (session) localStorage.setItem(sessionKey, JSON.stringify(session));
      else localStorage.removeItem(sessionKey);
    } catch {
      // Opslag is geblokkeerd: je blijft dan ingelogd tot je de pagina sluit.
    }
    logoutButton.hidden = !session;
  }

  function loadSession() {
    try {
      session = JSON.parse(localStorage.getItem(sessionKey));
    } catch {
      session = null;
    }
    logoutButton.hidden = !session;
  }

  async function request(path, body, token) {
    let response;
    try {
      response = await fetch(config.url + path, {
        method: "POST",
        headers: {
          apikey: config.key,
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(15000),
      });
    } catch {
      throw new Error("Geen verbinding. Probeer het opnieuw.");
    }
    const text = await response.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      // Geen leesbaar antwoord: hieronder volgt een algemene melding.
    }
    if (response.ok) return data;
    const error = new Error();
    error.status = response.status;
    const detail = `${data?.message || ""} ${data?.msg || ""}`;
    const known = Object.keys(errors).find((key) => new RegExp(`\\b${key}\\b`).test(detail));
    error.notAdmin = detail.includes("not_admin");
    error.message = known ? errors[known] : "Dat is niet gelukt. Controleer de velden en probeer het opnieuw.";
    throw error;
  }

  async function login(body, type) {
    saveSession(await request(`/auth/v1/token?grant_type=${type}`, body));
  }

  async function call(name, body = {}) {
    try {
      if (Date.now() > session.expires_at) {
        await login({ refresh_token: session.refresh_token }, "refresh_token");
      }
      return await request(`/rest/v1/rpc/${name}`, body, session.access_token);
    } catch (error) {
      if (error.notAdmin) {
        saveSession(null);
        showLogin("Dit account is geen beheerder.");
        throw null;
      }
      if (error.status === 401 || (error.status === 400 && session && Date.now() > session.expires_at)) {
        saveSession(null);
        showLogin("Je bent uitgelogd. Log opnieuw in.");
        throw null;
      }
      throw error;
    }
  }

  // Voert een actie uit met de knop uitgeschakeld en toont een fout onder of boven de knop.
  async function run(button, message, action) {
    if (button) button.disabled = true;
    message.textContent = "";
    try {
      await action();
    } catch (error) {
      if (error) message.textContent = error.message;
    } finally {
      if (button) button.disabled = false;
    }
  }

  function messageLine() {
    return el("p", { className: "message", role: "alert" });
  }

  function link(text, onclick) {
    return el("button", { type: "button", className: "link", onclick }, text);
  }

  function field(label, input, help) {
    input.id = `veld-${input.name}`;
    return el("div", {}, el("label", { htmlFor: input.id }, label), input,
      help ? el("p", { className: "help" }, help) : null);
  }

  function formatTime(value) {
    const [date, time] = value.split("T");
    return `${date.split("-").reverse().join("-")}, ${time}`;
  }

  // Inloggen

  function showLogin(text = "") {
    const message = messageLine();
    message.textContent = text;
    const button = el("button", { type: "submit", className: "button" }, "Inloggen");
    const form = el("form", {
      onsubmit: (event) => {
        event.preventDefault();
        const { email, password } = form.elements;
        run(button, message, async () => {
          try {
            await login({ email: email.value.trim(), password: password.value }, "password");
          } catch (error) {
            if (error.status) throw new Error("E-mailadres of wachtwoord klopt niet.");
            throw error;
          }
          await showOverview();
        });
      },
    },
    field("E-mail", el("input", { name: "email", type: "email", autocomplete: "username", autocapitalize: "none", required: true })),
    field("Wachtwoord", el("input", { name: "password", type: "password", autocomplete: "current-password", required: true })),
    message, button);
    show(el("h1", {}, "Inloggen"), form);
  }

  logoutButton.addEventListener("click", () => {
    if (session) request("/auth/v1/logout?scope=local", {}, session.access_token).catch(() => {});
    saveSession(null);
    showLogin();
  });

  // Overzicht

  function status(event) {
    const state = event.ended ? "Afgelopen" : event.published ? "Gepubliceerd" : "Concept";
    return state + (event.persons >= event.capacity ? ", vol" : "");
  }

  function menuStatus(event) {
    const count = event.courses.length;
    if (!count) return "nog leeg";
    return `${event.menu_visible ? "zichtbaar" : "niet zichtbaar"}, ${count} ${count === 1 ? "gang" : "gangen"}`;
  }

  async function showOverview() {
    const data = await call("admin_overview");
    const message = messageLine();

    const rows = data.events.map((event) => el("div", { className: "row" },
      el("p", {}, `Pop-up ${String(event.number).padStart(2, "0")}`),
      el("p", { className: "typed" }, `${event.venue}, ${event.city}`),
      el("p", {}, formatTime(event.starts)),
      el("p", {}, `${status(event)} / ${event.persons} van ${event.capacity} personen`),
      el("p", {}, `Menu: ${menuStatus(event)}`),
      el("div", { className: "links" },
        link("Bewerken", () => showForm(event, data)),
        link("Aanmeldingen", (click) => run(click.currentTarget, message, () => showSignups(event))),
        link("Voorbeeld", () => showPreview(event, data)),
        link(event.published ? "Offline halen" : "Publiceren", (click) => togglePublished(event, click.currentTarget, message)),
        link("Verwijderen", (click) => deleteEvent(event, click.currentTarget, message)))));

    const expired = data.expired_signups > 0 ? el("div", { className: "notice-box" },
      el("p", {}, `Er staan nog ${data.expired_signups} aanmeldingen van meer dan 30 dagen na een event.`),
      link("Nu verwijderen", (click) => {
        if (!confirm("Deze oude aanmeldingen definitief verwijderen?")) return;
        run(click.currentTarget, message, async () => {
          await call("admin_delete_expired");
          await showOverview();
        });
      })) : null;

    show(
      el("h1", {}, "Events"), expired, message,
      ...(rows.length ? rows : [el("p", { className: "row" }, "Nog geen events.")]),
      el("button", { type: "button", className: "button", onclick: () => showForm(null, data) }, "Nieuw event"),
      el("div", { className: "links" }, link("Mailinglijst", (click) => run(click.currentTarget, message, showContacts)),
        link("Inzichten", (click) => run(click.currentTarget, message, () => showStats()))),
      settingsForm(data),
    );
  }

  function togglePublished(event, button, message) {
    const name = `Pop-up ${String(event.number).padStart(2, "0")}`;
    const question = event.published
      ? `${name} offline halen? Bezoekers zien het event dan niet meer.`
      : `${name} publiceren? Het event komt dan op de site zodra het het eerstvolgende is.`;
    if (!confirm(question)) return;
    run(button, message, async () => {
      await call("admin_set_published", { p_id: event.id, p_published: !event.published });
      await showOverview();
    });
  }

  function deleteEvent(event, button, message) {
    const name = `Pop-up ${String(event.number).padStart(2, "0")}`;
    if (!confirm(`${name} definitief verwijderen, met alle aanmeldingen (${event.persons} personen)?`)) return;
    run(button, message, async () => {
      await call("admin_delete_event", { p_id: event.id });
      await showOverview();
    });
  }

  function settingsForm(data) {
    const message = messageLine();
    const button = el("button", { type: "submit", className: "button" }, "Opslaan");
    const line = (language, index) => field(
      `Regel ${index + 1} ${language.toUpperCase()}`,
      el("input", {
        name: `${language}${index}`, type: "text", maxLength: 60,
        value: data[`runclub_${language}`][index],
      }),
    );
    const form = el("form", {
      onsubmit: (event) => {
        event.preventDefault();
        const values = (language) => [0, 1, 2].map((index) => form.elements[`${language}${index}`].value.trim());
        run(button, message, async () => {
          await call("admin_save_settings", {
            p_runclub_nl: values("nl"),
            p_runclub_en: values("en"),
            p_popup_number: Number(form.elements.popup.value),
          });
          message.textContent = "Opgeslagen.";
        });
      },
    },
    el("div", { className: "columns" }, ...[0, 1, 2].flatMap((index) => [line("nl", index), line("en", index)])),
    el("p", { className: "help" }, "Een lege regel verschijnt niet op de site."),
    field("Pop-upnummer op Soon", el("input", {
      name: "popup", type: "number", min: 1, max: 999, inputMode: "numeric", required: true, value: data.popup_number,
    }), "Springt vanzelf naar het volgende nummer als een pop-up voorbij is."),
    message, button);
    return el("section", {}, el("h2", {}, "Runclub en Soon"), form);
  }

  // De gangen van het menu: toevoegen, wijzigen, verwijderen en verplaatsen

  let courseNumber = 0;

  function courseEditor(courses) {
    const list = el("div", {});
    const rows = () => [...list.children];

    // Nummers bijwerken, en de eerste kan niet omhoog en de laatste niet omlaag.
    const refresh = () => rows().forEach((row, index) => {
      row.querySelector("h3").textContent = `Gang ${index + 1}`;
      row.querySelector("[data-up]").disabled = index === 0;
      row.querySelector("[data-down]").disabled = index === rows().length - 1;
    });

    const move = (row, step, button) => {
      const other = step < 0 ? row.previousElementSibling : row.nextElementSibling;
      if (!other) return;
      if (step < 0) other.before(row);
      else other.after(row);
      refresh();
      (button.disabled ? row.querySelector("[data-up]:enabled, [data-down]:enabled") : button)?.focus();
    };

    const add = (course = {}) => {
      courseNumber += 1;
      const input = (key, label, maxLength, required = false) => field(label, el("input", {
        name: `gang-${courseNumber}-${key}`, type: "text", maxLength, required, value: course[key] ?? "", "data-key": key,
      }));
      const button = (text, attribute, onclick) => {
        const element = link(text, onclick);
        if (attribute) element.setAttribute(attribute, "");
        return element;
      };
      const row = el("div", { className: "row" },
        el("h3", {}),
        el("div", { className: "columns" },
          input("name_nl", "Naam NL", 80, true),
          input("name_en", "Naam EN", 80),
          input("description_nl", "Omschrijving NL (mag leeg)", 200),
          input("description_en", "Omschrijving EN (mag leeg)", 200)),
        el("div", { className: "links" },
          button("Omhoog", "data-up", (click) => move(row, -1, click.currentTarget)),
          button("Omlaag", "data-down", (click) => move(row, 1, click.currentTarget)),
          button("Gang verwijderen", null, () => {
            const name = row.querySelector("input").value.trim();
            if (name && !confirm(`${name} uit het menu verwijderen?`)) return;
            row.remove();
            refresh();
          })));
      list.append(row);
      refresh();
      return row;
    };

    courses.forEach((course) => add(course));
    return {
      list,
      add: () => add().querySelector("input").focus(),
      read: () => rows().map((row) => Object.fromEntries(
        [...row.querySelectorAll("input")].map((input) => [input.dataset.key, input.value.trim()]),
      )),
    };
  }

  // Event toevoegen of bewerken

  function showForm(event, data) {
    const values = event || { number: data.popup_number, theme: "blauw", city: "" };
    const message = messageLine();
    const save = el("button", { type: "submit", className: "button" }, "Opslaan");
    const input = (name, props = {}) => el("input", { name, type: "text", maxLength: 100, required: true, value: values[name] ?? "", ...props });
    const optional = (name, maxLength, value = values[name]) => input(name, { required: false, maxLength, value: value ?? "" });
    const editor = courseEditor(values.courses ?? []);
    const visible = el("input", { id: "menu-zichtbaar", type: "checkbox", checked: Boolean(values.menu_visible) });
    const theme = el("select", { name: "theme" }, ...Object.entries(themes).map(([value, label]) => el("option", { value }, label)));
    theme.value = values.theme;

    const read = () => {
      const result = Object.fromEntries(new FormData(form));
      Object.keys(result).filter((key) => key.startsWith("gang-")).forEach((key) => delete result[key]);
      return {
        ...result,
        id: event?.id ?? "",
        number: Number(result.number),
        capacity: Number(result.capacity),
        max_guests: Number(result.max_guests),
        // De oude velden voor prijs en menu: vervangen door de nieuwe, dus leeg zodra je opslaat.
        price: "",
        menu_nl: "",
        menu_en: "",
        courses: editor.read(),
        menu_visible: visible.checked,
      };
    };

    const form = el("form", {
      onsubmit: (submit) => {
        submit.preventDefault();
        run(save, message, async () => {
          await call("admin_save_event", { p_event: read() });
          await showOverview();
        });
      },
    },
    el("div", { className: "columns" },
      field("Pop-upnummer", input("number", { type: "number", min: 1, max: 999, inputMode: "numeric" })),
      field("Maximum aantal personen", input("capacity", { type: "number", min: 1, max: 10000, inputMode: "numeric" })),
      field("Maximum per aanmelding", input("max_guests", { type: "number", min: 1, max: 6, inputMode: "numeric", value: values.max_guests ?? 6 }), "Van 1 tot en met 6 personen."),
      field("Kleur", theme),
      field("Start", input("starts", { type: "datetime-local" })),
      field("Einde", input("ends", { type: "datetime-local" })),
      field("Locatienaam", input("venue")),
      field("Straat en nummer", input("street")),
      field("Plaats", input("city")),
      field("Kaartlink", input("map_url", { type: "url", maxLength: 1000, placeholder: "https://" })),
      field("Prijstekst NL (mag leeg)", optional("price_nl", 150, values.price_nl ?? values.price)),
      field("Prijstekst EN (mag leeg)", optional("price_en", 150))),
    el("h2", {}, "Menu"),
    el("div", { className: "consent" }, visible, el("label", { htmlFor: visible.id }, "Menu zichtbaar")),
    el("p", { className: "help" }, "Uit? Dan staat er op de site “Volgt binnenkort” en is het menu nergens op te vragen. Is een Engelse tekst leeg, dan verschijnt de Nederlandse."),
    values.menu_nl && !values.courses.length
      ? el("p", { className: "typed old-menu" }, `Eerder ingevuld menu, vervalt als je opslaat:\n${values.menu_nl}`) : null,
    editor.list,
    link("Gang toevoegen", editor.add),
    el("div", { className: "columns menu-texts" },
      field("Opmerking NL (mag leeg)", optional("note_nl", 300)),
      field("Opmerking EN (mag leeg)", optional("note_en", 300)),
      field("Allergieregel NL (mag leeg)", optional("allergy_nl", 300)),
      field("Allergieregel EN (mag leeg)", optional("allergy_en", 300))),
    message, save,
    el("div", { className: "links" },
      link("Voorbeeld", () => {
        if (form.reportValidity()) showPreview({ ...read(), published: event?.published }, data, form, title);
      }),
      link("Terug", () => run(null, message, showOverview))));
    const title = el("h1", {}, event ? "Event bewerken" : "Nieuw event");
    show(title, form);
  }

  // Voorbeeld: de echte site in een kader, met de gegevens van dit event

  function showPreview(event, data, form, title) {
    const hidden = event.courses.length > 0 && !event.menu_visible;
    const site = {
      popup_number: data.popup_number,
      runclub_nl: data.runclub_nl,
      runclub_en: data.runclub_en,
      event: {
        ...event,
        date: event.starts.slice(0, 10),
        full: (event.persons ?? 0) >= event.capacity,
        menu: event.courses.length ? event : null,
      },
    };
    sessionStorage.setItem("voorbeeld", JSON.stringify(site));
    const message = messageLine();
    show(
      el("h1", {}, "Voorbeeld"),
      el("p", { className: "typed" }, "Zo ziet het event eruit. Aanmelden in dit voorbeeld wordt niet opgeslagen."),
      hidden ? el("p", { className: "typed" }, "Let op: het menu staat nog op niet zichtbaar. Alleen jij ziet het hier; op de site staat “Volgt binnenkort”.") : null,
      link("Terug", () => (form ? show(title, form) : run(null, message, showOverview))),
      message,
      el("iframe", { className: "preview", title: "Voorbeeld van het event", src: "../?voorbeeld" }),
    );
  }

  // Aanmeldingen

  // Een cel die met = + - @ begint, kan in Excel als formule worden uitgevoerd. Een apostrof ervoor voorkomt dat.
  function csvCell(value) {
    let text = String(value);
    if (/^[\s\u0000-\u001f]*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20]/.test(text) || /^[\t\r\n]/.test(text)) text = `'${text}`;
    return `"${text.replaceAll('"', '""')}"`;
  }

  function downloadCsv(filename, rows) {
    const text = "\uFEFF" + rows.map((row) => row.map(csvCell).join(";")).join("\r\n");
    const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
    const anchor = el("a", { href: url, download: filename });
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  function downloadSignups(event, signups) {
    downloadCsv(`maxs-popup-${String(event.number).padStart(2, "0")}.csv`, [
      ["Naam", "E-mail", "Personen", "Taal", "Aangemeld op", "Straat", "Postcode", "Plaats"],
      ...signups.map((signup) => [signup.name, signup.email, signup.guests, signup.language.toUpperCase(), signup.created,
        signup.street ?? "", signup.postal_code ?? "", signup.city ?? ""]),
    ]);
  }

  // Mails aan gasten: de mailapp opent met alles ingevuld, versturen doe je zelf. Allergieën komen nooit in een mail.

  function mailLink(text, email, [subject, lines]) {
    const body = encodeURIComponent(lines.filter((line) => line !== null).join("\r\n"));
    return el("a", {
      className: "link",
      href: `mailto:${encodeURIComponent(email).replace("%40", "@")}?subject=${encodeURIComponent(subject)}&body=${body}`,
    }, text);
  }

  function mailDate(event, language, options) {
    return new Intl.DateTimeFormat(language === "nl" ? "nl-NL" : "en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC", ...options })
      .format(new Date(`${event.starts.slice(0, 10)}T12:00:00Z`));
  }

  function confirmationMail(event, { name, guests, language }) {
    const dutch = language === "nl";
    const persons = dutch ? (guests === 1 ? "persoon" : "personen") : (guests === 1 ? "person" : "people");
    const details = [
      `${mailDate(event, language, { year: "numeric" })}, ${event.starts.slice(11, 16)}`,
      event.venue,
      `${event.street}, ${event.city}`,
      `${guests} ${persons}`,
      (dutch ? event.price_nl : event.price_en) || null,
    ];
    return dutch
      ? [`Je plek bij max’ op ${mailDate(event, language)}`, [`Hoi ${name},`, "", "Wat leuk dat je komt! Je reservering staat.", "", ...details, "",
        "Kun je er toch niet bij zijn? Laat het ons minstens een week van tevoren weten door op deze mail te antwoorden. Zeg je later af en vinden we geen vervanging, dan brengen we de al gemaakte kosten in rekening.", "", "Tot dan,", "max’"]]
      : [`Your spot at max’ on ${mailDate(event, language)}`, [`Hi ${name},`, "", "So nice that you’re coming! Your reservation is confirmed.", "", ...details, "",
        "Can’t make it after all? Let us know at least a week in advance by replying to this email. If you cancel later and we can’t find a replacement, we’ll charge you for the costs already made.", "", "See you then,", "max’"]];
  }

  function cardMail(event, { name, language }) {
    return language === "nl"
      ? ["Een warm welkom van max’", [`Hoi ${name},`, "", "Voor je aanschuift, heten we je graag alvast welkom. Onze welkomstkaart vind je in de bijlage.", "",
        `Dank je wel voor je reservering. We kijken uit naar je komst op ${mailDate(event, language)}.`, "", "Tot dan,", "max’"]]
      : ["A warm welcome from max’", [`Hi ${name},`, "", "Before you join us, we’d love to welcome you. You’ll find our welcome card attached.", "",
        `Thank you for your reservation. We look forward to seeing you on ${mailDate(event, language)}.`, "", "See you then,", "max’"]];
  }

  function guestRow(event, signup) {
    const message = messageLine();
    const sentLine = (kind, key, label, mail) => {
      const mark = (text, sent) => link(text, (click) => run(click.currentTarget, message, async () => {
        signup[key] = await call("admin_mark_sent", { p_id: signup.id, p_kind: kind, p_sent: sent });
        row.replaceWith(guestRow(event, signup));
      }));
      return el("div", {},
        el("p", { className: "typed" }, `${label}: ${signup[key] ? `verstuurd op ${signup[key]}` : "nog niet verstuurd"}`),
        el("div", { className: "links" }, ...(signup[key] ? [mark("Ongedaan maken", false)] : [mail, mark("Zet op verstuurd", true)])));
    };
    const row = el("div", { className: "row" },
      el("p", { className: "typed" }, signup.name),
      el("p", { className: "typed" }, signup.email),
      el("p", {}, `${signup.guests} ${signup.guests === 1 ? "persoon" : "personen"} / ${signup.language} / ${signup.created}`),
      signup.street ? el("p", { className: "typed" }, `Welkomstkaart naar: ${signup.street}, ${signup.postal_code} ${signup.city}`) : null,
      signup.allergies ? el("p", { className: "typed" }, `Allergieën: ${signup.allergies}`) : null,
      sentLine("confirmation", "confirmed", "Bevestiging", mailLink("Mail bevestiging", signup.email, confirmationMail(event, signup))),
      sentLine("card", "card_sent", signup.street ? "Welkomstkaart per post" : "Welkomstkaart per mail",
        signup.street ? null : mailLink("Mail welkomstkaart", signup.email, cardMail(event, signup))),
      message,
      link("Verwijderen", (click) => {
        if (!confirm(`Aanmelding van ${signup.name} verwijderen?`)) return;
        run(click.currentTarget, message, async () => {
          await call("admin_delete_signup", { p_id: signup.id });
          await showSignups(event);
        });
      }));
    return row;
  }

  async function showSignups(event) {
    const signups = await call("admin_signups", { p_event: event.id });
    const message = messageLine();
    const total = signups.reduce((sum, signup) => sum + signup.guests, 0);
    const allergies = signups.filter((signup) => signup.allergies).length;
    const cards = signups.filter((signup) => signup.street).length;
    show(
      el("h1", {}, `Pop-up ${String(event.number).padStart(2, "0")}`),
      el("p", {}, `${total} van ${event.capacity} personen`),
      allergies ? el("p", { className: "typed" }, `Bij ${allergies} ${allergies === 1 ? "aanmelding" : "aanmeldingen"} staan allergieën. Die worden 7 dagen na het event automatisch gewist en staan niet in de CSV.`) : null,
      cards ? el("p", { className: "typed" }, `${cards} ${cards === 1 ? "gast ontvangt" : "gasten ontvangen"} de welkomstkaart graag thuis. De adressen staan in de CSV en worden 7 dagen na het event hier automatisch gewist. Verwijder een gedownloade CSV zelf zodra de kaarten zijn verstuurd.`) : null,
      el("div", { className: "links" },
        link("Terug", () => run(null, message, showOverview)),
        signups.length ? link("Download CSV", () => downloadSignups(event, signups)) : null),
      signups.length ? el("p", { className: "typed" }, "De mailknoppen openen je mailapp met alles ingevuld. Voeg bij de welkomstkaart zelf de afbeelding toe. Zet de mail na het versturen hier op verstuurd.") : null,
      message,
      ...(signups.length ? signups.map((signup) => guestRow(event, signup)) : [el("p", { className: "row" }, "Nog geen aanmeldingen.")]),
    );
  }

  // Mailinglijst: mensen die toestemming gaven voor nieuws

  async function showContacts() {
    const contacts = await call("admin_contacts");
    const message = messageLine();
    show(
      el("h1", {}, "Mailinglijst"),
      el("p", {}, `${contacts.length} ${contacts.length === 1 ? "adres" : "adressen"}`),
      el("p", { className: "typed" }, "Deze mensen gaven toestemming voor nieuws over pop-ups en ontwikkelingen. Zet adressen bij het mailen altijd in BCC en schrijf erbij hoe iemand zich afmeldt. Meldt iemand zich af? Verwijder het adres dan hier."),
      el("div", { className: "links" },
        link("Terug", () => run(null, message, showOverview)),
        contacts.length ? link("Download CSV", () => downloadCsv("maxs-mailinglijst.csv", [
          ["E-mail", "Taal", "Toestemming op"],
          ...contacts.map((contact) => [contact.email, contact.language.toUpperCase(), contact.created]),
        ])) : null),
      message,
      ...(contacts.length ? contacts.map((contact) => el("div", { className: "row" },
        el("p", { className: "typed" }, contact.email),
        el("p", {}, `${contact.language} / ${contact.created}`),
        link("Verwijderen", (click) => {
          if (!confirm(`${contact.email} verwijderen?`)) return;
          run(click.currentTarget, message, async () => {
            await call("admin_delete_contact", { p_id: contact.id });
            await showContacts();
          });
        }))) : [el("p", { className: "row" }, "Nog geen adressen.")]),
    );
  }

  const showStats = window.maxsInzichten({ el, link, run, call, show, messageLine, showOverview });

  // Start

  loadSession();
  if (!config.url || !config.key) {
    logoutButton.hidden = true;
    show(el("h1", {}, "Beheer"), el("p", { className: "typed" }, "Het beheer is nog niet gekoppeld."));
  } else if (session) {
    showOverview().catch((error) => error && showLogin(error.message));
  } else {
    showLogin();
  }
})();
