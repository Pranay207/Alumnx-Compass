import { request } from "@playwright/test";
import { createServerClient } from "@supabase/ssr";
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";

const base = process.env.COMPASS_TEST_URL || "http://127.0.0.1:3000";
const api = await request.newContext({
  baseURL: base,
  extraHTTPHeaders: { origin: base },
  timeout: 120000,
});
let phase = "own_test_session",
  report;
try {
  const initial = await (await api.get("/api/workspace")).json();
  if (initial.status?.storage !== "supabase" || !initial.status.jobs)
    throw new Error("LiveCloudAndJobsRequired");
  const conversation = await (
    await api.post("/api/conversations", { data: {} })
  ).json();
  const jar = new Map(
    (await api.storageState()).cookies.map((cookie) => [
      cookie.name,
      cookie.value,
    ]),
  );
  const db = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll: () => [...jar].map(([name, value]) => ({ name, value })),
        setAll: (values) =>
          values.forEach((cookie) => jar.set(cookie.name, cookie.value)),
      },
    },
  );
  const owner = await db.auth.getUser();
  if (owner.error || !owner.data.user) throw new Error("TestSessionRequired");
  const feedbackId = randomUUID();
  // This new row belongs only to this synthetic QA guest, never the user's workspace.
  conversation.messages = [
    {
      id: randomUUID(),
      role: "user",
      text: "Synthetic QA question for feedback persistence.",
      createdAt: new Date().toISOString(),
    },
    {
      id: feedbackId,
      role: "assistant",
      text: "Synthetic QA response for concurrent editing checks.",
      category: "Other",
      createdAt: new Date().toISOString(),
    },
  ];
  const seeded = await db
    .from("compass_conversations")
    .update({ data: conversation })
    .eq("id", conversation.id)
    .eq("user_id", owner.data.user.id);
  if (seeded.error) throw new Error("TestSetupFailed");
  phase = "concurrent_reply_feedback_and_profile";
  const requestId = randomUUID();
  const reply = api.post("/api/chat", {
    data: {
      conversationId: conversation.id,
      requestId,
      confirmCreditData: true, // Only this synthetic guest fixture is processed.
      message: "Find React jobs",
    },
  });
  let running = false;
  for (let attempt = 0; attempt < 30; attempt++) {
    const result = await db
      .from("compass_runs")
      .select("status")
      .eq("id", requestId)
      .eq("user_id", owner.data.user.id)
      .maybeSingle();
    if (result.data?.status === "running") {
      running = true;
      break;
    }
    if (result.data?.status === "complete" || result.data?.status === "error")
      break;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  const editedProfile = {
    skills: ["Python", "SQL"],
    experienceYears: 3,
    qualifications: ["B.Tech in Computer Science"],
    targetRole: "Forward Deployed Engineer",
    location: "Hyderabad",
    workMode: "Remote",
  };
  const [feedback, profile, replyResponse] = await Promise.all([
    api.post("/api/feedback", {
      data: {
        conversationId: conversation.id,
        messageId: feedbackId,
        rating: "Happy",
      },
    }),
    api.post("/api/profile", {
      data: { conversationId: conversation.id, profile: editedProfile },
    }),
    reply,
  ]);
  const answer = await replyResponse.json();
  const saved = await (await api.get("/api/workspace")).json();
  const value = saved.conversations.find((item) => item.id === conversation.id);
  const checks = {
    exercisedOverlappingRequests: running,
    updatesAccepted: feedback.ok() && profile.ok(),
    liveReplyCompleted: replyResponse.ok() && answer.run?.status === "complete",
    feedbackSurvivedReply:
      value?.messages.find((message) => message.id === feedbackId)?.feedback ===
      "Happy",
    profileSurvivedReply: isDeepStrictEqual(value?.profile, editedProfile),
    replyAndUsageSurvivedEdits: value?.messages.some(
      (message) =>
        message.id === answer.run?.result?.id &&
        message.jobs?.length > 0 &&
        message.usage?.length > 0,
    ),
    transcriptPreserved: value?.messages.length === 4,
  };
  report = {
    testedAt: new Date().toISOString(),
    passed: Object.values(checks).every(Boolean),
    checks,
    httpStatus: {
      feedback: feedback.status(),
      profile: profile.status(),
      chat: replyResponse.status(),
    },
  };
  if (!report.passed) process.exitCode = 1;
} catch {
  report = { passed: false, failedStep: phase };
  process.exitCode = 1;
} finally {
  await api.dispose();
  console.log(JSON.stringify(report, null, 2));
  if (process.env.COMPASS_CONSISTENCY_REPORT)
    await writeFile(
      process.env.COMPASS_CONSISTENCY_REPORT,
      JSON.stringify(report, null, 2),
    );
}
