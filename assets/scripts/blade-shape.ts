// Local +X points away from the owner: the hollow edge faces inward.
// Both renderers share the same pointed, broad crescent silhouette.
export const CRESCENT = {
  tip: [-9, -21],
  outer: [27, -22, 27, 22, -9, 21],
  inner: [14, 14, 14, -14, -9, -21],
  gleamStart: [-5, -18],
  gleam: [22, -16, 22, 16, -5, 18],
} as const;
