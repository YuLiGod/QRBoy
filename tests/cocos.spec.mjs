import { test, expect } from "@playwright/test";
test.use({
  hasTouch: true,
  isMobile: true,
  deviceScaleFactor: 2,
  viewport: { width: 420, height: 760 },
  launchOptions: { args: ["--use-angle=swiftshader"] },
});

const URL = "http://localhost:4173/build/web-mobile/";

/** Read a value from the BladeGame component (`c`) inside the page. */
const read = (page, fn, arg) =>
  page.evaluate(
    ({ src, arg }) => {
      const c = window.cc.director.getScene().getChildByName("Canvas").getComponent("BladeGame");
      return new Function("c", "arg", `return (${src})(c, arg)`)(c, arg);
    },
    { src: fn.toString(), arg },
  );

const center = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
/** Touch target of the current screen (design units = CSS px at 420 width). */
const target = async (page, id) => {
  const hit = await read(page, (c, id) => c.ui.targets.find((t) => t.id === id), id);
  expect(hit, `button ${id}`).toBeTruthy();
  return center(hit.rect);
};
const tapButton = async (page, id) => {
  const p = await target(page, id);
  await page.touchscreen.tap(p.x, p.y);
};
const waitScreen = (page, screen) => expect.poll(() => read(page, (c) => c.ui.screen)).toBe(screen);
const waitReady = (page) =>
  read(page, (c) => Math.max(0, c.ui.inputReadyAt - Date.now())).then((ms) => page.waitForTimeout(ms + 60));

/** Load the build, check the home screen, press 开始游戏 and land in a quiet battle. */
async function startBattle(page) {
  await page.goto(URL);
  await page.waitForFunction(
    () => window.cc?.director?.getScene()?.getChildByName("Canvas")?.getComponent("BladeGame")?.ui,
    undefined,
    { timeout: 60000 },
  );
  await page.waitForFunction(() => {
    const c = window.cc.director.getScene().getChildByName("Canvas").getComponent("BladeGame");
    return c.art.ready && c.art.groundReady;
  });
  await page.evaluate(() => window.cc.profiler?.hideStats?.());
  await waitScreen(page, "home");
  expect(await read(page, (c) => c.model.phase)).not.toBe("playing");
  await waitReady(page);
  await tapButton(page, "start");
  await waitScreen(page, "battle");
  expect(await read(page, (c) => c.model.phase)).toBe("playing");
  await read(page, (c) => {
    const g = c.model;
    g.enemies = [];
    g.obstacles = [];
    g.projectiles = [];
    g.hazards = [];
    g.bladeDrops = [];
    g.spawnClock = g.eliteClock = g.nextBossAt = g.bladeDropClock = 9999;
    g.nextWaveAt = 99999;
    g.xp = 0;
  });
}

const touch = (client, type, x, y) =>
  client.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" || type === "touchCancel" ? [] : [{ x, y }] });

test("home → battle: analog stick dead zone, movement, reversal and release", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await startBattle(page);
  const state = () =>
    read(page, (c) => ({ x: c.model.player.x, phase: c.model.phase, frame: c.art.motion.get(c.model.player).frame }));
  expect(await page.locator("canvas").evaluate((c) => c.getBoundingClientRect().width)).toBeLessThanOrEqual(420);
  expect(await page.locator("canvas").evaluate((c) => c.width)).toBeGreaterThanOrEqual(840);
  const before = await state();
  const client = await page.context().newCDPSession(page);
  await touch(client, "touchStart", 210, 600);
  // Inside the dead zone: no walking.
  await touch(client, "touchMove", 214, 600);
  await page.waitForTimeout(300);
  expect((await state()).x).toBe(before.x);
  await touch(client, "touchMove", 226, 600);
  await expect.poll(async () => (await state()).x).toBeGreaterThan(before.x);
  await expect.poll(async () => (await state()).frame).toBeGreaterThan(0);
  await expect.poll(async () => (await state()).x, { timeout: 10000 }).toBeGreaterThan(before.x + 300);
  const turning = (await state()).x;
  await touch(client, "touchMove", 194, 600);
  await expect.poll(async () => (await state()).x).toBeLessThan(turning);
  await touch(client, "touchEnd");
  await page.waitForFunction(() => {
    const c = window.cc.director.getScene().getChildByName("Canvas").getComponent("BladeGame");
    return c.model.input.x === 0 && !c.joystick.active;
  });
  await page.waitForTimeout(150);
  const stopped = (await state()).x;
  await page.waitForTimeout(200);
  expect((await state()).x).toBe(stopped);
  await expect.poll(async () => (await state()).frame).toBe(0);
  expect(errors).toEqual([]);
});

test("upgrade cards confirm on release, ignore early taps, reroll and cancel by sliding off", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await startBattle(page);
  await read(page, (c) => {
    c.model.nextUpgradeAt = 0;
    c.model.xp = c.model.xpNeed;
  });
  await waitScreen(page, "upgrade");
  expect(await read(page, (c) => c.model.phase)).toBe("upgrade");
  // A tap right after the pop-up (thumb still on the stick) is ignored.
  const card1 = await target(page, "card:1");
  await page.touchscreen.tap(card1.x, card1.y);
  await page.waitForTimeout(100);
  expect(await read(page, (c) => c.model.phase)).toBe("upgrade");
  await waitReady(page);
  await tapButton(page, "reroll");
  await expect.poll(() => read(page, (c) => c.model.rerolls)).toBe(1);
  await waitReady(page);
  // Press one card, slide to another, release: nothing is chosen.
  const client = await page.context().newCDPSession(page);
  const card0 = await target(page, "card:0");
  await touch(client, "touchStart", card0.x, card0.y);
  await touch(client, "touchMove", card0.x, card0.y + 200);
  await touch(client, "touchEnd");
  await page.waitForTimeout(150);
  expect(await read(page, (c) => c.model.phase)).toBe("upgrade");
  // Press and release on the same card: chosen.
  const picked = await read(page, (c) => c.model.choices[1].id);
  await touch(client, "touchStart", card1.x, card1.y);
  await page.waitForTimeout(80);
  expect(await read(page, (c) => c.model.phase)).toBe("upgrade");
  await touch(client, "touchEnd");
  await expect.poll(() => read(page, (c) => c.model.phase)).toBe("playing");
  await waitScreen(page, "battle");
  if (!picked.startsWith("supply")) expect(await read(page, (c, id) => c.model.rank(id), picked)).toBe(1);
  expect(errors).toEqual([]);
});

test("silver, purple and gold cards render and apply at milestone levels", async ({ page }) => {
  await startBattle(page);
  for (const [level, tier] of [
    [2, "silver"],
    [5, "purple"],
    [10, "gold"],
  ]) {
    await read(
      page,
      (c, level) => {
        c.model.level = level;
        c.model.enemies = [];
        c.model.offer();
      },
      level,
    );
    await waitScreen(page, "upgrade");
    expect(await read(page, (c) => c.model.cardTier)).toBe(tier);
    await waitReady(page);
    await page.waitForTimeout(200);
    await page.screenshot({ path: `docs/screenshots/cards-${tier}-v19.png` });
    const p = await target(page, "card:1");
    expect(Math.abs(p.x - 210)).toBeLessThan(2);
    await page.touchscreen.tap(p.x, p.y);
    await expect.poll(() => read(page, (c) => c.model.phase)).toBe("playing");
    await waitScreen(page, "battle");
  }
});

test("pause menu: resume, background pause, settings and back home", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await startBattle(page);
  await tapButton(page, "pause");
  await waitScreen(page, "pause");
  expect(await read(page, (c) => c.model.phase)).toBe("paused");
  const time = await read(page, (c) => c.model.time);
  await page.waitForTimeout(300);
  expect(await read(page, (c) => c.model.time)).toBe(time);
  await waitReady(page);
  await tapButton(page, "resume");
  await waitScreen(page, "battle");
  expect(await read(page, (c) => c.model.phase)).toBe("playing");
  // Going to the background pauses with the menu open.
  await read(page, (c) => c.ui.onHide());
  await waitScreen(page, "pause");
  expect(await read(page, (c) => c.model.phase)).toBe("paused");
  await waitReady(page);
  await tapButton(page, "settings");
  await waitScreen(page, "settings");
  const sound = await read(page, () => JSON.parse(localStorage.getItem("qrboy.settings") || "{}").sound);
  await waitReady(page);
  await tapButton(page, "toggle:sound");
  await expect
    .poll(() => read(page, () => JSON.parse(localStorage.getItem("qrboy.settings") || "{}").sound))
    .toBe(sound === false);
  await tapButton(page, "toggle:sound");
  await tapButton(page, "back");
  await waitScreen(page, "pause");
  await waitReady(page);
  await tapButton(page, "home");
  await waitScreen(page, "home");
  expect(await read(page, (c) => c.model.phase)).not.toBe("playing");
  expect(errors).toEqual([]);
});

test("result screen ignores taps for 800 ms, banks coins and restarts", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await startBattle(page);
  const coins = await read(page, (c) => c.ui.host.meta().coins);
  await read(page, (c) => {
    c.model.time = 200;
    c.model.kills = 50;
    c.model.revives = 0;
    c.model.player.hp = 0;
  });
  await waitScreen(page, "result");
  const dead = await read(page, (c) => c.model.time);
  // Frantic tapping right after death does not skip the result.
  const again = await target(page, "again");
  for (let i = 0; i < 3; i++) await page.touchscreen.tap(again.x, again.y);
  expect(await read(page, (c) => c.ui.screen)).toBe("result");
  expect(await read(page, (c) => c.ui.host.meta().coins)).toBeGreaterThan(coins);
  await page.waitForTimeout(820);
  await page.touchscreen.tap(again.x, again.y);
  await waitScreen(page, "battle");
  expect(await read(page, (c) => c.model.phase)).toBe("playing");
  expect(await read(page, (c) => c.model.time)).toBeLessThan(dead);
  expect(errors).toEqual([]);
});

test("large joystick follows the thumb within its safe area and resets on cancellation", async ({ page }) => {
  await startBattle(page);
  const client = await page.context().newCDPSession(page);
  const stick = () =>
    read(page, (c) => ({
      x: c.joystick.x,
      y: c.joystick.y,
      active: c.joystick.active,
      input: c.model.input.x,
      bounds: c.joystick.bounds,
    }));
  const area = (await stick()).bounds;
  expect(area.bottom).toBeLessThanOrEqual(760 - 80);
  await touch(client, "touchStart", 150, 590);
  await expect.poll(async () => (await stick()).x).toBe(150);
  await touch(client, "touchMove", 300, 590);
  await expect.poll(async () => (await stick()).x).toBe(266);
  await touch(client, "touchMove", 419, 740);
  await expect.poll(async () => (await stick()).x).toBeLessThanOrEqual(area.right);
  expect((await stick()).x).toBeGreaterThan(330);
  expect((await stick()).y).toBeLessThanOrEqual(area.bottom);
  await page.screenshot({ path: "docs/screenshots/bounded-stick-v20.png" });
  await touch(client, "touchCancel");
  await expect.poll(async () => (await stick()).active).toBe(false);
  await expect.poll(async () => (await stick()).input).toBe(0);
  const idle = await stick();
  expect(idle.x).toBe((area.left + area.right) / 2);
  expect(idle.y).toBeGreaterThanOrEqual(area.top);
  expect(idle.y).toBeLessThanOrEqual(area.bottom);
});

test("stone courtyard renders and stone blocks movement in the built scene", async ({ page }) => {
  await startBattle(page);
  await read(page, (c) => {
    const g = c.model;
    g.player.x = 680;
    g.player.y = 800;
    g.obstacles = [
      { x: 780, y: 800, radius: 23 },
      { x: 590, y: 680, radius: 19 },
      { x: 800, y: 1020, radius: 25 },
    ];
  });
  const client = await page.context().newCDPSession(page);
  await touch(client, "touchStart", 210, 600);
  await touch(client, "touchMove", 260, 600);
  await page.waitForTimeout(1400);
  const x = await read(page, (c) => c.model.player.x);
  expect(x).toBeLessThan(750);
  expect(x).toBeGreaterThan(700);
  await touch(client, "touchEnd");
  await page.screenshot({ path: "docs/screenshots/stone-courtyard-v22.png" });
});

test("vertical stick selects back and front frames on the rendered hero", async ({ page }) => {
  await startBattle(page);
  const client = await page.context().newCDPSession(page);
  await touch(client, "touchStart", 210, 600);
  for (const [y, view] of [[552, "back"], [648, "front"]]) {
    await touch(client, "touchMove", 210, y);
    await expect.poll(() => read(page, (c) => {
      const player = c.model.player;
      const actor = c.art.actors.get(player.id);
      const pose = c.art.motion.get(player);
      return pose.frame && actor.sprite.spriteFrame.texture !== c.art.frames[0].texture && pose.view;
    })).toBe(view);
  }
  await touch(client, "touchEnd");
});
