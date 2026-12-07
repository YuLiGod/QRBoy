// Screen layout and touch buttons for the Cocos UI. Pure logic (no "cc"), unit-tested in Node.
// Design units: width 420, y grows downward from the top of the visible area.

/** Visible area handed to GameUI.layout(): height ≥ 760, safe paddings at top / bottom. */
export interface Layout {
  width: 420;
  height: number;
  top: number;
  bottom: number;
}
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** WeChat capsule (menu button) rect, y down from the top (Platform.menuButton()). */
export interface Capsule {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export const DESIGN_WIDTH = 420;
/** Height the combat simulation is framed for (core camera / visible()). */
export const DESIGN_HEIGHT = 760;
/** Bottom battle HUD band, measured up from the bottom safe inset. */
export const BOTTOM_HUD = 80;
/** Top battle plaque height, measured down from the top safe inset. */
export const TOP_HUD = 83;

export function normalizeLayout(l: Partial<Layout> | undefined): Layout {
  const num = (v: unknown, min: number, max: number, fallback: number) =>
    typeof v === "number" && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback;
  return {
    width: DESIGN_WIDTH,
    height: num(l?.height, DESIGN_HEIGHT, 2000, DESIGN_HEIGHT),
    top: num(l?.top, 0, 160, 0),
    bottom: num(l?.bottom, 0, 160, 0),
  };
}

/** The 760-high world frame is centred vertically; add this to world-screen y. */
export function worldOffsetY(l: Layout) {
  return Math.max(0, (l.height - DESIGN_HEIGHT) / 2);
}

/** Mini-map drawn by the world layer (kept free of HUD elements). */
export function minimapRect(l: Layout): Rect {
  return { x: 326, y: 96 + l.top, w: 78, h: 112 };
}

/** Where a joystick touch may start: lower half, above the bottom HUD band. */
export function joystickArea(l: Layout) {
  const bottom = l.height - l.bottom - BOTTOM_HUD;
  return { left: 16, right: 404, top: Math.min(bottom - 120, 400 + worldOffsetY(l)), bottom };
}

/** Vertical centre of the safe area. */
export function centerY(l: Layout) {
  return (l.top + l.height - l.bottom) / 2;
}

export function inRect(r: Rect, x: number, y: number, pad = 0) {
  return x >= r.x - pad && x <= r.x + r.w + pad && y >= r.y - pad && y <= r.y + r.h + pad;
}

export interface HudLayout {
  height: number;
  /** Top edge of the top plaque (= safe top). */
  top: number;
  /** Right edge of the top plaque (shrinks left of the WeChat capsule). */
  plaqueRight: number;
  /** True when the capsule overlaps the plaque: timer and pause move below the capsule. */
  narrow: boolean;
  /** Right end of the life / cultivation bars. */
  barRight: number;
  /** Centre of the "第 N 境" text. */
  levelX: number;
  /** Timer centre. */
  clock: { x: number; y: number };
  /** Small panel holding timer + pause when narrow. */
  side: Rect | null;
  /** Drawn pause plaque. */
  pause: Rect;
  /** Pause touch target (larger than the drawing). */
  pauseHit: Rect;
  /** Top of the bottom HUD band. */
  bottomY: number;
  /** World frame offset (see worldOffsetY). */
  worldY: number;
  minimap: Rect;
  /** Wave banner centre y. */
  bannerY: number;
}

export function hudLayout(l: Layout, capsule?: Capsule | null): HudLayout {
  const T = l.top,
    minimap = minimapRect(l);
  const overlaps = !!capsule && capsule.bottom > T + 2 && capsule.top < T + TOP_HUD && capsule.left < 415;
  let plaqueRight = 415,
    side: Rect | null = null,
    pause: Rect = { x: 378, y: T + 20, w: 28, h: 31 },
    clock = { x: 354, y: T + 55 };
  if (overlaps && capsule) {
    plaqueRight = Math.max(300, Math.floor(capsule.left - 6));
    const sx = Math.min(plaqueRight + 4, 334),
      sy = Math.min(Math.ceil(capsule.bottom + 5), minimap.y - 40);
    side = { x: sx, y: sy, w: 415 - sx, h: 36 };
    pause = { x: 415 - 33, y: sy + 3, w: 28, h: 30 };
    clock = { x: (sx + pause.x) / 2, y: sy + 18 };
  }
  const narrow = !!side;
  const pauseHit = narrow
    ? { x: pause.x - 12, y: pause.y - 6, w: 420 - pause.x + 12, h: pause.h + 12 }
    : { x: 362, y: T, w: 58, h: 64 };
  return {
    height: l.height,
    top: T,
    plaqueRight,
    narrow,
    barRight: narrow ? plaqueRight - 12 : 325,
    levelX: narrow ? plaqueRight - 40 : 291,
    clock,
    side,
    pause,
    pauseHit,
    bottomY: l.height - l.bottom - BOTTOM_HUD,
    worldY: worldOffsetY(l),
    minimap,
    bannerY: T + 160,
  };
}

/** Three upgrade cards and the reroll button, centred like the original 760 layout. */
export function cardLayout(l: Layout) {
  const off = Math.round(centerY(l) - DESIGN_HEIGHT / 2);
  const cards: Rect[] = [0, 1, 2].map((i) => ({ x: 18 + i * 130, y: 270 + off, w: 124, h: 296 }));
  return {
    title: 190 + off,
    help: 232 + off,
    cards,
    reroll: { x: 130, y: 589 + off, w: 160, h: 38 } as Rect,
  };
}

/** Vertical stack of centred buttons. */
export function stack(count: number, top: number, w: number, h: number, gap: number): Rect[] {
  return Array.from({ length: count }, (_, i) => ({ x: (DESIGN_WIDTH - w) / 2, y: top + i * (h + gap), w, h }));
}

export function homeLayout(l: Layout) {
  const cy = centerY(l),
    spare = Math.max(0, Math.min(80, l.height - l.top - l.bottom - DESIGN_HEIGHT));
  const c = cy - spare * 0.15;
  return {
    age: { x: 14, y: l.top + 12, w: 44, h: 26 } as Rect,
    title: c - 236,
    subtitle: c - 194,
    emblem: { x: 210, y: c - 122, r: 46 },
    record: { x: 50, y: c - 56, w: 320, h: 92 } as Rect,
    start: { x: 95, y: c + 54, w: 230, h: 56 } as Rect,
    talents: { x: 95, y: c + 124, w: 110, h: 46 } as Rect,
    settings: { x: 215, y: c + 124, w: 110, h: 46 } as Rect,
    help: c + 196,
    notice: l.height - l.bottom - 58,
  };
}

export function talentLayout(l: Layout, count: number) {
  const rowH = 70,
    gap = 8,
    block = count * rowH + (count - 1) * gap;
  const top = Math.max(l.top + 108, Math.round(centerY(l) - block / 2 + 30));
  return {
    back: { x: 14, y: l.top + 14, w: 74, h: 38 } as Rect,
    title: Math.max(l.top + 34, top - 70),
    coins: Math.max(l.top + 64, top - 38),
    rows: Array.from({ length: count }, (_, i) => ({ x: 14, y: top + i * (rowH + gap), w: 392, h: rowH }) as Rect),
    buy: (row: Rect): Rect => ({ x: row.x + row.w - 104, y: row.y + 13, w: 94, h: row.h - 26 }),
  };
}

export function settingsLayout(l: Layout) {
  const cy = centerY(l);
  const rows = stack(3, cy - 120, 300, 58, 14);
  return {
    title: cy - 170,
    rows,
    back: { x: 110, y: cy + 112, w: 200, h: 50 } as Rect,
  };
}

export function pauseLayout(l: Layout) {
  const cy = centerY(l);
  return {
    panel: { x: 55, y: cy - 190, w: 310, h: 380 } as Rect,
    title: cy - 150,
    stats: cy - 112,
    buttons: stack(4, cy - 80, 220, 50, 14),
  };
}

export function resultLayout(l: Layout) {
  const cy = centerY(l);
  return {
    panel: { x: 35, y: cy - 240, w: 350, h: 460 } as Rect,
    title: cy - 200,
    stamp: { x: 336, y: cy - 204 },
    rows: Array.from({ length: 6 }, (_, i) => cy - 140 + i * 33),
    again: { x: 85, y: cy + 74, w: 250, h: 54 } as Rect,
    home: { x: 85, y: cy + 140, w: 120, h: 46 } as Rect,
    share: { x: 215, y: cy + 140, w: 120, h: 46 } as Rect,
  };
}

export interface Hit {
  id: string;
  rect: Rect;
  enabled?: boolean;
}

/**
 * Press / release buttons: a press highlights, sliding off cancels, release on the same
 * button confirms. During `guardUntil` new presses are swallowed (no accidental taps on
 * freshly opened screens). Tracks every touch id it consumed so the matching move / end
 * events are consumed too.
 */
export class Buttons {
  list: Hit[] = [];
  /** Button under the active press (null when none). */
  pressed: string | null = null;
  /** Whether the active press is still over its button. */
  inside = false;
  guardUntil = 0;
  private pointer: number | null = null;
  private touches = new Set<number>();

  set(list: Hit[]) {
    this.list = list;
    this.pressed = null;
    this.inside = false;
    this.pointer = null;
  }
  hit(x: number, y: number) {
    for (let i = this.list.length - 1; i >= 0; i--) if (inRect(this.list[i].rect, x, y)) return this.list[i];
    return undefined;
  }
  /** Highlighted button id (pressed and still inside). */
  get active() {
    return this.inside ? this.pressed : null;
  }
  get busy() {
    return this.pointer !== null;
  }
  owns(id: number) {
    return this.touches.has(id);
  }
  /** `capture`: consume the touch even when it misses every button (modal screens). */
  start(x: number, y: number, id: number, now: number, capture: boolean) {
    const b = this.hit(x, y);
    if (!capture && !b) return false;
    this.touches.add(id);
    if (this.touches.size > 16) this.touches = new Set([id]);
    if (now < this.guardUntil || this.pointer !== null || !b || b.enabled === false) return true;
    this.pointer = id;
    this.pressed = b.id;
    this.inside = true;
    return true;
  }
  move(x: number, y: number, id: number) {
    if (!this.touches.has(id)) return false;
    if (id === this.pointer) this.inside = this.hit(x, y)?.id === this.pressed;
    return true;
  }
  /** Returns whether the touch was ours and which button (if any) fired. */
  end(x: number, y: number, id: number, now: number): { owned: boolean; fired: string | null } {
    if (!this.touches.delete(id)) return { owned: false, fired: null };
    if (id !== this.pointer) return { owned: true, fired: null };
    const target = this.hit(x, y);
    const fired =
      target && target.id === this.pressed && target.enabled !== false && now >= this.guardUntil ? this.pressed : null;
    this.pointer = null;
    this.pressed = null;
    this.inside = false;
    return { owned: true, fired };
  }
  /** Drop the active press and swallow new presses for `ms` (touches stay owned). */
  guard(now: number, ms: number) {
    this.pointer = null;
    this.pressed = null;
    this.inside = false;
    this.guardUntil = now + ms;
  }
  /** Forget everything (e.g. app hidden: pending touch ends may never arrive). */
  clear() {
    this.touches.clear();
    this.pointer = null;
    this.pressed = null;
    this.inside = false;
  }
}

/** m:ss */
export function clock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Split the health notice into two balanced lines at a full stop. */
export function splitNotice(text: string) {
  const parts = text.split("。").filter(Boolean).map((s) => s + "。");
  const half = Math.ceil(parts.length / 2);
  return [parts.slice(0, half).join(""), parts.slice(half).join("")].filter(Boolean);
}
