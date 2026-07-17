import './src/loadEnv';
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

const PIPELINE_ID = 'pipeline_1783564340715_oeni3';
const INPUT_DIR = path.join('output', PIPELINE_ID);
const OUTPUT_DIR = path.join(INPUT_DIR, 'publish');

async function run() {
  const logger = new ConsoleLogger(LogLevel.DEBUG);
  const eventBus = new EventBus();

  const context: Partial<IAgentContext> = {
    agentId: 'full-render',
    correlationId: PIPELINE_ID,
    eventBus, logger,
    config: { outputDir: INPUT_DIR },
    metadata: {},
    sendMessage: async () => {},
    getState: async () => null,
    setState: async () => {},
  };

  // 0. Generate voiceover + SRT
  console.log('\n═══════════════════════════════════════');
  console.log('  STAGE 0: Generate Voiceover & Subtitles');
  console.log('═══════════════════════════════════════');
  const script = JSON.parse(fs.readFileSync(path.join(INPUT_DIR, 'script.json'), 'utf-8'));
  const paragraphs = script.paragraphs;
  const totalEstimated = paragraphs.reduce((s: number, p: any) => s + p.estimated_duration, 0);
  console.log(`Script: ${script.wordCount} words, ${paragraphs.length} paragraphs, ~${totalEstimated}s estimated`);

  // Generate SRT from script paragraphs
  const srtPath = path.join(INPUT_DIR, 'subtitle.srt');
  const srtLines: string[] = [];
  let srtIdx = 0;
  let currentTime = 0;
  for (const p of paragraphs) {
    const words = p.voice_text.split(/\s+/);
    const numChunks = Math.max(1, Math.ceil(words.length / 8));
    const chunkDur = p.estimated_duration / numChunks;
    for (let c = 0; c < numChunks; c++) {
      const start = currentTime + c * chunkDur;
      const end = Math.min(currentTime + (c + 1) * chunkDur, currentTime + p.estimated_duration);
      const segWords = words.slice(c * 8, (c + 1) * 8);
      const text = segWords.join(' ');
      const fmt = (sec: number) => {
        const h = Math.floor(sec / 3600);
        const m = Math.floor((sec % 3600) / 60);
        const s = Math.floor(sec % 60);
        const ms = Math.floor((sec % 1) * 1000);
        return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
      };
      srtLines.push(`${++srtIdx}`);
      srtLines.push(`${fmt(start)} --> ${fmt(end)}`);
      srtLines.push(text);
      srtLines.push('');
    }
    currentTime += p.estimated_duration;
  }
  fs.writeFileSync(srtPath, srtLines.join('\n'));
  console.log(`SRT: ${srtIdx} entries -> ${srtPath}`);

  // TTS
  const wavPath = path.join(INPUT_DIR, 'voice.wav');
  console.log('Generating voiceover via edge-tts...');
  try {
    const ttsScript = path.resolve(INPUT_DIR, 'script.json');
    const outWav = wavPath.replace(/\\/g, '/');
    child_process.execSync(
      `python python/tts_generate.py "${ttsScript}" "${outWav}"`,
      { timeout: 300000, stdio: 'pipe' }
    );
    if (fs.existsSync(wavPath)) {
      const size = fs.statSync(wavPath).size;
      console.log(`Voiceover: ${(size / 1024).toFixed(0)} KB -> ${wavPath}`);
    } else {
      throw new Error('No WAV generated');
    }
  } catch (e) {
    console.log('edge-tts failed, will use silent audio fallback');
    // Create a silent WAV as fallback
    const sampleRate = 24000;
    const numSamples = Math.floor(sampleRate * totalEstimated);
    const buffer = Buffer.alloc(44 + numSamples * 2);
    buffer.write('RIFF', 0);
    buffer.writeUInt32LE(36 + numSamples * 2, 4);
    buffer.write('WAVE', 8);
    buffer.write('fmt ', 12);
    buffer.writeUInt32LE(16, 16);
    buffer.writeUInt16LE(1, 20);
    buffer.writeUInt16LE(1, 22);
    buffer.writeUInt32LE(sampleRate, 24);
    buffer.writeUInt32LE(sampleRate * 2, 28);
    buffer.writeUInt16LE(2, 32);
    buffer.writeUInt16LE(16, 34);
    buffer.write('data', 36);
    buffer.writeUInt32LE(numSamples * 2, 40);
    fs.writeFileSync(wavPath, buffer);
    console.log(`Silent WAV: ${(buffer.length / 1024).toFixed(0)} KB -> ${wavPath}`);
  }

  // 1. Video Composer
  console.log('\n═══════════════════════════════════════');
  console.log('  STAGE A: Video Composer');
  const storyboard = JSON.parse(fs.readFileSync(path.join(INPUT_DIR, 'storyboard.json'), 'utf-8'));
  const assetPlan = JSON.parse(fs.readFileSync(path.join(INPUT_DIR, 'asset_plan.json'), 'utf-8'));
  const composer = new VideoComposer();
  await composer.initialize(context as IAgentContext);
  const composerResult = await composer.execute({
    storyboard, assetPlan,
    voicePath: wavPath,
    subtitlePath: srtPath,
    outputDir: INPUT_DIR,
  } as any, PIPELINE_ID);
  if (composerResult.isFailure) { console.error('Composer failed:', composerResult.error); process.exit(1); }
  console.log('Timeline composed successfully');

  // 2. Rendering Engine
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  console.log('\n═══════════════════════════════════════');
  console.log('  STAGE B: Rendering Engine (Python render_engine.py)');
  const renderer = new RenderingEngine();
  await renderer.initialize(context as IAgentContext);
  const rendererResult = await renderer.execute({
    timelinePath: path.join(INPUT_DIR, PIPELINE_ID, 'timeline.json'),
    outputPath: path.join(OUTPUT_DIR, 'final_video.mp4'),
    scriptPath: path.join(INPUT_DIR, 'script.json'),
    voicePath: path.join(INPUT_DIR, 'voice.wav'),
    logoPath: undefined,
  } as any, PIPELINE_ID);
  if (rendererResult.isFailure) { console.error('Renderer failed:', rendererResult.error); process.exit(1); }
  const renderOutput = rendererResult.value as any;
  console.log(`Render output: ${renderOutput.outputPath}, stages:`, renderOutput.stages?.map((s: any) => `${s.name}=${s.status}`).join(', '));

  // 3. QC
  console.log('\n═══════════════════════════════════════');
  console.log('  STAGE C: QC Engine');
  const qc = new QualityControlEngine();
  await qc.initialize(context as IAgentContext);
  const qcResult = await qc.execute({
    timelinePath: path.join(INPUT_DIR, PIPELINE_ID, 'timeline.json'),
    storyboardPath: path.join(INPUT_DIR, 'storyboard.json'),
    assetPlanPath: path.join(INPUT_DIR, 'asset_plan.json'),
    videoPath: path.join(OUTPUT_DIR, 'final_video.mp4'),
  } as any, PIPELINE_ID);
  if (qcResult.isFailure) console.error('QC failed:', qcResult.error);
  else console.log('QC score:', (qcResult.value as any).qualityScore);

  // 4. Publishing
  console.log('\n═══════════════════════════════════════');
  console.log('  STAGE D: Publishing Engine');
  const publisher = new PublishingEngine();
  await publisher.initialize(context as IAgentContext);
  const publisherResult = await publisher.execute({
    videoPath: path.join(OUTPUT_DIR, 'final_video.mp4'),
    timelinePath: path.join(INPUT_DIR, PIPELINE_ID, 'timeline.json'),
    storyboardPath: path.join(INPUT_DIR, 'storyboard.json'),
    assetPlanPath: path.join(INPUT_DIR, 'asset_plan.json'),
    topic: 'kenapa matematika itu sulit bagi kebanyakan orang',
    contentType: 'educational',
    targetAudience: 'pelajar dan mahasiswa',
    outputDir: OUTPUT_DIR,
    correlationId: PIPELINE_ID,
  } as any, PIPELINE_ID);
  if (publisherResult.isFailure) { console.error('Publisher failed:', publisherResult.error); process.exit(1); }
  console.log('Publishing metadata generated');

  // Done
  const videoPath = path.join(OUTPUT_DIR, 'final_video.mp4');
  if (fs.existsSync(videoPath)) {
    const stats = fs.statSync(videoPath);
    console.log('\n═══════════════════════════════════════');
    console.log('  ALL STAGES COMPLETE');
    console.log('═══════════════════════════════════════');
    console.log(`  Video: ${videoPath}`);
    console.log(`  Size: ${(stats.size / 1024 / 1024).toFixed(1)} MB`);
    console.log(`  Pipeline: ${PIPELINE_ID}`);
    console.log('═══════════════════════════════════════');
  }
}

run().catch(console.error);
