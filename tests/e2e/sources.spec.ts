import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { parseKnowledge, timelineSource } from "../../src/lib/knowledge";

test("source passages keep program fees readable and open the correct document in a separate tab", async ({ page, context }) => {
  const program = parseKnowledge(readFileSync(path.join(process.cwd(), "data/alumnx-knowledge.txt"), "utf8"))
    .find(source => source.id === "KB-3-1")!;
  const now = new Date().toISOString();
  await page.route("**/api/workspace", route => route.fulfill({ json: {
    status: { storage: "local", ai: false, jobs: false, pricing: true },
    conversations: [{ id: "source-reader-fixture", title: "Program sources", createdAt: now, updatedAt: now,
      messages: [{ id: "source-answer", role: "assistant", text: "Review the program guide and Talent Hunt dates below.", createdAt: now,
        sources: [program, timelineSource] }],
    }],
  } }));
  await context.route("https://docs.google.com/document/**", route => route.fulfill({
    contentType: "text/html", body: "<title>Source document test</title><p>Document navigation fixture.</p>",
  }));
  await page.goto("/");
  const card = page.getByRole("button", { name: /Our programs and curriculum/ });
  await card.click();
  let dialog = page.getByRole("dialog", { name: "Our programs and curriculum", exact: true });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("region", { name: "Source passage" })).toContainText("We run three offerings");
  const rows = dialog.getByRole("row");
  await expect(rows).toHaveCount(4);
  await expect(rows.filter({ hasText: "AI FDE Accelerator (Standard)" })).toContainText("₹20,060 incl. GST");
  await expect(rows.filter({ hasText: "AI FDE Accelerator with Placement Support" })).toContainText("₹25,000 incl. GST");
  await expect(rows.filter({ hasText: "Personalised AI Mentorship" })).toContainText("₹1,25,000");
  const programLink = dialog.getByRole("link", { name: "Open program guide", exact: true });
  await expect(programLink).toHaveAttribute("href", program.url);
  const popupPromise = page.waitForEvent("popup");
  await programLink.click();
  const popup = await popupPromise;
  await expect(popup).toHaveURL(program.url);
  await popup.close();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);

  await page.getByRole("button", { name: /official dates and eligibility/ }).click();
  dialog = page.getByRole("dialog", { name: timelineSource.title, exact: true });
  await expect(dialog).toContainText("FDE Talent Hunt participant guide");
  await expect(dialog.getByRole("link", { name: "Open Talent Hunt brief", exact: true })).toHaveAttribute("href", timelineSource.url);
  await dialog.getByRole("button", { name: "Close dialog", exact: true }).click();

  await page.setViewportSize({ width: 360, height: 640 });
  await card.click();
  dialog = page.getByRole("dialog", { name: "Our programs and curriculum", exact: true });
  const passage = dialog.getByRole("region", { name: "Source passage" });
  await passage.focus();
  await page.keyboard.press("End");
  await expect.poll(async () => passage.evaluate(element => element.scrollTop > 0)).toBe(true);
  await expect(dialog.getByRole("link", { name: "Open program guide", exact: true })).toBeInViewport();
  expect(await dialog.evaluate(element => {
    const box = element.getBoundingClientRect();
    return box.top >= 0 && box.bottom <= innerHeight && box.left >= 0 && box.right <= innerWidth;
  })).toBe(true);
  expect(await passage.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
});
