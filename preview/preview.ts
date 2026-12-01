import { Game } from "../assets/scripts/core.js";
import { paint } from "./paint.js";
const canvas = document.querySelector<HTMLCanvasElement>("#game")!,
  ctx = canvas.getContext("2d")!;
export let game = new Game();
let last = performance.now(),
  shown = "",
  pointer: number | null = null,
  start = { x: 0, y: 0 },
  releaseAt = 0;
const keys = new Set<string>();
const el = (id: string) => document.getElementById(id)!;
const joy = el("joy"),
  stick = el("stick");
function stop() {
  pointer = null;
  game.input = { x: 0, y: 0 };
  keys.clear();
  joy.classList.add("hidden");
}
canvas.addEventListener("pointerdown", (e) => {
  if (game.phase !== "playing" || pointer !== null) return;
  pointer = e.pointerId;
  canvas.setPointerCapture(e.pointerId);
  const rect = canvas.getBoundingClientRect();
  start = { x: e.clientX - rect.left, y: e.clientY - rect.top };
  joy.style.left = start.x + "px";
  joy.style.top = start.y + "px";
  stick.style.transform = "";
  joy.classList.remove("hidden");
});
canvas.addEventListener("pointermove", (e) => {
  if (pointer !== e.pointerId) return;
  const rect = canvas.getBoundingClientRect();
  const next = { x: e.clientX - rect.left, y: e.clientY - rect.top };
  game.drag(
    ((next.x - start.x) * 420) / rect.width,
    ((next.y - start.y) * 760) / rect.height,
  );
  start = next;
  joy.style.left = next.x + "px";
  joy.style.top = next.y + "px";
  stick.style.transform = "";
});
canvas.addEventListener("pointerup", stop);
canvas.addEventListener("pointercancel", stop);
canvas.addEventListener("lostpointercapture", stop);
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
  el("action").classList.toggle(
    "hidden",
    phase === "upgrade" || phase === "playing",
  );
  el("stats").classList.add("hidden");
  if (phase === "playing") return;
  if (phase === "upgrade") {
    releaseAt = performance.now() + 280;
    el("eyebrow").textContent = "修习 · 悟道";
    el("title").textContent = "境界提升";
    el("subtitle").textContent = `第 ${game.level} 境 · 择一修习，即刻再战`;
    for (const c of game.choices) {
      const b = document.createElement("button");
      b.className = "card";
      b.innerHTML = `<span class="sigil">${c.icon}</span><span><b>${c.name}</b><small>${c.desc}</small></span>`;
      b.onclick = () => {
        if (performance.now() < releaseAt) return;
        game.choose(c.id);
      };
      cards.append(b);
    }
  } else if (phase === "paused") {
    el("eyebrow").textContent = "歇息 · 调息";
    el("title").textContent = "稍作休整";
    el("subtitle").textContent = "刀阵已暂停，准备好后继续";
    el("action").textContent = "继续闯关";
  } else {
    const won = phase === "won";
    el("eyebrow").textContent = won ? "试炼 · 告捷" : "江湖 · 再起";
    el("title").textContent = won ? "一关告捷" : "胜败乃常事";
    el("subtitle").textContent = won
      ? "千刃归鞘，小侠初成。"
      : "留得一刃在，再战亦有时。";
    el("action").textContent = "再闯一次";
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
  if (keys.size && pointer === null)
    game.input = {
      x:
        Number(keys.has("d") || keys.has("arrowright")) -
        Number(keys.has("a") || keys.has("arrowleft")),
      y:
        Number(keys.has("s") || keys.has("arrowdown")) -
        Number(keys.has("w") || keys.has("arrowup")),
    };
  else if (pointer === null) game.input = { x: 0, y: 0 };
  game.tick((now - last) / 1000);
  last = now;
  paint(ctx, game);
  overlay();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
