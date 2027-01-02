import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const demoDir = path.join(root, "docs", "demo");
const videoPath = path.join(demoDir, "alumnx-compass-explainer-demo.webm");
const audioPath = path.join(demoDir, "alumnx-compass-explainer-narration.wav");
const outputPath = path.join(demoDir, "alumnx-compass-explainer-demo-narrated.webm");
const videoData = `data:video/webm;base64,${fs.readFileSync(videoPath).toString("base64")}`;
const audioData = `data:audio/wav;base64,${fs.readFileSync(audioPath).toString("base64")}`;

const browser = await chromium.launch({ channel: "msedge", headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.setContent('<video id="v" playsinline></video><audio id="a"></audio>');
const encoded = await page.evaluate(async ({ videoSrc, audioSrc }) => {
  const video = document.querySelector("#v");
  const audio = document.querySelector("#a");
  video.src = videoSrc;
  audio.src = audioSrc;
  await Promise.all([
    new Promise((resolve, reject) => { video.onloadedmetadata = resolve; video.onerror = () => reject(new Error("video metadata failed")); }),
    new Promise((resolve, reject) => { audio.onloadedmetadata = resolve; audio.onerror = () => reject(new Error("audio metadata failed")); }),
  ]);
  audio.playbackRate = audio.duration / video.duration;
  video.muted = true;
  const stream = video.captureStream();
  const audioStream = audio.captureStream ? audio.captureStream() : audio.mozCaptureStream();
  for (const track of audioStream.getAudioTracks()) stream.addTrack(track);
  const recorder = new MediaRecorder(stream, { mimeType: "video/webm;codecs=vp9,opus", videoBitsPerSecond: 6500000, audioBitsPerSecond: 128000 });
  const chunks = [];
  recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
  const stopped = new Promise((resolve) => { recorder.onstop = resolve; });
  recorder.start(1000);
  await Promise.all([video.play(), audio.play()]);
  await new Promise((resolve) => { video.onended = resolve; });
  recorder.stop();
  await stopped;
  const blob = new Blob(chunks, { type: "video/webm" });
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return { base64: btoa(binary), videoDuration: video.duration, audioDuration: audio.duration };
}, { videoSrc: videoData, audioSrc: audioData });

fs.writeFileSync(outputPath, Buffer.from(encoded.base64, "base64"));
await browser.close();
console.log(JSON.stringify({ outputPath, ...encoded, bytes: fs.statSync(outputPath).size }));
