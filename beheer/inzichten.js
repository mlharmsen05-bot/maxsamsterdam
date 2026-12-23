// Dashboard met totalen per dag, zonder gegevens over personen. beheer.js geeft de hulpfuncties mee.
window.maxsInzichten = ({ el, link, run, call, show, messageLine, showOverview }) => {
  const colors = {
    visits: "#257de0", runclub: "#f47230", amsterdam: "#00b894", menu: "#6a4ce2",
    telefoon: "#6a4ce2", computer: "#f2a600", tablet: "#ee7fac", nl: "#6a4ce2", en: "#f2a600",
  };
  const sources = {
    direct: "Rechtstreeks of onbekend", instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok", whatsapp: "WhatsApp",
    google: "Google", zoekmachine: "Andere zoekmachine", qr: "QR-code op drukwerk", anders: "Andere website",
  };
  const clicks = {
    menu: "Menu bekeken", runclub_knop: "Knop Join Max’ Run Club", amsterdam_link: "Link @maxs.amsterdam",
    runclub_link: "Link @maxs.runclub", kaart: "Adres op de kaart", taal: "Andere taal gekozen",
  };
  const clickColors = { runclub_knop: colors.runclub, runclub_link: colors.runclub, amsterdam_link: colors.amsterdam };
  const periods = [[7, "7 dagen"], [30, "30 dagen"], [90, "90 dagen"], [365, "Jaar"]];
  let resizeObserver = null;

  const format = new Intl.NumberFormat("nl-NL");
  const number = (value) => format.format(value || 0);
  const percent = (part, whole) => {
    if (!whole || !part) return "0%";
    const value = (part / whole) * 100;
    return value < 1 ? "<1%" : `${Math.round(value)}%`;
  };
  const date = (day, options) => new Date(`${day}T12:00:00Z`).toLocaleDateString("nl-NL", { timeZone: "UTC", ...options });

  function svg(tag, attributes = {}, ...children) {
    const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
    Object.entries(attributes).forEach(([key, value]) => element.setAttribute(key, value));
    element.append(...children);
    return element;
  }

  function swatch(color) {
    const element = el("span", { className: "swatch" });
    element.style.background = color;
    return element;
  }

  function card(className, title, subtitle, ...children) {
    return el("section", { className: `card ${className}` },
      el("h2", {}, title), subtitle ? el("p", { className: "muted" }, subtitle) : null, ...children);
  }

  function legend(items) {
    return el("ul", { className: "legend" }, ...items.map(([color, label]) => el("li", {}, swatch(color), label)));
  }

  function table(head, rows) {
    return el("details", {}, el("summary", {}, "Bekijk als tabel"), el("div", { className: "table-scroll" }, el("table", {},
      el("thead", {}, el("tr", {}, ...head.map((text) => el("th", { scope: "col" }, text)))),
      el("tbody", {}, ...rows.map((row) => el("tr", {}, ...row.map((cell) => el("td", {}, String(cell)))))))));
  }

  // Vergelijking met de periode ervoor. Een pijl en tekst, zodat de kleur niet alleen staat.
  function change(current, before, days) {
    if (before === null) return el("p", { className: "muted" }, "Nog geen vorige periode");
    if (current === before) return el("p", { className: "muted" }, "Gelijk aan de periode ervoor");
    const up = current > before;
    const difference = before ? `${Math.round((Math.abs(current - before) / before) * 100)}%` : number(current - before);
    return el("p", { className: up ? "up" : "down" }, `${up ? "▲" : "▼"} ${difference}`,
      el("span", { className: "muted" }, ` was ${number(before)} in de ${days} dagen ervoor`));
  }

  function tile(className, label, value, before, days, share, color) {
    return el("section", { className: `card tile ${className}` },
      el("h2", {}, color ? swatch(color) : null, label),
      el("p", { className: "value" }, number(value)),
      share ? el("p", { className: "share" }, share) : null,
      change(value, before, days));
  }

  function bars(rows, whole, empty, highest = Math.max(1, ...rows.map((row) => row.value))) {
    if (!rows.length) return el("p", { className: "muted empty" }, empty);
    return el("ul", { className: "bars" }, ...rows.map(({ label, value, color }) => {
      const bar = el("div", { className: "bar" });
      bar.style.width = `${(value / highest) * 100}%`;
      bar.style.background = color;
      return el("li", {}, el("span", {}, label),
        el("span", { className: "count" }, el("b", {}, number(value)), el("span", { className: "muted" }, percent(value, whole))),
        el("div", { className: "track" }, bar));
    }));
  }

  // Eén balk, verdeeld in delen, met de getallen eronder.
  function split(title, items) {
    const total = items.reduce((sum, item) => sum + item.value, 0);
    const parts = items.filter((item) => item.value > 0).map((item) => {
      const part = el("div", { className: "part" });
      part.style.flexGrow = item.value;
      part.style.background = item.color;
      return part;
    });
    return el("div", { className: "split" }, el("h3", {}, title),
      el("div", { className: "parts", "aria-hidden": "true" }, ...parts),
      el("ul", { className: "split-list" }, ...items.map((item) => el("li", {},
        swatch(item.color), el("span", {}, item.label),
        el("b", {}, percent(item.value, total)), el("span", { className: "muted" }, number(item.value))))));
  }

  // Ronde stappen voor de as: 1, 2 of 5 keer een macht van tien.
  function ticks(highest) {
    const rough = Math.max(1, highest / 4);
    const power = 10 ** Math.floor(Math.log10(rough));
    const step = [1, 2, 5, 10].map((factor) => factor * power).find((value) => value >= rough);
    const top = Math.max(step, Math.ceil(highest / step) * step);
    return Array.from({ length: Math.round(top / step) + 1 }, (_, index) => index * step);
  }

  // Tekent een lijn- of staafgrafiek op de echte breedte, met aflezing via muis, vinger en pijltjestoetsen.
  function chart({ name, points, series, columns, height, labelEvery }) {
    const tooltip = el("div", { className: "tooltip", hidden: true });
    const holder = el("div", { className: "chart", tabIndex: 0, role: "img", "aria-label": `${name}. De cijfers staan in de tabel eronder.` });
    const steps = ticks(Math.max(...points.flatMap((point) => series.map(({ key }) => point[key]))));
    const top = steps.at(-1);
    let active = -1;
    let select = () => {};

    function draw() {
      const width = holder.clientWidth;
      if (!width) return;
      const left = 12 + number(top).length * 8;
      const right = columns ? 0 : 8;
      const bottom = height - 26;
      const band = (width - left - right) / points.length;
      const x = (index) => (columns || points.length === 1
        ? left + band * (index + 0.5)
        : left + ((width - left - right) * index) / (points.length - 1));
      const y = (value) => bottom - (value / top) * (bottom - 10);
      const root = svg("svg", { width, height, viewBox: `0 0 ${width} ${height}`, "aria-hidden": "true" });

      steps.forEach((step) => root.append(
        svg("line", { x1: left, x2: width, y1: y(step), y2: y(step), class: step ? "grid" : "base" }),
        svg("text", { x: left - 8, y: y(step) + 4, "text-anchor": "end" }, number(step))));

      const every = labelEvery || Math.ceil(points.length / Math.max(2, Math.floor((width - left) / 90)));
      points.forEach((point, index) => {
        if (index % every) return;
        const position = x(index);
        const edge = position + 26 > width ? "end" : position - 26 < left && !columns ? "start" : "middle";
        root.append(svg("text", { x: edge === "end" ? width : position, y: height - 6, "text-anchor": edge }, point.short));
      });

      const marks = [];
      const cursor = svg("line", { y1: 10, y2: bottom, class: "cursor", visibility: "hidden" });
      if (columns) {
        const thick = Math.min(24, Math.max(2, band - 2));
        points.forEach((point, index) => {
          const value = point[series[0].key];
          const from = x(index) - thick / 2;
          const high = bottom - y(value);
          const round = Math.min(4, high, thick / 2);
          const mark = svg("path", {
            d: `M${from} ${bottom}V${y(value) + round}q0 ${-round} ${round} ${-round}h${thick - 2 * round}q${round} 0 ${round} ${round}V${bottom}Z`,
            fill: series[0].color, class: "mark",
          });
          marks.push(mark);
          if (value) root.append(mark);
        });
      } else {
        root.append(cursor);
        series.forEach(({ key, color, area }) => {
          const line = points.map((point, index) => `${index ? "L" : "M"}${x(index)} ${y(point[key])}`).join("");
          if (area) root.append(svg("path", { d: `${line}L${x(points.length - 1)} ${bottom}L${x(0)} ${bottom}Z`, fill: color, "fill-opacity": 0.1 }));
          root.append(svg("path", { d: line, fill: "none", stroke: color, "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }));
        });
      }
      const dots = columns ? [] : series.map(({ color }) => svg("circle", { r: 5, fill: color, class: "dot", visibility: "hidden" }));
      root.append(...dots);
      holder.replaceChildren(root, tooltip);

      select = (index) => {
        active = index;
        const point = points[index];
        tooltip.hidden = !point;
        cursor.setAttribute("visibility", point ? "visible" : "hidden");
        dots.forEach((dot, place) => {
          dot.setAttribute("visibility", point ? "visible" : "hidden");
          if (!point) return;
          dot.setAttribute("cx", x(index));
          dot.setAttribute("cy", y(point[series[place].key]));
        });
        marks.forEach((mark, place) => mark.classList.toggle("dim", Boolean(point) && place !== index));
        if (!point) return;
        cursor.setAttribute("x1", x(index));
        cursor.setAttribute("x2", x(index));
        tooltip.replaceChildren(el("p", { className: "muted" }, point.label),
          ...series.map(({ key, label, color }) => el("p", {}, swatch(color), el("b", {}, number(point[key])), ` ${label}`)));
        const place = x(index) + 14 + tooltip.offsetWidth > width ? x(index) - 14 - tooltip.offsetWidth : x(index) + 14;
        tooltip.style.left = `${Math.max(0, place)}px`;
      };
      holder.onpointermove = holder.onpointerdown = (event) => {
        const position = event.clientX - holder.getBoundingClientRect().left;
        const index = columns ? Math.floor((position - left) / band) : Math.round(((position - left) / (width - left - right)) * (points.length - 1));
        select(Math.min(points.length - 1, Math.max(0, index)));
      };
      select(-1);
    }

    holder.addEventListener("pointerleave", () => select(-1));
    holder.addEventListener("blur", () => select(-1));
    holder.addEventListener("keydown", (event) => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      if (!step) return;
      event.preventDefault();
      select(Math.min(points.length - 1, Math.max(0, active < 0 ? points.length - 1 : active + step)));
    });
    holder.draw = draw;
    return holder;
  }

  function group(days) {
    if (days.length <= 90) {
      return days.map(({ day, visits, runclub = 0, amsterdam = 0 }) => ({
        label: date(day, { weekday: "long", day: "numeric", month: "long" }), short: date(day, { day: "numeric", month: "short" }), visits, runclub, amsterdam,
      }));
    }
    const months = new Map();
    days.forEach(({ day, visits, runclub = 0, amsterdam = 0 }) => {
      const key = day.slice(0, 7);
      const month = months.get(key) || { label: date(day, { month: "long", year: "numeric" }), short: date(day, { month: "short" }), visits: 0, runclub: 0, amsterdam: 0 };
      month.visits += visits;
      month.runclub += runclub;
      month.amsterdam += amsterdam;
      months.set(key, month);
    });
    return [...months.values()];
  }

  const ranked = (labels, counts, color) => Object.entries(labels)
    .map(([key, label]) => ({ label, value: counts[key] || 0, color: color(key) }))
    .filter((row) => row.value > 0)
    .sort((a, b) => b.value - a.value);

  // Melden mensen die het menu bekijken zich vaker aan dan mensen die dat niet doen?
  function menuCard(action) {
    const viewers = action("event_menu");
    const others = Math.max(0, action("event_open") - viewers);
    const after = action("aangemeld_na_menu");
    const without = Math.max(0, action("event_aangemeld") - after);
    if (!action("event_open")) {
      return card("", "Helpt het menu bij het aanmelden?", null,
        el("p", { className: "muted empty" }, "Dit vult zich zodra er een event met een menu online staat en er nog plek is."));
    }
    const rate = (part, whole) => (whole ? Math.min(100, (part / whole) * 100) : 0);
    const groups = [
      { label: "Bekeken het menu", people: viewers, signed: after, color: colors.menu },
      { label: "Bekeken het menu niet", people: others, signed: without, color: colors.visits },
    ];
    const highest = Math.max(1, ...groups.map((item) => rate(item.signed, item.people)));
    const compare = el("ul", { className: "bars" }, ...groups.map(({ label, people, signed, color }) => {
      const bar = el("div", { className: "bar" });
      bar.style.width = `${(rate(signed, people) / highest) * 100}%`;
      bar.style.background = color;
      return el("li", {}, el("span", {}, label), el("b", {}, people ? `${Math.round(rate(signed, people))}% meldt zich aan` : "Nog niemand"),
        el("div", { className: "track" }, bar),
        el("span", { className: "muted" }, `${number(signed)} van de ${number(people)} bezoeken`));
    }));
    const steps = [
      { label: "Menu bekeken", value: viewers, color: colors.menu },
      { label: "Tikte daar op Aanmelden", value: action("menu_knop"), color: colors.menu },
      { label: "Aangemeld na het menu", value: after, color: colors.menu },
    ];
    const signups = after + without;
    return card("", "Helpt het menu bij het aanmelden?",
      signups ? `${number(after)} van de ${number(signups)} aanmeldingen (${percent(after, signups)}) bekeken eerst het menu.` : "Nog geen aanmeldingen in deze periode.",
      el("div", { className: "two" },
        el("div", {}, el("h3", {}, "Wie meldt zich vaker aan?"), compare),
        el("div", {}, el("h3", {}, "Van menu naar aanmelding"), bars(steps, viewers, "", Math.max(1, viewers)))),
      el("p", { className: "muted small" }, signups < 30
        ? "Er zijn nog weinig aanmeldingen. Trek pas conclusies bij minstens 30 aanmeldingen."
        : "Dit laat een verband zien, geen bewijs: wie al wil komen, bekijkt misschien ook eerder het menu."));
  }

  async function showStats(period = 30) {
    // De vorige periode is het verschil tussen de dubbele en de enkele periode.
    const comparable = period * 2 <= 366;
    const [data, double] = await Promise.all([
      call("admin_stats", { p_days: period }),
      comparable ? call("admin_stats", { p_days: period * 2 }) : null,
    ]);
    const { bezoek = {}, bron = {}, apparaat = {}, taal = {}, uur = {}, actie = {} } = data.totals;
    const hasPrevious = Boolean(double && data.first_day && data.first_day <= double.days[0].day);
    const previous = (metric, detail, current) => (hasPrevious ? (double.totals[metric]?.[detail] || 0) - current : null);
    const visits = bezoek.totaal || 0;
    const action = (key) => actie[key] || 0;
    const actionTile = (className, label, key, color) => tile(className, label, action(key), previous("actie", key, action(key)), period,
      `${percent(action(key), visits)} van de bezoeken`, color);

    const message = messageLine();
    const points = group(data.days);
    const busiest = points.reduce((best, point) => (point.visits > best.visits ? point : best));
    const hours = Array.from({ length: 24 }, (_, hour) => {
      const key = String(hour).padStart(2, "0");
      return { label: `${key}:00 tot ${String((hour + 1) % 24).padStart(2, "0")}:00`, short: `${key}:00`, visits: uur[key] || 0 };
    });
    const busiestHour = hours.reduce((best, hour) => (hour.visits > best.visits ? hour : best));

    const series = [
      { key: "visits", label: "bezoeken", color: colors.visits, area: true },
      { key: "runclub", label: "naar @maxs.runclub", color: colors.runclub },
      { key: "amsterdam", label: "naar @maxs.amsterdam", color: colors.amsterdam },
    ];
    const main = chart({ name: "Bezoeken en kliks naar beide Instagram-accounts", points, series, height: 280 });
    const day = chart({ name: "Bezoeken per uur van de dag", points: hours, series: [series[0]], columns: true, height: 200, labelEvery: 6 });

    const funnel = [
      { label: "Bezoeken", value: visits, color: colors.visits },
      { label: "Aanmeldformulier geopend", value: action("aanmelden"), color: colors.visits },
      { label: "Aangemeld", value: action("aangemeld"), color: colors.visits },
    ];
    const full = [
      { label: "Te laat, pop-up was vol", value: action("te_laat"), color: colors.visits },
      { label: "Houd me op de hoogte geopend", value: action("op_de_hoogte"), color: colors.visits },
      { label: "Op de mailinglijst gezet", value: action("mailinglijst"), color: colors.visits },
    ];
    const clickRows = ranked(clicks, actie, (key) => clickColors[key] || colors.visits);

    const choices = periods.map(([days, label]) => {
      const button = link(label, (event) => run(event.currentTarget, message, () => showStats(days)));
      button.setAttribute("aria-pressed", String(days === period));
      return button;
    });
    const now = new Date().toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" });
    const since = data.first_day ? `Geteld sinds ${date(data.first_day, { day: "numeric", month: "long", year: "numeric" })}` : "Nog niets geteld";

    show(el("div", { className: "dashboard-top" },
      el("div", {}, link("← Terug naar events", (event) => run(event.currentTarget, message, showOverview)),
        el("h1", {}, "Inzichten"), el("p", { className: "muted" }, `${since}. Bijgewerkt om ${now}.`)),
      el("div", { className: "controls" },
        el("div", { className: "segments", role: "group", "aria-label": "Periode" }, ...choices),
        link("Vernieuwen", (event) => run(event.currentTarget, message, () => showStats(period))))),
    message,
    el("div", { className: "dashboard-grid" },
      tile("", "Bezoeken", visits, previous("bezoek", "totaal", visits), period, null, colors.visits),
      actionTile("", "Naar @maxs.runclub", "runclub", colors.runclub),
      actionTile("", "Naar @maxs.amsterdam", "amsterdam_link", colors.amsterdam),
      actionTile("", "Aangemeld", "aangemeld"),
      actionTile("", "Op de mailinglijst", "mailinglijst"),
      actionTile("", "Klikte ergens op", "klik"),
      card("wide", period > 90 ? "Verkeer per maand" : "Verkeer per dag",
        busiest.visits ? `Drukste ${period > 90 ? "maand" : "dag"}: ${busiest.label}, ${number(busiest.visits)} bezoeken` : "Zodra er bezoek is, zie je hier het verloop.",
        legend([[colors.visits, "Bezoeken"], [colors.runclub, "Naar @maxs.runclub"], [colors.amsterdam, "Naar @maxs.amsterdam"]]), main,
        table([period > 90 ? "Maand" : "Dag", "Bezoeken", "@maxs.runclub", "@maxs.amsterdam"], points.map((point) => [point.label, number(point.visits), number(point.runclub), number(point.amsterdam)]))),
      card("side", "Van bezoek naar aanmelding", "Percentage van alle bezoeken", bars(funnel, visits, "", Math.max(1, visits)),
        el("h3", {}, "Als de pop-up vol is"), bars(full, visits, "", Math.max(1, visits))),
      menuCard(action),
      card("third", "Hoe ze ons vinden", null, bars(ranked(sources, bron, () => colors.visits), visits, "Nog niets geteld.")),
      card("third", "Waar ze op klikken", null,
        clickRows.length ? legend([[colors.runclub, "Naar @maxs.runclub"], [colors.amsterdam, "Naar @maxs.amsterdam"], [colors.visits, "Blijft op de site of kaart"]]) : null,
        bars(clickRows, visits, "Nog nergens op geklikt.")),
      card("third", "Wie er kijkt", null,
        split("Apparaat", [["telefoon", "Telefoon"], ["computer", "Computer"], ["tablet", "Tablet"]].map(([key, label]) => ({ label, value: apparaat[key] || 0, color: colors[key] }))),
        split("Taal bij binnenkomst", [["nl", "Nederlands"], ["en", "Engels"]].map(([key, label]) => ({ label, value: taal[key] || 0, color: colors[key] })))),
      card("half", "Hoe laat ze komen", busiestHour.visits ? `Drukste uur: ${busiestHour.label}` : "Nog niets geteld.", day,
        table(["Uur", "Bezoeken"], hours.map((hour) => [hour.label, number(hour.visits)]))),
      card("half", "Goed om te weten", null, el("ul", { className: "notes" },
        el("li", {}, "Dit zijn bezoeken, geen unieke personen. Wie twee keer langskomt, telt twee keer."),
        el("li", {}, "Elke klik telt hoogstens één keer per bezoek."),
        el("li", {}, "Wie vandaag het menu bekijkt en zich morgen aanmeldt, telt als aangemeld zonder menu. We herkennen niemand bij een volgend bezoek."),
        el("li", {}, "Je eigen bezoeken tellen niet mee in een browser waarin je hier bent ingelogd."),
        el("li", {}, "Zet ", el("b", {}, "?via=instagram"), " achter de link in je Instagram-bio. Dan herken je dat bezoek altijd."),
        el("li", {}, "Zet je ooit een QR-code op een flyer of tafelkaart? Gebruik dan een link met ", el("b", {}, "?via=qr"), ". Zonder QR-code zie je die regel niet."))),
    ));
    document.body.classList.add("dashboard");

    resizeObserver?.disconnect();
    resizeObserver = new ResizeObserver(() => [main, day].forEach((item) => item.draw()));
    resizeObserver.observe(main);
    main.draw();
    day.draw();
  }

  return showStats;
};
