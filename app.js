// La-Haya dashboard: toont de matches en de status van de bronnen.
// Online is de data versleuteld (zie vault.js); je ontgrendelt hem met je wachtwoord.
// Je eigen markeringen (kandidaat / gereageerd / verborgen) en filters blijven alleen in deze browser.

import * as fx from "./motion-fx.js?v=a9f5b6e4bc";
import * as i18n from "./i18n.js?v=a9f5b6e4bc";
import * as vault from "./vault.js?v=a9f5b6e4bc";

const { t } = i18n;

const REFRESH_MS = 5 * 60 * 1000;
const TOAST_MS = 5000;
/** Statussen in de volgorde van de segmented control: van binnengekomen tot gereageerd. */
const STATUSES = ["open", "candidate", "applied", "hidden"];
const STORAGE = {
  marks: "la-haya:marks",
  filters: "la-haya:filters",
  lastVisit: "la-haya:last-visit",
};

const els = {
  page: document.querySelector(".page"),
  heading: document.querySelector(".page-header h1"),
  lockButton: document.getElementById("lock-button"),
  lock: document.getElementById("lock"),
  lockForm: document.querySelector(".lock-form"),
  password: document.getElementById("password"),
  passwordField: document.querySelector(".field"),
  lockError: document.getElementById("lock-error"),
  remember: document.querySelector('input[name="remember"]'),
  unlockButton: document.querySelector(".lock-form button[type=submit]"),
  summary: document.getElementById("summary"),
  grid: document.getElementById("listings"),
  empty: document.getElementById("empty"),
  sources: document.getElementById("sources"),
  tier: document.getElementById("filter-tier"),
  sort: document.getElementById("sort"),
  segmented: document.querySelector(".segmented"),
  statusInputs: document.querySelectorAll('input[name="status"]'),
  template: document.getElementById("card-template"),
  toast: document.getElementById("toast"),
  languageButtons: document.querySelectorAll("[data-lang-toggle]"),
};

const state = {
  listings: [],
  byKey: new Map(),
  sources: {},
  tiers: [],
  updatedAt: null,
  marks: readJson(STORAGE.marks, {}),
  filters: { status: "open", tier: "", sort: "preference", ...readJson(STORAGE.filters, {}) },
  // Alles wat sinds het vorige bezoek binnenkwam, krijgt het label "Nieuw".
  previousVisit: localStorage.getItem(STORAGE.lastVisit),
  undo: null,
  // Versleutelde data: de laatst opgehaalde payload en de sleutel (alleen in het geheugen).
  payload: null,
  key: null,
  locked: false,
  unlocking: false,
};

// Het bronfilter is vervangen door sorteren; vergeet een oude bewaarde waarde.
delete state.filters.source;
if (!STATUSES.includes(state.filters.status)) state.filters.status = "open";

// --- Data ophalen ------------------------------------------------------------

/**
 * Waar de data vandaan komt:
 * - online staat naast de site data.enc.json (gemaakt door `la-haya publish`),
 *   dat de browser met je wachtwoord ontsleutelt;
 * - lokaal (python -m http.server vanuit de repo) is dat er niet en leest hij
 *   gewoon ../data/listings.json en status.json;
 * - ?data=<url> wijst een andere map met gewone JSON aan (handig om te testen).
 */
const PAYLOAD_URL = "data.enc.json";

/** De data is versleuteld en er is geen (passende) sleutel. */
class LockedError extends Error {
  constructor(reason = null) {
    super("Vergrendeld");
    this.reason = reason;
  }
}

async function fetchJson(url) {
  const response = await fetch(`${url}?t=${Date.now()}`, { cache: "no-store" });
  if (!response.ok) throw Object.assign(new Error(`${url}: HTTP ${response.status}`), { status: response.status });
  return response.json();
}

async function fetchPlain(base) {
  const [listings, status] = await Promise.all([fetchJson(`${base}listings.json`), fetchJson(`${base}status.json`)]);
  return { listings, status };
}

async function fetchData() {
  const override = new URLSearchParams(location.search).get("data");
  if (override) return fetchPlain(override.replace(/\/?$/, "/"));

  let payload;
  try {
    payload = await fetchJson(PAYLOAD_URL);
  } catch (error) {
    if (error.status === 404) return fetchPlain("../data/");
    throw error;
  }
  state.payload = payload;
  els.lockButton.hidden = false;

  const key = state.key ?? (await vault.loadKey(payload.kdf));
  if (!key) throw new LockedError();
  try {
    const data = await vault.decrypt(payload, key);
    state.key = key;
    return data;
  } catch (error) {
    if (!(error instanceof vault.WrongPasswordError)) throw error;
    // De bewaarde sleutel past niet meer: het wachtwoord is veranderd.
    lockKeyAway();
    throw new LockedError("changed");
  }
}

function applyData({ listings, status }) {
  state.listings = listings.listings ?? [];
  state.byKey = new Map(state.listings.map((l) => [l.key, l]));
  state.updatedAt = status.updated_at ?? listings.updated_at;
  state.sources = status.sources ?? {};
  state.tiers = status.tiers ?? [];
}

async function load() {
  if (state.locked) return;
  try {
    applyData(await fetchData());
    render();
  } catch (error) {
    if (error instanceof LockedError) {
      showLock(error.reason);
    } else {
      console.error(error);
      showLoadError();
    }
  } finally {
    els.grid.setAttribute("aria-busy", "false");
  }
}

// --- Vergrendelen en ontgrendelen ---------------------------------------------

function lockKeyAway() {
  state.key = null;
  vault.forgetKey();
}

/**
 * Toon het wachtwoordscherm en haal alle woninggegevens uit de pagina.
 * Altijd direct, zonder overgang: je mag nooit eerst (een stukje van) de app zien.
 */
function showLock(reason = null) {
  state.locked = true;
  hideToast();
  document.documentElement.classList.add("is-locked");
  // Na een eerdere ontgrendeling kan het scherm nog doorzichtig zijn van de overgang.
  fx.settle(els.lock, els.page);
  els.page.hidden = true;
  els.lock.hidden = false;
  if (reason === "changed") showLockError(t("passwordChanged"), { shake: false });
  state.listings = [];
  state.byKey = new Map();
  state.sources = {};
  els.grid.replaceChildren();
  els.sources.replaceChildren();
  els.empty.hidden = true;
  els.summary.textContent = t("locked");
  els.password.focus();
}

async function unlock(event) {
  event.preventDefault();
  if (state.unlocking) return;
  const password = els.password.value;
  if (!password) {
    showLockError(t("passwordEmpty"));
    return;
  }

  setUnlocking(true);
  try {
    // Snel getypt terwijl de data nog onderweg was? Haal hem dan nu op.
    state.payload ??= await fetchJson(PAYLOAD_URL);
    const key = await vault.deriveKey(password, state.payload.kdf);
    const data = await vault.decrypt(state.payload, key);
    state.key = key;
    await vault.saveKey(key, state.payload.kdf, els.remember.checked);
    els.password.value = "";
    clearLockError();
    state.locked = false;
    applyData(data);
    document.documentElement.classList.remove("is-locked");
    await fx.swap(els.lock, els.page);
    render();
    els.heading.focus({ preventScroll: true });
  } catch (error) {
    if (error instanceof vault.WrongPasswordError) {
      showLockError(t("passwordWrong"));
    } else {
      console.error(error);
      showLockError(t("unlockFailed"));
    }
  } finally {
    setUnlocking(false);
  }
}

function lockNow() {
  lockKeyAway();
  showLock();
}

function setUnlocking(busy) {
  state.unlocking = busy;
  els.unlockButton.setAttribute("aria-busy", String(busy));
  els.unlockButton.textContent = t(busy ? "unlocking" : "unlock");
}

function showLockError(text, { shake = true } = {}) {
  els.lockError.textContent = text;
  els.lockError.hidden = false;
  els.password.setAttribute("aria-invalid", "true");
  if (shake) fx.shake(els.passwordField);
  els.password.select();
}

function clearLockError() {
  els.lockError.hidden = true;
  els.lockError.textContent = "";
  els.password.removeAttribute("aria-invalid");
}

// --- Markeringen en filters ----------------------------------------------------

function readJson(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function setMark(key, mark) {
  if (mark) state.marks[key] = mark;
  else delete state.marks[key];
  localStorage.setItem(STORAGE.marks, JSON.stringify(state.marks));
}

function statusOf(listing) {
  return state.marks[listing.key] ?? "open";
}

function saveFilters() {
  localStorage.setItem(STORAGE.filters, JSON.stringify(state.filters));
}

function visibleListings() {
  const { status, tier, sort } = state.filters;
  const listings = state.listings.filter((l) => statusOf(l) === status && (!tier || l.tier === tier));
  return listings.sort(SORTERS[sort] ?? SORTERS.preference);
}

// --- Sorteren ----------------------------------------------------------------

const time = (iso) => (iso ? new Date(iso).getTime() : NaN);
const newestFirst = (a, b) => time(b.first_seen) - time(a.first_seen);
/** Ontbrekende of verlopen waarden achteraan, anders oplopend. */
const ascending = (x, y) => (Number.isNaN(x) ? 1 : 0) - (Number.isNaN(y) ? 1 : 0) || (Number.isNaN(x) ? 0 : x - y);
const openDeadline = (l) => (time(l.closes_at) > Date.now() ? time(l.closes_at) : NaN);
const tierRank = (l) => {
  const rank = state.tiers.findIndex((t) => t.id === l.tier);
  return rank === -1 ? 99 : rank;
};
const isExpired = (l) => time(l.closes_at) <= Date.now();

const SORTERS = {
  // Eerst je favoriete locatie, verlopen reactietermijnen achteraan, dan de nieuwste.
  preference: (a, b) => tierRank(a) - tierRank(b) || isExpired(a) - isExpired(b) || newestFirst(a, b),
  newest: newestFirst,
  price: (a, b) => ascending(a.rent ?? NaN, b.rent ?? NaN) || newestFirst(a, b),
  deadline: (a, b) => ascending(openDeadline(a), openDeadline(b)) || newestFirst(a, b),
};

// --- Opmaak ------------------------------------------------------------------

/** Getal- en datumnotatie van de huidige taal; opnieuw gemaakt als je van taal wisselt. */
function makeFormats() {
  const locale = t("locale");
  const euroWhole = new Intl.NumberFormat(locale, { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
  const euroCents = new Intl.NumberFormat(locale, { style: "currency", currency: "EUR", minimumFractionDigits: 2 });
  return {
    /** "€ 950" voor hele bedragen, "€ 1.099,50" (nooit "€ 1.099,5") met centen. */
    euro: (n) => (Number.isInteger(n) ? euroWhole : euroCents).format(n),
    relative: new Intl.RelativeTimeFormat(locale, { numeric: "auto" }),
    deadline: new Intl.DateTimeFormat(locale, {
      weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Amsterdam",
    }),
    timeOfDay: new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" }),
  };
}
let format = makeFormats();

/** "Reageren tot di 9 dec 08:00 · nog 19 uur", of null als er geen termijn is. */
function deadline(listing) {
  if (!listing.closes_at) return null;
  const left = time(listing.closes_at) - Date.now();
  if (left <= 0) return { text: t("deadlineExpired"), level: "expired" };
  const hours = left / 3_600_000;
  const remaining =
    hours < 1 ? t("minutesLeft", Math.max(1, Math.round(left / 60_000)))
    : hours < 48 ? t("hoursLeft", Math.round(hours))
    : t("daysLeft", Math.round(hours / 24));
  return { text: t("applyBy", format.deadline.format(new Date(listing.closes_at)), remaining), level: hours < 24 ? "urgent" : "normal" };
}

function ago(iso) {
  if (!iso) return t("unknown");
  const minutes = Math.round((new Date(iso) - Date.now()) / 60000);
  if (Math.abs(minutes) < 60) return format.relative.format(minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return format.relative.format(hours, "hour");
  return format.relative.format(Math.round(hours / 24), "day");
}

function sourceLabel(name) {
  return state.sources[name]?.label ?? name;
}

function facts(listing) {
  const parts = [];
  if (listing.area_m2) parts.push(`${listing.area_m2} m²`);
  if (listing.rooms) parts.push(t("rooms", listing.rooms));
  if (listing.housing_type && listing.housing_type !== "onbekend") parts.push(i18n.translateHousingType(listing.housing_type));
  if (listing.total_rent && listing.total_rent !== listing.rent) parts.push(t("total", format.euro(listing.total_rent)));
  return parts.join(" · ");
}

// --- Weergave ----------------------------------------------------------------

/** Alles opnieuw tekenen; animaties lopen na elkaar, zodat snel klikken niets breekt. */
let renderQueue = Promise.resolve();
function render() {
  renderFilterOptions();
  renderCounts();
  renderSummary();
  renderSources();
  renderQueue = renderQueue.then(renderListings).catch((error) => console.error(error));
  return renderQueue;
}

function renderSummary() {
  const open = state.listings.filter((l) => statusOf(l) === "open").length;
  const checked = state.updatedAt ? t("updated", ago(state.updatedAt)) : t("notUpdated");
  els.summary.textContent = `${checked} · ${t("openCount", open)}`;
}

function renderFilterOptions() {
  // Alleen locaties waar nu iets staat, in de volgorde van je voorkeur.
  const present = new Set(state.listings.map((l) => l.tier));
  const known = state.tiers.length ? state.tiers : uniqueTiers(state.listings);
  fillSelect(els.tier, t("allLocations"), known.filter((t) => present.has(t.id)).map((t) => [t.id, `${t.emoji ?? ""} ${t.label}`.trim()]));
  els.tier.value = state.filters.tier;
  // Een bewaard filter dat niet meer bestaat, laat niets zien: zet het terug.
  if (els.tier.value !== state.filters.tier) state.filters.tier = "";
  els.sort.value = state.filters.sort;
  if (els.sort.value !== state.filters.sort) state.filters.sort = "preference";
  for (const input of els.statusInputs) input.checked = input.value === state.filters.status;
  updateSegmented();
}

/** Terugval voor oude data zonder tiers in status.json. */
function uniqueTiers(listings) {
  const tiers = new Map();
  for (const l of listings) if (l.tier && !tiers.has(l.tier)) tiers.set(l.tier, { id: l.tier, label: l.tier_label, emoji: l.tier_emoji });
  return [...tiers.values()];
}

/** Zet de thumb van de segmented control onder het gekozen segment (de animatie is CSS). */
function updateSegmented() {
  const index = [...els.statusInputs].findIndex((input) => input.checked);
  els.segmented.style.setProperty("--index", String(Math.max(0, index)));
}

function fillSelect(select, allLabel, options) {
  select.replaceChildren(new Option(allLabel, ""), ...options.map(([value, label]) => new Option(label, value)));
}

function renderCounts() {
  for (const status of STATUSES) {
    const count = state.listings.filter((l) => statusOf(l) === status).length;
    document.querySelector(`[data-count="${status}"]`).textContent = count ? `(${count})` : "";
  }
}

/**
 * Teken de kaarten. Bestaande kaarten worden hergebruikt (op sleutel), zodat
 * ze naar hun nieuwe plek kunnen schuiven en foto's niet opnieuw laden.
 */
async function renderListings() {
  const listings = visibleListings();
  const current = new Map([...els.grid.querySelectorAll(".card[data-key]")].map((c) => [c.dataset.key, c]));
  const nextKeys = new Set(listings.map((l) => l.key));

  const leaving = [...els.grid.children].filter((c) => !nextKeys.has(c.dataset.key));
  const cards = listings.map((listing) => {
    const card = current.get(listing.key) ?? createCard(listing);
    updateCard(card, listing);
    return card;
  });
  const entering = cards.filter((c) => !current.has(c.dataset.key));

  const emptyWasHidden = els.empty.hidden;
  await fx.exit(leaving);
  await fx.layout(els.page, () => {
    els.grid.replaceChildren(...cards);
    els.empty.hidden = listings.length > 0;
    if (!listings.length) renderEmpty();
  });
  fx.enter(emptyWasHidden && !els.empty.hidden ? [...entering, els.empty] : entering);
}

function renderEmpty() {
  const [title, body] = t("empty")[state.filters.status];
  els.empty.querySelector(".empty-title").textContent = title;
  els.empty.querySelector(".empty-body").textContent = state.filters.tier ? t("emptyFiltered") : body;
}

/** Bouw een kaart met vaste onderdelen en event listeners; de inhoud vult updateCard. */
function createCard(listing) {
  const card = els.template.content.firstElementChild.cloneNode(true);
  i18n.apply(card);
  card.dataset.key = listing.key;
  card.dataset.layout = "";

  const media = card.querySelector(".card-media");
  const img = media.querySelector("img");
  img.addEventListener("error", () => {
    img.remove();
    media.classList.add("no-image");
  });

  for (const button of card.querySelectorAll("button[data-action]")) {
    button.addEventListener("click", () => toggleMark(listing.key, button.dataset.action));
  }
  for (const action of card.querySelectorAll(".action, .flag-button")) fx.pressable(action);
  fx.liftOnHover(card);
  return card;
}

/** Vul of ververs de inhoud van een kaart. */
function updateCard(card, listing) {
  const media = card.querySelector(".card-media");
  const img = media.querySelector("img");
  const link = card.querySelector(".address a");

  media.href = link.href = card.querySelector(".action-open").href = listing.url;
  if (!listing.image_url) {
    img?.remove();
    media.classList.add("no-image");
  } else if (img && img.getAttribute("src") !== listing.image_url) {
    img.src = listing.image_url;
    fx.fadeInImage(img);
  }

  const badge = card.querySelector(".tier-badge");
  badge.hidden = !listing.tier_label;
  badge.textContent = `${listing.tier_emoji ?? ""} ${listing.tier_label ?? ""}`.trim();

  card.querySelector(".price").textContent = listing.rent ? t("perMonth", format.euro(listing.rent)) : t("priceUnknown");
  const isNew = state.previousVisit && new Date(listing.first_seen) > new Date(state.previousVisit);
  card.querySelector(".new-badge").hidden = !isNew;
  card.querySelector(".facts").textContent = facts(listing);
  link.textContent = listing.address;
  const due = deadline(listing);
  const deadlineEl = card.querySelector(".deadline");
  deadlineEl.hidden = !due;
  if (due) {
    deadlineEl.querySelector("span").textContent = due.text;
    deadlineEl.classList.toggle("is-urgent", due.level === "urgent");
    deadlineEl.classList.toggle("is-expired", due.level === "expired");
  }
  fillList(card.querySelector(".notes"), listing.notes?.map(i18n.translateNote));
  fillList(card.querySelector(".warnings"), listing.warnings?.map(i18n.translateNote));
  card.querySelector(".meta").textContent = t("found", sourceLabel(listing.source), ago(listing.first_seen));

  const mark = statusOf(listing);
  card.classList.toggle("is-applied", mark === "applied");
  for (const button of card.querySelectorAll("button[data-action]")) {
    const active = mark === button.dataset.action;
    button.setAttribute("aria-pressed", String(active));
    if (button.dataset.action === "hidden") button.querySelector("span").textContent = t(active ? "show" : "hide");
    if (button.dataset.action === "candidate") button.title = t(active ? "candidateRemove" : "candidateAdd");
  }
}

function fillList(list, items = []) {
  list.replaceChildren(...items.map((text) => Object.assign(document.createElement("li"), { textContent: text })));
}

function renderSources() {
  const entries = Object.values(state.sources).sort((a, b) => (a.label ?? "").localeCompare(b.label ?? ""));
  els.sources.replaceChildren(...entries.map((source) => {
    const failures = source.consecutive_failures ?? 0;
    const level = failures === 0 ? "ok" : source.alerted ? "error" : "warn";
    // De status staat er ook in woorden: kleur alleen is niet genoeg.
    const detail = {
      ok: () => t("sourceOk", source.last_count),
      warn: () => t("sourceWarn", friendlyError(source.last_error)),
      error: () => t("sourceError", friendlyError(source.last_error)),
    }[level]();

    const row = document.createElement("li");
    const dot = Object.assign(document.createElement("span"), { className: `status-dot ${level}` });
    dot.setAttribute("aria-hidden", "true");
    const text = Object.assign(document.createElement("div"), { className: "source-text" });
    text.append(
      Object.assign(document.createElement("span"), { className: "source-name", textContent: source.label }),
      // De technische foutmelding staat in de tooltip, voor wie wil debuggen.
      Object.assign(document.createElement("span"), { className: "source-detail", textContent: detail, title: source.last_error ?? "" }),
    );
    const time = Object.assign(document.createElement("time"), {
      className: "source-time",
      textContent: source.last_run ? format.timeOfDay.format(new Date(source.last_run)) : "–",
      dateTime: source.last_run ?? "",
    });
    row.append(dot, text, time);
    return row;
  }));
}

/** Zet een technische foutmelding om in gewone taal. */
function friendlyError(raw) {
  if (!raw) return t("errNoListings");
  // E-mailalerts (sources/mail.py); vóór de foutcode, want daar staan aantallen in.
  if (/no mail from/.test(raw)) return t("errNoMail");
  if (/IMAP/.test(raw)) return t("errMailbox");
  if (/no listings|no rents/.test(raw)) return t("errMailLayout");
  const status = raw.match(/\b([45]\d\d)\b/);
  if (status) return t("errStatus", status[1]);
  if (/timeout/i.test(raw)) return t("errTimeout");
  // Vóór "connect": "connection dropped" bevat dat woord ook.
  if (/dropped|incomplete|peer closed/i.test(raw)) return t("errDropped");
  if (/connect/i.test(raw)) return t("errConnect");
  return t("errOther");
}

function showLoadError() {
  els.summary.textContent = t("loadErrorSummary");
  els.grid.replaceChildren();
  els.empty.hidden = false;
  els.empty.querySelector(".empty-title").textContent = t("loadErrorTitle");
  els.empty.querySelector(".empty-body").textContent = t("loadErrorBody");
}

// --- Acties ------------------------------------------------------------------

function toggleMark(key, action) {
  const previous = state.marks[key] ?? null;
  const next = previous === action ? null : action;
  setMark(key, next);

  // Het vinkje tekent zich terwijl de kaart (eventueel) uit beeld schuift.
  if (next === "applied") {
    const card = els.grid.querySelector(`.card[data-key="${CSS.escape(key)}"]`);
    fx.draw(card?.querySelector('[data-action="applied"] path'));
  }
  render();

  if (next) showToast(t("toast")[next], () => { setMark(key, previous); render(); });
}

function showToast(text, undo) {
  clearTimeout(state.undo?.timer);
  els.toast.querySelector(".toast-text").textContent = text;
  fx.showToast(els.toast);
  state.undo = { run: undo, timer: setTimeout(hideToast, TOAST_MS) };
}

function hideToast() {
  clearTimeout(state.undo?.timer);
  state.undo = null;
  fx.hideToast(els.toast);
}

function undoLast() {
  if (!state.undo) return;
  const { run } = state.undo;
  hideToast();
  run();
}

// --- Taal ----------------------------------------------------------------------

/** De taalknop toont de andere taal, in die taal ("English" / "Nederlands"). */
function updateLanguageButtons() {
  for (const button of els.languageButtons) button.lang = i18n.otherLanguage();
}

function switchLanguage() {
  i18n.setLanguage(i18n.otherLanguage());
  format = makeFormats();
  updateLanguageButtons();
  clearLockError();
  if (!state.locked) render();
  else els.summary.textContent = t("locked");
}

// --- Opstarten ---------------------------------------------------------------

function setFilter(name, value) {
  state.filters[name] = value;
  saveFilters();
  render();
}

function bindEvents() {
  for (const input of els.statusInputs) {
    input.addEventListener("change", () => {
      updateSegmented();
      setFilter("status", input.value);
    });
  }
  els.tier.addEventListener("change", () => setFilter("tier", els.tier.value));
  els.sort.addEventListener("change", () => setFilter("sort", els.sort.value));

  els.lockForm.addEventListener("submit", unlock);
  els.password.addEventListener("input", clearLockError);
  els.lockButton.addEventListener("click", lockNow);
  fx.pressable(els.unlockButton);
  fx.pressable(els.lockButton);

  for (const button of els.languageButtons) {
    button.addEventListener("click", switchLanguage);
    fx.pressable(button);
  }
  els.toast.querySelector(".toast-action").addEventListener("click", undoLast);
  fx.pressable(els.toast.querySelector(".toast-action"));
  document.addEventListener("keydown", (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key === "z" && state.undo) {
      event.preventDefault();
      undoLast();
    } else if (event.key === "Escape") {
      hideToast();
    }
  });

  // Een plakkende filterbalk mag niet te veel van het scherm innemen (bijv. bij grote tekst).
  const filters = document.querySelector(".filters");
  const updateSticky = () => filters.classList.toggle("is-static", filters.offsetHeight > window.innerHeight * 0.2);
  new ResizeObserver(updateSticky).observe(filters);
  window.addEventListener("resize", updateSticky);
  // Ververs op de achtergrond, en direct als je terugkomt naar het tabblad.
  // (load doet niets zolang de pagina vergrendeld is.)
  setInterval(() => { if (!document.hidden) load(); }, REFRESH_MS);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) load(); });
  window.addEventListener("pagehide", () => localStorage.setItem(STORAGE.lastVisit, new Date().toISOString()));
}

i18n.apply();
updateLanguageButtons();
bindEvents();
updateSegmented();
load();
