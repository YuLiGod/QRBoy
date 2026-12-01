import { Fighter, Game } from "./core";
export const TILE = 384;
export function actorArt(f: Fighter) {
  return {
    cell:
      f.kind === "player"
        ? 0
        : f.kind === "runner"
          ? 2
          : f.kind === "boss" || f.kind === "elite"
            ? 3
            : 1,
    height:
      f.kind === "boss"
        ? 116
        : f.kind === "elite"
          ? 92
          : f.kind === "player"
            ? 83
            : 75,
  };
}
export class ArtMotion {
  private model?: Game;
  private poses = new Map<
    number,
    { x: number; y: number; face: number; bob: number }
  >();
  update(g: Game) {
    if (this.model !== g) {
      this.model = g;
      this.poses.clear();
    }
    const alive = new Set<number>();
    for (const f of [g.player, ...g.enemies]) {
      alive.add(f.id);
      const prev = this.poses.get(f.id);
      const dx = prev ? f.x - prev.x : 0,
        dy = prev ? f.y - prev.y : 0;
      this.poses.set(f.id, {
        x: f.x,
        y: f.y,
        face: Math.abs(dx) > 0.02 ? (dx < 0 ? -1 : 1) : (prev?.face ?? 1),
        bob:
          g.phase !== "playing"
            ? (prev?.bob ?? 0)
            : Math.hypot(dx, dy) > 0.01
              ? Math.sin(g.time * 17 + f.id) * 1.8
              : Math.sin(g.time * 3 + f.id) * 0.45,
      });
    }
    for (const id of this.poses.keys())
      if (!alive.has(id)) this.poses.delete(id);
  }
  get(f: Fighter) {
    return this.poses.get(f.id) ?? { face: 1, bob: 0 };
  }
}
