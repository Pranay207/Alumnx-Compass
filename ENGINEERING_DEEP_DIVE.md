# Inside Alumnx Compass: From Trusted Sources to the Next Career Move

> Engineering deep dive · Alumnx Compass

Alumnx Compass is a grounded career workspace for exploring Alumnx programs, reviewing a resume and finding relevant jobs. The interesting engineering problem is not producing another generic chatbot. It is keeping the answer tied to the supplied knowledge base, making resume-derived evidence editable, and showing a user why a job appears in the results.

[Back to README](README.md) · [Live application](https://alumnx-compass-alpha.vercel.app) · [Watch the 2:39 narrated explainer](docs/demo/alumnx-compass-explainer-demo-narrated.webm)

## Product walkthrough

The demo uses only the repository's synthetic resume fixture. It explains the problem, then shows the complete evaluator journey: credit-service disclosure, a source-grounded program question, source inspection, structured resume extraction, profile review, explained job matching and the architecture behind the workflow.

<video controls preload="metadata" width="100%" poster="docs/images/career-profile-desktop.png">
  <source src="docs/demo/alumnx-compass-explainer-demo-narrated.webm" type="video/webm" />
  [Watch the Alumnx Compass narrated demo](docs/demo/alumnx-compass-explainer-demo-narrated.webm)
</video>

## The problem

Applicants need more than a list of program names or a job-search box. They need a dependable path from a question to evidence, from a resume to a reviewable profile, and from a profile to opportunities whose fit can be explained.

Compass therefore treats three things as separate but connected concerns:

- **Grounding:** organisation facts come from the versioned Alumnx knowledge snapshot; unsupported answers say what is missing.
- **User control:** extracted skills, experience and qualifications are suggestions that the user can correct before matching.
- **Evidence:** source passages, job listing links, match criteria and missing information remain visible instead of being hidden inside a score.

## The user experience

The responsive workspace keeps the next action in reach on a desktop, tablet or phone:

1. A user asks about programs, curriculum or a career move.
2. Compass retrieves the relevant official passages and returns a concise answer with source cards.
3. A PDF or DOCX resume is parsed into explicit profile fields. The profile can be edited without re-uploading the document.
4. The user searches by role/location or asks for matches from the saved profile.
5. Job cards show the original listing, matched skills, experience fit, gaps and evidence coverage.
6. Conversation history, feedback and usage remain available in the private guest workspace.

The mobile layout uses a career-profile overlay, large touch targets, keyboard-aware composer sizing and stacked result cards. The same flows are exercised in the browser regression suite at phone and desktop widths.

![Alumnx Compass career profile on desktop](docs/images/career-profile-desktop.png)

![Alumnx Compass career profile on mobile](docs/images/career-profile-mobile.png)

## From question to grounded answer

```mermaid
flowchart TD
  User["Question or starter action"] --> Session["Private guest workspace"]
  Session --> Route{ "Deterministic request router" }
  Route -->|Program or career question| Retrieve["Hybrid retrieval: FTS + pgvector"]
  Retrieve --> Evidence["Canonical source and passage checks"]
  Evidence --> Prompt["System prompt + retrieved evidence + labelled memory"]
  Prompt --> Gemini["Gemini 3.1 Flash-Lite"]
  Gemini --> Answer["Answer + source IDs + staged usage"]
  Route -->|Resume| Parse["PDF.js or Mammoth text extraction"]
  Parse --> Extract["Gemini profile extraction"]
  Extract --> Review["Editable profile review"]
  Review --> Store["Owner-scoped profile and resume metadata"]
  Route -->|Jobs| MCP["Alumnx Jobs MCP"]
  Store --> MCP
  MCP --> Rank["Deterministic fit scoring and gaps"]
  Rank --> Cards["Original links + explained job cards"]
```

Retrieval is intentionally small and inspectable for this corpus. Each source chunk records a title, URL, offsets, source hash and index version. Supabase combines full-text and cosine rankings with reciprocal rank fusion, then the server accepts citations only when the returned text still matches the canonical snapshot. A broad comparison can use the complete document; a narrow question uses the top passages.

The model receives labelled evidence, not an unstructured dump of the database. The system prompt requires source-only organisation facts, an explicit “not in the knowledge base” response when evidence is absent, and no invented links or fees. A failed model call does not become a confident answer: the UI keeps any relevant source passages available and offers a retry.

## Resume extraction without pretending it is truth

The upload pipeline is deliberately conservative:

```mermaid
flowchart LR
  File["PDF or DOCX ≤ 5 MB"] --> Validate["Type, size and page limits"]
  Validate --> Text["PDF.js / Mammoth text"]
  Text --> Profile["Explicit skills, role, experience and qualifications"]
  Profile --> Facts["Fact-level profile draft"]
  Facts --> Edit["User correction and save"]
  Edit --> Match["Profile-aware job search"]
```

Professional experience is not inferred from education or personal projects. An explicit fresher statement remains zero years. Conflicting totals remain unknown until the user resolves them. Every field is editable, and a deleted resume clears the active profile while preserving an unrelated newer upload.

When the organiser's credit gateway is active, Compass discloses that prompts, responses and extracted resume text are visible to the organisers. Processing requires an explicit sample/anonymized-data confirmation before a conversation or a new resume is sent. The demo deliberately uses the included synthetic resume.

![Credit-service disclosure on mobile](docs/images/credit-consent-mobile.png)

## Job matching with inspectable fit

Compass calls only the Alumnx Jobs MCP search tools: keyword search or resume search. It preserves the portal's original listing URL and does not call job-posting tools. Deterministic ranking uses known skills, experience, target role, location and work mode; it does not claim to predict hiring.

Each result explains:

- the skills that matched;
- experience or role concerns;
- preference alignment and missing evidence;
- the evidence coverage used for the displayed fit score; and
- a link to the original Alumnx listing.

![Explained job matches on mobile](docs/images/job-matches-mobile.png)

The score is intentionally capped when evidence is thin or a role/experience conflict is explicit. A keyword-only search without a saved profile returns listings without a personal fit score or invented skill gaps.

## Storage, privacy and failure boundaries

- Anonymous Supabase sessions isolate conversations, profiles, feedback, usage and private resume objects with owner-scoped row-level security.
- The browser receives HTTP-only session cookies; the Gemini key and personal MCP URL remain server-side.
- Resume files are private and accessed through signed URLs. Uploads are limited to PDF/DOCX, 5 MB, 20 PDF pages and 60,000 extracted characters.
- Greetings do not spend a model request. Retryable provider failures receive one bounded retry; quota, authorization and invalid-JSON failures are surfaced honestly.
- A lost response can be retried with the same request ID without duplicating the user question. A failed answer has a separate explicit retry that preserves attempt history and usage.
- Analytics keeps human feedback separate from AI-evaluated sentiment. Missing provider usage stays unavailable rather than being presented as zero.

## Decisions that shape the system

| Decision | Engineering reason | Trade-off |
| --- | --- | --- |
| Supabase Postgres + pgvector | Retrieval, owner policies and workspace data stay in one service | Exact search is appropriate for the current 25-chunk corpus; a larger corpus would need index tuning |
| Gemini 3.1 Flash-Lite | Matches the organiser's cost-effective credit guidance and is sufficient for grounded text/profile steps | Complex reasoning is bounded by the supplied evidence and output cap |
| Deterministic routing and ranking | Tool permissions and fit explanations are predictable and testable | Some nuanced judgement remains outside the score |
| Editable profile draft | Resume extraction is useful without turning an LLM guess into a permanent fact | The user must resolve ambiguous or missing information |
| Source cards and original job links | Evaluators can inspect where an answer or opportunity came from | More UI surface than an opaque chatbot response |
| Explicit credit consent | Makes the organiser-visible processing boundary clear | Adds one deliberate step before AI work |

## Verification evidence

The current release was checked with:

- 173 unit tests across the server, retrieval, resume, credit, analytics and domain layers;
- 54 credential-free browser regression tests, including mobile keyboard, overlays, source reading and retry behaviour;
- live product journeys covering chat, citations, feedback, PDF/DOCX extraction, profile correction, ranked jobs, analytics and deletion;
- live credit smoke tests for confirmation, hybrid retrieval, generation usage and cleanup; and
- public deployment checks for headers, secret exposure, private paths, mobile rendering and browser errors.

These checks establish the behaviours listed above; they are not a claim that an LLM is universally accurate or that a fit score is a hiring probability.

## Practical limits

Compass is a decision-support workspace, not an admissions, employment or compensation decision-maker. It cannot know facts absent from the supplied source snapshot, and job availability can change after a result is returned. Resume extraction can miss unusual formatting or ambiguous wording; the profile review is the correction boundary. The organiser credit service can retain prompts and responses, so real personal or confidential resumes must not be used in this competition deployment.

## Explore the implementation

- `src/lib/server/agent.ts` — grounded system prompt, routing and tool policy.
- `src/lib/server/retrieval.ts` — hybrid retrieval and canonical citation checks.
- `src/lib/server/resume.ts` — PDF/DOCX extraction and private upload handling.
- `src/lib/server/jobs.ts` — MCP discovery, parsing and result ranking.
- `src/lib/server/credit-policy.ts` — explicit sample-data confirmation boundary.
- `src/components/compass.tsx` — responsive workspace and user-facing states.
- `tests/e2e/` — browser behaviour, mobile usability and credit-consent regressions.

