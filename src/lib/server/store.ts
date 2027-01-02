import "server-only";
import { cookies, headers } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Conversation, Run } from "../types";
import { cloudConfigured } from "./config";

export class AppError extends Error {
  constructor(
    public message: string,
    public status = 400,
    public code?: string,
  ) {
    super(message);
  }
}
export type Session = { userId: string; db: SupabaseClient | null };
export async function session(): Promise<Session> {
  const jar = await cookies();
  const localHost = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(
    (await headers()).get("host") ?? "",
  );
  if (cloudConfigured()) {
    const db = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
      {
        cookieOptions: {
          httpOnly: true,
          sameSite: "lax",
          secure: process.env.NODE_ENV === "production" && !localHost,
          path: "/",
          maxAge: 60 * 60 * 24 * 30,
        },
        cookies: {
          getAll: () => jar.getAll(),
          setAll: (values) =>
            values.forEach(({ name, value, options }) =>
              jar.set(name, value, options),
            ),
        },
      },
    );
    const { data } = await db.auth.getUser();
    if (data.user) return { userId: data.user.id, db };
    const anonymous = await db.auth.signInAnonymously();
    if (anonymous.error || !anonymous.data.user)
      throw new AppError(
        "Guest sign-in is unavailable. Enable anonymous sign-ins in Supabase Auth.",
        503,
      );
    return { userId: anonymous.data.user.id, db };
  }
  if (
    (process.env.COMPASS_LOCAL_MODE !== "true" &&
      process.env.NODE_ENV === "production") ||
    !localHost
  ) {
    throw new AppError(
      "Configure Supabase before using Compass outside this computer.",
      503,
    );
  }
  let userId = jar.get("compass-session")?.value;
  if (!userId || !/^[0-9a-f-]{36}$/.test(userId)) {
    userId = randomUUID();
    jar.set("compass-session", userId, {
      httpOnly: true,
      sameSite: "strict",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });
  }
  return { userId, db: null };
}
type LocalState = { conversations: Conversation[]; runs: Run[] };
async function localFile(owner: Session) {
  const dir = path.join(process.cwd(), ".compass", owner.userId);
  await mkdir(dir, { recursive: true });
  return path.join(dir, "workspace.json");
}
async function localRead(owner: Session): Promise<LocalState> {
  try {
    return JSON.parse(await readFile(await localFile(owner), "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT")
      return { conversations: [], runs: [] };
    throw error;
  }
}
const globalStore = globalThis as typeof globalThis & {
  compassLocks?: Map<string, Promise<unknown>>;
};
const locks = (globalStore.compassLocks ??= new Map());
async function localUpdate<T>(
  owner: Session,
  update: (state: LocalState) => T,
) {
  const previous = locks.get(owner.userId) ?? Promise.resolve();
  const pending = previous
    .catch(() => {})
    .then(async () => {
      const file = await localFile(owner),
        state = await localRead(owner);
      const result = update(state);
      const temp = file + "." + randomUUID() + ".tmp";
      await writeFile(temp, JSON.stringify(state), "utf8");
      await rename(temp, file);
      return result;
    });
  locks.set(owner.userId, pending);
  try {
    return await pending;
  } finally {
    if (locks.get(owner.userId) === pending) locks.delete(owner.userId);
  }
}
export async function conversations(owner: Session): Promise<Conversation[]> {
  if (!owner.db)
    return (await localRead(owner)).conversations.sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt),
    );
  const { data, error } = await owner.db
    .from("compass_conversations")
    .select("data")
    .eq("user_id", owner.userId)
    .order("updated_at", { ascending: false });
  if (error)
    throw new AppError(
      "The workspace database is not ready. Apply the included Supabase migration.",
      503,
    );
  return data.map((row) => row.data as Conversation);
}
export async function conversation(owner: Session, id: string) {
  if (owner.db) {
    const { data, error } = await owner.db
      .from("compass_conversations")
      .select("data")
      .eq("id", id)
      .eq("user_id", owner.userId)
      .maybeSingle();
    if (error)
      throw new AppError("Could not load the conversation. Please retry.", 503);
    if (!data) throw new AppError("Conversation not found.", 404);
    return data.data as Conversation;
  }
  const result = (await localRead(owner)).conversations.find(
    (item) => item.id === id,
  );
  if (!result) throw new AppError("Conversation not found.", 404);
  return result;
}
/** Apply a synchronous edit to the latest record, retrying only storage conflicts. */
export async function updateConversation(
  owner: Session,
  id: string,
  edit: (value: Conversation) => void,
): Promise<Conversation> {
  if (!owner.db)
    return localUpdate(owner, (state) => {
      const value = state.conversations.find((item) => item.id === id);
      if (!value) throw new AppError("Conversation not found.", 404);
      edit(value);
      value.updatedAt = new Date(
        Math.max(Date.now(), Date.parse(value.updatedAt) + 1),
      ).toISOString();
      return value;
    });
  for (let attempt = 0; attempt < 4; attempt++) {
    const { data, error } = await owner.db
      .from("compass_conversations")
      .select("data,updated_at")
      .eq("id", id)
      .eq("user_id", owner.userId)
      .maybeSingle();
    if (error)
      throw new AppError(
        "Could not load the latest conversation. Please retry.",
        503,
      );
    if (!data) throw new AppError("Conversation not found.", 404);
    const value = data.data as Conversation;
    edit(value);
    value.updatedAt = new Date(
      Math.max(Date.now(), Date.parse(data.updated_at) + 1),
    ).toISOString();
    const changed = await owner.db
      .from("compass_conversations")
      .update({ data: value, updated_at: value.updatedAt })
      .eq("id", id)
      .eq("user_id", owner.userId)
      .eq("updated_at", data.updated_at)
      .select("id")
      .maybeSingle();
    if (changed.error)
      throw new AppError("Could not save the conversation. Please retry.", 503);
    if (changed.data) return value;
  }
  throw new AppError(
    "The conversation changed at the same time. Please retry your change.",
    409,
  );
}
export async function saveConversation(owner: Session, value: Conversation) {
  value.updatedAt = new Date().toISOString();
  if (!owner.db)
    return localUpdate(owner, (state) => {
      const index = state.conversations.findIndex(
        (item) => item.id === value.id,
      );
      if (index >= 0) state.conversations[index] = value;
      else state.conversations.push(value);
    });
  const { error } = await owner.db.from("compass_conversations").upsert({
    id: value.id,
    user_id: owner.userId,
    data: value,
    updated_at: value.updatedAt,
  });
  if (error)
    throw new AppError("Could not save the conversation. Please retry.", 503);
}
export async function assertConversationIdle(owner: Session, id: string) {
  const now = new Date().toISOString();
  if (!owner.db) {
    if ((await localRead(owner)).runs.some(run => run.conversationId === id && run.status === "running" && run.expiresAt > now)) {
      throw new AppError("Wait for the current reply to finish before deleting this conversation.", 409);
    }
    return;
  }
  const { data, error } = await owner.db.from("compass_runs").select("id")
    .eq("user_id", owner.userId).eq("conversation_id", id).eq("status", "running").gt("expires_at", now);
  if (error) throw new AppError("Could not check the conversation. Please retry.", 503);
  if (data.length) throw new AppError("Wait for the current reply to finish before deleting this conversation.", 409);
}

export async function deleteConversationRecord(owner: Session, id: string) {
  if (!owner.db) return localUpdate(owner, state => {
    if (state.runs.some(run => run.conversationId === id && run.status === "running" && run.expiresAt > new Date().toISOString())) {
      throw new AppError("Wait for the current reply to finish before deleting this conversation.", 409);
    }
    if (!state.conversations.some(value => value.id === id)) throw new AppError("Conversation not found.", 404);
    state.conversations = state.conversations.filter(value => value.id !== id);
    state.runs = state.runs.filter(run => run.conversationId !== id);
  });
  await assertConversationIdle(owner, id);
  const { data, error } = await owner.db.from("compass_conversations").delete()
    .eq("id", id).eq("user_id", owner.userId).select("id");
  if (error) throw new AppError("Could not delete the conversation. Please retry.", 503);
  if (!data.length) throw new AppError("Conversation not found.", 404);
}
export async function getRun(
  owner: Session,
  id: string,
): Promise<Run | undefined> {
  if (!owner.db) {
    const run = (await localRead(owner)).runs.find((item) => item.id === id);
    if (run?.status === "running" && run.expiresAt < new Date().toISOString()) {
      run.status = "error";
      run.error = "This request expired. Send the question again.";
      await saveRun(owner, run);
    }
    return run;
  }
  const { data, error } = await owner.db
    .from("compass_runs")
    .select("data")
    .eq("id", id)
    .eq("user_id", owner.userId)
    .maybeSingle();
  if (error) throw new AppError("Could not load request status.", 503);
  const run = data?.data as Run | undefined;
  if (run?.status === "running" && run.expiresAt < new Date().toISOString()) {
    run.status = "error";
    run.error = "This request expired. Send the question again.";
    await saveRun(owner, run);
  }
  return run;
}
export async function claimRun(owner: Session, value: Run): Promise<Run> {
  if (!owner.db)
    return localUpdate(owner, (state) => {
      const existing = state.runs.find((item) => item.id === value.id);
      if (existing) return existing;
      const busy = state.runs.find(
        (item) =>
          item.conversationId === value.conversationId &&
          item.status === "running" &&
          item.expiresAt > new Date().toISOString(),
      );
      if (busy)
        throw new AppError(
          "A reply is already being prepared in this conversation.",
          409,
        );
      state.runs.push(value);
      return value;
    });
  await owner.db.rpc("compass_expire_runs");
  const { error } = await owner.db.from("compass_runs").insert({
    id: value.id,
    user_id: owner.userId,
    conversation_id: value.conversationId,
    status: value.status,
    expires_at: value.expiresAt,
    data: value,
  });
  if (error) {
    const existing = await getRun(owner, value.id);
    if (existing) return existing;
    throw new AppError(
      "A reply is already being prepared, or the request store is unavailable.",
      409,
    );
  }
  return value;
}
export async function saveRun(owner: Session, value: Run) {
  if (!owner.db)
    return localUpdate(owner, (state) => {
      const i = state.runs.findIndex((item) => item.id === value.id);
      if (i >= 0) state.runs[i] = value;
    });
  const { error } = await owner.db
    .from("compass_runs")
    .update({ status: value.status, data: value })
    .eq("id", value.id)
    .eq("user_id", owner.userId);
  if (error) throw new AppError("Could not save request status.", 503);
}
export function apiError(error: unknown) {
  if (error instanceof AppError)
    return Response.json({ error: error.message, ...(error.code ? { code: error.code } : {}) }, { status: error.status });
  if (error instanceof SyntaxError)
    return Response.json(
      { error: "The request could not be read." },
      { status: 400 },
    );
  if (error instanceof Error && error.name === "ZodError")
    return Response.json(
      { error: "Please check the submitted fields." },
      { status: 400 },
    );
  // Provider messages can contain personal URLs or keys. Never return or log them.
  console.error(
    "Compass request failed:",
    error instanceof Error ? error.name : "UnknownError",
  );
  return Response.json(
    {
      error:
        "Something went wrong. Your saved conversations are still available.",
    },
    { status: 500 },
  );
}
export async function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  let valid = false;
  try {
    const url = new URL(origin ?? "");
    valid = ["http:", "https:"].includes(url.protocol) && url.host === host;
  } catch {
    /* Missing or invalid browser origin. */
  }
  if (!valid) throw new AppError("This request must come from Compass.", 403);
}
