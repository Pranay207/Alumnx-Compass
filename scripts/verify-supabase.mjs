import { request, chromium } from "@playwright/test";
import { createServerClient } from "@supabase/ssr";
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";

const base = process.env.COMPASS_TEST_URL || "http://127.0.0.1:3000";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const checks = [];
const contexts = [];
let stage = "configuration",
  browser,
  ownerDb,
  uploadedPath;
function check(ok, name, details = {}) {
  stage = name;
  const result = { name, passed: Boolean(ok), ...details };
  checks.push(result);
  console.log(JSON.stringify(result));
  if (!ok) throw new Error("Connection check failed");
}
async function context() {
  const api = await request.newContext({
    baseURL: base,
    extraHTTPHeaders: { origin: base },
    timeout: 90000,
  });
  contexts.push(api);
  return api;
}
async function database(api) {
  const state = await api.storageState();
  const jar = new Map(
    state.cookies.map((cookie) => [cookie.name, cookie.value]),
  );
  // Auth cookies remain in memory. Never write or print session tokens.
  return createServerClient(url, key, {
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (values) =>
        values.forEach((cookie) => jar.set(cookie.name, cookie.value)),
    },
  });
}
function syntheticPdf() {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >>",
  ];
  let text = "%PDF-1.4\n",
    offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(text));
    text += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = Buffer.byteLength(text);
  text += `xref\n0 4\n0000000000 65535 f \n${offsets
    .slice(1)
    .map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`)
    .join("")}trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(text);
}
try {
  check(
    Boolean(url && key?.startsWith("sb_publishable_")),
    "connection_settings_present",
  );
  const a = await context();
  stage = "guest_sign_in_and_workspace";
  const firstResponse = await a.get("/api/workspace");
  const first = await firstResponse.json();
  check(
    firstResponse.ok() && first.status?.storage === "supabase",
    "guest_sign_in_and_workspace",
    { httpStatus: firstResponse.status() },
  );
  const createdResponse = await a.post("/api/conversations", { data: {} });
  const conversation = await createdResponse.json();
  check(
    createdResponse.ok() && Boolean(conversation.id),
    "conversation_saved_to_cloud",
  );
  const reloaded = await (await a.get("/api/workspace")).json();
  check(
    reloaded.conversations?.some((item) => item.id === conversation.id),
    "conversation_reloaded_from_cloud",
  );

  ownerDb = await database(a);
  const owner = await ownerDb.auth.getUser();
  check(
    !owner.error && owner.data.user?.is_anonymous === true,
    "authenticated_guest_session",
  );
  const b = await context();
  const otherResponse = await b.get("/api/workspace");
  const other = await otherResponse.json();
  check(
    otherResponse.ok() &&
      !other.conversations?.some((item) => item.id === conversation.id),
    "separate_guest_workspace",
  );
  const otherDb = await database(b);
  const hidden = await otherDb
    .from("compass_conversations")
    .select("id")
    .eq("id", conversation.id);
  check(
    !hidden.error && hidden.data.length === 0,
    "other_guest_cannot_read_conversation",
  );
  const blockedUpdate = await otherDb
    .from("compass_conversations")
    .update({ data: { ...conversation, title: "Unauthorised update" } })
    .eq("id", conversation.id)
    .select("id");
  const unchanged = await ownerDb
    .from("compass_conversations")
    .select("data")
    .eq("id", conversation.id)
    .single();
  check(
    (blockedUpdate.error || blockedUpdate.data?.length === 0) &&
      !unchanged.error &&
      unchanged.data.data.title === conversation.title,
    "other_guest_cannot_change_conversation",
  );
  const blockedInsert = await otherDb
    .from("compass_conversations")
    .insert({
      id: randomUUID(),
      user_id: owner.data.user.id,
      data: conversation,
    });
  check(Boolean(blockedInsert.error), "other_guest_cannot_insert_for_owner");
  const unsigned = await fetch(
    url + "/rest/v1/compass_conversations?select=id&limit=1",
    { headers: { apikey: key }, signal: AbortSignal.timeout(15000) },
  );
  check(
    [401, 403].includes(unsigned.status),
    "signed_out_database_access_denied",
  );

  const knowledge = await ownerDb
    .from("compass_knowledge")
    .select("id")
    .limit(1);
  check(!knowledge.error, "knowledge_table_available", {
    populated: Boolean(knowledge.data?.length),
  });
  const attachments = await ownerDb
    .from("compass_attachments")
    .select("id")
    .limit(1);
  check(!attachments.error, "attachment_table_available");
  const expired = await ownerDb.rpc("compass_expire_runs");
  check(!expired.error, "request_expiry_function_available");
  const vector = Array(1536).fill(0);
  vector[0] = 1;
  const matched = await ownerDb.rpc("compass_match_knowledge", {
    query_embedding: vector,
    match_count: 1,
  });
  check(
    !matched.error && Array.isArray(matched.data),
    "vector_function_available",
  );

  stage = "private_resume_storage";
  uploadedPath = `${owner.data.user.id}/${randomUUID()}/connection-check.pdf`;
  const bytes = syntheticPdf();
  const uploaded = await ownerDb.storage
    .from("resumes")
    .upload(uploadedPath, bytes, {
      contentType: "application/pdf",
      upsert: false,
    });
  check(!uploaded.error, "synthetic_pdf_uploaded_privately");
  const downloaded = await ownerDb.storage
    .from("resumes")
    .download(uploadedPath);
  check(
    !downloaded.error && downloaded.data.size === bytes.length,
    "owner_can_read_uploaded_file",
  );
  const forbiddenFile = await otherDb.storage
    .from("resumes")
    .download(uploadedPath);
  check(Boolean(forbiddenFile.error), "other_guest_cannot_read_uploaded_file");
  const publicFile = await fetch(
    url + "/storage/v1/object/public/resumes/" + uploadedPath,
    { signal: AbortSignal.timeout(15000) },
  );
  check(!publicFile.ok, "uploaded_file_not_public");
  const removed = await ownerDb.storage.from("resumes").remove([uploadedPath]);
  check(!removed.error, "synthetic_upload_removed");
  uploadedPath = undefined;

  if (process.argv.includes("--chat")) {
    check(first.status?.ai, "ai_configuration_loaded");
    stage = "cloud_chat";
    const response = await a.post("/api/chat", {
      data: {
        conversationId: conversation.id,
        requestId: randomUUID(),
        message:
          "What are the fees of the AI FDE Accelerator Standard and Placement Support plans?",
      },
    });
    const answer = await response.json();
    const result = answer.run?.result;
    check(
      response.ok() &&
        answer.run?.status === "complete" &&
        !result?.error &&
        /20,060/.test(result?.text ?? "") &&
        /25,000/.test(result?.text ?? "") &&
        result?.sources?.length > 0,
      "cloud_chat_answer_and_sources",
      { httpStatus: response.status() },
    );
    check(
      result.usage?.some(
        (item) =>
          item.stage === "Answer generation" && item.status === "success",
      ) &&
        result.usage?.some(
          (item) =>
            item.stage === "Sentiment evaluation" && item.status === "success",
        ),
      "per_stage_usage_saved",
    );
    const saved = await (await a.get("/api/workspace")).json();
    const savedConversation = saved.conversations.find(
      (item) => item.id === conversation.id,
    );
    check(
      savedConversation?.messages.length === 2,
      "chat_history_reloaded_from_cloud",
    );
    const run = await a.get("/api/runs/" + answer.run.id);
    check(run.ok(), "owner_can_reload_request");
    const blockedRun = await b.get("/api/runs/" + answer.run.id);
    check(blockedRun.status() === 404, "other_guest_cannot_read_request");
    const feedback = await a.post("/api/feedback", {
      data: {
        conversationId: conversation.id,
        messageId: result.id,
        rating: "Happy",
      },
    });
    const feedbackConversation = await feedback.json();
    check(
      feedback.ok() &&
        feedbackConversation.messages?.find((item) => item.id === result.id)
          ?.feedback === "Happy",
      "human_feedback_saved",
    );

    stage = "browser_reload";
    browser = await chromium.launch({ channel: "msedge", headless: true });
    const browserContext = await browser.newContext({
      storageState: await a.storageState(),
      viewport: { width: 1440, height: 960 },
    });
    const page = await browserContext.newPage();
    await page.goto(base);
    await page.locator(".assistant-bubble").waitFor({ timeout: 30000 });
    check(
      /20,060/.test(await page.locator(".assistant-bubble").innerText()),
      "cloud_answer_visible_in_browser",
    );
    await page.locator(".usage-toggle").click();
    await page
      .locator(".usage-panel td")
      .filter({ hasText: "Answer generation" })
      .waitFor();
    check(
      await page
        .locator(".usage-panel td")
        .filter({ hasText: "Sentiment evaluation" })
        .isVisible(),
      "cloud_usage_visible_in_browser",
    );
    await page.reload();
    await page.locator(".assistant-bubble").waitFor({ timeout: 30000 });
    check(
      /25,000/.test(await page.locator(".assistant-bubble").innerText()),
      "cloud_history_survives_browser_reload",
    );
    if (process.env.COMPASS_CLOUD_SCREENSHOT)
      await page.screenshot({
        path: process.env.COMPASS_CLOUD_SCREENSHOT,
        fullPage: true,
      });
  }
} catch {
  process.exitCode = 1;
  console.log(JSON.stringify({ passed: false, failedStep: stage }));
} finally {
  if (uploadedPath && ownerDb)
    await ownerDb.storage
      .from("resumes")
      .remove([uploadedPath])
      .catch(() => {});
  if (browser) await browser.close();
  await Promise.all(contexts.map((api) => api.dispose()));
  const report = {
    testedAt: new Date().toISOString(),
    passed: !process.exitCode && checks.every((item) => item.passed),
    checks,
  };
  if (process.env.COMPASS_CLOUD_REPORT)
    await writeFile(
      process.env.COMPASS_CLOUD_REPORT,
      JSON.stringify(report, null, 2),
    );
  console.log(JSON.stringify({ passed: report.passed, checks: checks.length }));
}
