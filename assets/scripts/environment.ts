// World-anchored paving, grass and stone geometry shared by both renderers.
// Generated once per run for the whole map (plus the margin outside the map that
// tall screens can see) and baked into static chunks by the renderer.
import { RULES } from "./config.ts";
export type GroundShape = {
  points: number[][];
  fill: string;
  stroke?: string;
  /** Drawn above all paving (grass, stones, map edge): bake into a second chunk layer. */
  detail?: boolean;
};
export type Stone = { x: number; y: number; radius: number; decor?: boolean };
export interface Area {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
/** Map area plus the margin a very tall screen can show above / below the map. */
export const GROUND_AREA: Area = { left: 0, top: -320, right: RULES.width, bottom: RULES.height + 320 };

const hash = (x: number, y: number) =>
  ((Math.imul(x + 137, 374761393) ^ Math.imul(y + 211, 668265263)) >>> 0) / 4294967296;

/** Every ground polygon inside `area` (default: the whole map and its margin). */
export function groundShapes(stones: Stone[], area: Area = GROUND_AREA): GroundShape[] {
  const shapes: GroundShape[] = [];
  for (let row = Math.floor(area.top / 68) - 1; row < area.bottom / 68 + 1; row++) {
    const offset = (((row % 2) + 2) % 2) * 62;
    for (let col = Math.floor((area.left - offset) / 124) - 1; col < (area.right - offset) / 124 + 1; col++) {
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
  // Outside the map (only visible on tall screens): dark forest floor with a hedge line.
  for (const [top, bottom] of [
    [area.top, 0],
    [RULES.height, area.bottom],
  ])
    if (bottom > top) {
      shapes.push({
        points: [
          [area.left - 70, top - 70],
          [area.right + 70, top - 70],
          [area.right + 70, bottom + 70],
          [area.left - 70, bottom + 70],
        ],
        fill: "#3c4a37",
        detail: true,
      });
      const edge = top === area.top ? bottom : top;
      for (let x = area.left - 20; x < area.right + 20; x += 26) {
        const n = hash(x, edge);
        const h = 18 + n * 22,
          dir = top === area.top ? -1 : 1;
        shapes.push({
          points: [
            [x - 12, edge],
            [x - 4 + n * 8, edge + dir * h],
            [x + 12, edge],
          ],
          fill: ["#4e6a3a", "#5f7d42", "#45603a"][Math.floor(n * 3)],
          detail: true,
        });
      }
    }
  shapes.push(
    { points: [[0, -2], [RULES.width, -2], [RULES.width, 2], [0, 2]], fill: "#89af8a", detail: true },
    {
      points: [
        [0, RULES.height - 2],
        [RULES.width, RULES.height - 2],
        [RULES.width, RULES.height + 2],
        [0, RULES.height + 2],
      ],
      fill: "#89af8a",
      detail: true,
    },
  );
  // Sparse grass clumps keep greenery without covering the stone courtyard.
  for (let i = 0; i < 110; i++) {
    const x = 55 + hash(i, 29) * 1150,
      y = 70 + hash(i, 71) * 1650;
    if (x < area.left - 40 || x > area.right + 40 || y < area.top - 40 || y > area.bottom + 40) continue;
    if (stones.some((r) => Math.hypot(x - r.x, y - r.y) < r.radius + 35)) continue;
    shapes.push({
      points: [
        [x - 24, y + 9],
        [x + 22, y + 9],
        [x + 30, y],
        [x, y - 9],
        [x - 30, y],
      ],
      fill: "#656f48",
      detail: true,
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
        detail: true,
      });
    }
  }
  for (const r of stones) if (!r.decor) shapes.push(...stoneShapes(r));
  return shapes;
}

/** A solid stone: drop shadow, body, lit top and a crack. */
export function stoneShapes(r: Stone): GroundShape[] {
  const poly = (scale: number, dy: number) =>
    Array.from({ length: 7 }, (_, i) => {
      const a = (i * Math.PI * 2) / 7;
      return [r.x + Math.cos(a) * r.radius * scale, r.y + Math.sin(a) * r.radius * scale + dy];
    });
  return [
    { points: poly(1.15, 8), fill: "#55534e", detail: true },
    { points: poly(1, 0), fill: "#777b7a", stroke: "#4f5555", detail: true },
    { points: poly(0.86, -7), fill: "#b0b1aa", stroke: "#d0cdc1", detail: true },
    {
      points: [
        [r.x - r.radius * 0.5, r.y - 12],
        [r.x + 5, r.y - 5],
        [r.x - 2, r.y + 6],
        [r.x + 15, r.y + 12],
        [r.x + 2, r.y + 3],
        [r.x + 8, r.y - 7],
      ],
      fill: "#777d79",
      detail: true,
    },
  ];
}

/**
 * Chunk sizes. Every Cocos Graphics component reserves a fixed 65535-vertex GPU buffer
 * (≈2.3 MB) whatever it draws, so the ground uses few, large chunks: paving in two
 * horizontal bands, grass / stones / map edge in one. ~25k vertices in total.
 */
export const BASE_CHUNK = { w: 1260, h: 1220 };
export const DETAIL_CHUNK = { w: 1260, h: 2440 };
/** Rough vertex count of a shape list once tessellated (fill + stroked outline). */
export function vertexEstimate(shapes: GroundShape[]) {
  return shapes.reduce((n, s) => n + s.points.length * (s.stroke ? 6 : 1) + 2, 0);
}
export interface GroundChunk {
  /** Culling bounds (world units, already padded for shapes that stick out). */
  bounds: Area;
  shapes: GroundShape[];
}
/**
 * Split the shapes into a grid of chunks (by each shape's centre) so the
 * renderer can bake each chunk once and toggle chunks by visibility.
 * Painter's order is kept inside a chunk; layers that must stay on top
 * (grass, stones) come later in the list and so later inside every chunk.
 */
export function groundChunks(shapes: GroundShape[], size = BASE_CHUNK, area: Area = GROUND_AREA): GroundChunk[] {
  const cols = Math.ceil((area.right - area.left) / size.w),
    rows = Math.ceil((area.bottom - area.top) / size.h);
  const chunks: GroundChunk[] = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      chunks.push({
        bounds: { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity },
        shapes: [],
      });
  for (const s of shapes) {
    let cx = 0,
      cy = 0;
    for (const [x, y] of s.points) {
      cx += x;
      cy += y;
    }
    cx /= s.points.length;
    cy /= s.points.length;
    const c = Math.max(0, Math.min(cols - 1, Math.floor((cx - area.left) / size.w))),
      r = Math.max(0, Math.min(rows - 1, Math.floor((cy - area.top) / size.h)));
    const chunk = chunks[r * cols + c];
    chunk.shapes.push(s);
    const b = chunk.bounds;
    for (const [x, y] of s.points) {
      b.left = Math.min(b.left, x);
      b.right = Math.max(b.right, x);
      b.top = Math.min(b.top, y);
      b.bottom = Math.max(b.bottom, y);
    }
  }
  return chunks.filter((c) => c.shapes.length);
}
