// Split-text mask reveal: tekst schuift stukje voor stukje omhoog uit een
// masker (elk woord is een masker). Voor elk element met [data-split-reveal]:
//
//   data-split-reveal          per letter (voor korte titels)
//   data-split-reveal="words"  per woord (voor lopende tekst)
//   data-split-after="id"      pas beginnen als element #id zijn reveal begint,
//                              met data-split-delay seconden ertussen (standaard 0,25)
//
// - Schermlezers krijgen de tekst als gewone tekst (een verborgen kopie).
// - Wacht kort op het lettertype (Inter), zodat letters niet halverwege verspringen.
// - Speelt opnieuw af telkens als de tekst weer in beeld komt, bijv. na vergrendelen.
// - Nieuwe tekst (bijv. een andere taal, zie i18n.js): stuur het event
//   "split-reveal:text" met de tekst als detail; hij splitst opnieuw en speelt af.
// - Zonder Motion of bij "Reduce Motion" staat de tekst er meteen.

const M = window.Motion;
const reducedQuery = matchMedia("(prefers-reduced-motion: reduce)");
const FONT = '750 1em "Inter Variable"';
const FONT_TIMEOUT = 700; // ms; daarna toch beginnen, met het terugvallettertype
const HIDDEN = "translateY(115%)";
const START = "split-reveal:start";
const TEXT = "split-reveal:text";
const STAGGER = { chars: 0.035, words: 0.05 };

export function splitReveal(element) {
  const mode = element.dataset.splitReveal === "words" ? "words" : "chars";
  let units = split(element, element.textContent.trim(), mode);
  const leader = element.dataset.splitAfter && document.getElementById(element.dataset.splitAfter);
  const delay = Number(element.dataset.splitDelay ?? 0.25);
  const still = () => !M || reducedQuery.matches;
  const hide = () => units.forEach((unit) => (unit.style.transform = still() ? "none" : HIDDEN));

  function play(after = 0) {
    if (still()) return hide();
    element.dispatchEvent(new CustomEvent(START));
    M.animate(
      units,
      { transform: [HIDDEN, "translateY(0%)"] },
      { type: "spring", visualDuration: 0.75, bounce: 0.18, delay: M.stagger(STAGGER[mode], { startDelay: after }) },
    );
  }

  hide();
  let visible = false;
  new IntersectionObserver(async ([entry]) => {
    const appeared = entry.isIntersecting && !visible;
    visible = entry.isIntersecting;
    // Uit beeld: alvast terug onder het masker, zodat hij bij terugkomst niet eerst flitst.
    if (!visible) return hide();
    if (!appeared || leader) return;
    await fontReady();
    play(0.08);
  }).observe(element);

  // Volger: begint pas als de leider begint, met wat vertraging.
  leader?.addEventListener(START, () => play(delay));

  element.addEventListener(TEXT, (event) => {
    units = split(element, String(event.detail).trim(), mode);
    hide();
    if (visible) play(0.05);
  });
}

/** Vervang de tekst door per woord een masker met losse delen; geef de bewegende delen terug. */
function split(element, text, mode) {
  const label = document.createElement("span");
  label.className = "visually-hidden";
  label.textContent = text;

  const visual = document.createElement("span");
  visual.setAttribute("aria-hidden", "true");
  const units = [];
  const unit = (content) => {
    const span = document.createElement("span");
    span.className = "split-unit";
    span.textContent = content;
    units.push(span);
    return span;
  };
  text.split(/(\s+)/).forEach((part) => {
    if (!part) return;
    if (/^\s+$/.test(part)) {
      visual.append(" ");
      return;
    }
    const word = document.createElement("span");
    word.className = "split-word";
    if (mode === "words") word.append(unit(part));
    else for (const letter of part) word.append(unit(letter));
    visual.append(word);
  });

  element.replaceChildren(label, visual);
  element.classList.add("is-split");
  return units;
}

function fontReady() {
  if (!document.fonts?.load) return Promise.resolve();
  const timeout = new Promise((resolve) => setTimeout(resolve, FONT_TIMEOUT));
  return Promise.race([document.fonts.load(FONT).catch(() => {}), timeout]);
}

document.querySelectorAll("[data-split-reveal]").forEach(splitReveal);
