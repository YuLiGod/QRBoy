export const LANDMARKS = [
  { x: 220, y: 280, name: "青竹林" },
  { x: 1030, y: 300, name: "听风台" },
  { x: 300, y: 850, name: "碎石径" },
  { x: 780, y: 880, name: "竹影谷" },
  { x: 240, y: 1460, name: "落叶庭" },
  { x: 1000, y: 1510, name: "古剑坪" },
];
export const MINIMAP = { x: 326, y: 96, width: 78, height: 112 };

export const DECOR = LANDMARKS.flatMap((m, i) => [
  { x: m.x - 55, y: m.y - 28, cell: 28, height: 150 },
  { x: m.x + 82, y: m.y + 110, cell: 28, height: 125 },
  { x: m.x - 125, y: m.y + 180, cell: 28, height: 135 },
]);
// Perimeter vegetation leaves the playfield clear and gives the map a boundary.
for (let y = 110; y < 1800; y += 180) {
  DECOR.push(
    { x: 40, y, cell: 28, height: 185 },
    { x: 1220, y: y + 80, cell: 28, height: 185 },
  );
}
