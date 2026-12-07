export const LANDMARKS = [
  { x: 220, y: 280, name: "青竹林" },
  { x: 1030, y: 300, name: "听风台" },
  { x: 300, y: 850, name: "碎石径" },
  { x: 780, y: 880, name: "竹影谷" },
  { x: 240, y: 1460, name: "落叶庭" },
  { x: 1000, y: 1510, name: "古剑坪" },
];
export const MINIMAP = { x: 326, y: 96, width: 78, height: 112 };

/** Bamboo clumps around the landmarks, inside the playfield. */
const LANDMARK_DECOR = LANDMARKS.flatMap((m) => [
  { x: m.x - 55, y: m.y - 28, cell: 28, height: 150 },
  { x: m.x + 82, y: m.y + 110, cell: 28, height: 125 },
  { x: m.x - 125, y: m.y + 180, cell: 28, height: 135 },
]);
export const DECOR = [...LANDMARK_DECOR];
// Perimeter vegetation gives the map a boundary. It sits far enough out that the rock in its
// artwork lies beyond the walkable edge (x 23..1237), so it never forms dead-end pockets.
for (let y = 110; y < 1800; y += 180) {
  DECOR.push(
    { x: 0, y, cell: 28, height: 185 },
    { x: 1250, y: y + 80, cell: 28, height: 185 },
  );
}
// Bamboo beyond the top and bottom edges: only tall screens see past the map.
for (let x = 60; x < 1260; x += 165) {
  DECOR.push(
    { x, y: -70 - (x % 3) * 18, cell: 28, height: 170 },
    { x: x + 70, y: 1880 + (x % 2) * 22, cell: 28, height: 170 },
  );
}

/**
 * The bamboo artwork has a mossy rock at its foot. Inside the map that rock is solid, so what
 * looks like an obstacle is one. Offsets are fractions of the drawn height (sprite centred on x, y).
 */
export const DECOR_ROCKS = LANDMARK_DECOR.map((d) => ({
  x: Math.round(d.x + d.height * 0.09),
  y: Math.round(d.y + d.height * 0.34),
  radius: Math.round(d.height * 0.1),
  decor: true as const,
}));
