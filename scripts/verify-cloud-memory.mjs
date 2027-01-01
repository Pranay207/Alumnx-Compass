import { request } from "@playwright/test";
import { createServerClient } from "@supabase/ssr";
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
const base = process.env.COMPASS_TEST_URL || "http://127.0.0.1:3000";
const api = await request.newContext({
  baseURL: base,
  extraHTTPHeaders: { origin: base },
  timeout: 120000,
});
let phase = "cloud_session",
  returned,
  fixtureId;
try {
  const workspace = await (await api.get("/api/workspace")).json();
  if (workspace.status?.storage !== "supabase")
    throw new Error("Cloud storage required");
  const conversation = await (
    await api.post("/api/conversations", { data: {} })
  ).json();
  fixtureId = conversation.id;
  const state = await api.storageState();
  const jar = new Map(
    state.cookies.map((cookie) => [cookie.name, cookie.value]),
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
  if (owner.error || !owner.data.user)
    throw new Error("Guest session unavailable");
  // Only seed a newly created conversation owned by this synthetic test session.
  conversation.messages = [
    {
      id: randomUUID(),
      role: "user",
      text: "I have exactly 4 years of React experience. My target role is Forward Deployed Engineer. I can attend classes only in the evening.",
      createdAt: new Date().toISOString(),
    },
  ];
  for (let index = 0; index < 10; index++) {
    conversation.messages.push({
      id: randomUUID(),
      role: "assistant",
      text: "We can explore the supplied Alumnx programs.",
      createdAt: new Date().toISOString(),
    });
    conversation.messages.push({
      id: randomUUID(),
      role: "user",
      text: "Keep my experience, target role and availability in mind.",
      createdAt: new Date().toISOString(),
    });
  }
  const updated = await db
    .from("compass_conversations")
    .update({ data: conversation })
    .eq("id", conversation.id)
    .eq("user_id", owner.data.user.id);
  if (updated.error) throw new Error("Synthetic conversation setup failed");
  phase = "long_conversation_memory";
  const response = await api.post("/api/chat", {
    data: {
      conversationId: conversation.id,
      requestId: randomUUID(),
      confirmCreditData: true, // This isolated conversation contains synthetic QA statements only.
      message:
        "Recall my years of React experience, my target role, and when I am available for classes.",
    },
  });
  const result = await response.json();
  const answer = result.run?.result;
  const saved = await (await api.get("/api/workspace")).json();
  const persisted = saved.conversations.find(
    (item) => item.id === conversation.id,
  );
  const memoryCall = answer?.usage?.filter(
    (row) => row.stage === "Conversation memory",
  ).at(-1);
  returned = {
    testedAt: new Date().toISOString(),
    passed:
      response.ok() &&
      !answer?.error &&
      /4|four/i.test(answer?.text ?? "") &&
      /forward deployed|FDE/i.test(answer?.text ?? "") &&
      /evening/i.test(answer?.text ?? "") &&
      Boolean(persisted?.summary) &&
      memoryCall?.status === "success" &&
      persisted?.memoryThrough > 0 &&
      persisted?.messages.length === 23,
    memorySource: persisted?.memorySource,
    modelMemorySucceeded: memoryCall?.status === "success",
    memoryPersisted: Boolean(persisted?.summary),
    memoryCursor: persisted?.memoryThrough,
    transcriptMessages: persisted?.messages.length,
    answer: answer?.text,
    stages: answer?.usage?.map((row) => ({
      stage: row.stage,
      status: row.status,
      input: row.input,
      output: row.output,
    })),
  };
  console.log(JSON.stringify(returned, null, 2));
  if (!returned.passed) process.exitCode = 1;
} catch {
  returned = { passed: false, failedStep: phase };
  console.log(JSON.stringify(returned));
  process.exitCode = 1;
} finally {
  if (fixtureId) {
    const removed = await api.delete("/api/conversations/" + fixtureId).catch(() => null);
    returned.fixtureRemoved = Boolean(removed?.ok());
    if (!returned.fixtureRemoved) { returned.passed = false; process.exitCode = 1; }
  }
  await api.dispose();
  if (process.env.COMPASS_MEMORY_REPORT)
    await writeFile(
      process.env.COMPASS_MEMORY_REPORT,
      JSON.stringify(returned, null, 2),
    );
}
