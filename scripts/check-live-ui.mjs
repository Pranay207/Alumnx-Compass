import { chromium } from "@playwright/test";
import path from "node:path";
const browser = await chromium.launch({ channel: "msedge", headless: true });
const base = process.env.COMPASS_TEST_URL || "http://127.0.0.1:3000";
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 960 },
  });
  await page.goto(base);
  await page
    .getByRole("button", { name: "AI enabled", exact: true })
    .waitFor({ timeout: 30000 });
  await page.getByRole("button", { name: /Explore programs/ }).click();
  await page.locator(".assistant-bubble").waitFor({ timeout: 60000 });
  const answer = await page.locator(".assistant-bubble").innerText();
  if (!/20,060/.test(answer) || !/25,000/.test(answer))
    throw new Error("Live answer is missing the expected program fees.");
  await page.locator(".usage-toggle").click();
  await page
    .locator(".usage-panel td")
    .filter({ hasText: "Answer generation" })
    .waitFor();
  await page
    .locator(".usage-panel td")
    .filter({ hasText: "Sentiment evaluation" })
    .waitFor();
  if (process.env.COMPASS_SCREENSHOTS)
    await page.screenshot({
      path: path.join(
        process.env.COMPASS_SCREENSHOTS,
        "Alumnx-Compass-Live-Chat.png",
      ),
      fullPage: true,
    });
  await page.reload();
  await page.locator(".assistant-bubble").waitFor();
  console.log(
    JSON.stringify({
      passed: true,
      liveAnswerVisible: true,
      stageUsageVisible: true,
      historySurvivedReload: true,
    }),
  );
} catch (error) {
  console.log(
    JSON.stringify({
      passed: false,
      reason: error.message.replace(/AQ\.[A-Za-z0-9_-]+/g, "[redacted]"),
    }),
  );
  process.exitCode = 1;
} finally {
  await browser.close();
}
