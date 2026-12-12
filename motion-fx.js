// Animaties voor het dashboard, gebouwd op Motion (motion.dev).
//
// Uitgangspunten (Apple HIG):
// - Beweging legt een verandering uit en is kort en onderbreekbaar.
// - Veren (springs) voor beweging, korte fades voor verschijnen en verdwijnen.
// - Bij "Reduce Motion" alleen fades, zonder verschuiving, schaal of vering.
// - Zonder Motion (bijv. als het script niet laadt) werkt alles, maar dan zonder animatie.

const M = window.Motion;
export const enabled = Boolean(M);

if (enabled) document.documentElement.classList.add("has-motion");

/** Veren, afgestemd op de HIG-tokens --hig-spring-smooth / -snappy. */
const SPRING = {
  smooth: { type: "spring", visualDuration: 0.4, bounce: 0.12 },
  snappy: { type: "spring", visualDuration: 0.25, bounce: 0.2 },
};
const FADE = { duration: 0.18, ease: "easeOut" };

const reducedQuery = matchMedia("(prefers-reduced-motion: reduce)");
const reduced = () => reducedQuery.matches;

/** Kaarten laten verschijnen: gestaffeld, licht omhoog bewegend. */
export function enter(elements) {
  if (!enabled || !elements.length) return;
  if (reduced()) {
    M.animate(elements, { opacity: [0, 1] }, FADE);
    return;
  }
  M.animate(
    elements,
    { opacity: [0, 1], y: [14, 0], scale: [0.98, 1] },
    { ...SPRING.smooth, delay: M.stagger(0.045) },
  );
}

/** Kaarten laten verdwijnen. Resolvet als ze weg zijn, zodat de rest daarna kan opschuiven. */
export async function exit(elements) {
  if (!enabled || !elements.length) return;
  const keyframes = reduced() ? { opacity: 0 } : { opacity: 0, scale: 0.96 };
  await M.animate(elements, keyframes, FADE);
}

/**
 * Voer een DOM-update uit en laat elementen met data-layout binnen `scope`
 * soepel naar hun nieuwe plek schuiven.
 */
export async function layout(scope, update) {
  if (!enabled || reduced() || typeof M.animateLayout !== "function") {
    update();
    return;
  }
  let updated = false;
  const run = () => {
    updated = true;
    update();
  };
  try {
    await M.animateLayout(scope, run, SPRING.smooth);
  } catch (error) {
    // Een animatiefout mag de inhoud nooit blokkeren.
    console.warn("Layout-animatie overgeslagen:", error);
    if (!updated) update();
  }
}

/** Een veer-reactie op indrukken (vervangt de CSS :active-schaal). */
export function pressable(element) {
  if (!enabled) return;
  M.press(element, () => {
    if (!reduced()) M.animate(element, { scale: 0.94 }, SPRING.snappy);
    return () => M.animate(element, { scale: 1 }, SPRING.snappy);
  });
}

/** Subtiel optillen bij hover, alleen met een fijne aanwijzer (muis/trackpad). */
export function liftOnHover(element) {
  if (!enabled || !matchMedia("(hover: hover) and (pointer: fine)").matches) return;
  M.hover(element, () => {
    if (!reduced()) M.animate(element, { y: -3 }, SPRING.snappy);
    return () => M.animate(element, { y: 0 }, SPRING.snappy);
  });
}

/** Teken een SVG-pad (bijv. het vinkje bij "Gereageerd"). */
export function draw(path) {
  if (!enabled || reduced() || !path) return;
  M.animate(path, { pathLength: [0, 1] }, { duration: 0.32, ease: "easeOut" });
}

/** Foto's zacht laten infaden zodra ze geladen zijn, in plaats van te "ploppen". */
export function fadeInImage(img) {
  if (!enabled || img.complete) return;
  img.style.opacity = "0";
  img.addEventListener("load", () => M.animate(img, { opacity: 1 }, { duration: 0.3 }), { once: true });
}

/** Toast laten opveren. */
export function showToast(toast) {
  toast.hidden = false;
  if (!enabled) return;
  const keyframes = reduced() ? { opacity: [0, 1] } : { opacity: [0, 1], y: [24, 0], scale: [0.96, 1] };
  M.animate(toast, keyframes, reduced() ? FADE : SPRING.smooth);
}

/** Toast laten wegzakken; resolvet als hij verborgen is. */
export async function hideToast(toast) {
  if (toast.hidden) return;
  if (enabled) await M.animate(toast, reduced() ? { opacity: 0 } : { opacity: 0, y: 16 }, FADE);
  toast.hidden = true;
}

/**
 * Wissel tussen twee schermen (bijv. ontgrendelen): het oude vervaagt, het
 * nieuwe komt licht omhoog. Resolvet als het nieuwe scherm zichtbaar is.
 */
export async function swap(from, to) {
  if (enabled && !from.hidden) await M.animate(from, { opacity: 0 }, FADE);
  // Let op: Motion zet opacity 0 pas ná deze await vast op `from`. Wie `from`
  // later weer toont, moet hem eerst met settle() terugzetten.
  from.hidden = true;
  to.hidden = false;
  if (!enabled) return;
  const keyframes = reduced() ? { opacity: [0, 1] } : { opacity: [0, 1], y: [10, 0] };
  await M.animate(to, keyframes, reduced() ? FADE : SPRING.smooth);
}

/** Stop lopende animaties en haal achtergebleven animatiestijlen weg: het element staat dan direct zoals de CSS zegt. */
export function settle(...elements) {
  for (const element of elements) {
    element.getAnimations?.().forEach((animation) => animation.cancel());
    element.style.removeProperty("opacity");
    element.style.removeProperty("transform");
  }
}

/** Schud een veld heen en weer bij een fout wachtwoord, zoals macOS doet. */
export function shake(element) {
  if (!enabled || reduced() || !element) return;
  M.animate(element, { x: [0, -10, 9, -6, 4, -2, 0] }, { duration: 0.42, ease: "easeOut" });
}
