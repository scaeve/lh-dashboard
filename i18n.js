// Teksten van het dashboard in het Nederlands en het Engels.
//
// - De taal kiest het script in <head> van index.html (bewaarde keuze, anders
//   de taal van de browser) en zet hem op <html lang>; dit module leest hem daar.
// - Vaste teksten in de HTML hebben data-i18n="sleutel" (tekst) of
//   data-i18n-aria="sleutel" (aria-label, en title als die er is).
// - Notities en waarschuwingen komen Nederlands van de server; de bekende
//   vertaalt translateNote, de rest blijft zoals hij is.

const STORAGE_KEY = "la-haya:lang";
export const LANGUAGES = ["nl", "en"];

const plural = (n, one, many) => (n === 1 ? one : many);

const STRINGS = {
  nl: {
    locale: "nl-NL",
    title: "Woningen · La Haya Agent",
    otherLanguage: "English",
    lockText: "Vul je wachtwoord in",
    password: "Wachtwoord",
    remember: "Onthoud op dit apparaat",
    unlock: "Ontgrendel",
    unlocking: "Ontgrendelen…",
    heading: "Woningen",
    loading: "Laden…",
    lock: "Vergrendel",
    locked: "Vergrendeld",
    segOpen: "Open",
    segCandidate: "Kandidaten",
    segApplied: "Gereageerd",
    segHidden: "Verborgen",
    location: "Locatie",
    allLocations: "Alle locaties",
    sortBy: "Sorteer op",
    sortPreference: "Voorkeur",
    sortNewest: "Nieuwste",
    sortPrice: "Laagste huur",
    sortDeadline: "Deadline",
    listings: "Woningen",
    sources: "Bronnen",
    undo: "Herstel",
    newBadge: "Nieuw",
    view: "Bekijk",
    viewHint: " advertentie (opent in nieuw tabblad)",
    applied: "Gereageerd",
    hide: "Verberg",
    show: "Toon",
    candidate: "Kandidaat",
    candidateAdd: "Markeer als kandidaat",
    candidateRemove: "Haal uit kandidaten",

    passwordChanged: "Het wachtwoord is gewijzigd. Vul het nieuwe wachtwoord in.",
    passwordEmpty: "Vul je wachtwoord in.",
    passwordWrong: "Dat wachtwoord klopt niet. Probeer het opnieuw.",
    unlockFailed: "Ontgrendelen lukte niet. Herlaad de pagina en probeer het opnieuw.",

    deadlineExpired: "Reactietermijn verlopen",
    minutesLeft: (n) => `nog ${n} min`,
    hoursLeft: (n) => `nog ${n} uur`,
    daysLeft: (n) => `nog ${n} ${plural(n, "dag", "dagen")}`,
    applyBy: (date, remaining) => `Reageren tot ${date} · ${remaining}`,
    unknown: "onbekend",
    rooms: (n) => `${n} ${plural(n, "kamer", "kamers")}`,
    total: (amount) => `${amount} totaal`,
    perMonth: (amount) => `${amount} p/m`,
    priceUnknown: "Prijs onbekend",
    found: (source, ago) => `${source} · gevonden ${ago}`,
    updated: (ago) => `Bijgewerkt ${ago}`,
    notUpdated: "Nog niet bijgewerkt",
    openCount: (n) => `${n} open ${plural(n, "woning", "woningen")}`,

    empty: {
      open: ["Geen open woningen", "Zodra er een woning binnenkomt die aan je eisen voldoet, krijg je een Telegram-bericht en verschijnt hij hier."],
      candidate: ["Nog geen kandidaten", "Tik bij een woning op de vlag om hem hier te bewaren."],
      applied: ["Nog nergens op gereageerd", "Tik bij een woning op Gereageerd om hem hier te bewaren."],
      hidden: ["Niets verborgen", "Woningen die je verbergt, kun je hier terugvinden."],
    },
    emptyFiltered: "Kies bij locatie voor Alle locaties om meer te zien.",
    loadErrorSummary: "Kon de gegevens niet laden",
    loadErrorTitle: "Gegevens niet beschikbaar",
    loadErrorBody: "Er is nog geen data, of de verbinding is weggevallen. Draait de Scrape-workflow al? Herlaad de pagina om het opnieuw te proberen.",

    toast: { applied: "Gemarkeerd als gereageerd", hidden: "Woning verborgen", candidate: "Toegevoegd aan kandidaten" },

    sourceOk: (n) => `Werkt · ${n} ${plural(n, "advertentie", "advertenties")}`,
    sourceWarn: (reason) => `Haperde · ${reason}`,
    sourceError: (reason) => `Storing · ${reason}`,
    errNoListings: "geen advertenties gevonden",
    errNoMail: "geen alertmail ontvangen; is de zoekopdracht verlopen?",
    errMailbox: "inloggen op de mailbox mislukt",
    errMailLayout: "alertmail niet te lezen; is de opmaak veranderd?",
    errStatus: (code) => `de site gaf foutcode ${code}`,
    errTimeout: "de site reageerde niet op tijd",
    errDropped: "de verbinding viel halverwege weg",
    errConnect: "kon geen verbinding maken",
    errOther: "onverwacht antwoord van de site",
  },

  en: {
    locale: "en-GB",
    title: "Homes · La Haya Agent",
    otherLanguage: "Nederlands",
    lockText: "Enter your password",
    password: "Password",
    remember: "Remember on this device",
    unlock: "Unlock",
    unlocking: "Unlocking…",
    heading: "Homes",
    loading: "Loading…",
    lock: "Lock",
    locked: "Locked",
    segOpen: "Open",
    segCandidate: "Shortlist",
    segApplied: "Applied",
    segHidden: "Hidden",
    location: "Location",
    allLocations: "All locations",
    sortBy: "Sort by",
    sortPreference: "Preference",
    sortNewest: "Newest",
    sortPrice: "Lowest rent",
    sortDeadline: "Deadline",
    listings: "Homes",
    sources: "Sources",
    undo: "Undo",
    newBadge: "New",
    view: "View",
    viewHint: " listing (opens in a new tab)",
    applied: "Applied",
    hide: "Hide",
    show: "Show",
    candidate: "Shortlist",
    candidateAdd: "Add to shortlist",
    candidateRemove: "Remove from shortlist",

    passwordChanged: "The password has changed. Enter the new password.",
    passwordEmpty: "Enter your password.",
    passwordWrong: "That password isn't right. Try again.",
    unlockFailed: "Couldn't unlock. Reload the page and try again.",

    deadlineExpired: "Deadline passed",
    minutesLeft: (n) => `${n} min left`,
    hoursLeft: (n) => `${n} ${plural(n, "hour", "hours")} left`,
    daysLeft: (n) => `${n} ${plural(n, "day", "days")} left`,
    applyBy: (date, remaining) => `Apply by ${date} · ${remaining}`,
    unknown: "unknown",
    rooms: (n) => `${n} ${plural(n, "room", "rooms")}`,
    total: (amount) => `${amount} total`,
    perMonth: (amount) => `${amount} /month`,
    priceUnknown: "Price unknown",
    found: (source, ago) => `${source} · found ${ago}`,
    updated: (ago) => `Updated ${ago}`,
    notUpdated: "Not updated yet",
    openCount: (n) => `${n} open ${plural(n, "home", "homes")}`,

    empty: {
      open: ["No open homes", "When a home that meets your criteria comes in, you'll get a Telegram message and it shows up here."],
      candidate: ["Your shortlist is empty", "Tap the flag on a home to keep it here."],
      applied: ["Nothing applied for yet", "Tap Applied on a home to keep it here."],
      hidden: ["Nothing hidden", "Homes you hide can be found here."],
    },
    emptyFiltered: "Choose All locations to see more.",
    loadErrorSummary: "Couldn't load the data",
    loadErrorTitle: "Data not available",
    loadErrorBody: "There's no data yet, or the connection dropped. Is the Scrape workflow running? Reload the page to try again.",

    toast: { applied: "Marked as applied", hidden: "Home hidden", candidate: "Added to shortlist" },

    sourceOk: (n) => `Working · ${n} ${plural(n, "listing", "listings")}`,
    sourceWarn: (reason) => `Hiccup · ${reason}`,
    sourceError: (reason) => `Down · ${reason}`,
    errNoListings: "no listings found",
    errNoMail: "no alert mail received; has the saved search expired?",
    errMailbox: "couldn't log in to the mailbox",
    errMailLayout: "couldn't read the alert mail; has its layout changed?",
    errStatus: (code) => `the site returned error ${code}`,
    errTimeout: "the site didn't respond in time",
    errDropped: "the connection dropped halfway",
    errConnect: "couldn't connect",
    errOther: "unexpected response from the site",
  },
};

/** Bekende Nederlandse notities en waarschuwingen van de server, met hun Engelse versie. */
const NOTES_EN = [
  [/^toewijzing: inschrijfduur$/, () => "allocated by registration time"],
  [/^toewijzing: loting$/, () => "allocated by lottery"],
  [/^toewijzing: (.+)$/, (m) => `allocation: ${m[1]}`],
  [/^inschrijving (.+) vereist$/, (m) => `${m[1]} registration required`],
  [/^doelgroep: (.+)$/, (m) => `target group: ${m[1].replace("aangepaste woning", "adapted home").replace("jongeren", "young people")}`],
  [/^direct beschikbaar$/, () => "available now"],
  [/^zorgwoning$/, () => "care home"],
  [/^alleen (\d+)\+$/, (m) => `${m[1]}+ only`],
  [/^vanaf (\d+) jaar$/, (m) => `age ${m[1]}+`],
  [/^voorrang sleutelberoepen$/, () => "priority for key workers"],
  [/^m² onbekend$/, () => "m² unknown"],
  [/^kamers onbekend$/, () => "rooms unknown"],
  [/^slaapkamers onbekend$/, () => "bedrooms unknown"],
];

const HOUSING_TYPES_EN = { sociaal: "social housing", middenhuur: "mid-market rent", "vrije sector": "private sector", kamer: "room" };

export let lang = LANGUAGES.includes(document.documentElement.lang) ? document.documentElement.lang : "nl";

/** De tekst bij ``key``; is het een functie, dan met ``args`` ingevuld. */
export function t(key, ...args) {
  const value = STRINGS[lang][key] ?? STRINGS.nl[key];
  return typeof value === "function" ? value(...args) : value;
}

export function translateNote(text) {
  if (lang === "nl") return text;
  for (const [pattern, replace] of NOTES_EN) {
    const match = text.match(pattern);
    if (match) return replace(match);
  }
  return text;
}

export function translateHousingType(type) {
  return lang === "en" ? (HOUSING_TYPES_EN[type] ?? type) : type;
}

/** Zet alle vaste teksten onder ``root`` in de huidige taal. */
export function apply(root = document) {
  if (root === document) {
    document.documentElement.lang = lang;
    document.title = t("title");
  }
  for (const element of root.querySelectorAll("[data-i18n]")) {
    const text = t(element.dataset.i18n);
    // Gesplitste tekst (split-reveal.js) bouwt zichzelf opnieuw op en speelt opnieuw af.
    if (element.classList.contains("is-split")) element.dispatchEvent(new CustomEvent("split-reveal:text", { detail: text }));
    else element.textContent = text;
  }
  for (const element of root.querySelectorAll("[data-i18n-aria]")) {
    const text = t(element.dataset.i18nAria);
    element.setAttribute("aria-label", text);
    if (element.hasAttribute("title")) element.title = text;
  }
  document.documentElement.classList.remove("i18n-pending");
}

/** Kies een taal, onthoud hem en zet de vaste teksten om. Teken daarna zelf de rest opnieuw. */
export function setLanguage(next) {
  if (!LANGUAGES.includes(next)) return;
  lang = next;
  localStorage.setItem(STORAGE_KEY, next);
  apply();
}

export function otherLanguage() {
  return lang === "nl" ? "en" : "nl";
}
