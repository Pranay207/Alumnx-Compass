<p align="center">
  <img src="public/icon.svg" alt="Alumnx Compass icon" width="72" />
</p>

<h1 align="center">Alumnx Compass</h1>

<p align="center">A grounded program and career guide for the next step into AI.</p>

<p align="center">
  <strong>Grounded answers. Clearer next steps.</strong><br />
  <em>Explore programs, understand your profile and find opportunities that fit.</em>
</p>

<p align="center">
  <strong>Tech stack</strong><br />
  <a href="https://nextjs.org/"><img alt="Next.js 16" src="https://img.shields.io/badge/Next.js-16-111827?logo=nextdotjs&logoColor=white" /></a>
  <a href="https://react.dev/"><img alt="React 19" src="https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white" /></a>
  <a href="https://www.typescriptlang.org/"><img alt="TypeScript 5.9" src="https://img.shields.io/badge/TypeScript-5.9-3178c6?logo=typescript&logoColor=white" /></a>
  <a href="https://tailwindcss.com/"><img alt="Tailwind CSS 4" src="https://img.shields.io/badge/Tailwind_CSS-4-06b6d4?logo=tailwindcss&logoColor=white" /></a>
  <a href="https://ai.google.dev/gemini-api/docs/models/gemini"><img alt="Gemini 3.1 Flash-Lite" src="https://img.shields.io/badge/Gemini-3.1_Flash--Lite-4285f4?logo=googlegemini&logoColor=white" /></a>
  <a href="https://supabase.com/"><img alt="Supabase" src="https://img.shields.io/badge/Supabase-Postgres_+_pgvector-3ecf8e?logo=supabase&logoColor=white" /></a>
  <a href="https://modelcontextprotocol.io/"><img alt="Model Context Protocol" src="https://img.shields.io/badge/MCP-Alumnx_Jobs-13745c" /></a>
  <a href="https://playwright.dev/"><img alt="Playwright" src="https://img.shields.io/badge/Tests-Playwright_+_Vitest-2ead33?logo=playwright&logoColor=white" /></a>
  <a href="https://vercel.com/"><img alt="Vercel" src="https://img.shields.io/badge/Deploy-Vercel-000000?logo=vercel&logoColor=white" /></a>
</p>

Alumnx Compass is a conversational program and career guide for Alumnx AI Labs. It answers questions from the official knowledge base, reviews resumes, and recommends jobs through the Alumnx Jobs MCP server. A responsive chat workspace brings together saved conversations, career profiles, feedback, and model usage.

**[Live application](https://alumnx-compass-alpha.vercel.app)** · **[Requirement coverage](docs/REQUIREMENTS.md)**

## [Engineering Deep Dive →](ENGINEERING_DEEP_DIVE.md)

## Demo

The walkthrough uses only the repository's synthetic resume fixture. It demonstrates the complete product path: transparent credit consent, source-grounded answers, source inspection, editable resume extraction and explained job matching.

**[Watch/download the demo video](docs/demo/alumnx-compass-demo.webm)**

<p align="center">
  <img src="docs/images/career-profile-desktop.png" alt="Alumnx Compass career profile on desktop" width="100%" />
</p>

<p align="center">
  <img src="docs/images/career-profile-mobile.png" alt="Alumnx Compass career profile on mobile" width="32%" />
  <img src="docs/images/job-matches-mobile.png" alt="Alumnx Compass explained job matches on mobile" width="32%" />
  <img src="docs/images/credit-consent-mobile.png" alt="Alumnx Compass credit-service disclosure on mobile" width="32%" />
</p>

For the design, data-flow and verification rationale, read **[Inside Alumnx Compass: From Trusted Sources to the Next Career Move](ENGINEERING_DEEP_DIVE.md)**.

The public app creates a private guest workspace. Evaluators can use it without a test account. Returning in the same browser restores the conversation history.

The competition deployment uses the Alumnx Gemini credit service. Organizers can view AI prompts, extracted resume text and responses. Use sample or anonymized, non-confidential data. Compass requires confirmation before processing an existing conversation and before each new resume upload.

## Features

- Offers direct starting points for program exploration, resume review and job search. Keyword search accepts a role or skill and an optional location, including Remote.
- Answers program questions from the supplied knowledge base and opens the exact supporting passages. Missing information is acknowledged.
- Saves conversations and a compact memory in a private Supabase guest workspace. Returning to the same browser restores the history.
- Accepts PDF and DOCX resumes, extracts explicit skills, experience and qualifications, and lets the user correct every profile field. Role and experience appear first; skills expand on demand, and the matching action stays visible.
- Calls the live Alumnx Jobs MCP service for keyword and resume searches, preserving the portal's original listing links. Results open at the first job card, with full search notes available below the listings.
- Ranks resume results using known skills, experience, role and preferences, and explains matched skills, gaps and missing information.
- Separates Human Provided feedback from AI Evaluated sentiment. Satisfaction uses human ratings only.
- Shows query and conversation usage by stage, model, input/output tokens, and estimated cost. Missing usage remains unavailable, while known counts and costs stay visible as subtotals.
- Handles greetings without a model call. If an AI answer fails, it shows a brief retry message with relevant source passages available to read.
- Lets users delete individual conversations and removes resumes that are no longer referenced by another chat.
- Adapts navigation, chat and profile editing to phone screens, with larger touch targets, keyboard-aware sizing and multiline message entry. Career profiles open as an overlay below 1200px so the chat keeps its width. On phones, tap the send arrow to submit a message.

## Technology

| Component                 | Implementation                                            |
| ------------------------- | --------------------------------------------------------- |
| Web application           | Next.js 16 App Router, React 19, TypeScript, Tailwind CSS |
| AI                        | Gemini `gemini-3.1-flash-lite` and `gemini-embedding-001` |
| Persistence and retrieval | Supabase Postgres, pgvector and full-text search          |
| Sessions and files        | Supabase anonymous authentication and private Storage     |
| Job search                | Alumnx Jobs MCP through the official MCP SDK              |
| Resume parsing            | PDF.js and Mammoth                                        |
| Hosting                   | Vercel, Node.js 24                                        |
| Verification              | Vitest and Playwright                                     |

## Run locally

Use **Node.js 24** and **pnpm 11.25.0**. From a fresh checkout:

```powershell
git clone https://github.com/Pranay207/Alumnx-Compass.git
cd Alumnx-Compass
pnpm install --frozen-lockfile
Copy-Item .env.example .env.local
```

For an existing checkout, edit its current `.env.local`. Configure the services and database using the steps below, then start the application:

```sh
pnpm dev
```

Open [127.0.0.1:3000](http://127.0.0.1:3000). Keep the same hostname when returning to a saved workspace.

Without service credentials, development mode provides a labelled source preview and a local file store in `.compass/`. This mode is restricted to loopback hosts. Live AI and job results require the configured services.

## Configure the services

| Variable                               | Purpose                                              |
| -------------------------------------- | ---------------------------------------------------- |
| `GEMINI_FDE_TALENT_HUNT_KEY`            | Server-only organizer-issued credit key               |
| `GEMINI_BASE_URL`                      | `https://fde-talent-hunt-geminikeys.onrender.com`; defaults to this URL with the credit key |
| `GEMINI_API_KEY`                       | Alternative direct Google key; leave both credit settings blank to use it |
| `GEMINI_MODEL`                         | `gemini-3.1-flash-lite`                              |
| `GEMINI_EMBEDDING_MODEL`               | `gemini-embedding-001`                               |
| `NEXT_PUBLIC_SUPABASE_URL`             | Supabase project URL                                 |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key                             |
| `ALUMNX_MCP_URL`                       | Personal link from Alumnx Jobs → Connect through MCP |
| `COMPASS_LOCAL_MODE`                   | `true` for local previews; `false` when deploying    |

All real values belong in `.env.local` or the hosting provider's environment settings. The Gemini key and personal MCP URL stay on the server. No service-role key is needed by the web app.

The credit key takes precedence over a direct Google key. Requests use the official gateway only and never switch credentials after a failed call. The deployment retains `gemini-3.1-flash-lite`, which the organizer requested for its low cost, and `gemini-embedding-001` to preserve compatibility with the installed index.

The [organizer's credit instructions](https://github.com/alumnx-ai-labs/fde-talent-hunt-key-instructions) specify 30 requests per minute, a 200 KB request limit and at most 4,096 output tokens including thinking. Compass caps generation below that limit and rejects oversized prompts before sending them. PDF and DOCX files are parsed into text before the model call. The credit gateway does not support `countTokens`; unreported embedding tokens and costs remain unavailable. The budget resets monthly; balance and request totals are available from the gateway's authenticated `/v1/usage` endpoint.

In Supabase, enable the Data API and anonymous sign-ins. Run `supabase/migrations/202612300001_compass.sql` in the SQL Editor. It creates the owner-restricted tables and private `resumes` bucket. Keep automatic API grants for new tables disabled.

For an existing project that does not permit conversation deletion, run `supabase/migrations/202612310003_conversation_delete.sql`. It checks the existing owner policy and row-level security before granting the conversation delete permission.

For Jobs, sign in to [Alumnx Jobs](https://alumnx.com/jobs), copy your own connection link, and set `ALUMNX_MCP_URL`. Compass discovers and calls only `search_jobs_by_keyword` and `search_jobs_by_resume`. It never calls `post_job`.

## Install the knowledge index

The current source linked from the Talent Hunt brief is preserved in `data/alumnx-knowledge.txt`. Its URL, retrieval date and file hash are recorded in `data/knowledge-source.json`. The index contains 24 source chunks and one separately cited summary of the official Talent Hunt dates and eligibility.

```powershell
node --env-file=.env.local --conditions=react-server --import tsx scripts/build-knowledge-index.ts
```

Run the complete generated `supabase/knowledge-index.sql` in the SQL Editor. It includes the second migration and the vectors in one transaction. The generated file and local embedding cache are ignored by Git; unchanged vectors are reused on the next build.

Chunk boundaries follow a 3,800-character step and a 250-character lookback within each document section. Each chunk records exact offsets, source and content hashes, and an index version. Document embeddings use `RETRIEVAL_DOCUMENT`, 1,536 dimensions and unit normalization. Direct Google connections use the provider's token counter to check the 2,048-token input limit. The credit service lacks that endpoint; token counts remain unknown when embeddings include no usage metadata, and truncated responses are rejected. The existing 25-record index is reused.

Queries use `RETRIEVAL_QUERY`. Supabase combines full-text and cosine rankings with reciprocal rank fusion, `1/(60 + rank)`, and returns at most five passages. Only passages matching the canonical source text, title and URL can become citations. Broad comparisons use the complete document. An absent or stale index, provider failure or insufficient evidence falls back to canonical source retrieval.

Postgres with pgvector keeps retrieval beside the existing conversation database and permissions. Exact cosine search is sufficient for this 25-record corpus; a separate vector service or approximate index would add setup without improving this workload.

## Architecture

```mermaid
flowchart TD
  User[Browser chat] --> API[Next.js server routes]
  API --> Session[Supabase guest session and owner policies]
  Session --> History[History, memory, feedback and usage]
  API --> Router{Request type}
  Router -->|Program question| Retrieval[Versioned full-text and vector retrieval]
  Retrieval --> Gemini[Gemini grounded answer with source IDs]
  Router -->|Resume upload| Parse[Private PDF or DOCX text extraction]
  Parse --> Profile[Gemini profile extraction and user review]
  Profile -->|Current profile| Gemini
  History -->|Memory and recent chat| Gemini
  Router -->|Job search| MCP[Alumnx keyword or resume search]
  Profile --> MCP
  MCP --> Details[Matching original listing metadata]
  Details --> Rank[Preference filters and explained ranking]
  Gemini --> Saved[Save response and stage usage]
  Rank --> Saved
  Saved --> Feedback[Human feedback or labelled AI sentiment]
  Feedback --> Dashboard[Workspace analytics]
```

The system instructions are in `src/lib/server/agent.ts` and `src/lib/server/resume.ts`. They restrict organisation facts to supplied sources, treat resumes and retrieved text as data, require honest missing-information answers, and keep human ratings separate from AI estimates. Routing and tool permissions are enforced in code.

| Stage                                            | Model                                   |
| ------------------------------------------------ | --------------------------------------- |
| Answers, resume extraction, memory and sentiment | `gemini-3.1-flash-lite`                 |
| Document and query embeddings                    | `gemini-embedding-001`                  |
| Routing, job filtering/ranking and analytics     | Deterministic TypeScript; no model call |

If memory summarisation fails, explicit user statements remain available as labelled transcript memory. If resume analysis fails, a labelled conservative text extraction offers only explicit facts for correction. An explicit fresher or no-work-experience statement remains zero years; conflicting totals remain unknown. Education and personal-project duration are excluded from professional experience. A timed-out answer shows a brief retry message with any relevant source passages available to open.

Temporary Gemini server errors receive one automatic retry within the step's original time budget. Each attempt has its own usage record, including unknown counts or costs on failed requests. Quota and authorization errors and invalid JSON are not retried automatically.

Program and career guidance uses the current saved profile alongside conversation memory. Corrected profile fields take precedence over older memory. Personal program recommendations begin with a provisional notice when experience is unknown and has not been supplied in the question. A profile outside a program's stated experience range is flagged. Program comparisons use the complete knowledge document and render as tables on wider screens and labelled cards on phones. Suggested next steps depend on the answer and whether a career profile is available.

Upload progress follows the actual preparation, transfer and analysis requests. Chat progress identifies an answer or job search without inventing percentages. After a lost connection, **Retry request** reuses the original request ID and retrieves its saved result. **Retry answer** starts an explicit new attempt only for the latest failed answer, keeps the original user question, and retains previous attempts and usage. A completed successful answer cannot be retried through this endpoint.

Analytics counts each user question once by topic, using the latest answer's classification. A retry keeps the same question count while retaining every attempt's feedback and usage in the response and cost totals.

## Job matching

The live portal uses `keyword` / `topN` for keyword searches and `resumeText` / `topN` for resume searches. Compass sends extracted resume text and the user-confirmed profile, supports the portal's Markdown and JSON results, and preserves every original job URL.

A matching public Alumnx listing can supply employer and skill metadata. This lookup sends no MCP credentials, follows no redirects, and accepts only matching `JobPosting` metadata from `https://alumnx.com/jobs/...`. Public details are cached for ten minutes. If the listing is unavailable, the MCP result remains usable. Missing metadata and past listed deadlines are shown explicitly.

Resume ranking weights known skills at 50, experience at 25, target role at 15, and confirmed city and work-mode fit at 5 each. Repeated skill aliases count once. Explicit location and work-mode conflicts are filtered first; unknown details remain visible as missing evidence.

The weighted score uses available criteria and then applies conservative caps. Experience below the listed minimum caps fit at 74, 64 or 49 depending on the shortfall; experience above an explicit maximum caps it at 69. A different role caps it at 59. Evidence coverage of 25% or less caps fit at 64, under 60% at 79, and under 90% at 89. The lowest applicable cap wins. Job cards explain experience concerns, skill matches, role alignment, preferences and the available evidence. These comparison scores are not hiring probabilities. Keyword-only visitors without a saved profile receive listings without personal fit scores or skill gaps.

## Cost accounting

`src/lib/pricing.ts` contains the dated model-rate catalog. Each saved model call includes its rate snapshot, elapsed time, status, input, generated output, cached input and thinking tokens. Thinking tokens count once as billable output. Embedding input is labelled when obtained from provider metadata or the model-specific token counter. The credit service may omit embedding usage; those input counts and costs stay unavailable, and totals show the known subtotal. Vector dimensions are not generated output tokens.

Estimates use standard paid rates before free-tier allowances or credits, and exclude hosting and any unreported portal-internal processing. They are not an invoice. Unsupported model prices or missing usage display as unavailable. Set all rate overrides and their effective date together if using a different supported configuration.

## Privacy and persistence

Guest auth cookies are HTTP-only. Supabase row-level policies isolate conversations, request records and attachments by owner. Resumes use a private bucket and signed uploads. The user can delete an upload; deleting the active resume also clears its profile. Deleting an older resume preserves a newer profile.

Workspace isolation does not hide AI requests from the organizer's credit service. The server requires sample-data confirmation before new processing, including when an older conversation is reopened. Cancelling leaves the draft intact and sends no AI request. Every new resume needs fresh confirmation before upload. Deleting a Compass conversation does not delete logs held by the credit service.

Conversation edits use the latest stored record and an optimistic timestamp check. A reply finishing in one tab preserves feedback and profile changes saved from another tab. Storage conflicts can retry without repeating model calls. The browser ignores older conversation responses that arrive after a newer saved version.

Uploads are limited to PDF/DOCX, 5 MB, 20 PDF pages and 60,000 extracted characters. Older `.doc` files must be converted to DOCX. An upload reference expires after 24 hours; accessing an expired upload removes its file. An unattended, scheduled retention sweep is not currently configured. Guest history is browser-specific; cross-device account sign-in is not included.

## Verification

```powershell
pnpm typecheck
pnpm test
pnpm test:e2e
pnpm build
node scripts/check-release.mjs
```

Browser regressions run on a separate credential-free server at port 3001 and use Microsoft Edge. Install Edge before running `pnpm test:e2e`. The tests cover source previews, persistence, feedback, mobile navigation and focus, typing in a reduced-height viewport, comparison tables and cards, lost-response recovery, explicit retries, duplicate-request protection, session isolation, resume correction and deletion, concurrent edits, response ordering and partial usage displays. They do not make paid model calls.

With the configured app running on port 3000:

```powershell
# Database, ownership isolation and private file checks; no model calls.
node --env-file=.env.local scripts/verify-supabase.mjs
# Eight paraphrased searches against the installed cloud index.
node --env-file=.env.local --conditions=react-server --import tsx scripts/verify-knowledge-index.ts
# Real keyword and synthetic-resume MCP searches.
node --env-file=.env.local --conditions=react-server --import tsx scripts/verify-jobs.ts
# Full live product journey, including model calls and browser checks.
node scripts/verify-live-product.mjs
# Long-conversation cloud memory, using only a synthetic test session.
node --env-file=.env.local scripts/verify-cloud-memory.mjs
# Feedback and profile edits overlapping a real job-search reply.
node --env-file=.env.local scripts/verify-conversation-consistency.mjs
```

For public deployment checks, set `COMPASS_TEST_URL` to the deployed origin. PowerShell example:

```powershell
$env:COMPASS_TEST_URL = "https://alumnx-compass-alpha.vercel.app"
node scripts/verify-live-product.mjs
node scripts/verify-public-deployment.mjs
```

Live checks create separate guest workspaces, use synthetic resumes, keep authentication cookies in memory, and remove uploaded test files. Model-backed checks consume API credits.

The verification suite covers chat persistence, source reading, professional-experience extraction, resume editing, conversation deletion, ownership isolation, feedback, concurrent edits, job-search inputs, loading and failure states, tablet overlays, platform shortcuts and mobile keyboard behaviour. Public deployment checks exercise real model answers and recorded usage, source links, private sessions and the mobile composer. Run the verification commands above before deploying a change.

## Deployment

Use a Vercel Node.js deployment. Add the variables above to its production environment and set `COMPASS_LOCAL_MODE=false`. The repository includes the Next.js preset and an Ireland function region beside the current Supabase database. The `.vercelignore` file excludes credentials, local state, test output and generated indexing SQL.

```powershell
pnpm dlx vercel login
pnpm dlx vercel deploy --prod
```

After deploying, open the public URL with a fresh guest session and run the public checks above. Verify chat, resume upload/removal, both job-search paths and analytics.

## Source documents

- [Alumnx knowledge base](https://docs.google.com/document/d/1XV5_rqBboCG7tc4SBrIL7GI1VSVTtpEV2TO4MlVrtyk/edit)
- [Talent Hunt brief](https://docs.google.com/document/d/1A3hEAn0YzPu7wB-AS7Zqxe4izVH5P_uM_ogwtZ5ykTE/edit)

The source snapshot was refreshed from the brief's current knowledge-base link on 31 December 2026. After changing the source, regenerate and install its matching index. Compass rejects stale vectors and uses the current canonical text until the matching index is available.
