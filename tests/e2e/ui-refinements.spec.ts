import { test, expect } from "@playwright/test";
import path from "node:path";
import type { Conversation, Job } from "../../src/lib/types";

const screenshots = process.env.COMPASS_UI_SCREENSHOTS;

function profileConversation(): Conversation {
  const now = new Date().toISOString();
  return {
    id: "ui-profile-fixture",
    title: "Career profile review",
    createdAt: now,
    updatedAt: now,
    messages: [{ id: "ui-question", role: "user", text: "Review my career profile", createdAt: now }],
    profile: {
      skills: ["Python", "TypeScript", "JavaScript", "SQL", "React", "Next.js", "Node.js", "Docker", ...Array.from({ length: 62 }, (_, index) => `Additional skill ${index + 1}`)],
      experienceYears: 2,
      qualifications: ["B.Tech in Computer Science", ...Array.from({ length: 10 }, (_, index) => `Professional certificate ${index + 1}`)],
      targetRole: "Full-Stack Developer",
      location: "Hyderabad, India",
      workMode: "Hybrid",
    },
  };
}

for (const width of [1440, 1024, 393, 320]) {
  test.describe(`profile shortcut at ${width}px`, () => {
    test.use({ viewport: { width, height: 852 }, isMobile: width < 761, hasTouch: width < 761 });
    test("review my profile reveals the panel and brings the profile back into view", async ({ page }) => {
      const conversation = profileConversation();
      conversation.messages.push({ id: "ui-jobs-answer", role: "assistant", text: "Review your profile before choosing a role.", category: "Jobs", usage: [], createdAt: conversation.createdAt });
      await page.route("**/api/workspace", route => route.fulfill({ json: {
        conversations: [conversation], status: { ai: true, storage: "supabase", jobs: true, pricing: true },
      } }));
      await page.goto("/");
      const review = page.getByRole("button", { name: "Review my profile", exact: true });
      await expect(review).toBeVisible();
      const panel = page.locator(".profile-panel");
      if (width >= 1200) {
        await expect(panel).toBeVisible();
        await panel.locator(".profile-body").evaluate(element => { element.scrollTop = element.scrollHeight; });
        expect(await panel.locator(".profile-body").evaluate(element => element.scrollTop)).toBeGreaterThan(0);
        await review.click();
        await expect.poll(() => panel.locator(".profile-body").evaluate(element => element.scrollTop), { timeout: 3000 }).toBe(0);
        await expect.poll(() => panel.evaluate(element => element.contains(document.activeElement))).toBe(true);
        await panel.getByRole("button", { name: "Edit", exact: true }).click();
        await panel.getByRole("textbox", { name: "Target role", exact: true }).fill("Unsaved profile correction");
        await review.click();
        await expect(panel.getByRole("textbox", { name: "Target role", exact: true })).toHaveValue("Unsaved profile correction");
        await expect.poll(() => panel.locator(".profile-body").evaluate(element => element.scrollTop), { timeout: 3000 }).toBe(0);
        await panel.getByRole("button", { name: "Close profile", exact: true }).click();
      }
      await expect(panel).toHaveCount(0);
      await review.click();
      await expect(panel).toBeVisible();
      await expect.poll(() => panel.evaluate(element => element.contains(document.activeElement))).toBe(true);
      await expect(panel.locator(".profile-details").getByText("Full-Stack Developer", { exact: true })).toBeInViewport();
      if (width < 1200) {
        await expect(panel).toHaveAttribute("role", "dialog");
        await page.keyboard.press("Escape");
        await expect(panel).toHaveCount(0);
        await expect(review).toBeFocused();
      }
    });
  });
}

for (const [width, height] of [[1440, 900], [1024, 768], [393, 852], [320, 568], [844, 390], [393, 360]]) {
  test.describe(`career profile at ${width} by ${height}`, () => {
    test.use({ viewport: { width, height }, isMobile: width < 761 || height < 500, hasTouch: width < 761 || height < 500 });
    test("keeps the main action reachable while skills expand and forms scroll", async ({ page }) => {
      const conversation = profileConversation();
      await page.route("**/api/workspace", route => route.fulfill({ json: {
        conversations: [conversation], status: { ai: true, storage: "supabase", jobs: true, pricing: true },
      } }));
      await page.goto("/");
      await expect(page.getByRole("button", { name: "AI enabled", exact: true })).toBeVisible();
      const panel = page.locator(".profile-panel");
      const shortcut = page.locator(".profile-context");
      if (await shortcut.isVisible()) await shortcut.click();
      else if (!await panel.isVisible()) await page.getByRole("button", { name: "Toggle career profile", exact: true }).click();
      await expect(panel).toBeVisible();
      await expect(panel.locator(".profile-skills .skill")).toHaveCount(8);
      await expect(panel.locator(".profile-details").getByText("Full-Stack Developer", { exact: true })).toBeInViewport();
      const details = await panel.locator(".profile-details").boundingBox();
      const skills = await panel.locator(".profile-skills").boundingBox();
      expect(details!.y).toBeLessThan(skills!.y);
      const matching = panel.getByRole("button", { name: "Find matching jobs", exact: true });
      const close = panel.getByRole("button", { name: "Close profile", exact: true });
      await expect(matching).toBeInViewport({ ratio: 1 });
      await expect(close).toBeInViewport({ ratio: 1 });
      if (screenshots) await page.screenshot({ path: path.join(screenshots, `profile-${width}-${height}.png`), animations: "disabled", scale: "css" });
      await panel.getByRole("button", { name: "Show all 70 skills", exact: true }).click();
      await expect(panel.locator(".profile-skills .skill")).toHaveCount(70);
      await panel.locator(".profile-body").evaluate(element => { element.scrollTop = element.scrollHeight; });
      await expect(matching).toBeInViewport({ ratio: 1 });
      await expect(close).toBeInViewport({ ratio: 1 });
      if (screenshots) await page.screenshot({ path: path.join(screenshots, `profile-expanded-${width}-${height}.png`), animations: "disabled", scale: "css" });
      const fewer = panel.getByRole("button", { name: "Show fewer skills", exact: true });
      await fewer.focus();
      await fewer.press("Enter");
      await expect(panel.locator(".profile-skills .skill")).toHaveCount(8);
      await expect(panel.getByRole("button", { name: "Show all 70 skills", exact: true })).toHaveAttribute("aria-expanded", "false");
      const edit = panel.getByRole("button", { name: "Edit", exact: true });
      const editBounds = await edit.boundingBox();
      expect(editBounds!.height).toBeGreaterThanOrEqual(44);
      expect(editBounds!.width).toBeGreaterThanOrEqual(44);
      await edit.click();
      await expect(panel.getByRole("textbox", { name: "Skills, separated by commas", exact: true })).toHaveValue(conversation.profile!.skills.join(", "));
      await expect(panel.locator(".profile-footer")).toHaveCount(0);
      const save = panel.getByRole("button", { name: "Save profile", exact: true });
      await save.focus();
      await expect(save).toBeInViewport({ ratio: 1 });
      await expect(close).toBeInViewport({ ratio: 1 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    });
  });
}

for (const [width, height, count] of [[1440, 852, 1], [393, 852, 3], [320, 568, 2], [393, 360, 2], [844, 390, 2]]) {
  test.describe(`job results at ${width} by ${height}`, () => {
    test.use({ viewport: { width, height }, isMobile: width < 761 || height < 500, hasTouch: width < 761 || height < 500, reducedMotion: height === 360 ? "reduce" : "no-preference" });
    test("opens at the first job and keeps the complete advice accessible", async ({ page }) => {
      const conversation = profileConversation();
      const unranked = width === 320;
      if (unranked) delete conversation.profile;
      const jobs = Array.from({ length: count }, (_, index): Job => ({
        id: `ui-job-${index}`, title: `Software Engineer ${index + 1}`, company: "Example Company",
        url: `https://example.com/jobs/${index}`, description: "Synthetic listing for browser tests.",
        skills: ["Python", "SQL"], experienceYears: 2, experienceLabel: "2–4 years", location: "Hyderabad", workMode: "Hybrid",
        score: !unranked && index === 0 ? 76 : null, matched: !unranked ? ["Python"] : [], gaps: [], missing: [],
      }));
      const advice = "Detailed search advice is retained in full. ".repeat(30).trim();
      conversation.messages = [
        { id: "ui-question", role: "user", text: "Find software engineering jobs", createdAt: conversation.createdAt },
        { id: "ui-answer", role: "assistant", category: "Jobs", text: advice, createdAt: conversation.createdAt, jobs, usage: [] },
      ];
      await page.route("**/api/workspace", route => route.fulfill({ json: {
        conversations: [conversation], status: { ai: true, storage: "supabase", jobs: true, pricing: true },
      } }));
      await page.goto("/");
      await expect(page.locator(".job-results-summary")).toBeVisible();
      if (await page.locator(".profile-panel").isVisible()) await page.getByRole("button", { name: "Close profile", exact: true }).click();
      const summary = page.locator(".job-results-summary");
      await expect(summary).toContainText(`${count} ${count === 1 ? "job opportunity" : "job opportunities"}`);
      await expect(summary).toBeInViewport({ ratio: 1 });
      await expect(page.locator(".job-card h3").first()).toBeInViewport({ ratio: 1 });
      await expect(page.locator(".job-card")).toHaveCount(count);
      await expect(page.locator(".job-link").first()).toHaveAttribute("href", jobs[0].url);
      await expect(page.locator(".match-score")).toHaveCount(unranked ? 0 : 1);
      await expect(page.locator(".job-response-details .markdown")).toBeHidden();
      if (screenshots) await page.screenshot({ path: path.join(screenshots, `jobs-${width}-${height}.png`), animations: "disabled", scale: "css" });
      const notes = page.locator(".job-response-details > summary");
      await notes.focus();
      await notes.press("Enter");
      await expect(page.locator(".job-response-details")).toHaveAttribute("open", "");
      await expect(page.locator(".job-response-details .markdown")).toHaveText(advice);
      await expect(page.getByRole("button", { name: "Copy response", exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: "Rate Happy", exact: true })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    });
  });
}

test("an empty job search keeps its guidance visible without a results disclosure", async ({ page }) => {
  const conversation = profileConversation();
  delete conversation.profile;
  conversation.messages.push({ id: "ui-no-jobs", role: "assistant", category: "Jobs", jobs: [], text: "No jobs matched. Try a broader role or another location.", createdAt: conversation.createdAt });
  await page.route("**/api/workspace", route => route.fulfill({ json: {
    conversations: [conversation], status: { ai: true, storage: "supabase", jobs: true, pricing: true },
  } }));
  await page.goto("/");
  await expect(page.locator(".assistant-bubble .markdown")).toContainText("No jobs matched");
  await expect(page.locator(".job-results-summary")).toHaveCount(0);
  await expect(page.locator(".job-response-details")).toHaveCount(0);
});
