// The little room under the landing page footer (index.html, .scene in
// site.css). Logo cards walk in, hop onto free cushions, lean toward their
// neighbours, then hop off and walk out. Tap a card and it hops. Under the
// floor, the big wordmark's letters lift near the pointer.
//
// It is all decoration. With reduced motion asked for, it is one still
// frame: cards on the couch, one standing by it, the lamp on.

import { REDUCED_MOTION, reduced, whenSettled } from "./motion.ts";

const HEART =
  '<svg viewBox="0 0 30 26"><path d="M15 25S6.4 19.7 3.9 14.9C2 11.2 4.2 6.8 8.4 6.8c2.5 0 4.4 1.3 6.6 3.6 2.2-2.3 4.1-3.6 6.6-3.6 4.2 0 6.4 4.4 4.5 8.1C23.6 19.7 15 25 15 25z"/></svg>';

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T>(a: T[]): T => a[Math.floor(Math.random() * a.length)]!;

interface Seat {
  x: number;
  y: number;
  card: Card | null;
}

interface Jump {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  t: number;
  dur: number;
  h: number;
  then: () => void;
}

interface Card {
  el: HTMLElement;
  body: HTMLElement;
  x: number;
  y: number;
  dir: number;
  look: number;
  tilt: number;
  tiltTo: number;
  phase: number;
  squash: number;
  hopY: number;
  hopV: number;
  z: number;
  state: "walk" | "jump" | "sit" | "idle";
  target: number;
  onArrive: (() => void) | null;
  jump: Jump | null;
  seat: Seat | null;
  sitFor: number;
  leanIn: number;
  leaving: boolean;
  // What draw() last wrote, so unchanged values are not written again.
  drawnLook: number;
  drawnZ: number;
}

interface Letter {
  el: HTMLElement;
  cx: number;
  p: number;
  kick: number;
}

/** The room's measures, set by layout() for the current width. */
interface Room {
  W: number;
  cw: number;
  n: number;
  L: number;
  C: number;
  // Card positions just past each edge of the scene, where they come and go.
  outL: number;
  outR: number;
}

/**
 * String lights: points of light with a soft bloom, hanging from a wire in
 * two loose loops (one on a phone). Mostly warm white, every third lime.
 * The gradient stops take their colour through style, since presentation
 * attributes can't read var().
 */
function lights(W: number, u: number): string {
  const h = u * 1.7, top = 6, sag = u * 0.5;
  const swags = W < 600 ? 1 : 2;
  const blur = (u * 0.16).toFixed(1);
  let wire = "", off = "", lit = "", k = 0;
  for (let i = 0; i < swags; i++) {
    const x0 = (i * W) / swags, x1 = ((i + 1) * W) / swags;
    wire += `<path class="wire" d="M${x0} ${top}Q${(x0 + x1) / 2} ${top + 2 * sag} ${x1} ${top}"/>`;
    const count = Math.max(5, Math.floor((x1 - x0) / (u * 0.7)));
    for (let j = 0; j < count; j++) {
      const t = (j + 0.5) / count;
      const x = (x0 + (x1 - x0) * t).toFixed(1);
      const y = (top + 4 * sag * t * (1 - t) + u * 0.08).toFixed(1);
      const lime = k % 3 === 2;
      const glow = lime ? "var(--accent)" : "var(--warm)";
      const core = lime ? "#f3ffd6" : "#fff6e2";
      off += `<circle class="dot-off" cx="${x}" cy="${y}" r="${(u * 0.05).toFixed(1)}"/>`;
      lit +=
        `<g class="on" style="--td:${(-Math.random() * 4).toFixed(2)}s;--tt:${(2.2 + Math.random() * 2.6).toFixed(2)}s">` +
        `<circle class="bloom" cx="${x}" cy="${y}" r="${(u * 0.5).toFixed(1)}" fill="url(#cp-scene-halo-${lime ? "lime" : "warm"})"/>` +
        `<circle cx="${x}" cy="${y}" r="${(u * 0.11).toFixed(1)}" style="fill:${glow}" filter="url(#cp-scene-soft)"/>` +
        `<circle cx="${x}" cy="${y}" r="${(u * 0.045).toFixed(1)}" fill="${core}"/></g>`;
      k++;
    }
  }
  const halo = (id: string, c: string) =>
    `<radialGradient id="cp-scene-halo-${id}"><stop offset="0" style="stop-color:${c};stop-opacity:.42"/><stop offset=".45" style="stop-color:${c};stop-opacity:.12"/><stop offset="1" style="stop-color:${c};stop-opacity:0"/></radialGradient>`;
  return (
    `<svg class="lights" width="${W}" height="${h}" viewBox="0 0 ${W} ${h}" style="left:0" focusable="false"><defs>` +
    `${halo("lime", "var(--accent)")}${halo("warm", "var(--warm)")}` +
    `<filter id="cp-scene-soft" x="-200%" y="-200%" width="500%" height="500%"><feGaussianBlur stdDeviation="${blur}"/></filter>` +
    `</defs>${wire}${off}<g class="lit">${lit}</g></svg>`
  );
}

export function bootFooterScene(): void {
  const scene = document.querySelector<HTMLElement>(".scene");
  const stage = scene?.querySelector<HTMLElement>(".stage");
  const couch = stage?.querySelector<HTMLElement>(".couch");
  const props = stage?.querySelector<HTMLElement>(".props");
  const mark = scene?.querySelector<HTMLElement>(".mark");
  if (!scene || !stage || !couch || !props || !mark) return;

  const letters: Letter[] = [...mark.querySelectorAll<HTMLElement>("span")].map((el) => ({ el, cx: 0, p: 0, kick: 0 }));

  let S: Room = { W: 0, cw: 40, n: 4, L: 0, C: 0, outL: 0, outR: 0 };
  let seats: Seat[] = [];
  let cards: Card[] = [];
  let spawnIn = 0;
  let fontSize = 0;
  let pointerX: number | null = null;
  let waveT = -1, waveDone = false, lampDone = false;
  let running = false, visible = false, last = 0, raf = 0;

  /** Letter centres, read once per layout instead of every frame. */
  function measure(): void {
    fontSize = parseFloat(getComputedStyle(mark!).fontSize);
    const mr = mark!.getBoundingClientRect();
    for (const l of letters) {
      const r = l.el.getBoundingClientRect();
      l.cx = r.left + r.width / 2 - mr.left;
    }
  }

  function layout(): void {
    const W = stage!.clientWidth;
    const u = W < 600 ? 30 : 40;
    const n = W < 600 ? 3 : 4;
    const cushW = u * 1.75, armW = u * 0.75, legH = u * 0.2;
    const seatTop = u * 1.1, backTop = u * 2.15, sink = u * 0.14;
    const C = armW * 2 + cushW * n;
    const L = Math.round((W - C) / 2);
    const lampX = L - u * 1.25, plantX = L + C + u * 1.15;
    // The stage sits in .wrap, so on a wide screen the scene runs past it.
    const sr = scene!.getBoundingClientRect(), tr = stage!.getBoundingClientRect();
    S = { W, cw: u, n, L, C, outL: sr.left - tr.left - u, outR: sr.right - tr.left + u };
    stage!.style.setProperty("--cw", `${u}px`);
    stage!.style.setProperty("--ch", `${u * 1.4}px`);
    stage!.style.setProperty("--stage-h", `${Math.round(u * 4.9)}px`);

    const c: string[] = [];
    c.push(`<i class="back" style="left:${armW * 0.45}px;right:${armW * 0.45}px;bottom:${legH}px;height:${backTop - legH}px"></i>`);
    for (let i = 0; i < n; i++) c.push(`<i class="cushion" style="left:${armW + i * cushW + 2}px;width:${cushW - 4}px;bottom:${legH}px;height:${seatTop - legH}px"></i>`);
    const armH = seatTop + u * 0.45 - legH;
    c.push(`<i class="arm" style="left:0;width:${armW}px;bottom:${legH}px;height:${armH}px"></i>`);
    c.push(`<i class="arm" style="right:0;width:${armW}px;bottom:${legH}px;height:${armH}px"></i>`);
    c.push(`<i class="leg" style="left:${armW * 0.35}px;width:${u * 0.22}px;height:${legH}px"></i>`);
    c.push(`<i class="leg" style="right:${armW * 0.35}px;width:${u * 0.22}px;height:${legH}px"></i>`);
    couch!.style.left = `${L}px`;
    couch!.style.width = `${C}px`;
    couch!.style.height = `${backTop}px`;
    couch!.innerHTML = c.join("");

    const p = [lights(W, u)];
    p.push(`<i class="rug" style="left:${L - u * 0.7}px;width:${C + u * 1.4}px;height:${u * 0.12}px"></i>`);
    p.push(`<i class="glow" style="left:${lampX - u * 2.2}px;bottom:${u * 0.6}px;width:${u * 4.4}px;height:${u * 4}px"></i>`);
    p.push(`<i class="lamp-base" style="left:${lampX - u * 0.35}px;width:${u * 0.7}px;height:${u * 0.1}px"></i>`);
    p.push(`<i class="lamp-pole" style="left:${lampX - u * 0.04}px;width:${u * 0.08}px;height:${u * 2.9}px"></i>`);
    p.push(`<i class="lamp-shade" style="left:${lampX - u * 0.62}px;bottom:${u * 2.8}px;width:${u * 1.24}px;height:${u * 0.82}px"></i>`);
    // No plant when the screen is too narrow to fit it.
    if (plantX + u * 0.6 < W) {
      const leaves = [[-28, 0.95], [-10, 1.25], [8, 1.1], [26, 0.9], [-2, 0.8]] as const;
      leaves.forEach(([r, h], i) =>
        p.push(`<i class="leaf" style="left:${plantX - u * 0.16}px;bottom:${u * 0.55}px;width:${u * 0.32}px;height:${u * h}px;--lr:${r}deg;--ld:${(-i * 0.9).toFixed(1)}s"></i>`),
      );
      p.push(`<i class="pot" style="left:${plantX - u * 0.42}px;width:${u * 0.84}px;height:${u * 0.72}px"></i>`);
    }
    props!.innerHTML = p.join("");

    seats = Array.from({ length: n }, (_, i) => ({ x: L + armW + (i + 0.5) * cushW, y: seatTop - sink, card: null }));
    measure();
  }

  function makeCard(kind: "lime" | "paper"): Card {
    const el = document.createElement("div");
    el.className = `pal ${kind}`;
    el.innerHTML = `<div class="body"><i class="eye"></i><i class="eye"></i>${kind === "paper" ? HEART : ""}</div>`;
    el.style.setProperty("--blink", `${rand(3, 6.5).toFixed(2)}s`);
    stage!.appendChild(el);
    const c: Card = {
      el, body: el.firstElementChild as HTMLElement,
      x: 0, y: 0, dir: 1, look: 0, tilt: 0, tiltTo: 0, phase: rand(0, 6),
      squash: 0, hopY: 0, hopV: 0, z: 4,
      state: "walk", target: 0, onArrive: null, jump: null, seat: null, sitFor: 0, leanIn: 0, leaving: false,
      drawnLook: NaN, drawnZ: NaN,
    };
    el.addEventListener("pointerdown", () => hop(c));
    cards.push(c);
    return c;
  }

  function hop(c: Card): void {
    if (!running || c.hopY > 0 || c.state === "jump") return;
    c.hopV = S.cw * 7.5;
  }
  function walkTo(c: Card, x: number, then: () => void): void {
    c.state = "walk";
    c.target = x;
    c.onArrive = then;
    c.dir = x >= c.x ? 1 : -1;
  }
  function jumpTo(c: Card, x: number, y: number, then: () => void): void {
    c.state = "jump";
    c.jump = { x0: c.x, y0: c.y, x1: x, y1: y, t: 0, dur: 0.5, h: S.cw * 0.9, then };
  }
  function sit(c: Card, seat: Seat): void {
    c.state = "sit";
    c.seat = seat;
    c.sitFor = rand(7, 15);
    c.leanIn = rand(0.5, 2);
    c.look = 0;
    c.z = 2;
  }
  function leave(c: Card): void {
    const seat = c.seat!, exitLeft = Math.random() < 0.5;
    c.leaving = true;
    jumpTo(c, c.x + (exitLeft ? -1 : 1) * S.cw * 0.4, 0, () => {
      seat.card = null;
      c.seat = null;
      walkTo(c, exitLeft ? S.outL : S.outR, () => remove(c));
    });
  }
  function remove(c: Card): void {
    c.el.remove();
    cards = cards.filter((k) => k !== c);
  }

  // Someone joined: they walk in and take a free seat, or walk past if
  // the couch is full.
  function spawn(): void {
    const fromLeft = Math.random() < 0.5;
    const c = makeCard(Math.random() < 0.55 ? "lime" : "paper");
    c.x = fromLeft ? S.outL : S.outR;
    const free = seats.filter((s) => !s.card);
    if (free.length) {
      const seat = pick(free);
      seat.card = c;
      walkTo(c, seat.x, () => jumpTo(c, seat.x, seat.y, () => sit(c, seat)));
    } else {
      walkTo(c, fromLeft ? S.outR : S.outL, () => remove(c));
    }
  }

  /** -1 or 1 toward a seated neighbour, or 0 to sit straight. */
  function seatNeighbour(c: Card): number {
    const i = seats.indexOf(c.seat!);
    const sat = (k: Card | null | undefined) => k?.state === "sit";
    const opts = [0];
    if (sat(seats[i - 1]?.card)) opts.push(-1);
    if (sat(seats[i + 1]?.card)) opts.push(1);
    return pick(opts);
  }

  function step(c: Card, dt: number): void {
    if (c.state === "walk") {
      const mv = S.cw * 2.2 * dt, dx = c.target - c.x;
      c.phase += dt * 11;
      c.tilt = Math.sin(c.phase) * 6;
      c.look = c.dir;
      if (Math.abs(dx) <= mv) {
        c.x = c.target;
        c.tilt = 0;
        const f = c.onArrive;
        c.onArrive = null;
        f?.();
      } else c.x += Math.sign(dx) * mv;
    } else if (c.state === "jump") {
      const j = c.jump!;
      j.t += dt;
      const p = Math.min(1, j.t / j.dur);
      c.x = j.x0 + (j.x1 - j.x0) * p;
      c.y = j.y0 + (j.y1 - j.y0) * p + j.h * 4 * p * (1 - p);
      c.tilt = (j.x1 === j.x0 ? 0 : Math.sign(j.x1 - j.x0) * 10) * (1 - p);
      // Behind the cushions only while on the couch side of the arc's top.
      if (j.y1 > j.y0) c.z = p > 0.5 ? 2 : 4;
      else if (j.y0 > j.y1) c.z = p < 0.5 ? 2 : 4;
      if (p >= 1) {
        c.y = j.y1;
        c.squash = 1;
        c.jump = null;
        j.then();
      }
    } else if (c.state === "sit") {
      c.sitFor -= dt;
      c.leanIn -= dt;
      if (c.leanIn <= 0) {
        const side = seatNeighbour(c);
        c.tiltTo = side * 8;
        c.look = side;
        c.leanIn = rand(1.5, 4);
      }
      c.tilt += (c.tiltTo - c.tilt) * Math.min(1, dt * 5);
      if (c.sitFor <= 0 && !c.leaving) {
        c.tiltTo = 0;
        leave(c);
      }
    }
    if (c.hopV !== 0 || c.hopY > 0) {
      c.hopV -= S.cw * 40 * dt;
      c.hopY += c.hopV * dt;
      if (c.hopY <= 0) {
        c.hopY = 0;
        c.hopV = 0;
        c.squash = 1;
      }
    }
    c.squash = Math.max(0, c.squash - dt * 5);
  }

  function draw(c: Card): void {
    const s = c.squash;
    c.el.style.transform = `translate(${c.x.toFixed(1)}px, ${(-(c.y + c.hopY)).toFixed(1)}px)`;
    c.body.style.transform = `rotate(${c.tilt.toFixed(2)}deg) scale(${(1 + 0.12 * s).toFixed(3)}, ${(1 - 0.16 * s).toFixed(3)})`;
    if (c.z !== c.drawnZ) c.el.style.zIndex = String((c.drawnZ = c.z));
    if (c.look !== c.drawnLook) c.el.style.setProperty("--look", String((c.drawnLook = c.look)));
  }

  function stepLetters(dt: number): void {
    if (waveT >= 0) {
      waveT += dt;
      if (waveT > 2) waveT = -1;
    }
    letters.forEach((l, i) => {
      let to = 0;
      if (pointerX != null) {
        const d = Math.abs(l.cx - pointerX) / (fontSize * 0.9);
        to = d < 1 ? 1 - d * d * (3 - 2 * d) : 0;
      }
      // The first look: a wave from left to right.
      if (waveT >= 0) {
        const w = waveT - i * 0.07;
        if (w > 0 && w < 0.6) to = Math.max(to, Math.sin((Math.PI * w) / 0.6) * 0.8);
      }
      if (l.kick > 0) {
        l.kick = Math.max(0, l.kick - dt * 2.2);
        to = Math.max(to, Math.sin(Math.PI * (1 - l.kick)));
      }
      const was = l.p;
      l.p += (to - l.p) * Math.min(1, dt * 10);
      if (l.p < 0.001) l.p = 0;
      if (l.p === was) return;
      l.el.style.transform = l.p ? `translateY(${(-l.p * 18).toFixed(2)}%)` : "";
      l.el.style.setProperty("--p", (l.p * 0.95).toFixed(3));
    });
  }

  function frame(now: number): void {
    if (!running) return;
    // A long gap (a busy tab) moves things one short step, not a jump.
    const dt = Math.min(0.05, (now - last) / 1000 || 0);
    last = now;
    spawnIn -= dt;
    if (spawnIn <= 0 && cards.length < S.n + 1) {
      spawn();
      spawnIn = rand(2, 4.5);
    }
    for (const c of [...cards]) step(c, dt);
    for (const c of cards) draw(c);
    stepLetters(dt);
    raf = requestAnimationFrame(frame);
  }

  function start(): void {
    if (running || reduced() || !visible) return;
    running = true;
    // The CSS loops (blink, sway, twinkle) follow the frame loop.
    scene!.classList.add("room-moving");
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }

  // Cancelled too, so a quick stop and start never leaves two loops going.
  function stop(): void {
    running = false;
    cancelAnimationFrame(raf);
    scene!.classList.remove("room-moving");
    // Back on screen, the letters start flat until the pointer moves again.
    pointerX = null;
  }

  // A lived-in first frame, so the room reads before anything moves.
  function seed(still: boolean): void {
    for (const c of cards) c.el.remove();
    cards = [];
    const sitters = still ? S.n - 1 : Math.max(1, S.n - 2);
    const order = still ? seats.slice(0, sitters) : [seats[0]!, seats[S.n - 1]!, seats[1]!].slice(0, sitters);
    order.forEach((seat, i) => {
      const c = makeCard(i % 2 ? "paper" : "lime");
      c.x = seat.x;
      c.y = seat.y;
      seat.card = c;
      sit(c, seat);
      c.sitFor = rand(4, 12);
    });
    for (const c of cards) {
      const side = seatNeighbour(c);
      c.tilt = c.tiltTo = side * 8;
      c.look = side;
    }
    if (still) {
      const c = makeCard("paper");
      c.x = S.L + S.C + S.cw * 0.6;
      c.state = "idle";
      c.look = -1;
    }
    for (const c of cards) draw(c);
    for (const l of letters) {
      l.p = 0;
      l.kick = 0;
      l.el.style.transform = "";
      l.el.style.removeProperty("--p");
    }
    spawnIn = 1.2;
  }

  // The first time the room is seen: the lamp flickers on and the letters
  // rise in a wave. Reduced motion just has the lamp on.
  function firstLook(): void {
    if (reduced()) return;
    if (!waveDone) {
      waveDone = true;
      waveT = 0;
    }
    if (!lampDone) {
      lampDone = true;
      scene!.classList.add("lamp-on", "lamp-flick");
    }
  }

  function reset(): void {
    stop();
    const still = reduced();
    scene!.classList.toggle("room-live", !still);
    scene!.classList.toggle("lamp-on", still || lampDone);
    // A rebuild makes new lights, which would flicker again.
    scene!.classList.remove("lamp-flick");
    pointerX = null;
    waveT = -1;
    layout();
    seed(still);
    if (visible) firstLook();
    start();
  }

  // Only near the word: over it, or just above it. Moving around the room
  // above leaves the letters alone.
  scene.addEventListener("pointermove", (e) => {
    if (!running) return;
    const r = mark.getBoundingClientRect();
    const near = e.clientY >= r.top - 24 && e.clientY <= r.bottom;
    pointerX = near ? e.clientX - r.left : null;
  });
  scene.addEventListener("pointerleave", () => (pointerX = null));
  scene.addEventListener("pointerup", (e) => {
    if (e.pointerType !== "mouse") pointerX = null;
  });
  scene.addEventListener("pointercancel", () => (pointerX = null));
  mark.addEventListener("pointerdown", (e) => {
    if (!running) return;
    const x = e.clientX - mark.getBoundingClientRect().left;
    let best: Letter | null = null, bd = Infinity;
    for (const l of letters) {
      const d = Math.abs(l.cx - x);
      if (d < bd) {
        bd = d;
        best = l;
      }
    }
    if (best) best.kick = 1;
  });

  // The still frame goes in now, so the room is there under the page fade.
  reset();

  // Motion waits for the fade, and runs only while the room is on screen.
  whenSettled(() => {
    new IntersectionObserver(
      (entries) => {
        // A fast scroll can hand over in and out together: the last one is now.
        visible = entries[entries.length - 1]!.isIntersecting;
        if (visible) {
          firstLook();
          start();
        } else stop();
      },
      { threshold: 0.15 },
    ).observe(scene);
  });

  // A new width rebuilds the room. A height change (a phone's address bar)
  // only moves the letters' centres.
  let timer: ReturnType<typeof setTimeout> | undefined;
  // A wheel scroll moves the word away without any pointermove, so drop
  // the pointer until it moves again.
  addEventListener("scroll", () => (pointerX = null), { passive: true });
  addEventListener("resize", () => {
    clearTimeout(timer);
    timer = setTimeout(() => (Math.abs(stage.clientWidth - S.W) > 2 ? reset() : measure()), 150);
  });
  matchMedia(REDUCED_MOTION).addEventListener("change", reset);
  void document.fonts?.ready.then(measure);
}
