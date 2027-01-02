// Bewegende ASCII-achtergrond achter het hele dashboard: een veld van tekens in
// grijstinten dat langzaam kolkt en wegdrijft, en speels reageert op je muis
// of vinger.
//
// - Waar het veld "dichter" is, staat een zwaarder teken (" .:-=+*") met iets
//   meer dekking; veel van het scherm blijft leeg. In het midden (waar de
//   inhoud staat) is hij zwakker (CSS).
// - De muis trekt een zachte gloed van tekens mee, die na een tel stilstaan
//   weer wegzakt. Een klik of tik stuurt een rimpeling door het veld.
// - Donker thema: grijs op zwart. Licht thema: grijs op lichtgrijs.
// - 12 beelden per seconde in rust, 24 zolang de gloed of een rimpeling beweegt.
// - Stil (één vast beeld, zonder reactie) bij "Beweging beperken", weg bij
//   "Meer contrast", en gepauzeerd als het tabblad niet zichtbaar is.

const RAMP = " .:-=+*";
const FONT_SIZE = 12; // px
const CELL_HEIGHT = 15; // px
const FPS = { idle: 12, active: 24 };
const SPEED = 0.09; // hoe snel het veld van vorm verandert
const DRIFT = 0.22; // hoe snel het naar links drijft
const SWIRL = 3.2; // hoe ver het veld opzij kolkt
const SWIRL_SPEED = 0.07; // hoe snel het kolken zelf verandert
/** Het kolken is grof: reken het uit op elke 4e kolom en 2e regel, en vul ertussen aan. */
const SWIRL_STEP = { col: 4, row: 2 };
/** Dekking van het lichtste en het zwaarste teken. */
const ALPHA = { dark: [0.06, 0.22], light: [0.04, 0.14] };
const MAX_DPR = 2;

/** Gloed rond de muis: straal in px, hoe lang hij blijft na de laatste beweging (ms), sterkte (0–1). */
const HALO = { radius: 75, hold: 1200, strength: 0.7 };
/** Rimpeling na een klik of tik: snelheid (px/s), dikte van de ring (px), duur (s), sterkte (0–1). */
const RIPPLE = { speed: 260, width: 16, life: 1.6, strength: 0.9, max: 4 };

const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const moreContrast = matchMedia("(prefers-contrast: more)");
const darkScheme = matchMedia("(prefers-color-scheme: dark)");

// --- Ruis ---------------------------------------------------------------------

/** Vaste permutatietabel (zelfde patroon bij elk bezoek), twee keer achter elkaar. */
const PERM = (() => {
  const p = Array.from({ length: 256 }, (_, i) => i);
  let seed = 20251207;
  for (let i = 255; i > 0; i--) {
    seed = (seed * 16807) % 2147483647;
    const j = seed % (i + 1);
    [p[i], p[j]] = [p[j], p[i]];
  }
  return Uint8Array.from([...p, ...p]);
})();

const fade = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;

/** Vloeiende 3D-waarderuis tussen 0 en 1. */
function noise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const X = xi & 255, Y = yi & 255, Z = zi & 255;
  const u = fade(x - xi), v = fade(y - yi), w = fade(z - zi);
  const a = PERM[X] + Y, b = PERM[X + 1] + Y;
  const aa = PERM[a] + Z, ab = PERM[a + 1] + Z, ba = PERM[b] + Z, bb = PERM[b + 1] + Z;
  const value = lerp(
    lerp(lerp(PERM[aa], PERM[ba], u), lerp(PERM[ab], PERM[bb], u), v),
    lerp(lerp(PERM[aa + 1], PERM[ba + 1], u), lerp(PERM[ab + 1], PERM[bb + 1], u), v),
    w,
  );
  return value / 255;
}

// Cellen zijn ongeveer twee keer zo hoog als breed: x schaalt half zo snel.
const COL_SCALE = 0.045;
const ROW_SCALE = 0.09;

/** Hoe ver (in ruiseenheden) het kolken een cel opzij duwt: een grovere ruis. */
function swirl(col, row, t) {
  const sx = col * COL_SCALE * 0.5, sy = row * ROW_SCALE * 0.5;
  return [
    (noise(sx + 3.1, sy, t * SWIRL_SPEED) - 0.5) * SWIRL,
    (noise(sx + 41.7, sy + 9.2, t * SWIRL_SPEED + 5) - 0.5) * SWIRL,
  ];
}

/** Welk teken (index in RAMP) er op een cel staat op tijdstip t, opgehelderd met ``boost`` (0–1) van muis en rimpelingen. */
function level(col, row, t, wx, wy, boost) {
  const x = col * COL_SCALE + t * DRIFT + wx;
  const y = row * ROW_SCALE + wy;
  const n = 0.7 * noise(x, y, t * SPEED) + 0.3 * noise(x * 2.6 + 17, y * 2.6, t * SPEED * 1.7);
  // Alleen de "wolken" boven 0,5 krijgen tekens; daaronder blijft het leeg.
  // De macht maakt zware tekens zeldzaam: de meeste cellen worden . of :
  const field = Math.min(1, Math.max(0, (n - 0.5) / 0.3));
  // Opheldering als bij "Screen": lege plekken lichten op, volle worden niet te zwaar.
  const k = boost > 0 ? 1 - (1 - field) * (1 - boost) : field;
  return Math.min(RAMP.length - 1, Math.floor(k ** 1.6 * RAMP.length));
}

// --- Tekenen --------------------------------------------------------------------

function mount(canvas) {
  const ctx = canvas.getContext("2d");
  let cols = 0, rows = 0, cellWidth = 7, levels = new Uint8Array(0);
  /** Het kolken op het grove rooster (zie SWIRL_STEP). */
  let swirlCols = 0, swirlX = new Float32Array(0), swirlY = new Float32Array(0);
  let raf = 0, last = 0, time = 0;
  /** Gloed rond de muis: waar hij is (x, y), waar hij heen gaat (tx, ty), hoe sterk, en wanneer de muis bewoog. */
  const halo = { x: 0, y: 0, tx: 0, ty: 0, strength: 0, moved: -Infinity };
  let ripples = [];

  function resize() {
    const dpr = Math.min(devicePixelRatio || 1, MAX_DPR);
    const { width, height } = canvas.getBoundingClientRect();
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    // Een nieuwe maat wist de toestand van de context: alles opnieuw zetten.
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.font = `${FONT_SIZE}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
    ctx.textBaseline = "top";
    cellWidth = Math.ceil(ctx.measureText("M").width) || 7;
    cols = Math.ceil(width / cellWidth);
    rows = Math.ceil(height / CELL_HEIGHT);
    levels = new Uint8Array(cols * rows);
    swirlCols = Math.ceil(cols / SWIRL_STEP.col) + 1;
    const swirlRows = Math.ceil(rows / SWIRL_STEP.row) + 1;
    swirlX = new Float32Array(swirlCols * swirlRows);
    swirlY = new Float32Array(swirlCols * swirlRows);
    draw();
  }

  /** Hoeveel (0–1) de gloed en de rimpelingen een cel op (x, y) in px ophelderen. */
  function boostAt(x, y, now) {
    let rest = 1; // wat er nog niet opgehelderd is
    if (halo.strength > 0) {
      const dx = x - halo.x, dy = y - halo.y, d2 = dx * dx + dy * dy;
      if (d2 < 9 * HALO.radius ** 2) rest *= 1 - halo.strength * HALO.strength * Math.exp(-d2 / (2 * HALO.radius ** 2));
    }
    for (const ripple of ripples) {
      const age = (now - ripple.born) / 1000;
      const d = Math.hypot(x - ripple.x, y - ripple.y) - age * RIPPLE.speed;
      if (Math.abs(d) > 3 * RIPPLE.width) continue;
      rest *= 1 - RIPPLE.strength * (1 - age / RIPPLE.life) * Math.exp(-(d * d) / RIPPLE.width ** 2);
    }
    return 1 - rest;
  }

  function draw(now = performance.now()) {
    const scheme = darkScheme.matches ? "dark" : "light";
    const [low, high] = ALPHA[scheme];
    const interactive = halo.strength > 0 || ripples.length > 0;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = scheme === "dark" ? "rgb(255 255 255)" : "rgb(0 0 0)";
    // Eerst het kolken op het grove rooster, dan per cel daartussen aanvullen.
    for (let i = 0; i < swirlX.length; i++) {
      [swirlX[i], swirlY[i]] = swirl((i % swirlCols) * SWIRL_STEP.col, Math.floor(i / swirlCols) * SWIRL_STEP.row, time);
    }
    for (let row = 0; row < rows; row++) {
      const y = row * CELL_HEIGHT + CELL_HEIGHT / 2;
      const r = row / SWIRL_STEP.row, r0 = Math.floor(r), v = r - r0;
      for (let col = 0; col < cols; col++) {
        const c = col / SWIRL_STEP.col, c0 = Math.floor(c), u = c - c0;
        const i = r0 * swirlCols + c0, j = i + swirlCols;
        const wx = lerp(lerp(swirlX[i], swirlX[i + 1], u), lerp(swirlX[j], swirlX[j + 1], u), v);
        const wy = lerp(lerp(swirlY[i], swirlY[i + 1], u), lerp(swirlY[j], swirlY[j + 1], u), v);
        const boost = interactive ? boostAt(col * cellWidth + cellWidth / 2, y, now) : 0;
        levels[row * cols + col] = level(col, row, time, wx, wy, boost);
      }
    }
    // Per teken één keer de dekking zetten, dan alle cellen met dat teken.
    // (Gemeten: losse fillText-aanroepen zijn sneller dan hele regels als tekst.)
    for (let l = 1; l < RAMP.length; l++) {
      ctx.globalAlpha = low + ((high - low) * (l - 1)) / (RAMP.length - 2);
      const char = RAMP[l];
      for (let i = 0; i < levels.length; i++) {
        if (levels[i] === l) ctx.fillText(char, (i % cols) * cellWidth, Math.floor(i / cols) * CELL_HEIGHT);
      }
    }
    ctx.globalAlpha = 1;
  }

  /** Gloed laten volgen en aan- of uitfaden, uitgewerkte rimpelingen weghalen. */
  function step(now, dt) {
    const target = now - halo.moved < HALO.hold ? 1 : 0;
    halo.strength += (target - halo.strength) * (1 - Math.exp(-dt * (target ? 6 : 2.5)));
    if (!target && halo.strength < 0.01) halo.strength = 0;
    const follow = 1 - Math.exp(-dt * 12);
    halo.x += (halo.tx - halo.x) * follow;
    halo.y += (halo.ty - halo.y) * follow;
    ripples = ripples.filter((ripple) => now - ripple.born < RIPPLE.life * 1000);
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const active = halo.strength > 0 || ripples.length > 0 || now - halo.moved < HALO.hold;
    if (now - last < 1000 / (active ? FPS.active : FPS.idle) - 2) return;
    // Na een pauze verder waar hij was, zonder sprong.
    const dt = Math.min(now - last, 250) / 1000;
    time += dt;
    last = now;
    step(now, dt);
    draw(now);
  }

  function update() {
    cancelAnimationFrame(raf);
    raf = 0;
    if (moreContrast.matches) return;
    if (reducedMotion.matches || document.hidden) {
      // Één vast beeld, zonder gloed of rimpelingen die halverwege bevriezen.
      halo.strength = 0;
      ripples = [];
      draw();
      return;
    }
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }

  // --- Muis en vinger ---

  window.addEventListener("pointermove", (event) => {
    // Een vinger die scrolt hoeft geen spoor te trekken; alleen muis en pen.
    if (!raf || event.pointerType === "touch") return;
    if (halo.strength === 0) {
      halo.x = event.clientX;
      halo.y = event.clientY;
    }
    halo.tx = event.clientX;
    halo.ty = event.clientY;
    halo.moved = performance.now();
  }, { passive: true });

  // Een klik (geen pointerdown): zo rimpelt scrollen op een telefoon niet.
  window.addEventListener("click", (event) => {
    if (!raf || event.detail === 0) return; // toetsenbord: geen plek om vanuit te rimpelen
    ripples.push({ x: event.clientX, y: event.clientY, born: performance.now() });
    if (ripples.length > RIPPLE.max) ripples.shift();
  }, { capture: true, passive: true });

  // Muis het venster uit: gloed laten wegzakken.
  document.documentElement.addEventListener("pointerleave", () => {
    halo.moved = -Infinity;
  });

  let pending = 0;
  window.addEventListener("resize", () => {
    cancelAnimationFrame(pending);
    pending = requestAnimationFrame(resize);
  });
  document.addEventListener("visibilitychange", update);
  for (const query of [reducedMotion, moreContrast, darkScheme]) query.addEventListener("change", update);

  resize();
  update();
}

const canvas = document.querySelector(".ascii-bg");
if (canvas?.getContext) {
  try {
    mount(canvas);
  } catch (error) {
    // Decoratief: als het misgaat, blijft gewoon de effen achtergrond staan.
    console.warn("ASCII-achtergrond uit:", error);
    canvas.remove();
  }
}
