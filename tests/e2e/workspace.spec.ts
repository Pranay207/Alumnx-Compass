import { test, expect } from "@playwright/test";
import path from "node:path";
const shots = process.env.COMPASS_SCREENSHOTS;
test("a greeting produces a short conversational reply without document excerpts", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: /Explore programs/ })).toBeEnabled();
  await page.getByRole("textbox", { name: "Message Compass", exact: true }).fill("hi");
  const response = page.waitForResponse(response => new URL(response.url()).pathname === "/api/chat");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  const result = await (await response).json();
  expect(result.run.result.usage).toEqual([]);
  await expect(page.locator(".assistant-bubble")).toContainText("Hi! I’m Alumnx Compass.");
  await expect(page.locator(".source-cards")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "No model call", exact: true })).toBeVisible();
});
test("knowledge chat persists, feedback drives analytics, and mobile layout fits", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: /A clearer path/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Explore programs/ }),
  ).toBeEnabled();
  if (shots)
    await page.screenshot({
      path: path.join(shots, "Alumnx-Compass-Home.png"),
      fullPage: true,
    });
  await page.getByRole("button", { name: /Explore programs/ }).click();
  await expect(page.locator(".assistant-bubble")).toBeVisible();
  await expect(page.locator(".assistant-bubble")).toContainText(/₹20,060/);
  await expect(page.locator(".source-cards button").first()).toBeVisible();
  await page.getByRole("button", { name: "Rate Happy", exact: true }).click();
  await expect(page.getByText("Feedback saved", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.locator(".assistant-bubble")).toContainText(/₹20,060/);
  if (shots)
    await page.screenshot({
      path: path.join(shots, "Alumnx-Compass-Chat.png"),
      fullPage: true,
    });
  await page.getByRole("link", { name: "Analytics", exact: true }).click();
  await expect(page.getByText("100%", { exact: true })).toBeVisible();
  await expect(page.getByText("Human Provided", { exact: true })).toBeVisible();
  await expect(page.getByText("AI Evaluated", { exact: true })).toBeVisible();
  if (shots)
    await page.screenshot({
      path: path.join(shots, "Alumnx-Compass-Analytics.png"),
      fullPage: true,
    });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.locator(".assistant-bubble")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page
    .getByRole("button", { name: "Open conversations", exact: true })
    .click();
  await page
    .getByRole("navigation", { name: "Workspace navigation" })
    .getByRole("link", { name: "Analytics", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Every conversation, understood." }),
  ).toBeVisible();
  await expect(page.getByText("100%", { exact: true })).toBeVisible();
  await page
    .getByRole("button", { name: "Open conversations", exact: true })
    .click();
  await page
    .getByRole("navigation", { name: "Workspace navigation" })
    .getByRole("link", { name: "Conversations", exact: true })
    .click();
  await expect(page.locator(".assistant-bubble")).toContainText(/₹20,060/);
  if (shots)
    await page.screenshot({
      path: path.join(shots, "Alumnx-Compass-Mobile.png"),
      fullPage: true,
    });
  expect(errors).toEqual([]);
});
test("request IDs prevent duplicate messages and sessions are isolated", async ({
  browser,
}) => {
  const first = await browser.newContext(),
    second = await browser.newContext();
  await first.request.get("http://127.0.0.1:3001/api/workspace");
  await second.request.get("http://127.0.0.1:3001/api/workspace");
  const headers = { origin: "http://127.0.0.1:3001" };
  const created = await first.request.post(
    "http://127.0.0.1:3001/api/conversations",
    { headers, data: {} },
  );
  const conv = await created.json(),
    id = crypto.randomUUID();
  const body = {
    conversationId: conv.id,
    requestId: id,
    message: "Who founded Alumnx?",
  };
  const one = await first.request.post("http://127.0.0.1:3001/api/chat", {
    headers,
    data: body,
  });
  expect(one.ok()).toBe(true);
  const two = await first.request.post("http://127.0.0.1:3001/api/chat", {
    headers,
    data: body,
  });
  expect((await two.json()).conversation.messages).toHaveLength(2);
  const forbidden = await second.request.get(
    "http://127.0.0.1:3001/api/runs/" + id,
  );
  expect(forbidden.status()).toBe(404);
  const badOrigin = await first.request.post("http://127.0.0.1:3001/api/chat", {
    headers: { origin: "https://example.com" },
    data: body,
  });
  expect(badOrigin.status()).toBe(403);
  await first.close();
  await second.close();
});

test("resumes can be reviewed and corrected; deleting an older upload preserves the newer profile", async ({
  page,
}) => {
  let workspaceLoads = 0;
  page.on("request", request => {
    if (new URL(request.url()).pathname === "/api/workspace") workspaceLoads++;
  });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: /A clearer path/ }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Upload resume", exact: true })).toBeEnabled();
  expect(workspaceLoads).toBe(1);
  await page
    .locator('input[type="file"]')
    .setInputFiles(
      path.join(process.cwd(), "tests/fixtures/synthetic-resume.pdf"),
    );
  await expect(
    page.getByText("Profile saved · Review for accuracy", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("synthetic-resume.pdf", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByLabel("Years of experience").fill("3");
  await page
    .getByLabel("Qualifications, one per line")
    .fill("B.Tech in Computer Science");
  await page.getByLabel("Target role", { exact: true }).fill("AI Engineer");
  await page.getByRole("button", { name: "Save profile", exact: true }).click();
  await expect(page.locator(".qualification-list")).toContainText(
    "Computer Science",
  );
  await page
    .locator('input[type="file"]')
    .setInputFiles(
      path.join(process.cwd(), "tests/fixtures/synthetic-resume.docx"),
    );
  await expect(
    page.getByText("synthetic-resume.docx", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Delete uploaded resume", exact: true })
    .first()
    .click();
  await expect(
    page.getByText("synthetic-resume.pdf", { exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByText("Profile saved · Review for accuracy", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Delete uploaded resume", exact: true })
    .click();
  await expect(
    page.getByText("Profile saved · Review for accuracy", { exact: true }),
  ).toHaveCount(0);
});

test("feedback and profile edits made together both survive", async ({
  request,
}) => {
  const headers = { origin: "http://127.0.0.1:3001" };
  await request.get("/api/workspace");
  const conversation = await (
    await request.post("/api/conversations", { headers, data: {} })
  ).json();
  const replied = await (
    await request.post("/api/chat", {
      headers,
      data: {
        conversationId: conversation.id,
        requestId: crypto.randomUUID(),
        message: "What are the program fees?",
      },
    })
  ).json();
  const message = replied.run.result;
  const profile = {
    skills: ["Python", "SQL"],
    experienceYears: 3,
    qualifications: ["B.Tech in Computer Science"],
    targetRole: "AI Engineer",
    location: "Hyderabad",
    workMode: "Remote",
  };
  const results = await Promise.all([
    request.post("/api/feedback", {
      headers,
      data: {
        conversationId: conversation.id,
        messageId: message.id,
        rating: "Happy",
      },
    }),
    request.post("/api/profile", {
      headers,
      data: { conversationId: conversation.id, profile },
    }),
  ]);
  expect(results.every((response) => response.ok())).toBe(true);
  const workspace = await (await request.get("/api/workspace")).json();
  const saved = workspace.conversations.find(
    (value: { id: string }) => value.id === conversation.id,
  );
  expect(saved.profile).toEqual(profile);
  expect(
    saved.messages.find((value: { id: string }) => value.id === message.id)
      .feedback,
  ).toBe("Happy");
  expect(saved.messages).toHaveLength(2);
});

test("a delayed response cannot replace newer feedback in the browser", async ({
  page,
}) => {
  const now = Date.now();
  const conversation = {
    id: "feedback-response-order-fixture",
    title: "Feedback ordering check",
    createdAt: new Date(now).toISOString(),
    updatedAt: new Date(now).toISOString(),
    messages: [
      {
        id: "response",
        role: "assistant",
        text: "Synthetic response for feedback ordering checks.",
        createdAt: new Date(now).toISOString(),
        category: "Other",
      },
    ],
  };
  await page.route("**/api/workspace", (route) =>
    route.fulfill({
      json: {
        status: { storage: "local", ai: false, jobs: false, pricing: true },
        conversations: [conversation],
      },
    }),
  );
  let releaseOlder!: () => void;
  const olderResponse = new Promise<void>((resolve) => {
    releaseOlder = resolve;
  });
  await page.route("**/api/feedback", async (route) => {
    const rating = route.request().postDataJSON().rating;
    if (rating === "Happy") await olderResponse;
    await route.fulfill({
      json: {
        ...conversation,
        updatedAt: new Date(now + (rating === "Happy" ? 1 : 2)).toISOString(),
        messages: [{ ...conversation.messages[0], feedback: rating }],
      },
    });
  });
  await page.goto("/");
  const firstRequest = page.waitForRequest(
    (request) =>
      request.url().endsWith("/api/feedback") &&
      request.postDataJSON().rating === "Happy",
  );
  await page.getByRole("button", { name: "Rate Happy", exact: true }).click();
  await firstRequest;
  const neutral = page.getByRole("button", {
    name: "Rate Neutral",
    exact: true,
  });
  await neutral.click();
  await expect(neutral).toHaveAttribute("aria-pressed", "true");
  const staleResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/feedback") &&
      response.request().postDataJSON().rating === "Happy",
  );
  releaseOlder();
  await staleResponse;
  await expect(neutral).toHaveAttribute("aria-pressed", "true");
});

test("partial usage keeps known tokens and tiny charges visible on desktop and mobile", async ({
  page,
}) => {
  const now = new Date().toISOString();
  await page.route("**/api/workspace", (route) =>
    route.fulfill({
      json: {
        status: { storage: "local", ai: false, jobs: false, pricing: true },
        conversations: [
          {
            id: "usage-display-fixture",
            title: "Usage display check",
            createdAt: now,
            updatedAt: now,
            messages: [
              {
                id: "response",
                role: "assistant",
                text: "Synthetic response for usage display checks.",
                createdAt: now,
                category: "Other",
                usage: [
                  {
                    id: "known",
                    stage: "Query embedding",
                    model: "gemini-embedding-001",
                    input: 17,
                    output: 0,
                    cached: 0,
                    thinking: 0,
                    cost: 0.00000255,
                    duration: 100,
                    status: "success",
                    rate: null,
                    inputSource: "countTokens",
                  },
                  {
                    id: "unknown",
                    stage: "Sentiment evaluation",
                    model: "gemini-3.1-flash-lite",
                    input: null,
                    output: null,
                    cached: 0,
                    thinking: 0,
                    cost: null,
                    duration: 100,
                    status: "error",
                    rate: null,
                  },
                ],
              },
            ],
          },
        ],
      },
    }),
  );
  await page.goto("/");
  await expect(page.locator(".usage-toggle")).toContainText("17 known tokens");
  await page.locator(".usage-toggle").click();
  await expect(page.locator(".usage-panel")).toContainText("$0.00000255");
  await expect(page.locator(".usage-panel")).toContainText("known subtotal");
  await page.getByRole("link", { name: "Analytics", exact: true }).click();
  const tokens = page
    .locator(".metric-card")
    .filter({ hasText: "TOKENS USED" });
  await expect(tokens.locator("strong")).toHaveText("17");
  await expect(tokens).toContainText("Known subtotal");
  const cost = page
    .locator(".metric-card")
    .filter({ hasText: "ESTIMATED API COST" });
  await expect(cost).toContainText("$0.00000255 known");
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});
