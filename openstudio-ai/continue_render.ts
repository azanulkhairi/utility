import dotenv from 'dotenv';
dotenv.config({ override: true });

import * as fs from 'fs';
import * as path from 'path';
import * as child_process from 'child_process';
import { VideoComposer } from './src/agents/implementations/VideoComposer';
import { RenderingEngine } from './src/agents/implementations/RenderingEngine';
import { QualityControlEngine } from './src/agents/implementations/QualityControlEngine';
import { PublishingEngine } from './src/agents/implementations/PublishingEngine';
import { ConsoleLogger, LogLevel } from './src/core/logger';
import { EventBus } from './src/core/event-bus';
import { IAgentContext } from './src/agents/contracts/IAgentContext';

// Usage: npx ts-node continue_render.ts <output/execution_id> [--topic "..."] [--audience "..."]

function parseArgs(argv: string[]) {
  const dir = argv[2];
  let topic = '';
  let audience = 'general';
  for (let i = 3; i < argv.length; i++) {
    if (argv[i] === '--topic') topic = argv[++i] || '';
    else if (argv[i] === '--audience') audience = argv[++i] || 'general';
  }
  return { dir, topic, audience };
}

async function main() {
  const { dir: inputArg, topic: topicArg, audience } = parseArgs(process.argv);

  if (!inputArg) {
    console.log('\nUsage: npx ts-node continue_render.ts <output/execution_id> [--topic "..."] [--audience "..."]\n');
    process.exit(1);
  }

  const INPUT_DIR = path.resolve(inputArg);
  if (!fs.existsSync(INPUT_DIR)) {
    console.error(`Directory not found: ${INPUT_DIR}`);
    process.exit(1);
  }

  const correlationId = path.basename(INPUT_DIR);
  const OUTPUT_DIR = path.join(INPUT_DIR, 'publish');
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });

  const scriptPath = path.join(INPUT_DIR, 'script.json');
  const storyboardPath = path.join(INPUT_DIR, 'storyboard.json');
  const assetPlanPath = path.join(INPUT_DIR, 'asset_plan.json');

  if (!fs.existsSync(scriptPath) || !fs.existsSync(storyboardPath) || !fs.existsSync(assetPlanPath)) {
    console.error('Missing required JSON (script.json / storyboard.json / asset_plan.json).');
    console.error('Pastikan kamu menjalankan "npm run pipeline" (Cara B) terlebih dahulu.');
    process.exit(1);
  }

  const scriptOutput = JSON.parse(fs.readFileSync(scriptPath, 'utf-8'));
  const storyboard = JSON.parse(fs.readFileSync(storyboardPath, 'utf-8'));
  const assetPlan = JSON.parse(fs.readFileSync(assetPlanPath, 'utf-8'));

  const topic = topicArg || scriptOutput.title || scriptOutput.topic || 'Untitled';
  const language = (scriptOutput.language || 'id').toLowerCase().startsWith('id') ? 'id' : 'en';

  // ---- STAGE 2: Voiceover & Subtitles ----
  console.log('\n--- STAGE 2: Voiceover & Subtitles ---');
  const wavPath = path.join(INPUT_DIR, 'voice.wav');
  console.log('  Generating voiceover via edge-tts...');
  try {
    const ttsScript = scriptPath.replace(/\\/g, '/');
    const outWav = wavPath.replace(/\\/g, '/');
    child_process.execSync(
      `python python/tts_generate.py "${ttsScript}" "${outWav}" ${language}`,
      { timeout: 600000, stdio: 'pipe', cwd: process.cwd() }
    );
    if (fs.existsSync(wavPath)) {
      console.log(`  Voiceover: ${(fs.statSync(wavPath).size / 1024).toFixed(0)} KB`);
    } else {
      throw new Error('No WAV generated');
    }
  } catch (e) {
    console.log('  edge-tts failed, generating silent fallback...');
    const scriptText = scriptOutput.sections ? scriptOutput.sections.map((s: any) => s.content).join('\n\n') : '';
    const wc = scriptText.split(/\s+/).filter(Boolean).length;
    const duration = scriptOutput.estimatedDuration || 300;
    const totalEstimated = Math.max(60, Math.min(duration, wc * 0.35));
    const sampleRate = 44100;
    const numSamples = Math.floor(sampleRate * totalEstimated);
    const buffer = Buffer.alloc(44 + numSamples * 2);
    buffer.write('RIFF', 0); buffer.writeUInt32LE(36 + numSamples * 2, 4); buffer.write('WAVE', 8);
    buffer.write('fmt ', 12); buffer.writeUInt32LE(16, 16); buffer.writeUInt16LE(1, 20);
    buffer.writeUInt16LE(1, 22); buffer.writeUInt32LE(sampleRate, 24); buffer.writeUInt32LE(sampleRate * 2, 28);
    buffer.writeUInt16LE(2, 32); buffer.writeUInt16LE(16, 34); buffer.write('data', 36);
    buffer.writeUInt32LE(numSamples * 2, 40);
    fs.writeFileSync(wavPath, buffer);
    console.log(`  Silent WAV: ${(buffer.length / 1024).toFixed(0)} KB, ${totalEstimated.toFixed(0)}s`);
  }

  console.log('  Generating subtitles...');
  const srtPath = path.join(INPUT_DIR, 'subtitle.srt');
  const paragraphs = scriptOutput.paragraphs || [];
  const sections = scriptOutput.sections || [];
  const items = paragraphs.length > 0 ? paragraphs : sections.map((s: any) => ({
    voice_text: s.content,
    estimated_duration: s.estimatedDuration || 5,
  }));
  const srtLines: string[] = [];
  let srtIdx = 0;
  let currentTime = 0;
  const fmt = (sec: number) => {
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = Math.floor(sec % 60);
    const ms = Math.floor((sec % 1) * 1000);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
  };
  for (const item of items) {
    const words = (item.voice_text || item.content || '').split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;
    const itemDur = item.estimated_duration || 5;
    const numChunks = Math.max(1, Math.ceil(words.length / 10));
    const chunkDur = itemDur / numChunks;
    for (let c = 0; c < numChunks; c++) {
      const start = currentTime + c * chunkDur;
      const end = Math.min(currentTime + (c + 1) * chunkDur, currentTime + itemDur);
      const text = words.slice(c * 10, (c + 1) * 10).join(' ');
      if (!text.trim()) continue;
      srtLines.push(`${++srtIdx}`, `${fmt(start)} --> ${fmt(end)}`, text, '');
    }
    currentTime += itemDur;
  }
  fs.writeFileSync(srtPath, srtLines.join('\n'));
  console.log(`  SRT: ${srtIdx} entries`);

  // ---- STAGE 3: Video Composer ----
  console.log('\n--- STAGE 3: Video Composer ---');
  const logger = new ConsoleLogger(LogLevel.DEBUG);
  const eventBus = new EventBus();
  const context: Partial<IAgentContext> = {
    agentId: `continue-${correlationId}`, correlationId, eventBus, logger,
    config: { outputDir: INPUT_DIR } as any, metadata: {},
    sendMessage: async () => {}, getState: async () => null, setState: async () => {},
  };
  const composer = new VideoComposer();
  await composer.initialize(context as IAgentContext);
  try {
    const r = await composer.execute({ storyboard, assetPlan, voicePath: wavPath, subtitlePath: srtPath, outputDir: INPUT_DIR } as any, correlationId);
    if (r.isFailure) console.log(`  Composer warning: ${r.error}`);
    else console.log('  Timeline composed successfully');
  } catch (e: any) { console.log(`  Composer error: ${e.message}`); }

  const timelinePath = path.join(INPUT_DIR, 'timeline.json');
  if (!fs.existsSync(timelinePath)) console.log('  Timeline not found, renderer will use storyboard directly.');

  // ---- STAGE 4: Rendering Engine ----
  console.log('\n--- STAGE 4: Rendering Engine ---');
  const finalVideoPath = path.join(OUTPUT_DIR, 'final_video.mp4');
  const renderer = new RenderingEngine();
  await renderer.initialize(context as IAgentContext);
  try {
    const r = await renderer.execute({
      timelinePath, outputPath: finalVideoPath,
      scriptPath, voicePath: wavPath, logoPath: undefined,
    } as any, correlationId);
    if (r.isFailure) console.log(`  Renderer warning: ${r.error}`);
    else {
      const o = r.value as any;
      console.log(`  Render complete: ${o.outputPath}`);
      (o.stages || []).forEach((st: any) => console.log(`    ${st.name}: ${st.status} (${(st.durationMs / 1000).toFixed(1)}s)`));
    }
  } catch (e: any) { console.log(`  Renderer error: ${e.message}`); }

  // ---- STAGE 5: Quality Control ----
  console.log('\n--- STAGE 5: Quality Control ---');
  const qc = new QualityControlEngine();
  await qc.initialize(context as IAgentContext);
  try {
    const r = await qc.execute({ timelinePath, storyboardPath, assetPlanPath, videoPath: finalVideoPath } as any, correlationId);
    if (r.isFailure) console.log(`  QC warning: ${r.error}`);
    else {
      const v = r.value as any;
      console.log(`  QC Score: ${v.qualityScore ?? 'N/A'}`);
      (v.checks || []).forEach((c: any) => {
        const icon = c.status === 'pass' ? '✓' : c.status === 'warn' ? '⚠' : '✗';
        console.log(`    ${icon} ${c.name}: ${c.score ?? c.status}`);
      });
    }
  } catch (e: any) { console.log(`  QC error: ${e.message}`); }

  // ---- STAGE 6: Publishing Engine ----
  console.log('\n--- STAGE 6: Publishing Engine ---');
  const publisher = new PublishingEngine();
  await publisher.initialize(context as IAgentContext);
  try {
    const r = await publisher.execute({
      videoPath: finalVideoPath, timelinePath, storyboardPath, assetPlanPath,
      topic, contentType: scriptOutput.contentType || 'educational',
      targetAudience: audience, outputDir: OUTPUT_DIR, correlationId,
    } as any, correlationId);
    if (r.isFailure) console.log(`  Publishing warning: ${r.error}`);
    else console.log('  Publishing metadata generated');
  } catch (e: any) { console.log(`  Publishing error: ${e.message}`); }

  // ---- Verification ----
  console.log('\n--- Verification ---');
  if (fs.existsSync(finalVideoPath) && fs.statSync(finalVideoPath).size > 1000) {
    console.log(`  ✓ Video: ${finalVideoPath} (${(fs.statSync(finalVideoPath).size / 1024 / 1024).toFixed(1)} MB)`);
    console.log('  Status: ✓ READY TO UPLOAD');
  } else {
    console.log('  ✗ Video not found — check render stage above.');
  }
}

main().catch(err => { console.error('Fatal error:', err); process.exit(1); });
