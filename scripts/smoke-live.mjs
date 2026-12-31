import { request } from "@playwright/test";
import { writeFile } from "node:fs/promises";
const base = process.env.COMPASS_TEST_URL || "http://127.0.0.1:3000";
const api = await request.newContext({
  baseURL: base,
  extraHTTPHeaders: { origin: base },
  timeout: 90000,
});
const checks = [];
try {
  const workspace = await (await api.get("/api/workspace")).json();
  if (!workspace.status?.ai)
    throw new Error("AI configuration is not loaded by the app server.");
  const conversation = await (
    await api.post("/api/conversations", { data: {} })
  ).json();
  const scenarios = [
    {
      label: "program_fees",
      question:
        "What are the fees of the AI FDE Accelerator Standard and Placement Support plans?",
      matches: [/20,060/, /25,000/],
      needsSource: true,
    },
    {
      label: "follow_up",
      question: "What extra support does the second plan include?",
      matches: [/placement/i, /mock interview/i],
      needsSource: true,
    },
    {
      label: "unknown_information",
      question:
        "What is Alumnx's official refund policy and the exact refund deadline? Please don't invent a policy if it is not documented.",
      matches: [
        /not|isn.t|doesn.t|not specified|not provided|not mention|don.t have/i,
      ],
      needsSource: false,
    },
  ];
  for (const scenario of scenarios) {
    const started = Date.now();
    const response = await api.post("/api/chat", {
      data: {
        conversationId: conversation.id,
        requestId: crypto.randomUUID(),
        message: scenario.question,
      },
    });
    const body = await response.json();
    const answer = body.run?.result;
    const check = {
      label: scenario.label,
      ok:
        response.ok() &&
        !answer?.error &&
        scenario.matches.every((regex) => regex.test(answer?.text ?? "")) &&
        (!scenario.needsSource || answer?.sources?.length > 0),
      durationMs: Date.now() - started,
      answer: answer?.text ?? body.error ?? "No answer",
      sources: answer?.sources?.map((source) => source.id) ?? [],
      usage: answer?.usage ?? [],
    };
    checks.push(check);
    console.log(JSON.stringify(check));
    if (!check.ok) break;
  }
  const saved = await (await api.get("/api/workspace")).json();
  const reloaded = saved.conversations.find(
    (value) => value.id === conversation.id,
  );
  checks.push({
    label: "history_reloaded_from_server",
    ok: Boolean(reloaded && reloaded.messages.length === scenarios.length * 2),
  });
  if (process.env.COMPASS_LIVE_REPORT)
    await writeFile(
      process.env.COMPASS_LIVE_REPORT,
      JSON.stringify({ testedAt: new Date().toISOString(), checks }, null, 2),
    );
  const ok = checks.every((check) => check.ok);
  console.log(JSON.stringify({ passed: ok, checks: checks.length }));
  if (!ok) process.exitCode = 1;
} catch (error) {
  console.log(
    JSON.stringify({
      passed: false,
      error:
        error instanceof Error
          ? error.message.replace(/AQ\.[A-Za-z0-9_-]+/g, "[redacted]")
          : "Request failed",
    }),
  );
  process.exitCode = 1;
} finally {
  await api.dispose();
}
