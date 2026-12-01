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
  await page.mouse.move(box.x + 190, box.y + 400);
  await page.mouse.down();
  await page.mouse.move(box.x + 250, box.y + 400);
  const moved = (await state()).x;
  expect(moved).toBeGreaterThan(before.x);
  await page.waitForTimeout(350);
  expect((await state()).x).toBe(moved); // Holding still must not keep walking.
  await page.mouse.move(box.x + 240, box.y + 400);
  const reversed = (await state()).x;
  expect(reversed).toBeLessThan(moved); // Reverse before crossing touch-down origin.
  await page.mouse.up();
  await page.waitForTimeout(200);
  expect((await state()).x).toBe(reversed);
  await page.getByRole("button", { name: "暂停", exact: true }).click();
  await expect(page.getByText("稍作休整")).toBeVisible();
  await page.getByRole("button", { name: "继续闯关" }).click();
  await page.evaluate(async () => {
    const { game } = await import("/dist/preview/preview.js");
    game.xp = game.xpNeed;
  });
  await expect(page.locator(".card")).toHaveCount(3);
  await page.waitForTimeout(350);
  await page.locator(".card").first().click();
  await expect(page.locator("#overlay")).toBeHidden();
  await page.evaluate(async () => {
    const { game } = await import("/dist/preview/preview.js");
    game.player.hp = 0;
  });
  await expect(page.getByText("胜败乃常事")).toBeVisible();
  await page.getByRole("button", { name: "再闯一次" }).click();
  expect((await state()).phase).toBe("playing");
  expect((await state()).level).toBe(1);
  expect(errors).toEqual([]);
});
