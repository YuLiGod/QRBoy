import type { Game } from "./core";
export type GroundShape = { points: number[][]; fill: string; stroke?: string };
// World-anchored paving and obstacle geometry shared by both renderers.
export function groundShapes(g: Game): GroundShape[] {
  const shapes: GroundShape[] = [];
  const camera = g.camera;
  const hash = (x: number, y: number) =>
    ((Math.imul(x + 137, 374761393) ^ Math.imul(y + 211, 668265263)) >>> 0) /
    4294967296;
  for (
    let row = Math.floor(camera.y / 68) - 1;
    row < (camera.y + 760) / 68 + 1;
    row++
  ) {
    const offset = (row % 2) * 62;
    for (
      let col = Math.floor((camera.x - offset) / 124) - 1;
      col < (camera.x + 420 - offset) / 124 + 1;
      col++
    ) {
      const x = col * 124 + offset,
        y = row * 68,
        n = hash(col, row);
      shapes.push({
        points: [
          [x + 2, y + 2],
          [x + 121, y + 2],
          [x + 121, y + 65],
          [x + 2, y + 65],
        ],
        fill: ["#888179", "#918980", "#847e78", "#8c857c"][Math.floor(n * 4)],
        stroke: "#736f69",
      });
      shapes.push({
        points: [
          [x + 5, y + 5],
          [x + 118, y + 5],
          [x + 118, y + 7],
          [x + 5, y + 7],
        ],
        fill: "#a59b8c",
      });
      if (n > 0.64)
        shapes.push({
          points: [
            [x + 75, y + 2],
            [x + 63, y + 15],
            [x + 70, y + 22],
            [x + 58, y + 32],
            [x + 61, y + 23],
            [x + 60, y + 14],
          ],
          fill: "#716e67",
        });
    }
  }
  // Sparse grass clumps keep greenery without covering the stone courtyard.
  for (let i = 0; i < 110; i++) {
    const x = 55 + hash(i, 29) * 1150,
      y = 70 + hash(i, 71) * 1650;
    if (
      !g.visible(x, y, 70) ||
      g.obstacles.some((r) => Math.hypot(x - r.x, y - r.y) < r.radius + 35)
    )
      continue;
    shapes.push({
      points: [
        [x - 24, y + 9],
        [x + 22, y + 9],
        [x + 30, y],
        [x, y - 9],
        [x - 30, y],
      ],
      fill: "#656f48",
    });
    for (let j = 0; j < 14; j++) {
      const bx = x - 23 + j * 3.5,
        by = y + (j % 3) * 3,
        height = 13 + hash(i, j) * 18;
      shapes.push({
        points: [
          [bx - 3, by],
          [bx - 7 + hash(j, i) * 14, by - height],
          [bx + 4, by],
        ],
        fill: ["#668a39", "#91ad4c", "#adc565"][j % 3],
      });
    }
  }
  for (const r of g.obstacles) {
    if (!g.visible(r.x, r.y, 90)) continue;
    const poly = (scale: number, dy: number) =>
      Array.from({ length: 7 }, (_, i) => {
        const a = (i * Math.PI * 2) / 7;
        return [
          r.x + Math.cos(a) * r.radius * scale,
          r.y + Math.sin(a) * r.radius * scale + dy,
        ];
      });
    shapes.push({ points: poly(1.15, 8), fill: "#55534e" });
    shapes.push({ points: poly(1, 0), fill: "#777b7a", stroke: "#4f5555" });
    shapes.push({ points: poly(0.86, -7), fill: "#b0b1aa", stroke: "#d0cdc1" });
    shapes.push({
      points: [
        [r.x - r.radius * 0.5, r.y - 12],
        [r.x + 5, r.y - 5],
        [r.x - 2, r.y + 6],
        [r.x + 15, r.y + 12],
        [r.x + 2, r.y + 3],
        [r.x + 8, r.y - 7],
      ],
      fill: "#777d79",
    });
  }
  return shapes;
}
