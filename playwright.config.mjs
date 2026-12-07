export default {
  testDir: "tests",
  testMatch: "browser.spec.mjs",
  use: {
    browserName: "chromium",
    // CI uses the bundled Chromium (PW_CHROMIUM=1); locally the installed Chrome.
    channel: process.env.PW_CHROMIUM ? undefined : "chrome",
    headless: true,
  },
  webServer: {
    command: "npm run preview",
    url: "http://localhost:4173",
    reuseExistingServer: true,
  },
};
