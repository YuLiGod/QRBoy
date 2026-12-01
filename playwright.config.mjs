export default {
  testDir: "tests",
  testMatch: "browser.spec.mjs",
  use: { browserName: "chromium", channel: "chrome", headless: true },
  webServer: {
    command: "npm run preview",
    url: "http://localhost:4173",
    reuseExistingServer: true,
  },
};
