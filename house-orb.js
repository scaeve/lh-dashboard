// Deeltjes-orb in de vorm van het ⌂-huisje (U+2302), op het ontgrendelscherm.
//
// - De omtrek van ⌂ is zelf getekend (niet uit een lettertype), dus op elk
//   toestel even scherp. In 3D is die omtrek uitgetrokken tot een huisje:
//   recht van voren een strakke ⌂, bij draaien zie je dak en muren.
// - Eén tint (--orb-hue in de CSS, standaard rood). De voor- en achterrand
//   zijn het helderst, de muren en het dak daartussen zachter.
// - Gloed als aura: een tweede canvas achter de deeltjes krijgt elk frame een
//   verkleinde kopie, die de CSS vervaagt, iets uitvergroot en in het midden
//   wegmaskeert. Zo straalt het licht naar buiten in plaats van binnenin.
// - Bij het verschijnen vormen de deeltjes zich vanuit een bol tot het huis.
// - Slepen draait hem rond. Bij loslaten veert hij met een Motion-veer terug,
//   met de snelheid van je vinger: een flinke zwiep geeft een paar rondjes.
// - Tikken laat het huis uiteenvallen tot een bol en weer samenkomen.
//   Met een muis wijken de deeltjes voor de aanwijzer.
// - Bij "Reduce Motion": geen intro, zweven of vering; slepen werkt wel.
// - Puur decoratief (aria-hidden) en alleen actief zolang hij in beeld is.

const M = window.Motion;

const COUNT = 1400;
// De ⌂ als vijfhoek, rond het midden, y omlaag: linksonder, rechtsonder, dakrand rechts, nok, dakrand links.
const OUTLINE = [[-0.62, 0.77], [0.62, 0.77], [0.62, -0.14], [0, -0.78], [-0.62, -0.14]];
const STROKE = 0.07; // dikte van de lijnen
const EXTRUDE = 0.34; // halve diepte van het huis, van voor- tot achtergevel
const EDGE_SHARE = 0.6; // deel van de deeltjes op de voor- en achterrand (de scherpe ⌂)
const CAMERA = 5; // afstand van de camera: kleiner = sterker perspectief
const DRAG = 0.011; // radialen per CSS-pixel slepen
const STAGGER = 0.45; // deel van de intro waarover de deeltjes gespreid aankomen
const TAU = Math.PI * 2;
const MAX_SIZE = 320; // CSS-pixels; de CSS houdt hem kleiner, dit is de vangrail
const DEFAULT_HUE = 5; // rood, als --orb-hue ontbreekt
const TONES = 12; // helderheidstrappen, elk met eigen plaatjes
const SPRITE = 64; // pixels per plaatje
const GLOW_SIZE = 4; // doorsnede van het gloedje om elk deeltje, in deeltjesstralen
const GLOW_DARK = 0.3; // sterkte van dat gloedje in donker thema
const GLOW_LIGHT = 0.12; // en in licht thema
const AURA_SCALE = 0.5; // resolutie van de aura t.o.v. de deeltjes (de CSS vervaagt hem toch)

const reducedQuery = matchMedia("(prefers-reduced-motion: reduce)");
const darkQuery = matchMedia("(prefers-color-scheme: dark)");
const hoverQuery = matchMedia("(hover: hover) and (pointer: fine)");

/** Start de orb in ``root`` (met .lock-orb-particles en .lock-orb-aura). Faalt stil naar het statische ⌂. */
export function mount(root) {
  const canvas = root?.querySelector(".lock-orb-particles");
  const ctx = canvas?.getContext("2d");
  if (!ctx) return;
  const aura = root.querySelector(".lock-orb-aura");
  try {
    run(root, canvas, ctx, aura, aura?.getContext("2d"));
  } catch (error) {
    console.error(error);
    root.classList.add("is-static");
  }
}

function run(root, canvas, ctx, aura, auraCtx) {
  const particles = createParticles();
  const n = particles.length;
  const screenX = new Float32Array(n);
  const screenY = new Float32Array(n);
  const depth = new Float32Array(n);
  const scale = new Float32Array(n);
  const order = Array.from({ length: n }, (_, i) => i);

  const calm = () => reducedQuery.matches;
  const view = { morph: calm() ? 1 : 0, yaw: 0, pitch: 0 };
  const running = {};
  let dpr = 1;
  let frame = 0;
  let last = 0;
  let introduced = calm();
  let bursting = false;
  let pointer = null; // aanwijzer in canvas-pixels, voor het opzij duwen
  let drag = null;
  let sprites;
  paintSprites();
  darkQuery.addEventListener("change", paintSprites);

  /** Animeer view[key] met Motion; zonder Motion springt hij direct naar het doel. */
  function to(key, target, options) {
    running[key]?.stop();
    if (!M) {
      view[key] = target;
      return Promise.resolve();
    }
    const controls = M.animate(view[key], target, {
      ...options,
      onUpdate: (value) => {
        view[key] = value;
      },
    });
    running[key] = controls;
    return controls.finished ?? Promise.resolve();
  }

  // --- Tekenen ---------------------------------------------------------------

  function draw(time, dt) {
    const { width, height } = canvas;
    if (!width || !height) return; // verborgen (na ontgrendelen): niets te tekenen
    ctx.clearRect(0, 0, width, height);
    const still = calm();
    const size = Math.min(width, height) * 0.38;
    const cx = width / 2;
    const cy = height / 2;
    const t = time / 1000;

    // Zacht zweven, zodat het huis leeft maar leesbaar blijft.
    const yaw = view.yaw + (still ? 0 : Math.sin(t * 0.5) * 0.36);
    const pitch = view.pitch + (still ? 0 : Math.sin(t * 0.37) * 0.07 - 0.05);
    const bob = still ? 0 : Math.sin(t * 0.9) * 0.025;
    const [cosYaw, sinYaw, cosPitch, sinPitch] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)];
    const spin = t * 0.8; // de bol draait om zijn as zolang de deeltjes nog geen huis zijn
    const [cosSpin, sinSpin] = [Math.cos(spin), Math.sin(spin)];
    const radius = Math.max(1, size * 0.021);
    const push = pointer && !still && !drag ? pointer : null;
    const reach = size * 0.45;

    for (let i = 0; i < n; i++) {
      const p = particles[i];
      const local = clamp01((view.morph - p.delay * STAGGER) / (1 - STAGGER));
      const e = easeInOut(local);

      const sx = p.sx * cosSpin - p.sz * sinSpin;
      const sz = p.sx * sinSpin + p.sz * cosSpin;
      const wobble = still ? 0 : 0.008 + 0.03 * (1 - e);
      let x = sx + (p.hx - sx) * e + Math.sin(t * 1.7 + p.phase) * wobble;
      let y = p.sy + (p.hy - p.sy) * e + Math.cos(t * 1.3 + p.phase) * wobble + bob;
      const z = sz + (p.hz - sz) * e;

      // Draaien om de y-as (yaw) en de x-as (pitch), dan perspectief.
      const x1 = x * cosYaw + z * sinYaw;
      const z1 = -x * sinYaw + z * cosYaw;
      const y1 = y * cosPitch - z1 * sinPitch;
      const z2 = y * sinPitch + z1 * cosPitch;
      const perspective = CAMERA / (CAMERA - z2);
      x = cx + x1 * size * perspective;
      y = cy + y1 * size * perspective;

      // Deeltjes wijken voor de muis en veren terug naar hun plek.
      if (push) {
        const dx = x + p.ox - push.x;
        const dy = y + p.oy - push.y;
        const distance = Math.hypot(dx, dy) || 1;
        if (distance < reach) {
          const force = (1 - distance / reach) * size * 40;
          p.vx += (dx / distance) * force * dt;
          p.vy += (dy / distance) * force * dt;
        }
      }
      p.vx += (-90 * p.ox - 11 * p.vx) * dt;
      p.vy += (-90 * p.oy - 11 * p.vy) * dt;
      p.ox += p.vx * dt;
      p.oy += p.vy * dt;

      screenX[i] = x + p.ox;
      screenY[i] = y + p.oy;
      depth[i] = z2;
      scale[i] = perspective;
    }

    // Laag 1: de gloed. In het donker telt die op (licht geven), in het licht niet.
    ctx.globalCompositeOperation = sprites.dark ? "lighter" : "source-over";
    for (let i = 0; i < n; i++) {
      const side = radius * scale[i] * GLOW_SIZE;
      ctx.globalAlpha = depthAlpha(depth[i]);
      ctx.drawImage(sprites.images[particles[i].tone].glow, screenX[i] - side / 2, screenY[i] - side / 2, side, side);
    }
    // Laag 2: de deeltjes zelf, dekkend en van achter naar voor.
    ctx.globalCompositeOperation = "source-over";
    order.sort((a, b) => depth[a] - depth[b]);
    for (const i of order) {
      const side = radius * scale[i] * 2;
      ctx.globalAlpha = depthAlpha(depth[i]);
      ctx.drawImage(sprites.images[particles[i].tone].core, screenX[i] - side / 2, screenY[i] - side / 2, side, side);
    }
    ctx.globalAlpha = 1;

    // De aura: een verkleinde kopie; vervagen en wegmaskeren in het midden doet de CSS.
    if (auraCtx) {
      auraCtx.clearRect(0, 0, aura.width, aura.height);
      auraCtx.drawImage(canvas, 0, 0, aura.width, aura.height);
    }
  }

  /** Sprites voor de huidige tint en het huidige thema; opnieuw bij wisselen van thema. */
  function paintSprites() {
    const hue = parseFloat(getComputedStyle(root).getPropertyValue("--orb-hue")) || DEFAULT_HUE;
    const dark = darkQuery.matches;
    sprites = { dark, images: createSprites(hue, dark) };
  }

  function tick(time) {
    frame = requestAnimationFrame(tick);
    const dt = Math.min(0.05, (time - (last || time)) / 1000);
    last = time;
    draw(time, dt);
  }

  function start() {
    if (frame) return;
    last = 0;
    frame = requestAnimationFrame(tick);
    if (!introduced) {
      introduced = true;
      to("morph", 1, { type: "spring", visualDuration: 1.6, bounce: 0, delay: 0.15 });
    }
  }

  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
  }

  // --- Interactie ------------------------------------------------------------

  function toCanvas(event) {
    const rect = canvas.getBoundingClientRect();
    return { x: (event.clientX - rect.left) * dpr, y: (event.clientY - rect.top) * dpr };
  }

  canvas.addEventListener("pointerdown", (event) => {
    if (drag) return;
    canvas.setPointerCapture(event.pointerId);
    running.yaw?.stop();
    running.pitch?.stop();
    // Zelfde stand, maar weer dicht bij 0: na een paar rondjes veert hij niet alles terug.
    view.yaw = ((((view.yaw + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
    const now = performance.now();
    drag = { id: event.pointerId, startX: event.clientX, startY: event.clientY, start: now, moved: 0 };
    drag.samples = [{ x: event.clientX, y: event.clientY, t: now }];
    root.classList.add("is-dragging");
  });

  canvas.addEventListener("pointermove", (event) => {
    if (hoverQuery.matches) pointer = toCanvas(event);
    if (!drag || event.pointerId !== drag.id) return;
    const previous = drag.samples.at(-1);
    const dx = event.clientX - previous.x;
    const dy = event.clientY - previous.y;
    view.yaw += dx * DRAG;
    view.pitch = Math.max(-1.1, Math.min(1.1, view.pitch - dy * DRAG));
    drag.moved = Math.max(drag.moved, Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY));
    const now = performance.now();
    drag.samples.push({ x: event.clientX, y: event.clientY, t: now });
    drag.samples = drag.samples.filter((s) => now - s.t < 100);
  });

  function endDrag(event) {
    if (!drag || event.pointerId !== drag.id) return;
    const { samples, moved, start: began } = drag;
    drag = null;
    root.classList.remove("is-dragging");
    if (moved < 6 && performance.now() - began < 350) {
      burst();
      release(0, 0);
      return;
    }
    // Snelheid van de laatste 100 ms, in radialen per seconde.
    const first = samples[0];
    const latest = samples.at(-1);
    const seconds = Math.max(0.016, (latest.t - first.t) / 1000);
    release(((latest.x - first.x) / seconds) * DRAG, (-(latest.y - first.y) / seconds) * DRAG);
  }

  // Spelen met het huis haalt de focus niet uit het wachtwoordveld (anders klapt het toetsenbord dicht).
  canvas.addEventListener("mousedown", (event) => event.preventDefault());
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);
  canvas.addEventListener("pointerleave", () => {
    pointer = null;
  });

  /** Terug naar de voorkant: met een veer en de snelheid van de vinger, of rustig bij Reduce Motion. */
  function release(yawVelocity, pitchVelocity) {
    if (calm()) {
      const settle = { duration: 0.3, ease: "easeOut" };
      to("yaw", Math.round(view.yaw / TAU) * TAU, settle);
      to("pitch", 0, settle);
      return;
    }
    const projected = view.yaw + yawVelocity * 0.35;
    to("yaw", Math.round(projected / TAU) * TAU, { type: "spring", velocity: yawVelocity, stiffness: 70, damping: 11 });
    to("pitch", 0, { type: "spring", velocity: pitchVelocity, stiffness: 120, damping: 13 });
  }

  async function burst() {
    if (calm() || bursting) return;
    bursting = true;
    await to("morph", 0, { type: "spring", visualDuration: 0.45, bounce: 0 });
    await to("morph", 1, { type: "spring", visualDuration: 1.2, bounce: 0 });
    bursting = false;
  }

  // --- Levenscyclus ----------------------------------------------------------

  // Meet de doos om de canvas heen, nooit de canvas zelf: anders kan een
  // grotere canvas een grotere meting geven, en zo eindeloos doorgroeien.
  // Altijd vierkant, op basis van de breedte, en begrensd.
  for (const element of [canvas, aura]) if (element) element.style.width = element.style.height = "100%";
  new ResizeObserver(([entry]) => {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    const side = Math.round(Math.min(entry.contentRect.width, MAX_SIZE) * dpr);
    if (canvas.width === side && canvas.height === side) return;
    canvas.width = canvas.height = side;
    if (aura) aura.width = aura.height = Math.max(1, Math.round(side * AURA_SCALE));
    if (!frame) draw(performance.now(), 0);
  }).observe(root);

  // Alleen tekenen als het ontgrendelscherm in beeld is.
  new IntersectionObserver(([entry]) => (entry.isIntersecting ? start() : stop())).observe(canvas);

  reducedQuery.addEventListener("change", () => {
    if (calm()) to("morph", 1, { duration: 0 });
  });

  root.classList.add("is-live");
}

// --- Vorm --------------------------------------------------------------------

/** Deeltjes op de omtrek van ⌂, uitgetrokken in de diepte tot een huisje. */
function createParticles() {
  const edges = OUTLINE.map((from, i) => {
    const to = OUTLINE[(i + 1) % OUTLINE.length];
    return { from, to, length: Math.hypot(to[0] - from[0], to[1] - from[1]) };
  });
  const perimeter = edges.reduce((sum, edge) => sum + edge.length, 0);

  return Array.from({ length: COUNT }, () => {
    // Een willekeurig punt op de omtrek (naar lengte gewogen), met wat lijndikte.
    let along = Math.random() * perimeter;
    let edge = edges[0];
    for (edge of edges) {
      if (along <= edge.length) break;
      along -= edge.length;
    }
    const [dx, dy] = [(edge.to[0] - edge.from[0]) / edge.length, (edge.to[1] - edge.from[1]) / edge.length];
    const offset = (Math.random() - 0.5) * STROKE;
    const hx = edge.from[0] + dx * along - dy * offset;
    const hy = edge.from[1] + dy * along + dx * offset;

    // Voor- of achtergevel (scherp en helder), of ertussen: de muren en het dak.
    const onEdge = Math.random() < EDGE_SHARE;
    const hz = onEdge ? Math.sign(Math.random() - 0.5) * EXTRUDE : (Math.random() * 2 - 1) * EXTRUDE;
    const brightness = onEdge ? 0.7 + Math.random() * 0.3 : 0.25 + Math.random() * 0.35;

    // Willekeurig punt op de bol waar het deeltje vandaan komt.
    const u = Math.random() * 2 - 1;
    const angle = Math.random() * TAU;
    const ring = Math.sqrt(1 - u * u) * 0.95;

    return {
      hx, hy, hz,
      sx: ring * Math.cos(angle), sy: u * 0.95, sz: ring * Math.sin(angle),
      // Van onder naar boven opbouwen, met wat toeval.
      delay: (1 - (hy + 1) / 2) * 0.7 + Math.random() * 0.3,
      phase: Math.random() * TAU,
      ox: 0, oy: 0, vx: 0, vy: 0,
      tone: Math.round(brightness * (TONES - 1)),
    };
  });
}

/**
 * Per helderheidstrap twee vooraf getekende plaatjes: een dekkende kern en een
 * zachte gloed. Alles in één tint (--orb-hue); de helderheid van de emoji
 * bepaalt alleen hoe licht het rood is, zodat dak, deur en ramen herkenbaar
 * blijven zonder bonte kleuren.
 */
function createSprites(hue, dark) {
  const paint = (draw) => {
    const sprite = document.createElement("canvas");
    sprite.width = sprite.height = SPRITE;
    draw(sprite.getContext("2d"), SPRITE / 2);
    return sprite;
  };
  return Array.from({ length: TONES }, (_, step) => {
    const tone = step / (TONES - 1);
    // Donker: van diep karmijn tot warm rood. Licht: iets donkerder, voor contrast.
    const h = hue - 6 + tone * 12;
    const s = dark ? 88 - tone * 18 : 80 - tone * 10;
    const l = dark ? 24 + tone * 42 : 24 + tone * 36;
    const colour = (alpha, lighten = 0) => `hsl(${h} ${s}% ${l + lighten}% / ${alpha})`;
    const core = paint((ctx, half) => {
      const gradient = ctx.createRadialGradient(half, half, 0, half, half, half);
      gradient.addColorStop(0, colour(1, 8)); // iets lichter hart, als een lampje
      gradient.addColorStop(0.75, colour(1));
      gradient.addColorStop(1, colour(0));
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, SPRITE, SPRITE);
    });
    const glow = paint((ctx, half) => {
      const gradient = ctx.createRadialGradient(half, half, 0, half, half, half);
      gradient.addColorStop(0, colour(dark ? GLOW_DARK : GLOW_LIGHT, 10));
      gradient.addColorStop(0.35, colour((dark ? GLOW_DARK : GLOW_LIGHT) * 0.45, 5));
      gradient.addColorStop(1, colour(0));
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, SPRITE, SPRITE);
    });
    return { core, glow };
  });
}

/** Achterste deeltjes vager, voorste vol. */
function depthAlpha(z) {
  return Math.min(1, Math.max(0.18, 0.3 + 0.7 * ((z + 1) / 2)));
}

function clamp01(value) {
  return Math.min(1, Math.max(0, value));
}

function easeInOut(value) {
  return value < 0.5 ? 4 * value ** 3 : 1 - (-2 * value + 2) ** 3 / 2;
}

mount(document.querySelector(".lock-orb"));
