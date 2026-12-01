// Render at orbit angle + PI/2: one pointed end faces the owner, the other outward.
// Both renderers share the same pointed, broad crescent silhouette.
export const CRESCENT = {
  tip: [-9, -21],
  outer: [27, -22, 27, 22, -9, 21],
  inner: [14, 14, 14, -14, -9, -21],
  gleamStart: [-5, -18],
  gleam: [22, -16, 22, 16, -5, 18],
} as const;
