import { test, expect } from "@playwright/test";
// Browser preview (debug harness for the shared core): analog stick with dead zone 6,
// input smoothing, pause, cards with rank text, game over and restart.
test("mobile drag, pointer cancellation, upgrade selection and restart", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("http://localhost:4173");
  const state = () =>
    page.evaluate(async () => {
      const { game } = await import("/dist/preview/preview.js");
      return {
        x: game.player.x,
        y: game.player.y,
        phase: game.phase,
        level: game.level,
      };
    });
  const before = await state();
  await page.evaluate(async () => {
    const { game } = await import("/dist/preview/preview.js");
    game.enemies = [];
    game.obstacles = [];
    game.spawnClock = game.eliteClock = game.nextBossAt = game.nextWaveAt = 9999;
  });
  const box = await page.locator("canvas").boundingBox();
  const at = (x, y) => [box.x + (box.width * x) / 420, box.y + (box.height * y) / 760];
  await page.mouse.move(...at(210, 632));
  await page.mouse.down();
  // Inside the dead zone (6 units) the hero does not move.
  await page.mouse.move(...at(214, 632));
  await page.waitForTimeout(150);
  expect((await state()).x).toBe(before.x);
  await page.mouse.move(...at(234, 632));
  await expect(page.locator("#joy")).toBeVisible();
  await expect.poll(async () => (await state()).x).toBeGreaterThan(before.x);
  const moved = (await state()).x;
  await page.waitForTimeout(200);
  expect((await state()).x).toBeGreaterThan(moved); // Holding the visible knob keeps walking.
  const turning = (await state()).x;
  await page.mouse.move(...at(186, 632));
  await expect.poll(async () => (await state()).x).toBeLessThan(turning);
  await page.mouse.up();
  await expect(page.locator("#joy")).toBeVisible();
  // Smoothed release settles within ~0.15 s.
  await page.waitForTimeout(300);
  const stopped = (await state()).x;
  await page.waitForTimeout(200);
  expect((await state()).x).toBe(stopped);
  await page.getByRole("button", { name: "暂停", exact: true }).click();
  await expect(page.getByText("稍作休整")).toBeVisible();
  await page.getByRole("button", { name: "继续战斗" }).click();
  await page.evaluate(async () => {
    const { game } = await import("/dist/preview/preview.js");
    game.nextUpgradeAt = 0;
    game.xp = game.xpNeed;
  });
  await expect(page.locator(".card")).toHaveCount(3);
  await expect(page.locator("#subtitle")).toContainText("每十级金卡");
  // Cards show the core's rank line ("第 1 / 4 层", "新功法"…).
  const ranks = await page.evaluate(async () => {
    const { game } = await import("/dist/preview/preview.js");
    return game.choices.map((c) => c.rankText ?? "");
  });
  for (const text of ranks.filter(Boolean)) await expect(page.locator(".card", { hasText: text }).first()).toBeVisible();
  await page.waitForTimeout(350);
  await page.locator("#reroll").click();
  await page.waitForTimeout(350);
  await page.locator(".card").first().click();
  await expect(page.locator("#overlay")).toBeHidden();
  await page.evaluate(async () => {
    const { game } = await import("/dist/preview/preview.js");
    game.nextUpgradeAt = 0;
    game.xp = game.xpNeed;
  });
  await expect(page.locator(".card")).toHaveCount(3);
  await expect(page.locator("#subtitle")).not.toContainText("每十级金卡");
  await page.waitForTimeout(350);
  await page.locator(".card").first().click();
  await expect(page.locator("#overlay")).toBeHidden();
  await page.evaluate(async () => {
    const { game } = await import("/dist/preview/preview.js");
    game.player.hp = 0;
  });
  await expect(page.getByText("胜败乃常事")).toBeVisible();
  // New enemy kinds, warnings and effect texts render without errors.
  await page.getByRole("button", { name: "再战一次" }).click();
  await page.evaluate(async () => {
    const { game } = await import("/dist/preview/preview.js");
    const p = game.player;
    for (const [i, kind] of ["shield", "bomber", "splitter", "caster", "summoner", "elite", "boss"].entries()) {
      const e = game.spawn(kind, p.x + Math.cos(i) * 150, p.y + Math.sin(i) * 150);
      e.warn = 0.5;
      e.aimX = 1;
      e.aimY = 0;
      e.fuse = 0.5;
      e.hitFlash = 0.1;
    }
    game.effect(p.x, p.y - 60, "首领来袭", "#ffb6a0");
    game.events.push({ type: "explode", x: p.x, y: p.y, radius: 85 }, { type: "bossSpawn" });
  });
  await page.waitForTimeout(300);
  await page.evaluate(async () => {
    const { game } = await import("/dist/preview/preview.js");
    game.player.hp = 0;
  });
  await expect(page.getByText("胜败乃常事")).toBeVisible();
  await page.getByRole("button", { name: "再战一次" }).click();
  expect((await state()).phase).toBe("playing");
  expect((await state()).level).toBe(1);
  expect(errors).toEqual([]);
});
