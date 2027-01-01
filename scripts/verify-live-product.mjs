import { request, chromium } from "@playwright/test";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";

const base = process.env.COMPASS_TEST_URL || "http://127.0.0.1:3000";
const scope =
  process.argv.find((item) => item.startsWith("--scope="))?.slice(8) || "all";
const api = await request.newContext({
  baseURL: base,
  extraHTTPHeaders: { origin: base },
  timeout: 120000,
});
const checks = [];
const uploads = [];
const createdConversations = [];
const knowledgeMetadata = JSON.parse(
  await readFile(
    path.join(process.cwd(), "data", "knowledge-source.json"),
    "utf8",
  ),
);
let phase = "workspace",
  browser;
function check(ok, name, details = {}) {
  phase = name;
  const result = { name, passed: Boolean(ok), ...details };
  checks.push(result);
  console.log(JSON.stringify(result));
  if (!ok) throw new Error("Product check failed");
}
async function newConversation() {
  const response = await api.post("/api/conversations", { data: {} });
  const body = await response.json();
  check(response.ok() && Boolean(body.id), "new_cloud_conversation");
  createdConversations.push(body.id);
  return body;
}
async function chat(id, message) {
  const response = await api.post("/api/chat", {
    // Every fixture in this isolated workspace is synthetic and non-confidential.
    data: { conversationId: id, requestId: randomUUID(), message, confirmCreditData: true },
  });
  const body = await response.json();
  check(
    response.ok() &&
      body.run?.status === "complete" &&
      !body.run?.result?.error,
    "chat_request_complete",
    {
      httpStatus: response.status(),
      runStatus: body.run?.status,
      error:
        body.error ??
        (body.run?.result?.error ? body.run.result.text : undefined),
      stages: body.run?.result?.usage?.map((row) => ({
        stage: row.stage,
        model: row.model,
        status: row.status,
        input: row.input,
        output: row.output,
        duration: row.duration,
      })),
    },
  );
  return body;
}
try {
  const response = await api.get("/api/workspace");
  const workspace = await response.json();
  check(
    response.ok() &&
      workspace.status?.storage === "supabase" &&
      workspace.status?.ai,
    "live_cloud_workspace",
  );
  const authCookies = (await api.storageState()).cookies.filter((cookie) =>
    cookie.name.includes("-auth-token"),
  );
  check(
    authCookies.length > 0 && authCookies.every((cookie) => cookie.httpOnly),
    "cloud_session_cookies_are_http_only",
  );
  if (scope === "all" || scope === "chat") {
    const conversation = await newConversation();
    const result = await chat(
      conversation.id,
      "I finish work in the evening. When can I join the weekday teaching sessions?",
    );
    const answer = result.run.result;
    check(
      answer.retrieval?.method === "hybrid" && answer.retrieval.chunks <= 5,
      "chat_uses_live_hybrid_search",
    );
    check(
      /9(?::00)?\s*(?:PM|p\.m\.)?\s*(?:to|-|–|—)\s*10(?::00)?\s*(?:PM|p\.m\.)/i.test(
        answer.text,
      ) &&
        answer.sources?.some(
          (source) => source.url === knowledgeMetadata.sourceUrl,
        ),
      "paraphrased_answer_has_correct_time_and_sources",
      {
        answer: answer.text,
        sourceIds: answer.sources?.map((source) => source.id),
      },
    );
    const embedding = answer.usage?.find(
      (row) => row.stage === "Query embedding",
    );
    check(
      embedding?.status === "success" && embedding.output === 0 &&
        ((embedding.input > 0 && embedding.cost > 0) ||
          (workspace.status.creditGateway === true && embedding.input === null && embedding.cost === null)) &&
        embedding.rate?.input === 0.15,
      "embedding_usage_is_reported_or_explicitly_unavailable",
    );
    const followup = await chat(
      conversation.id,
      "What are the Standard and Placement Support plan fees for that program?",
    );
    check(
      /20,060/.test(followup.run.result.text) &&
        /25,000/.test(followup.run.result.text),
      "followup_uses_conversation_context",
    );
    const unknown = await chat(
      conversation.id,
      "What is the official refund policy and exact refund deadline? Say if it is not documented.",
    );
    check(
      /not (?:found|documented|provided|available|specified|mention)|do(?:es)? not (?:have|include|contain|specify|mention)|could(?:n.t| not) find|isn.t (?:provided|documented|specified)/i.test(
        unknown.run.result.text,
      ),
      "undocumented_policy_is_not_invented",
    );
    const eligibility = await chat(
      conversation.id,
      "Which graduation years are eligible for the FDE Talent Hunt?",
    );
    check(
      /2026/.test(eligibility.run.result.text) &&
        /earlier|before/i.test(eligibility.run.result.text) &&
        eligibility.run.result.sources?.length > 0,
      "current_graduation_eligibility_is_cited",
      { answer: eligibility.run.result.text },
    );
    const timeline = await chat(
      conversation.id,
      "What are the official FDE Talent Hunt launch date and time, and the intern announcement date?",
    );
    check(
      /\b(?:29\s+Dec(?:ember)?|Dec(?:ember)?\s+29)\b/i.test(
        timeline.run.result.text,
      ) &&
        /11(?::00)?\s*AM/i.test(timeline.run.result.text) &&
        /\b(?:7\s+Jan(?:uary)?|Jan(?:uary)?\s+7)\b/i.test(
          timeline.run.result.text,
        ) &&
        !/conflict|different dates|28\s+Dec|6\s+Jan/i.test(
          timeline.run.result.text,
        ),
      "current_event_dates_do_not_invent_a_source_conflict",
      { answer: timeline.run.result.text },
    );
    const rating = await api.post("/api/feedback", {
      data: {
        conversationId: conversation.id,
        messageId: answer.id,
        rating: "Happy",
      },
    });
    check(rating.ok(), "human_rating_saved");
    const saved = await (await api.get("/api/workspace")).json();
    check(
      saved.conversations.find((item) => item.id === conversation.id)?.messages
        .length === 10,
      "hybrid_chat_and_followups_persist",
    );
  }
  if (scope === "all" || scope === "resume") {
    for (const extension of ["pdf", "docx"]) {
      phase = "resume_" + extension;
      const conversation = await newConversation();
      const name = "synthetic-resume." + extension;
      const bytes = await readFile(
        path.join(process.cwd(), "tests", "fixtures", name),
      );
      const signedResponse = await api.post("/api/uploads/sign", {
        data: { name, size: bytes.length },
      });
      const signed = await signedResponse.json();
      check(
        signedResponse.ok() && signed.signedUrl && signed.id,
        extension + "_private_upload_signed",
      );
      uploads.push(signed.id);
      const uploaded = await fetch(signed.signedUrl, {
        method: "PUT",
        headers: {
          "Content-Type":
            extension === "pdf"
              ? "application/pdf"
              : "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          "x-upsert": "false",
        },
        body: bytes,
      });
      check(uploaded.ok, extension + "_signed_upload_completed", {
        httpStatus: uploaded.status,
      });
      const analysisResponse = await api.post("/api/resume", {
        data: { conversationId: conversation.id, attachmentId: signed.id, confirmCreditData: true },
      });
      const analysed = await analysisResponse.json();
      check(
        analysisResponse.ok() && Boolean(analysed.profile),
        extension + "_profile_extracted",
        {
          httpStatus: analysisResponse.status(),
          error: analysisResponse.ok() ? undefined : analysed.error,
        },
      );
      const profile = analysed.profile;
      check(
        profile.experienceYears === 3 &&
          profile.skills.some((skill) => /typescript/i.test(skill)) &&
          profile.skills.some((skill) => /python/i.test(skill)) &&
          profile.qualifications.some((item) => /computer science/i.test(item)),
        extension + "_explicit_resume_evidence_preserved",
      );
      check(
        analysed.messages.some((message) =>
          !message.preview && message.usage?.some(
            (row) =>
              row.stage === "Resume extraction" &&
              row.status === "success" && row.input > 0,
          ),
        ),
        extension + "_analysis_usage_saved",
      );
      const edited = await api.post("/api/profile", {
        data: {
          conversationId: conversation.id,
          profile: {
            ...profile,
            targetRole: "AI Engineer",
            workMode: "Remote",
          },
        },
      });
      const editedBody = await edited.json();
      check(
        edited.ok() && editedBody.profile.workMode === "Remote",
        extension + "_profile_is_editable",
      );
      const deleted = await api.delete("/api/attachments/" + signed.id);
      check(deleted.ok(), extension + "_raw_upload_deleted");
      uploads.splice(uploads.indexOf(signed.id), 1);
      const afterDeletion = await (await api.get("/api/workspace")).json();
      const cleaned = afterDeletion.conversations.find(
        (item) => item.id === conversation.id,
      );
      check(
        cleaned &&
          !cleaned.profile &&
          cleaned.messages.every((message) => !message.attachment),
        extension + "_profile_and_attachment_reference_removed",
      );
    }
    const invalid = await api.post("/api/uploads/sign", {
      data: { name: "not-a-resume.exe", size: 100 },
    });
    check(invalid.status() === 400, "unsupported_upload_rejected");
    const oversized = await api.post("/api/uploads/sign", {
      data: { name: "too-large.pdf", size: 6 * 1024 * 1024 },
    });
    check(oversized.status() === 400, "oversized_upload_rejected");
  }
  if (scope === "all" || scope === "jobs") {
    check(workspace.status.jobs, "personal_jobs_mcp_configured");
    const conversation = await newConversation();
    const keyword = await chat(conversation.id, "Find React jobs");
    check(
      keyword.run.result.jobs?.length > 0 &&
        keyword.run.result.jobs.every((job) =>
          job.url.startsWith("https://alumnx.com/jobs/"),
        ),
      "live_keyword_jobs_with_original_urls",
    );
    check(
      keyword.run.result.jobs.every((job) => job.score === null),
      "keyword_search_does_not_claim_a_personal_fit_score",
    );
    const bytes = await readFile(
      path.join(process.cwd(), "tests/fixtures/synthetic-resume.docx"),
    );
    const signed = await (
      await api.post("/api/uploads/sign", {
        data: { name: "synthetic-resume.docx", size: bytes.length },
      })
    ).json();
    check(
      Boolean(signed.signedUrl && signed.id),
      "job_resume_private_upload_signed",
    );
    uploads.push(signed.id);
    const uploaded = await fetch(signed.signedUrl, {
      method: "PUT",
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "x-upsert": "false",
      },
      body: bytes,
    });
    check(uploaded.ok, "job_resume_uploaded");
    const response = await api.post("/api/resume", {
      data: { conversationId: conversation.id, attachmentId: signed.id, confirmCreditData: true },
    });
    const analysed = await response.json();
    check(
      response.ok() && analysed.profile?.skills.length > 0,
      "job_resume_profile_ready",
    );
    const edited = await api.post("/api/profile", {
      data: {
        conversationId: conversation.id,
        profile: {
          ...analysed.profile,
          targetRole: "AI Engineer",
          location: "",
          workMode: "",
        },
      },
    });
    check(edited.ok(), "job_search_preferences_saved");
    const matched = await chat(
      conversation.id,
      "Find matching jobs for my resume",
    );
    const jobs = matched.run.result.jobs ?? [];
    check(
      jobs.length > 0 &&
        jobs.every((job) => job.url.startsWith("https://alumnx.com/jobs/")),
      "live_resume_jobs_with_original_urls",
    );
    check(
      jobs.every(
        (job, index) => !index || jobs[index - 1].score >= job.score,
      ) &&
        jobs.some((job) => job.matched.length > 0) &&
        jobs.some((job) => job.gaps.length > 0),
      "real_resume_matches_are_ranked_and_explained",
    );
    browser = await chromium.launch({ channel: "msedge", headless: true });
    const context = await browser.newContext({
      storageState: await api.storageState(),
      viewport: { width: 1440, height: 960 },
    });
    const page = await context.newPage();
    await page.goto(base);
    await page.locator(".job-card").first().waitFor({ timeout: 30000 });
    const originalLinks = await page
      .locator(".job-link")
      .evaluateAll((links) => links.map((link) => link.getAttribute("href")));
    check(
      jobs.every((job) => originalLinks.includes(job.url)),
      "real_job_cards_show_the_portals_exact_links",
    );
    if (process.env.COMPASS_JOBS_SCREENSHOT)
      await page.screenshot({
        path: process.env.COMPASS_JOBS_SCREENSHOT,
        fullPage: true,
      });
    await browser.close();
    browser = undefined;
  }
  if (scope === "all" || scope === "chat" || scope === "analytics") {
    phase = "browser_analytics";
    browser = await chromium.launch({ channel: "msedge", headless: true });
    const context = await browser.newContext({
      storageState: await api.storageState(),
      viewport: { width: 1440, height: 960 },
    });
    const page = await context.newPage();
    await page.goto(base + "/analytics");
    await page
      .getByRole("heading", { name: "Every conversation, understood." })
      .waitFor({ timeout: 30000 });
    if (scope === "all" || scope === "chat") {
      await page.getByText("100%", { exact: true }).waitFor({ timeout: 15000 });
      check(
        (await page.getByText("Human Provided", { exact: true }).isVisible()) &&
          (await page.getByText("AI Evaluated", { exact: true }).isVisible()),
        "analytics_separates_human_and_ai_feedback",
      );
      check(
        (await page.locator(".conversation-table tbody tr").count()) > 0,
        "conversation_analytics_visible",
      );
      await page
        .getByRole("button", { name: /View usage for I finish work/ })
        .first()
        .click();
      await page
        .locator(".usage-panel td")
        .filter({ hasText: "Query embedding" })
        .first()
        .waitFor();
      check(
        await page
          .locator(".usage-panel td")
          .filter({ hasText: "Sentiment evaluation" })
          .first()
          .isVisible(),
        "conversation_cost_includes_all_model_stages",
      );
      await page.getByRole("button", { name: "Close dialog" }).click();
    }
    if (process.env.COMPASS_PRODUCT_SCREENSHOT)
      await page.screenshot({
        path: process.env.COMPASS_PRODUCT_SCREENSHOT,
        fullPage: true,
      });
    await page.setViewportSize({ width: 390, height: 844 });
    check(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
      "analytics_mobile_layout_fits",
    );
  }
} catch {
  console.log(JSON.stringify({ passed: false, failedStep: phase }));
  process.exitCode = 1;
} finally {
  let cleaned = true;
  for (const id of uploads)
    await api.delete("/api/attachments/" + id).then(response => {
      if (!response.ok() && response.status() !== 404) cleaned = false;
    }).catch(() => { cleaned = false; });
  for (const id of createdConversations)
    await api.delete("/api/conversations/" + id).then(response => {
      if (!response.ok() && response.status() !== 404) cleaned = false;
    }).catch(() => { cleaned = false; });
  checks.push({ name: "isolated_product_fixtures_removed", passed: cleaned });
  if (!cleaned) process.exitCode = 1;
  if (browser) await browser.close();
  await api.dispose();
  const report = {
    testedAt: new Date().toISOString(),
    scope,
    passed: !process.exitCode && checks.every((item) => item.passed),
    checks,
  };
  if (process.env.COMPASS_PRODUCT_REPORT)
    await writeFile(
      process.env.COMPASS_PRODUCT_REPORT,
      JSON.stringify(report, null, 2),
    );
  console.log(JSON.stringify({ passed: report.passed, checks: checks.length }));
}
