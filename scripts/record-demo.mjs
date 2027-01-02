import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const outputDir = path.join(root, "docs", "demo");
fs.mkdirSync(outputDir, { recursive: true });

const browser = await chromium.launch({ channel: "msedge", headless: true });
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  recordVideo: { dir: outputDir, size: { width: 1440, height: 900 } },
});
const page = await context.newPage();

async function pause(ms = 900) { await page.waitForTimeout(ms); }

async function caption(text, tone = "normal") {
  await page.evaluate(({ text, tone }) => {
    let node = document.querySelector("[data-demo-caption]");
    if (!node) {
      node = document.createElement("div");
      node.setAttribute("data-demo-caption", "true");
      node.style.cssText = "position:fixed;z-index:2147483647;left:28px;bottom:24px;max-width:620px;padding:11px 16px;border-radius:999px;background:rgba(15,48,40,.92);color:#fff;font:600 15px/1.3 system-ui,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.18);letter-spacing:.01em;transition:opacity .2s";
      document.body.appendChild(node);
    }
    node.style.background = tone === "accent" ? "rgba(19,116,92,.95)" : "rgba(15,48,40,.92)";
    node.textContent = text;
    node.style.opacity = "1";
  }, { text, tone });
  await pause(1200);
}

async function hideCaption() {
  await page.evaluate(() => { const node = document.querySelector("[data-demo-caption]"); if (node) node.style.opacity = "0"; });
}

async function acceptConsentIfShown() {
  const dialog = page.getByRole("dialog", { name: /Before using the AI credit service/i });
  if (!await dialog.count()) return false;
  const checkbox = dialog.locator('input[type="checkbox"]');
  await checkbox.check();
  await dialog.getByRole("button", { name: "Continue with sample data", exact: true }).click();
  await pause(900);
  return true;
}

await page.goto("https://alumnx-compass-alpha.vercel.app", { waitUntil: "domcontentloaded" });
await page.waitForLoadState("networkidle").catch(() => {});
await pause(1200);

await caption("Alumnx Compass · conversational program and career guidance", "accent");

const consent = page.getByRole("dialog", { name: /Before using the AI credit service/i });
if (await consent.count()) {
  await caption("Transparent AI credit consent: sample or anonymized data only");
  await consent.locator('input[type="checkbox"]').check();
  await consent.getByRole("button", { name: "Continue with sample data", exact: true }).click();
  await pause(900);
}

await caption("1 · Ask the official Alumnx knowledge base");
await page.getByRole("button", { name: /Explore programs|Find the right program/ }).first().click();
if (await acceptConsentIfShown()) await caption("Consent confirmed · the request stays grounded in the official knowledge base");
await page.waitForSelector(".assistant-bubble", { timeout: 60000 });
await pause(1300);

const sourceButton = page.locator(".source-cards button").first();
if (await sourceButton.count()) {
  await caption("Every answer exposes its supporting source passage");
  await sourceButton.click();
  await pause(1100);
  const close = page.getByRole("button", { name: /Close|close/i }).last();
  if (await close.count()) await close.click();
  await pause(500);
}

await caption("2 · Bring a synthetic resume for structured profile extraction");
const chooser = page.waitForEvent("filechooser");
await page.getByRole("button", { name: /Review my resume|resume/i }).first().click();
await (await chooser).setFiles(path.join(root, "tests", "fixtures", "synthetic-resume.pdf"));
const resumeConsent = page.getByRole("dialog", { name: /Before using the AI credit service/i });
if (await resumeConsent.count()) {
  await caption("Resume processing repeats the same consent check");
  await resumeConsent.locator('input[type="checkbox"]').check();
  await resumeConsent.getByRole("button", { name: "Continue with sample data", exact: true }).click();
}
await page.waitForSelector(".skill-list", { timeout: 60000 });
await pause(1200);
await pause(1100);

await caption("3 · Edit the extracted career profile and explain fit");
const profileToggle = page.getByRole("button", { name: /Toggle career profile|Career profile/ }).first();
if (await profileToggle.count()) await profileToggle.click().catch(() => {});
await pause(1100);

await caption("4 · Search live job opportunities through the Alumnx Jobs MCP", "accent");
const matching = page.getByRole("button", { name: "Find matching jobs", exact: true });
if (await matching.count()) {
  await matching.click();
  await page.waitForSelector(".job-card", { timeout: 60000 }).catch(() => {});
  await pause(1400);
}

await caption("Results show match signals, gaps and original listing links");
await pause(900);
await hideCaption();
await pause(900);

await context.close();
await browser.close();
const files = fs.readdirSync(outputDir).filter((file) => file.endsWith(".webm"));
if (!files.length) throw new Error("Playwright did not create a demo video");
const latest = files.map((file) => ({ file, mtime: fs.statSync(path.join(outputDir, file)).mtimeMs })).sort((a, b) => b.mtime - a.mtime)[0].file;
const target = path.join(outputDir, "alumnx-compass-demo.webm");
if (latest !== "alumnx-compass-demo.webm") fs.renameSync(path.join(outputDir, latest), target);
console.log(target);
