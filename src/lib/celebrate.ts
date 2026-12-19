/**
 * The little "submitted!" celebration: a tick that draws itself and bursts into sparks,
 * with two soft glass-bell notes. Everything is made here: the sound is synthesised with
 * WebAudio (no files, no samples, no borrowed melody) and the animation is plain DOM
 * animation, so it works offline in the Mac app.
 *
 * Browser-only. The settings are `ui.sound` and `ui.celebration` ("true" / "false").
 */
export const SOUND_KEY = "ui.sound";
export const CELEBRATION_KEY = "ui.celebration";

/** On unless explicitly switched off, so an older build's data folder gets the safe default. */
export function settingOn(value: string | null | undefined): boolean {
  return value !== "false";
}

/** Reduced motion keeps the tick but drops the drawing and the sparks. */
export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/* ------------------------------ sound ------------------------------ */

let audioCtx: AudioContext | null = null;
/** Quiet on purpose. The computer's own volume (and mute) still applies on top. */
const LEVEL = 0.16;

function bell(ctx: AudioContext, out: AudioNode, freq: number, start: number) {
  // A fundamental with two short inharmonic partials: a soft glass bell.
  for (const [mult, gain, dur] of [[1, 0.2, 1.9], [2.76, 0.06, 0.9], [5.4, 0.025, 0.35]] as const) {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.frequency.value = freq * mult;
    env.gain.setValueAtTime(0, start);
    env.gain.linearRampToValueAtTime(gain, start + 0.003);
    env.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(env).connect(out);
    osc.start(start);
    osc.stop(start + dur + 0.05);
  }
}

/** Two rising notes (G5 then D6) and a faint shimmer on top. About 2.4 seconds, fading out. */
export function playBell(): void {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    audioCtx ??= new Ctx();
    const ctx = audioCtx;
    void ctx.resume();
    const master = ctx.createGain();
    master.gain.value = LEVEL;
    const limiter = ctx.createDynamicsCompressor();
    master.connect(limiter).connect(ctx.destination);
    const t = ctx.currentTime + 0.02;
    bell(ctx, master, 783.99, t);
    bell(ctx, master, 1174.66, t + 0.22);
    const shimmer = ctx.createOscillator();
    const env = ctx.createGain();
    shimmer.frequency.value = 1567.98;
    env.gain.setValueAtTime(0, t + 0.5);
    env.gain.linearRampToValueAtTime(0.05, t + 0.7);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 2.1);
    shimmer.connect(env).connect(master);
    shimmer.start(t + 0.5);
    shimmer.stop(t + 2.2);
  } catch {
    /* No audio device or autoplay refused: the celebration is optional, so stay quiet. */
  }
}

/* ---------------------------- animation ---------------------------- */

const SPARK_COLOURS = ["var(--color-accent)", "var(--color-cobalt)", "var(--color-sun)", "var(--color-mint)"];
const SVG_NS = "http://www.w3.org/2000/svg";

function tick(reduced: boolean): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 80 80");
  svg.setAttribute("aria-hidden", "true");
  svg.style.cssText = "position:absolute;left:50%;top:50%;width:76px;height:76px;margin:-38px 0 0 -38px";
  svg.innerHTML =
    '<circle cx="40" cy="40" r="34" fill="none" stroke="var(--color-mint)" stroke-width="6" stroke-dasharray="214"/>' +
    '<path d="M24 41l11 11 22-24" fill="none" stroke="var(--color-mint)" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="60"/>';
  if (!reduced) {
    const [circle, path] = Array.from(svg.children);
    circle.animate([{ strokeDashoffset: 214 }, { strokeDashoffset: 0 }], { duration: 420, easing: "ease-out", fill: "backwards" });
    path.animate([{ strokeDashoffset: 60 }, { strokeDashoffset: 0 }], { duration: 300, delay: 340, easing: "ease-out", fill: "backwards" });
  }
  return svg;
}

/** Draws the tick burst over the whole window for about 1.7 seconds, then removes itself. */
export function playTickBurst(): void {
  const reduced = prefersReducedMotion();
  const loud = document.documentElement.dataset.look === "loud";
  const layer = document.createElement("div");
  layer.setAttribute("aria-hidden", "true");
  layer.style.cssText = "position:fixed;inset:0;z-index:90;pointer-events:none;overflow:hidden";
  const disc = document.createElement("div");
  disc.style.cssText =
    "position:absolute;left:50%;top:50%;width:104px;height:104px;margin:-52px 0 0 -52px;" +
    `background:var(--color-surface);border:${loud ? "3px" : "1px"} solid var(--edge);` +
    `border-radius:${loud ? "0" : "50%"};box-shadow:${loud ? "6px 6px 0 0 var(--edge)" : "0 6px 24px rgba(0,0,0,.2)"}`;
  layer.append(disc, tick(reduced));
  document.body.append(layer);

  const done = () => layer.remove();
  const total = reduced ? 1300 : 1700;
  const fade = [{ opacity: 0 }, { opacity: 1, offset: reduced ? 0.25 : 0.12 }, { opacity: 1, offset: reduced ? 0.7 : 0.8 }, { opacity: 0 }];
  const anim = layer.animate(fade, { duration: total });
  anim.finished.then(done, done);

  if (reduced) return; // a calm tick only: no sparks
  for (let i = 0; i < 12; i++) {
    const angle = i * 30;
    const spark = document.createElement("div");
    spark.style.cssText =
      `position:absolute;left:50%;top:50%;width:5px;height:14px;margin:-7px 0 0 -2px;background:${SPARK_COLOURS[i % 4]};` +
      `border:${loud ? "2px solid var(--edge)" : "0"};border-radius:${loud ? "0" : "3px"}`;
    layer.append(spark);
    spark.animate(
      [
        { transform: `rotate(${angle}deg) translateY(-52px) scaleY(.4)`, opacity: 0 },
        { transform: `rotate(${angle}deg) translateY(-84px)`, opacity: 1, offset: 0.35 },
        { transform: `rotate(${angle}deg) translateY(-112px) scaleY(.6)`, opacity: 0 },
      ],
      { duration: 900, delay: 380, easing: "ease-out", fill: "backwards" },
    );
  }
}

/** Runs whichever halves are switched on. Call only from the person's own click or submit. */
export function celebrate(options: { sound: boolean; animation: boolean }): void {
  if (options.sound) playBell();
  if (options.animation) playTickBurst();
}
