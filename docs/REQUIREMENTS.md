# Requirement coverage

This register maps the Talent Hunt brief to the implemented Alumnx Compass workflows. Live verification uses the configured Gemini, Supabase and personal Alumnx Jobs MCP services, with synthetic resumes and separate test guest sessions.

| Requirement                        | Implementation                                                                                             | Verification                                                                              |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| WhatsApp-style web experience      | Responsive chat, message bubbles, timestamps, history, resume attachment and career panel                  | Browser regressions; live desktop and mobile checks                                       |
| Knowledge-based answers            | Versioned full-text/vector retrieval, canonical source validation, Gemini answers and inspectable passages | Eight cloud paraphrase searches; live schedule, fees, eligibility and date questions      |
| No invented missing information    | Grounding instructions, unknown-answer handling and labelled source fallback                               | Undocumented refund-policy check; invalid-citation and provider-outage regressions        |
| Continuous conversation context    | Recent messages, durable summary and explicit transcript fallback                                          | Contextual follow-up; 23-message cloud memory test                                        |
| History across sessions            | Supabase guest sessions, saved conversations and reload recovery                                           | Cloud and browser reload checks                                                           |
| Concurrent workspace changes       | Version-checked edits preserve the latest feedback and profile; older browser responses are ignored        | Overlapping live reply, feedback and profile updates; delayed-response browser regression |
| Input/output and stage costs       | Saved model, usage, cache/thinking counts, rate snapshot, duration and status for each call                | Cost arithmetic tests; live query/conversation tables                                     |
| PDF and Word resume upload in chat | Private signed uploads, PDF.js/Mammoth parsing, size/type/page limits                                      | Live PDF and DOCX extraction; malformed/oversized-file regressions                        |
| Skills, experience, qualifications | Gemini extraction, explicit-text fallback, editable career profile                                         | Synthetic resume evidence checks; browser profile correction                              |
| Jobs from Alumnx MCP               | Runtime discovery and allowlist of the two search tools; exact live input mapping                          | Real keyword and resume searches from Compass                                             |
| Original job links                 | Validated HTTP(S) links preserved from tool results                                                        | Live API and browser link comparisons                                                     |
| Ranking beyond raw tool output     | Skill/experience/role scoring, preference filters, ranges, missing fields and gaps                         | Ranking regressions; live ranked results                                                  |
| Question-topic dashboard           | Program, fee, schedule, career, job and other categories                                                   | Live dashboard; message-level date-filter regression                                      |
| Human feedback                     | Happy / Neutral / Not happy controls saved per response                                                    | Browser feedback persistence and distribution                                             |
| AI sentiment when unrated          | Gemini evaluates user context; insufficient or unavailable evidence remains Unknown                        | Live stage records; separate AI-labelled dashboard                                        |
| Human versus AI provenance         | Separate aggregates and badges; human-only satisfaction formula                                            | Feedback provenance regression; live analytics checks                                     |
| Conversation analytics             | Query count, feedback, usage detail and estimated costs per conversation                                   | Live conversation table and usage dialog                                                  |
| Key and resume protection          | Server-only private credentials, HTTP-only guest cookies, owner policies, private storage and deletion     | Release secret scan; two-guest ownership and file-access checks                           |
| Organizer Gemini credit service   | Official gateway, server-only credit key, sample-data confirmation and honest missing embedding usage      | Connection, API guard and accounting tests; desktop/mobile disclosure checks; live credit verification |

## Submission deliverables

- The production app is available at [alumnx-compass-alpha.vercel.app](https://alumnx-compass-alpha.vercel.app). It opens a private guest workspace without requiring a test login. Verification covers actual cloud chat and retrieval, AI resume extraction, MCP searches, desktop and mobile controls, public access, owner isolation, memory and concurrent edits. Graceful fallback behaviour is tested separately from successful AI extraction.
- Source code, setup instructions, environment placeholders, database migrations, index tooling and tests are maintained in [Pranay207/Alumnx-Compass](https://github.com/Pranay207/Alumnx-Compass).
- Record the 2–3 minute explanation video last, after the app and public deployment have passed their final checks.
- Give the organizers collaborator access if the repository is private, as required by the submission form.
- Submit the final deliverables form after the deployed URL, repository and viewable video are ready.

The official brief, submission form and linked knowledge document were rechecked on 1 January 2027. The source snapshot still matches the current document and its recorded hash. The app uses the corresponding citations and 25-record Supabase index. The sources agree on the launch and result dates and the eligibility rule for graduates of 2026 or earlier.

## Boundaries

Guest history persists in the same browser. Cross-device account sign-in and a real WhatsApp API are not included. Text-based PDF and DOCX are supported; older `.doc` files and image-only scans require conversion.

Provider failures remain visible through labelled fallbacks and unavailable-usage records. Missing costs are not assumed to be zero. Job scores describe known fit criteria, and portal-listed past deadlines are flagged for confirmation.

The organizer's credit service logs AI prompts and responses. Only sample or anonymized, non-confidential data should be used. Existing conversations require confirmation before new AI processing, and every resume upload requires a fresh confirmation. Embedding token counts and their costs remain unavailable when the gateway omits usage metadata; known generation costs remain visible as subtotals.

Resume references expire after 24 hours and expired files are removed on access. An unattended retention sweep is not configured. The restored baseline migration passed PostgreSQL syntax checks; it has not been executed against a separate fresh Supabase project. The existing configured cloud database passed the live ownership, storage and retrieval checks.
