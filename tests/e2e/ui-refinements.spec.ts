import { test, expect } from "@playwright/test";
import type { Conversation } from "../../src/lib/types";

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
      if (!await panel.isVisible()) await page.getByRole("button", { name: "Toggle career profile", exact: true }).click();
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
      await panel.getByRole("button", { name: "Show all 70 skills", exact: true }).click();
      await expect(panel.locator(".profile-skills .skill")).toHaveCount(70);
      await panel.locator(".profile-body").evaluate(element => { element.scrollTop = element.scrollHeight; });
      await expect(matching).toBeInViewport({ ratio: 1 });
      await expect(close).toBeInViewport({ ratio: 1 });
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
