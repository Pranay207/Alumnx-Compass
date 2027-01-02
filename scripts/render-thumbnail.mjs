import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const svg = fs.readFileSync(path.join(root, "docs", "demo", "alumnx-compass-youtube-thumbnail.svg"), "utf8");
const browser = await chromium.launch({ channel: "msedge", headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
await page.setContent(`<style>html,body{margin:0;padding:0;overflow:hidden}</style>${svg}`);
await page.screenshot({ path: path.join(root, "docs", "demo", "alumnx-compass-youtube-thumbnail.png"), type: "png" });
await browser.close();
console.log(path.join(root, "docs", "demo", "alumnx-compass-youtube-thumbnail.png"));
