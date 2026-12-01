import { test, expect } from "@playwright/test";
test.use({
  hasTouch: true,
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
  const state = () =>
    page.evaluate(() => {
      const c = window.cc.director
        .getScene()
        .getChildByName("Canvas")
        .getComponent("BladeGame");
      return { x: c.model.player.x, phase: c.model.phase };
    });
  const before = await state();
  const client = await page.context().newCDPSession(page);
  await client.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: 210, y: 420 }],
  });
  await client.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ x: 275, y: 420 }],
  });
  await expect.poll(async () => (await state()).x).toBeGreaterThan(before.x);
  const moved = (await state()).x;
  await page.waitForTimeout(400);
  expect((await state()).x).toBe(moved);
  await client.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ x: 265, y: 420 }],
  });
  await expect.poll(async () => (await state()).x).toBeLessThan(moved);
  const reversed = (await state()).x;
  await client.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await page.waitForTimeout(200);
  expect((await state()).x).toBe(reversed);
  await page.evaluate(() => {
    const c = window.cc.director
      .getScene()
      .getChildByName("Canvas")
      .getComponent("BladeGame");
    c.model.xp = c.model.xpNeed;
  });
  await expect.poll(async () => (await state()).phase).toBe("upgrade");
  await page.waitForTimeout(350);
  await page.touchscreen.tap(210, 310);
  await expect.poll(async () => (await state()).phase).toBe("playing");
  expect(errors).toEqual([]);
});
