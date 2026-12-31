import { request } from "@playwright/test";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
const base = "http://127.0.0.1:3000";
const api = await request.newContext({
  baseURL: base,
  extraHTTPHeaders: { origin: base },
  timeout: 90000,
});
try {
  const workspace = await (await api.get("/api/workspace")).json();
  if (workspace.status.storage !== "local")
    throw new Error("This synthetic fixture is restricted to local storage.");
  const conversation = await (
    await api.post("/api/conversations", { data: {} })
  ).json();
  const state = await api.storageState();
  const owner = state.cookies.find(
    (cookie) => cookie.name === "compass-session",
  )?.value;
  if (!owner || !/^[0-9a-f-]{36}$/.test(owner))
    throw new Error("Missing test session.");
  const file = path.join(process.cwd(), ".compass", owner, "workspace.json");
  const saved = JSON.parse(await readFile(file, "utf8"));
  const fixture = saved.conversations.find(
    (value) => value.id === conversation.id,
  );
  fixture.messages = [
    {
      id: crypto.randomUUID(),
      role: "user",
      text: "I have exactly 4 years of React experience. My target role is Forward Deployed Engineer. I can attend only evening classes.",
      createdAt: new Date().toISOString(),
    },
  ];
  for (let i = 0; i < 10; i++) {
    fixture.messages.push({
      id: crypto.randomUUID(),
      role: "assistant",
      text: "We can explore the programs in the supplied Alumnx document.",
      createdAt: new Date().toISOString(),
    });
    fixture.messages.push({
      id: crypto.randomUUID(),
      role: "user",
      text: "Keep that in mind while we explore the curriculum.",
      createdAt: new Date().toISOString(),
    });
  }
  await writeFile(file, JSON.stringify(saved));
  const result = await (
    await api.post("/api/chat", {
      data: {
        conversationId: conversation.id,
        requestId: crypto.randomUUID(),
        message:
          "Recall my years of React experience, my target role, and when I am available for classes.",
      },
    })
  ).json();
  const answer = result.run?.result;
  const memoryCall = answer?.usage?.find(
    (row) => row.stage === "Conversation memory",
  );
  const first =
    !answer?.error &&
    /4|four/i.test(answer?.text ?? "") &&
    /forward deployed|fde/i.test(answer.text) &&
    /evening/i.test(answer.text) &&
    Boolean(result.conversation?.summary) &&
    memoryCall?.status === "success";
  const reloaded = await (await api.get("/api/workspace")).json();
  const persisted = reloaded.conversations.find(
    (value) => value.id === conversation.id,
  );
  console.log(
    JSON.stringify({
      passed: first && persisted?.summary === result.conversation?.summary,
      answer: answer?.text,
      cursor: persisted?.memoryThrough,
      memory: persisted?.summary,
      usage: answer?.usage,
    }),
  );
  if (!first) process.exitCode = 1;
} catch {
  console.log(
    JSON.stringify({
      passed: false,
      error: "Long-memory check could not complete.",
    }),
  );
  process.exitCode = 1;
} finally {
  await api.dispose();
}
