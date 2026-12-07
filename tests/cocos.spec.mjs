import { test, expect } from "@playwright/test";
test.use({
  hasTouch: true,
  isMobile: true,
  deviceScaleFactor: 2,
  viewport: { width: 420, height: 760 },
  launchOptions: { args: ["--use-angle=swiftshader"] },
});
test("Cocos scene supports touch movement and upgrade choices", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("http://localhost:4173/build/web-mobile/");
  await page.waitForFunction(() =>
    window.cc?.director
      ?.getScene()
      ?.getChildByName("Canvas")
      ?.getComponent("BladeGame"),
  );
  await page.waitForFunction(() => {
    const c = window.cc.director
      .getScene()
      .getChildByName("Canvas")
      .getComponent("BladeGame");
    return c.art.ready && c.art.groundReady;
  });
  const state = () =>
    page.evaluate(() => {
      const c = window.cc.director
        .getScene()
        .getChildByName("Canvas")
        .getComponent("BladeGame");
      return {
        x: c.model.player.x,
        phase: c.model.phase,
        frame: c.art.motion.get(c.model.player).frame,
      };
    });
  expect(
    await page
      .locator("canvas")
      .evaluate((c) => c.getBoundingClientRect().width),
  ).toBeLessThanOrEqual(420);
  expect(
    await page.locator("canvas").evaluate((c) => c.width),
  ).toBeGreaterThanOrEqual(840);
  await page.evaluate(() => {
    const g = window.cc.director
      .getScene()
      .getChildByName("Canvas")
      .getComponent("BladeGame").model;
    g.enemies = [];
    g.obstacles = [];
    g.spawnClock = 100;
    g.eliteClock = 100;
    g.nextBossAt = 100;
    g.projectiles = [];
    g.bladeDrops = [];
    g.bladeDropClock = 100;
    g.xp = 0;
    if (g.phase === "upgrade") g.choose(g.choices[0].id);
  });
  const before = await state();
  const client = await page.context().newCDPSession(page);
  await client.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: 210, y: 632 }],
  });
  await client.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ x: 212, y: 632 }],
  });
  await expect.poll(async () => (await state()).x).toBeGreaterThan(before.x);
  await expect.poll(async () => (await state()).frame).toBeGreaterThan(0);
  const moved = (await state()).x;
  await expect
    .poll(async () => (await state()).x, { timeout: 10000 })
    .toBeGreaterThan(before.x + 420);
  const turning = (await state()).x;
  await client.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ x: 208, y: 632 }],
  });
  await expect.poll(async () => (await state()).x).toBeLessThan(turning);
  await client.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  // Wait for Cocos to consume the touch-end event before measuring stop position.
  await page.waitForFunction(
    () =>
      window.cc.director
        .getScene()
        .getChildByName("Canvas")
        .getComponent("BladeGame").model.input.x === 0,
  );
  const stopped = (await state()).x;
  await page.waitForTimeout(200);
  expect((await state()).x).toBe(stopped);
  await expect.poll(async () => (await state()).frame).toBe(0);
  await page.evaluate(() => {
    const c = window.cc.director
      .getScene()
      .getChildByName("Canvas")
      .getComponent("BladeGame");
    c.model.nextUpgradeAt = 0;
    c.model.xp = c.model.xpNeed;
  });
  await expect.poll(async () => (await state()).phase).toBe("upgrade");
  await page.waitForTimeout(350);
  await page.touchscreen.tap(210, 608);
  await page.waitForFunction(
    () =>
      window.cc.director
        .getScene()
        .getChildByName("Canvas")
        .getComponent("BladeGame").model.rerolls === 1,
  );
  await page.waitForTimeout(350);
  await page.touchscreen.tap(210, 310);
  await expect.poll(async () => (await state()).phase).toBe("playing");
  expect(errors).toEqual([]);
});

test("silver, purple and gold cards render and apply at milestone levels", async ({
  page,
}) => {
  await page.goto("http://localhost:4173/build/web-mobile/");
  await page.waitForFunction(
    () =>
      window.cc?.director
        ?.getScene()
        ?.getChildByName("Canvas")
        ?.getComponent("BladeGame")?.art?.groundReady,
    { timeout: 60000 },
  );
  for (const [level, tier] of [
    [2, "silver"],
    [5, "purple"],
    [10, "gold"],
  ]) {
    await page.evaluate(
      ({ level }) => {
        window.cc.profiler.hideStats();
        const c = window.cc.director
          .getScene()
          .getChildByName("Canvas")
          .getComponent("BladeGame");
        c.model.level = level;
        c.model.enemies = [];
        c.model.spawnClock = c.model.eliteClock = c.model.nextBossAt = 9999;
        c.model.offer();
      },
      { level },
    );
    await page.waitForTimeout(500);
    await page.screenshot({ path: `docs/screenshots/cards-${tier}-v19.png` });
    await page.touchscreen.tap(210, 420);
    await page.waitForTimeout(200);
    expect(
      await page.evaluate(
        () =>
          window.cc.director
            .getScene()
            .getChildByName("Canvas")
            .getComponent("BladeGame").model.phase,
      ),
    ).toBe("playing");
  }
});

test("large joystick follows the thumb within its safe area and resets on cancellation", async ({
  page,
}) => {
  await page.goto("http://localhost:4173/build/web-mobile/");
  await page.waitForFunction(
    () =>
      window.cc?.director
        ?.getScene()
        ?.getChildByName("Canvas")
        ?.getComponent("BladeGame")?.art?.groundReady,
  );
  await page.evaluate(() => {
    window.cc.profiler.hideStats();
    const g = window.cc.director
      .getScene()
      .getChildByName("Canvas")
      .getComponent("BladeGame").model;
    g.enemies = [];
    g.obstacles = [];
    g.spawnClock = g.eliteClock = g.nextBossAt = 9999;
  });
  const client = await page.context().newCDPSession(page);
  const stick = () =>
    page.evaluate(() => {
      const c = window.cc.director
        .getScene()
        .getChildByName("Canvas")
        .getComponent("BladeGame");
      return {
        x: c.joystick.x,
        y: c.joystick.y,
        active: c.joystick.active,
        input: c.model.input.x,
      };
    });
  await client.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: 150, y: 590 }],
  });
  await expect.poll(async () => (await stick()).x).toBe(150);
  await client.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ x: 300, y: 590 }],
  });
  await expect.poll(async () => (await stick()).x).toBe(266);
  await client.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ x: 410, y: 680 }],
  });
  await expect.poll(async () => (await stick()).x).toBe(330);
  expect((await stick()).y).toBeLessThanOrEqual(634);
  await page.screenshot({ path: "docs/screenshots/bounded-stick-v20.png" });
  await client.send("Input.dispatchTouchEvent", {
    type: "touchCancel",
    touchPoints: [],
  });
  await expect.poll(async () => (await stick()).active).toBe(false);
  expect(await stick()).toEqual({ x: 210, y: 632, active: false, input: 0 });
});

test("stone courtyard renders and stone blocks movement in the built scene", async ({
  page,
}) => {
  await page.goto("http://localhost:4173/build/web-mobile/");
  await page.waitForFunction(
    () =>
      window.cc?.director
        ?.getScene()
        ?.getChildByName("Canvas")
        ?.getComponent("BladeGame")?.art?.ready,
  );
  await page.evaluate(() => {
    window.cc.profiler.hideStats();
    const g = window.cc.director
      .getScene()
      .getChildByName("Canvas")
      .getComponent("BladeGame").model;
    g.enemies = [];
    g.spawnClock = g.eliteClock = g.nextBossAt = 9999;
    g.player.x = 680;
    g.player.y = 800;
    g.obstacles = [
      { x: 780, y: 800, radius: 23 },
      { x: 590, y: 680, radius: 19 },
      { x: 800, y: 1020, radius: 25 },
    ];
    g.input = { x: 1, y: 0 };
  });
  await page.waitForTimeout(1400);
  const x = await page.evaluate(
    () =>
      window.cc.director
        .getScene()
        .getChildByName("Canvas")
        .getComponent("BladeGame").model.player.x,
  );
  expect(x).toBeLessThan(750);
  expect(x).toBeGreaterThan(700);
  await page.evaluate(() => {
    window.cc.director
      .getScene()
      .getChildByName("Canvas")
      .getComponent("BladeGame").model.input = { x: 0, y: 0 };
  });
  await page.screenshot({ path: "docs/screenshots/stone-courtyard-v22.png" });
});
