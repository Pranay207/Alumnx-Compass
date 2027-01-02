import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const demoDir = path.join(root, "docs", "demo");
const imageDir = path.join(root, "docs", "images");
const asDataUrl = (file, mime) => `data:${mime};base64,${fs.readFileSync(file).toString("base64")}`;
const appVideo = asDataUrl(path.join(demoDir, "alumnx-compass-demo.webm"), "video/webm");
const profile = asDataUrl(path.join(imageDir, "career-profile-desktop.png"), "image/png");
const mobileProfile = asDataUrl(path.join(imageDir, "career-profile-mobile.png"), "image/png");
const jobs = asDataUrl(path.join(imageDir, "job-matches-mobile.png"), "image/png");
const consent = asDataUrl(path.join(imageDir, "credit-consent-mobile.png"), "image/png");

const browser = await chromium.launch({ channel: "msedge", headless: true });
const context = await browser.newContext({
  viewport: { width: 1280, height: 720 },
  recordVideo: { dir: demoDir, size: { width: 1280, height: 720 } },
});
const page = await context.newPage();

await page.setContent(`<!doctype html><html><head><style>
  :root { --ink:#173c32; --muted:#668174; --teal:#12745e; --mint:#dcefd6; --paper:#fbfcf8; --line:#dce7d9; }
  * { box-sizing:border-box; }
  html,body { margin:0; width:100%; height:100%; overflow:hidden; font-family:Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif; color:var(--ink); }
  body { background:radial-gradient(circle at 9% 7%,#dff2e2 0,transparent 30%),radial-gradient(circle at 92% 85%,#cfe2cf 0,transparent 34%),#f2f7f0; }
  #stage { position:relative; width:100vw; height:100vh; overflow:hidden; }
  .slide { position:absolute; inset:0; padding:58px 74px 48px; opacity:0; transform:translateY(10px); transition:opacity .45s ease,transform .45s ease; pointer-events:none; }
  .slide.active { opacity:1; transform:none; }
  .topline { display:flex; justify-content:space-between; align-items:center; color:#789181; font-size:14px; letter-spacing:.1em; text-transform:uppercase; font-weight:700; }
  .brand { display:flex; align-items:center; gap:12px; font-weight:800; color:var(--ink); letter-spacing:-.02em; text-transform:none; font-size:19px; }
  .mark { display:grid; place-items:center; width:39px; height:39px; border-radius:12px; background:var(--teal); color:#fff; }
  .mark svg { width:24px; height:24px; }
  .kicker { color:var(--teal); font-size:14px; text-transform:uppercase; letter-spacing:.16em; font-weight:800; }
  h1 { margin:18px 0 16px; max-width:900px; font-size:64px; line-height:1.03; letter-spacing:-.06em; }
  h2 { margin:12px 0 12px; font-size:45px; line-height:1.08; letter-spacing:-.05em; }
  p { margin:0; color:var(--muted); font-size:21px; line-height:1.55; max-width:820px; }
  .footer { position:absolute; left:74px; right:74px; bottom:27px; display:flex; justify-content:space-between; color:#789181; font-size:13px; }
  .pill { display:inline-flex; align-items:center; gap:8px; padding:9px 15px; background:var(--mint); border-radius:999px; color:var(--teal); font-weight:800; font-size:13px; letter-spacing:.04em; }
  .dot { width:8px; height:8px; border-radius:50%; background:#36a17d; }
  .hero-grid { display:grid; grid-template-columns:1.05fr .95fr; gap:50px; align-items:center; height:calc(100% - 72px); }
  .hero-orb { width:330px; height:330px; margin-left:auto; border-radius:50%; background:radial-gradient(circle at 34% 28%,#ecf6e4 0 18%,#a9c89e 19% 42%,#3a896f 43% 67%,#12614e 68%); box-shadow:0 28px 70px rgba(22,87,65,.22); display:grid; place-items:center; }
  .hero-orb svg { width:145px; height:145px; color:#fff; }
  .card-row { display:grid; grid-template-columns:repeat(3,1fr); gap:17px; margin-top:38px; }
  .card { padding:22px; border:1px solid var(--line); border-radius:17px; background:rgba(255,255,255,.76); box-shadow:0 10px 28px rgba(38,79,58,.06); }
  .card strong { display:block; font-size:18px; margin-bottom:7px; }
  .card span { color:var(--muted); font-size:14px; line-height:1.45; }
  .number { color:var(--teal); font-size:14px; font-weight:900; margin-bottom:20px; }
  .split { display:grid; grid-template-columns:1fr .9fr; gap:46px; align-items:center; height:calc(100% - 80px); }
  .visual { max-height:520px; max-width:100%; border:10px solid rgba(255,255,255,.72); border-radius:24px; box-shadow:0 22px 60px rgba(31,68,52,.16); object-fit:contain; background:#fff; }
  .feature-list { margin:28px 0 0; padding:0; list-style:none; display:grid; gap:13px; }
  .feature-list li { display:flex; gap:12px; align-items:flex-start; color:#3e6554; font-size:17px; line-height:1.45; }
  .check { flex:0 0 24px; height:24px; border-radius:50%; display:grid; place-items:center; color:#fff; background:var(--teal); font-size:14px; font-weight:900; }
  .flow { display:grid; grid-template-columns:repeat(4,1fr); gap:14px; align-items:center; margin-top:47px; }
  .flow-box { min-height:112px; padding:18px; border:1px solid var(--line); border-radius:16px; background:#fff; display:flex; flex-direction:column; justify-content:center; box-shadow:0 10px 24px rgba(38,79,58,.06); }
  .flow-box strong { font-size:17px; margin-bottom:7px; }
  .flow-box span { font-size:13px; line-height:1.4; color:var(--muted); }
  .arrow { color:#7aab85; font-size:29px; text-align:center; }
  .architecture { margin-top:37px; padding:25px; border-radius:19px; background:#102f29; color:#e6f4e4; display:grid; grid-template-columns:repeat(5,1fr); gap:10px; align-items:center; box-shadow:0 20px 55px rgba(16,47,41,.2); }
  .architecture div { min-height:78px; padding:14px; border:1px solid rgba(214,240,214,.25); border-radius:12px; background:rgba(255,255,255,.06); font-size:14px; line-height:1.35; }
  .architecture b { display:block; color:#cfe9bf; margin-bottom:5px; }
  .video-slide { padding:34px 48px 30px; background:#102f29; }
  .video-slide .topline { color:#b9d7bd; }
  .video-shell { position:absolute; top:92px; left:48px; right:48px; bottom:56px; display:grid; grid-template-columns:1fr 260px; gap:22px; }
  .video-wrap { overflow:hidden; border-radius:17px; background:#071b17; border:1px solid rgba(225,244,225,.2); box-shadow:0 18px 60px rgba(0,0,0,.25); }
  .video-wrap video { width:100%; height:100%; object-fit:cover; }
  .video-note { display:flex; flex-direction:column; justify-content:center; gap:18px; padding:25px 20px; border-radius:17px; background:rgba(255,255,255,.08); border:1px solid rgba(225,244,225,.2); color:#e8f5e5; }
  .video-note h2 { font-size:31px; }
  .video-note p { color:#b9d7bd; font-size:15px; }
  .quote { margin-top:34px; padding:24px 28px; border-left:4px solid #7fb487; border-radius:0 14px 14px 0; background:#eef6e9; color:#315744; font-size:23px; line-height:1.45; }
  .close { background:linear-gradient(135deg,#0d5c4a,#153d34); color:#fff; }
  .close .topline { color:#bad8bd; }
  .close h1 { max-width:780px; }
  .close p { color:#c4dfc5; }
  .close .footer { color:#b8d6ba; }
</style></head><body><main id="stage"></main></body></html>`);

const icon = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="12" cy="12" r="8"></circle><path d="m16.4 7.6-2.6 5.8-5.8 2.6 2.6-5.8Z"></path></svg>`;
const footer = `<div class="footer"><span>Alumnx Compass · FDE Talent Hunt</span><span>Grounded AI career guidance</span></div>`;
const stage = page.locator("#stage");

async function slide(markup, ms) {
  await stage.evaluate((node, html) => { node.innerHTML = html; }, markup);
  await page.waitForTimeout(500);
  await page.waitForTimeout(ms);
}

await slide(`<section class="slide active"><div class="hero-grid"><div><div class="topline"><span class="brand"><span class="mark">${icon}</span> compass</span><span>Professional product demo</span></div><div style="margin-top:74px" class="pill"><span class="dot"></span> AI-POWERED CAREER WORKSPACE</div><h1>A clearer path into AI.</h1><p>Alumnx Compass connects official program knowledge, editable resume insights and explainable job matching in one focused workspace.</p></div><div class="hero-orb">${icon}</div></div>${footer}</section>`, 9500);

await slide(`<section class="slide active"><div class="topline"><span class="brand"><span class="mark">${icon}</span> compass</span><span>01 · The problem</span></div><div style="margin-top:72px"><div class="kicker">From scattered questions to a clear next step</div><h2>Career guidance should show its work.</h2><p>People need more than a generic chatbot: they need reliable program facts, a profile they can correct, and job results that explain why they fit.</p><div class="card-row"><div class="card"><strong>Find the right program</strong><span>Compare curriculum, fees and fit from the official source.</span></div><div class="card"><strong>Understand your profile</strong><span>Turn a resume into editable, explicit evidence.</span></div><div class="card"><strong>Move with confidence</strong><span>See matches, gaps and original listing links.</span></div></div></div>${footer}</section>`, 11500);

await slide(`<section class="slide active"><div class="topline"><span class="brand"><span class="mark">${icon}</span> compass</span><span>02 · The product loop</span></div><div style="margin-top:58px"><div class="kicker">One workspace · three connected jobs</div><h2>Ask. Review. Move forward.</h2><p>Every step carries evidence into the next one, while the user stays in control of profile corrections and data-sharing decisions.</p><div class="flow"><div class="flow-box"><strong>Ask Compass</strong><span>Official knowledge retrieval with supporting source passages.</span></div><div class="arrow">→</div><div class="flow-box"><strong>Review your profile</strong><span>PDF/DOCX extraction becomes editable skills and experience.</span></div><div class="arrow">→</div><div class="flow-box"><strong>Find opportunities</strong><span>Jobs are ranked with visible matches, gaps and evidence.</span></div></div></div>${footer}</section>`, 11500);

await slide(`<section class="slide video-slide active"><div class="topline"><span class="brand"><span class="mark">${icon}</span> compass</span><span>03 · Live workflow</span></div><div class="video-shell"><div class="video-wrap"><video id="live" autoplay muted playsinline src="${appVideo}"></video></div><div class="video-note"><div class="kicker" style="color:#a9d7ae">The real product</div><h2>See it in action.</h2><p>The deployed interface demonstrates consent, grounded answers, source inspection, resume extraction, profile review and job matching.</p><div class="pill" style="width:max-content">Synthetic data only</div></div></div></section>`, 1000);
await page.locator("#live").evaluate((video) => video.play());
await page.waitForTimeout(35000);

await slide(`<section class="slide active"><div class="topline"><span class="brand"><span class="mark">${icon}</span> compass</span><span>04 · Grounded answers</span></div><div class="split"><div><div class="number">01 / SOURCE-FIRST CONVERSATION</div><h2>Answers stay close to the evidence.</h2><p>Hybrid retrieval combines full-text and pgvector search. Citations are accepted only when they still match the canonical Alumnx knowledge snapshot.</p><ul class="feature-list"><li><span class="check">✓</span><span>Official passages are opened directly from the answer.</span></li><li><span class="check">✓</span><span>Missing information is acknowledged instead of invented.</span></li><li><span class="check">✓</span><span>Broad comparisons use the complete source document.</span></li></ul></div><div class="quote">“The user can inspect not only the answer, but the passage that supports it.”</div></div>${footer}</section>`, 12000);

await slide(`<section class="slide active"><div class="topline"><span class="brand"><span class="mark">${icon}</span> compass</span><span>05 · Resume to profile</span></div><div class="split"><div><div class="number">02 / EDITABLE PROFILE EVIDENCE</div><h2>A resume becomes a starting point, not a verdict.</h2><p>Compass extracts explicit skills, experience and qualifications from PDF or DOCX, then lets the user correct every field before job matching.</p><ul class="feature-list"><li><span class="check">✓</span><span>Professional experience is separated from education and projects.</span></li><li><span class="check">✓</span><span>Ambiguous or conflicting facts remain visible for correction.</span></li><li><span class="check">✓</span><span>Profile changes persist in the private guest workspace.</span></li></ul></div><img class="visual" src="${profile}" alt="Career profile"/>${footer}</section>`, 12000);

await slide(`<section class="slide active"><div class="topline"><span class="brand"><span class="mark">${icon}</span> compass</span><span>06 · Explainable job matching</span></div><div class="split"><img class="visual" style="max-height:555px;max-width:390px;margin:auto" src="${jobs}" alt="Job matches"/><div><div class="number">03 / OPPORTUNITIES WITH CONTEXT</div><h2>Matching is useful when the reasons are visible.</h2><p>Compass calls the Alumnx Jobs MCP search tools, preserves original listing links and ranks results deterministically from the confirmed profile.</p><ul class="feature-list"><li><span class="check">✓</span><span>Matched skills and experience alignment.</span></li><li><span class="check">✓</span><span>Gaps, conflicts and missing evidence.</span></li><li><span class="check">✓</span><span>No hiring-probability claims hidden behind a score.</span></li></ul></div>${footer}</section>`, 12000);

await slide(`<section class="slide active"><div class="topline"><span class="brand"><span class="mark">${icon}</span> compass</span><span>07 · Architecture</span></div><div style="margin-top:55px"><div class="kicker">A small, inspectable system</div><h2>Deterministic boundaries around model work.</h2><p>Models handle grounded language and profile extraction. Retrieval, permissions, ranking, storage and safety checks stay explicit in TypeScript and Postgres.</p><div class="architecture"><div><b>Browser</b>Responsive chat, profile editing and feedback</div><div><b>Next.js API</b>Routing, consent, retries and ownership</div><div><b>Supabase</b>Guest sessions, pgvector, history and private files</div><div><b>Gemini</b>Grounded answers and structured extraction</div><div><b>Jobs MCP</b>Original listings and search metadata</div></div></div>${footer}</section>`, 14500);

await slide(`<section class="slide active"><div class="topline"><span class="brand"><span class="mark">${icon}</span> compass</span><span>08 · Trust boundary</span></div><div class="split"><div><div class="number">04 / TRANSPARENT AI PROCESSING</div><h2>The user sees the boundary before AI work starts.</h2><p>When the organiser credit gateway is active, Compass explains that prompts, responses and extracted resume text are visible to organisers. The user must confirm sample or anonymized data before processing.</p><ul class="feature-list"><li><span class="check">✓</span><span>Private guest workspace with owner-scoped policies.</span></li><li><span class="check">✓</span><span>Private resume storage and signed access.</span></li><li><span class="check">✓</span><span>Honest unavailable usage when providers do not report tokens.</span></li></ul></div><img class="visual" style="max-height:515px;max-width:390px;margin:auto" src="${consent}" alt="Credit consent"/>${footer}</section>`, 12000);

await slide(`<section class="slide close active"><div class="topline"><span class="brand" style="color:#e7f4e4"><span class="mark">${icon}</span> compass</span><span>09 · Built for the next step</span></div><div style="margin-top:104px"><div class="pill">LIVE · VERIFIED · MOBILE-READY</div><h1>Less searching.<br/>More direction.</h1><p>Alumnx Compass turns official knowledge, resume evidence and job opportunities into one clear path forward.</p><div style="margin-top:35px;display:flex;gap:14px"><div class="pill">Try the live app →</div><div class="pill" style="background:rgba(255,255,255,.12);color:#d7edd6">Read the engineering deep dive →</div></div></div>${footer}</section>`, 10500);

await context.close();
await browser.close();
const files = fs.readdirSync(demoDir).filter((file) => file.endsWith(".webm"));
const candidates = files.map((file) => ({ file, mtime: fs.statSync(path.join(demoDir, file)).mtimeMs })).sort((a, b) => b.mtime - a.mtime);
const latest = candidates[0]?.file;
if (!latest) throw new Error("No explainer video was recorded");
const target = path.join(demoDir, "alumnx-compass-explainer-demo.webm");
if (latest !== "alumnx-compass-explainer-demo.webm") fs.renameSync(path.join(demoDir, latest), target);
console.log(target);
