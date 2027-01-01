import { request, chromium } from "@playwright/test";
import { readFile, writeFile } from "node:fs/promises";
import { parseEnv } from "node:util";

const base = process.env.COMPASS_TEST_URL;
if (!base || new URL(base).protocol !== "https:")
  throw new Error("Set COMPASS_TEST_URL to the public HTTPS origin.");
const origin = new URL(base).origin;
const values = parseEnv(await readFile(".env.local", "utf8"));
const protectedValues = Object.entries(values)
  .filter(
    ([name, value]) =>
      !name.startsWith("NEXT_PUBLIC_") &&
      /(?:KEY|MCP_URL|TOKEN|SECRET)$/.test(name) &&
      value.length > 8,
  )
  .map(([, value]) => value);
const checks = [];
const api = await request.newContext({ baseURL: origin, timeout: 45000 });
let browser,
  browserContext,
  phase = "public_home";
function check(passed, name, details = {}) {
  phase = name;
  checks.push({ name, passed: Boolean(passed), ...details });
  console.log(JSON.stringify(checks.at(-1)));
  if (!passed) throw new Error("DeploymentCheckFailed");
}
const noSecrets = (text) =>
  protectedValues.every((value) => !text.includes(value)) &&
  !/https:\/\/api\.alumnx\.com\/mcp\/alx-[a-f0-9]{32}/i.test(text);
try {
  const home = await api.get("/");
  const html = await home.text();
  check(
    home.ok() && /Alumnx Compass/.test(html),
    "public_home_without_hosting_login",
  );
  check(
    home.headers()["x-content-type-options"] === "nosniff" &&
      home.headers()["x-frame-options"] === "DENY",
    "production_response_headers",
  );
  const bundles = [
    ...new Set(
      [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)]
        .map((match) => new URL(match[1].replaceAll("&amp;", "&"), origin))
        .filter(
          (url) =>
            url.origin === origin && url.pathname.startsWith("/_next/static/"),
        )
        .map((url) => url.href),
    ),
  ];
  const assets = await Promise.all(
    bundles.map(async (url) => {
      const response = await api.get(url);
      return { ok: response.ok(), clean: noSecrets(await response.text()) };
    }),
  );
  check(
    protectedValues.length >= 2 &&
      noSecrets(html) &&
      assets.length > 0 &&
      assets.every((asset) => asset.ok && asset.clean),
    "public_html_and_scripts_do_not_expose_private_configuration",
    { scriptsChecked: assets.length },
  );
  for (const path of [
    "/.env.local",
    "/.env",
    "/.git/HEAD",
    "/.compass/",
    "/supabase/knowledge-index.sql",
  ]) {
    const response = await api.get(path);
    check(
      [403, 404].includes(response.status()) &&
        noSecrets(await response.text()),
      "private_path_not_public",
      { path, httpStatus: response.status() },
    );
  }
  const workspace = await api.get("/api/workspace");
  const body = await workspace.json();
  const cookies = (await api.storageState()).cookies.filter((cookie) =>
    cookie.name.includes("-auth-token"),
  );
  check(
    workspace.ok() &&
      body.status?.storage === "supabase" &&
      body.status.ai &&
      body.status.jobs,
    "production_uses_live_services",
  );
  check(
    cookies.length > 0 &&
      cookies.every(
        (cookie) =>
          cookie.httpOnly && cookie.secure && cookie.sameSite === "Lax",
      ),
    "https_guest_cookies_are_secure_and_http_only",
  );
  check(
    workspace.headers()["cache-control"]?.includes("no-store"),
    "private_workspace_is_not_cached",
  );
  browser = await chromium.launch({ channel: "msedge", headless: true });
  const context = browserContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
  });
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.name));
  await page.goto(origin);
  await page
    .getByRole("button", { name: /Explore programs/ })
    .waitFor({ timeout: 30000 });
  await page.getByRole("button", { name: /Explore programs/ }).click();
  if (body.status.creditGateway) {
    const disclosure = page.getByRole("dialog", { name: "Before using the AI credit service", exact: true });
    await disclosure.getByRole("checkbox").check();
    await disclosure.getByRole("button", { name: "Continue with sample data", exact: true }).click();
  }
  await page.locator(".assistant-bubble").waitFor({ timeout: 100000 });
  check(
    /20,060/.test(await page.locator(".assistant-bubble").innerText()),
    "mobile_chat_can_send_and_receive_live_answers",
  );
  const answeredWorkspace = await (await context.request.get(origin + "/api/workspace")).json();
  const generatedAnswer = answeredWorkspace.conversations.flatMap(conversation => conversation.messages)
    .find(message => message.role === "assistant" && !message.preview && message.usage?.some(row => row.stage === "Answer generation" && row.status === "success"));
  check(Boolean(generatedAnswer), "live_answer_is_model_generated_with_recorded_usage");
  check(
    (await page
      .getByRole("textbox", { name: "Message Compass" })
      .isVisible()) &&
      (await page
        .getByRole("button", { name: "Upload resume", exact: true })
        .isVisible()) &&
      (await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      )),
    "mobile_chat_composer_and_attachment_fit",
  );
  await page.reload();
  await page.locator(".assistant-bubble").waitFor({ timeout: 30000 });
  check(
    /20,060/.test(await page.locator(".assistant-bubble").innerText()),
    "mobile_history_survives_public_page_reload",
  );
  await page.locator(".source-cards button").first().click();
  const source = page.getByRole("link", { name: "Open program guide", exact: true });
  const metadata = JSON.parse(
    await readFile("data/knowledge-source.json", "utf8"),
  );
  check(
    (await source.getAttribute("href")) === metadata.sourceUrl,
    "mobile_source_opens_the_current_official_document",
  );
  await page.getByRole("button", { name: "Close dialog" }).click();
  check(
    pageErrors.length === 0,
    "public_mobile_has_no_uncaught_browser_errors",
    { errors: pageErrors },
  );
} catch {
  process.exitCode = 1;
  console.log(JSON.stringify({ passed: false, failedStep: phase }));
} finally {
  if (browserContext) {
    try {
      const response = await browserContext.request.get(origin + "/api/workspace");
      if (!response.ok()) throw new Error("CleanupWorkspaceUnavailable");
      const workspace = await response.json();
      for (const conversation of workspace.conversations) {
        const removed = await browserContext.request.delete(
          origin + "/api/conversations/" + conversation.id,
          { headers: { origin } },
        );
        if (!removed.ok() && removed.status() !== 404) throw new Error("CleanupFailed");
      }
      checks.push({ name: "isolated_browser_fixtures_removed", passed: true });
    } catch {
      process.exitCode = 1;
      checks.push({ name: "isolated_browser_fixtures_removed", passed: false });
    }
  }
  if (browser) await browser.close();
  await api.dispose();
  const report = {
    testedAt: new Date().toISOString(),
    origin,
    passed: !process.exitCode && checks.every((item) => item.passed),
    checks,
  };
  if (process.env.COMPASS_PUBLIC_REPORT)
    await writeFile(
      process.env.COMPASS_PUBLIC_REPORT,
      JSON.stringify(report, null, 2),
    );
  console.log(JSON.stringify({ passed: report.passed, checks: checks.length }));
}
