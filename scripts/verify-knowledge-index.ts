import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { parseKnowledge, timelineSource } from "../src/lib/knowledge";
import {
  EMBEDDING_MODEL,
  contentHash,
  indexVersion,
  normalizeEmbedding,
  sha256,
} from "../src/lib/knowledge-index";
import { embedTexts } from "../src/lib/server/embeddings";
import { words } from "../src/lib/domain";

const cases: { question: string; evidence: RegExp }[] = [
  {
    question:
      "I finish work in the evening. When can I join the weekday teaching sessions?",
    evidence: /9 to 10 PM/,
  },
  {
    question:
      "I am an executive with years of experience and want one-to-one AI coaching. What would that cost?",
    evidence: /1,25,000/,
  },
  {
    question: "Will completing the course guarantee that I am hired?",
    evidence: /do not guarantee a job/,
  },
  {
    question:
      "Have you built a system that books appointments for animal doctors over messaging?",
    evidence: /appointment.*|vet clinic/i,
  },
  {
    question:
      "Is there an example of a tool that answers questions across a large collection of research documents?",
    evidence: /hundreds of PDFs/,
  },
  {
    question: "What did your founder study before starting Alumnx?",
    evidence: /IIT Guwahati/,
  },
  {
    question: "Which graduation years are eligible for the FDE Talent Hunt?",
    evidence: /graduates of 2026 or earlier/,
  },
  {
    question: "When will the FDE Talent Hunt interns be announced?",
    evidence: /7 January/,
  },
];
async function main() {
  const local = process.argv.includes("--local");
  let phase = "read_index";
  try {
    const text = await readFile(
      path.join(process.cwd(), "data", "alumnx-knowledge.txt"),
      "utf8",
    );
    const sources = [...parseKnowledge(text), timelineSource];
    const version = indexVersion(sources);
    const directory = path.join(process.cwd(), ".compass", "index");
    let db: SupabaseClient | undefined;
    if (!local) {
      phase = "cloud_index_readiness";
      db = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
        { auth: { persistSession: false, autoRefreshToken: false } },
      );
      const auth = await db.auth.signInAnonymously();
      if (auth.error) throw new Error("GuestSignInUnavailable");
      const state = await db
        .from("compass_knowledge")
        .select("id,content_hash")
        .eq("index_version", version)
        .eq("embedding_model", EMBEDDING_MODEL)
        .not("embedding", "is", null);
      const rows = state.data ?? [];
      if (
        state.error ||
        rows.length !== 25 ||
        !sources.every((source) =>
          rows.some(
            (row) =>
              row.id === source.id && row.content_hash === contentHash(source),
          ),
        )
      )
        throw new Error("KnowledgeIndexNotInstalled");
    }
    const queryCachePath = path.join(
      directory,
      "verification-query-vectors.json",
    );
    const queryVersion = sha256(
      JSON.stringify([EMBEDDING_MODEL, cases.map((item) => item.question)]),
    );
    let queryVectors: number[][];
    let cached: { version?: string; vectors?: number[][] } = {};
    try {
      cached = JSON.parse(await readFile(queryCachePath, "utf8"));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    if (
      cached.version === queryVersion &&
      cached.vectors?.length === cases.length
    )
      queryVectors = cached.vectors.map(normalizeEmbedding);
    else {
      phase = "verification_query_embeddings";
      queryVectors = (
        await embedTexts(
          cases.map((item) => item.question),
          "RETRIEVAL_QUERY",
        )
      ).vectors;
      await mkdir(directory, { recursive: true });
      await writeFile(
        queryCachePath,
        JSON.stringify({ version: queryVersion, vectors: queryVectors }),
      );
    }
    const documents: Record<string, { vector: number[] }> = local
      ? JSON.parse(
          await readFile(
            path.join(directory, "knowledge-embeddings.json"),
            "utf8",
          ),
        )
      : {};
    const checks = [];
    for (const [index, scenario] of cases.entries()) {
      phase = "paraphrase_retrieval";
      let found: typeof sources;
      if (local) {
        found = sources
          .map((source) => ({
            source,
            score: normalizeEmbedding(
              documents[contentHash(source)].vector,
            ).reduce(
              (total, value, i) => total + value * queryVectors[index][i],
              0,
            ),
          }))
          .sort((a, b) => b.score - a.score)
          .slice(0, 5)
          .map((item) => item.source);
      } else {
        const result = await db!.rpc("compass_hybrid_knowledge", {
          query_text: [...new Set(words(scenario.question))].join(" OR "),
          query_embedding: queryVectors[index],
          expected_version: version,
          match_count: 5,
        });
        if (result.error || !Array.isArray(result.data))
          throw new Error("HybridSearchUnavailable");
        found = result.data.map((row) => {
          const source = sources.find(
            (source) =>
              source.id === row.id &&
              source.text === row.content &&
              source.url === row.source_url,
          );
          if (!source) throw new Error("UnexpectedSource");
          return source;
        });
      }
      const check = {
        question: scenario.question,
        passed:
          found.length <= 5 &&
          scenario.evidence.test(found.map((source) => source.text).join("\n")),
        sourceIds: found.map((source) => source.id),
      };
      checks.push(check);
      console.log(JSON.stringify(check));
    }
    const report = {
      testedAt: new Date().toISOString(),
      method: local
        ? "local cosine over generated vectors"
        : "Supabase hybrid RPC",
      version,
      passed: checks.every((item) => item.passed),
      checks,
    };
    if (process.env.COMPASS_RETRIEVAL_REPORT)
      await writeFile(
        process.env.COMPASS_RETRIEVAL_REPORT,
        JSON.stringify(report, null, 2),
      );
    console.log(
      JSON.stringify({
        passed: report.passed,
        checks: checks.length,
        cloudVerified: !local,
      }),
    );
    if (!report.passed) process.exitCode = 1;
  } catch (error) {
    console.error(
      JSON.stringify({
        passed: false,
        failedStep: phase,
        reason:
          error instanceof Error && /^[A-Za-z0-9_]{1,64}$/.test(error.message)
            ? error.message
            : "VerificationError",
      }),
    );
    process.exitCode = 1;
  }
}
void main();
