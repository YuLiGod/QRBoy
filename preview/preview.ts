// Browser preview: a debug harness for the shared core (Cocos is the shipped renderer).
import { Game, MAX_RANK } from "../assets/scripts/core.js";
import { BoundedJoystick, InputSmoother } from "../assets/scripts/joystick.js";
import { paint, fx } from "./paint.js";
const sounds = Object.fromEntries(
  ["clash", "break"].map((name) => [
    name,
    Array.from(
      { length: 3 },
      () => new Audio(`/assets/resources/audio/${name}.wav`),
    ),
  ]),
) as Record<string, HTMLAudioElement[]>;
let soundReadyAt = 0,
  soundIndex = 0;
const canvas = document.querySelector<HTMLCanvasElement>("#game")!,
  ctx = canvas.getContext("2d")!;
const resolution = Math.min(2, window.devicePixelRatio || 1);
canvas.width = 420 * resolution;
canvas.height = 760 * resolution;
ctx.setTransform(resolution, 0, 0, resolution, 0, 0);
ctx.imageSmoothingEnabled = true;
ctx.imageSmoothingQuality = "high";
export let game = new Game();
let last = performance.now(),
  shown = "",
  pointer: number | null = null,
  releaseAt = 0;
const joystick = new BoundedJoystick();
const smoother = new InputSmoother();
const keys = new Set<string>();
const el = (id: string) => document.getElementById(id)!;
const joy = el("joy"),
  stick = el("stick");
function stop() {
  pointer = null;
  joystick.end();
  smoother.reset();
  game.input = { x: 0, y: 0 };
  keys.clear();
  drawJoystick();
}
function drawJoystick() {
  joy.classList.toggle("hidden", game.phase !== "playing");
  const rect = canvas.getBoundingClientRect();
  const scale = rect.width / 420;
  joy.style.width = joy.style.height = joystick.radius * 2 * scale + "px";
  joy.style.left = joystick.x * scale + "px";
  joy.style.top = (joystick.y * rect.height) / 760 + "px";
  stick.style.width = stick.style.height =
    joystick.knobRadius * 2 * scale + "px";
  stick.style.left = stick.style.top =
    (joystick.radius - joystick.knobRadius) * scale + "px";
  stick.style.transform = `translate(${joystick.offsetX * scale}px,${joystick.offsetY * scale}px)`;
}
canvas.addEventListener("pointerdown", (e) => {
  if (game.phase !== "playing" || pointer !== null) return;
  const rect = canvas.getBoundingClientRect();
  const x = ((e.clientX - rect.left) * 420) / rect.width;
  const y = ((e.clientY - rect.top) * 760) / rect.height;
  if (!joystick.begin(x, y)) return;
  pointer = e.pointerId;
  canvas.setPointerCapture(e.pointerId);
  joystick.move(x, y);
  drawJoystick();
  joy.classList.remove("hidden");
});
canvas.addEventListener("pointermove", (e) => {
  if (pointer !== e.pointerId) return;
  const rect = canvas.getBoundingClientRect();
  joystick.move(
    ((e.clientX - rect.left) * 420) / rect.width,
    ((e.clientY - rect.top) * 760) / rect.height,
  );
  drawJoystick();
});
for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
  canvas.addEventListener(type, (e) => {
    if ((e as PointerEvent).pointerId === pointer) stop();
  });
}
window.addEventListener("keydown", (e) => {
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(e.key))
    e.preventDefault();
  keys.add(e.key.toLowerCase());
  if (e.key === "Escape") {
    game.pause();
    stop();
  }
});
window.addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
window.addEventListener("blur", () => {
  stop();
  if (game.phase === "playing") game.pause();
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    stop();
    if (game.phase === "playing") game.pause();
  }
});
el("pause").onclick = () => {
  game.pause();
  stop();
};
el("action").onclick = () => {
  if (game.phase === "paused") game.pause();
  else {
    game = new Game();
    fx.clear();
    shown = "";
  }
  stop();
};
function overlay() {
  const phase = game.phase;
  if (phase === shown) return;
  shown = phase;
  stop();
  const panel = el("overlay");
  panel.classList.toggle("hidden", phase === "playing");
  const cards = el("cards");
  cards.replaceChildren();
  document.getElementById("reroll")?.remove();
  el("action").classList.toggle(
    "hidden",
    phase === "upgrade" || phase === "playing",
  );
  el("stats").classList.add("hidden");
  if (phase === "playing") return;
  if (phase === "upgrade") {
    releaseAt = performance.now() + 280;
    el("eyebrow").textContent = "修习 · 悟道";
    el("title").textContent = game.cardTitle;
    el("subtitle").textContent = game.showUpgradeHelp
      ? "战斗已暂停，点选一张立即变强。平时银卡，每五级紫卡，每十级金卡。"
      : `第 ${game.level} 境 · 择一修习，即刻再战`;
    for (const c of game.choices) {
      const b = document.createElement("button");
      b.className = `card ${game.cardTier}`;
      b.style.setProperty("--rarity", game.cardColor);
      b.innerHTML = `<span class="sigil">${c.icon}</span><span><b>${c.name}</b><small>${c.desc}</small><small>${c.rankText ?? (game.rank(c.id) ? `已修 ${game.rank(c.id)} / ${MAX_RANK}` : "")}</small></span>`;
      b.onclick = () => {
        if (performance.now() < releaseAt) return;
        game.choose(c.id);
      };
      cards.append(b);
    }
    const reroll = document.createElement("button");
    reroll.id = "reroll";
    reroll.className = "primary";
    reroll.textContent =
      game.cardTier === "silver"
        ? `重择机缘 · 余 ${game.rerolls} 次`
        : "突破机缘 · 三选其一";
    reroll.disabled = game.rerolls === 0 || game.cardTier !== "silver";
    reroll.onclick = () => {
      if (performance.now() < releaseAt) return;
      if (game.reroll()) {
        shown = "";
        overlay();
      }
    };
    cards.after(reroll);
  } else if (phase === "paused") {
    el("eyebrow").textContent = "歇息 · 调息";
    el("title").textContent = "稍作休整";
    el("subtitle").textContent = "刀阵已暂停，准备好后继续";
    el("action").textContent = "继续战斗";
  } else {
    el("eyebrow").textContent = "江湖 · 再起";
    el("title").textContent = "胜败乃常事";
    el("subtitle").textContent =
      `本次生存 ${game.elapsed} · 击败 ${game.bossesDefeated} 位首领`;
    el("action").textContent = "再战一次";
    el("stats").classList.remove("hidden");
    el("stats").textContent =
      `击败 ${game.kills} 名敌人 · 达到第 ${game.level} 境`;
    try {
      const best = Number(localStorage.getItem("qrboy.best") || 0);
      localStorage.setItem("qrboy.best", String(Math.max(best, game.kills)));
    } catch {}
  }
}
function frame(now: number) {
  const dt = Math.min(0.25, Math.max(0, (now - last) / 1000));
  if (keys.size && pointer === null)
    game.input = {
      x:
        Number(keys.has("d") || keys.has("arrowright")) -
        Number(keys.has("a") || keys.has("arrowleft")),
      y:
        Number(keys.has("s") || keys.has("arrowdown")) -
        Number(keys.has("w") || keys.has("arrowup")),
    };
  else if (game.phase === "playing") game.input = smoother.update(joystick.value, dt);
  else game.input = { x: 0, y: 0 };
  game.tick(dt);
  const cue = fx.handle(game.events.splice(0), game, now / 1000);
  const pending = game.sounds.splice(0);
  const name = pending.includes("break") ? "break" : pending.length ? "clash" : cue.sound;
  if (name && game.phase === "playing" && now >= soundReadyAt) {
    const clip = sounds[name][soundIndex++ % 3];
    clip.currentTime = 0;
    clip.volume = name === "break" ? 0.65 : 0.45;
    void clip.play().catch(() => {});
    soundReadyAt = now + 85;
  }
  if (cue.vibrate && "vibrate" in navigator) navigator.vibrate(cue.vibrate === "heavy" ? 40 : 12);
  last = now;
  paint(ctx, game, dt);
  drawJoystick();
  overlay();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
