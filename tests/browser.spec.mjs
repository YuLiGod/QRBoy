import { test, expect } from "@playwright/test";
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
  const box = await page.locator("canvas").boundingBox();
  await page.mouse.move(
    box.x + (box.width * 210) / 420,
    box.y + (box.height * 632) / 760,
  );
  await page.mouse.down();
  await page.mouse.move(
    box.x + (box.width * 212) / 420,
    box.y + (box.height * 632) / 760,
  );
  await expect(page.locator("#joy")).toBeVisible();
  await expect.poll(async () => (await state()).x).toBeGreaterThan(before.x);
  const moved = (await state()).x;
  await page.waitForTimeout(200);
  expect((await state()).x).toBeGreaterThan(moved); // Holding the visible knob keeps walking.
  const turning = (await state()).x;
  await page.mouse.move(
    box.x + (box.width * 208) / 420,
    box.y + (box.height * 632) / 760,
  );
  await expect.poll(async () => (await state()).x).toBeLessThan(turning);
  await page.mouse.up();
  await expect(page.locator("#joy")).toBeVisible();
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
  await expect(page.locator("#subtitle")).toContainText("本局持续生效");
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
  await expect(page.locator("#subtitle")).not.toContainText("本局持续生效");
  await page.waitForTimeout(350);
  await page.locator(".card").first().click();
  await expect(page.locator("#overlay")).toBeHidden();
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
