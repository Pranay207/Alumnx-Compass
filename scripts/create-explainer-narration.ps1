$ErrorActionPreference = "Stop"
$output = Join-Path (Get-Location) "docs\demo\alumnx-compass-explainer-narration.wav"
Add-Type -AssemblyName System.Speech
$ssml = @"
<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="en-US">
  <prosody rate="0%" pitch="0%">
    This is Alumnx Compass: a grounded AI workspace for the next program and career move.
    <break time="2200ms"/>
    Career guidance should do more than return a generic answer. People need reliable program facts, a profile they can correct, and job results that explain why they fit.
    <break time="2600ms"/>
    Compass connects those steps in one workspace. Ask a question, review your evidence, and move forward with context.
    <break time="2600ms"/>
    In the live workflow, the user first sees the credit-service boundary, then asks about Alumnx programs. The answer is grounded in the official knowledge base, and each supporting passage can be opened directly.
    <break time="1800ms"/>
    A synthetic PDF or DOCX resume becomes a structured profile. Skills, experience and qualifications are suggestions that the user can correct before they are used for matching.
    <break time="2200ms"/>
    Job results come from the Alumnx Jobs service. Compass preserves the original listing links and explains matched skills, experience alignment, gaps and missing evidence instead of hiding everything behind a score.
    <break time="2300ms"/>
    The architecture keeps model work inside explicit boundaries. Next.js handles routing and safety checks. Supabase stores owner-scoped workspace data and the retrieval index. Gemini handles grounded language and structured extraction, while job search and ranking remain deterministic.
    <break time="2500ms"/>
    When the organiser credit gateway is active, Compass explains that prompts, responses and extracted resume text are visible to organisers. Processing requires confirmation, and the demo uses only synthetic data.
    <break time="2300ms"/>
    Alumnx Compass turns official knowledge, editable resume evidence and explainable opportunities into one clearer path forward.
  </prosody>
</speak>
"@
$voice = New-Object System.Speech.Synthesis.SpeechSynthesizer
$voice.Rate = 6
$voice.Volume = 100
$voice.SetOutputToWaveFile($output)
$voice.SpeakSsml($ssml)
$voice.Dispose()
Write-Output $output
