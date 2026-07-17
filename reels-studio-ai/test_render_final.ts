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

const PIPELINE_ID = 'pipeline_1783417317404_jtyxd';
const INPUT_DIR = path.join('output', PIPELINE_ID);
const TIMELINE_DIR = path.join(INPUT_DIR, PIPELINE_ID);
const OUTPUT_DIR = path.join('output', PIPELINE_ID, 'publish');

async function run() {
  const logger = new ConsoleLogger(LogLevel.DEBUG);
  const eventBus = new EventBus();

  const context: Partial<IAgentContext> = {
    agentId: 'antimatter-test',
    correlationId: PIPELINE_ID,
    eventBus, logger,
    config: { outputDir: INPUT_DIR },
    metadata: {},
    sendMessage: async () => {},
    getState: async () => null,
    setState: async () => {},
  };

  // 0. Generate voiceover + SRT from script
  console.log('\n═══════════════════════════════════════');
  console.log('  STAGE 0: Generate Voiceover & Subtitles');
  console.log('═══════════════════════════════════════');

  const script = JSON.parse(fs.readFileSync(path.join(INPUT_DIR, 'script.json'), 'utf-8'));
  const scriptText = script.sections.map((s: any) => s.content).join('\n\n');
  const words = scriptText.split(/\s+/);
  console.log(`Script: ${words.length} words, ${script.sections.length} sections`);

  // Generate SRT from script
  const srtPath = path.join(INPUT_DIR, 'subtitle.srt');
  const totalDur = 120;
  const numSegments = script.sections.length * 2;
  const segDur = totalDur / numSegments;
  const segSize = Math.max(1, Math.ceil(words.length / numSegments));
  const srtLines: string[] = [];
  for (let i = 0; i < numSegments && i * segSize < words.length; i++) {
    const start = i * segDur;
    const end = Math.min((i + 1) * segDur, totalDur);
    const segWords = words.slice(i * segSize, (i + 1) * segSize);
    const text = segWords.join(' ');
    const fmt = (sec: number) => {
      const h = Math.floor(sec / 3600);
      const m = Math.floor((sec % 3600) / 60);
      const s = Math.floor(sec % 60);
      const ms = Math.floor((sec % 1) * 1000);
      return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')},${String(ms).padStart(3,'0')}`;
    };
    srtLines.push(`${i + 1}`);
    srtLines.push(`${fmt(start)} --> ${fmt(end)}`);
    srtLines.push(text);
    srtLines.push('');
  }
  fs.writeFileSync(srtPath, srtLines.join('\n'));
  console.log(`SRT: ${numSegments} entries -> ${srtPath}`);

  // Generate voiceover with edge-tts via Python script
  const wavPath = path.join(INPUT_DIR, 'voice.wav');
  console.log('Generating voiceover via edge-tts...');
  try {
    child_process.execSync(
      `python python/tts_generate.py "${path.resolve(INPUT_DIR, 'script.json')}" "${wavPath.replace(/\\/g, '/')}"`,
      { timeout: 120000, stdio: 'pipe' }
    );
    const size = fs.statSync(wavPath).size;
    console.log(`Voiceover: ${(size / 1024).toFixed(0)} KB -> ${wavPath}`);
  } catch (e) {
    console.log('edge-tts failed, using existing WAV');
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
  console.log('OK');

  // 2. Rendering Engine
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  console.log('\n═══════════════════════════════════════');
  console.log('  STAGE B: Rendering Engine');
  const renderer = new RenderingEngine();
  await renderer.initialize(context as IAgentContext);
  const rendererResult = await renderer.execute({
    timelinePath: path.join(TIMELINE_DIR, 'timeline.json'),
    outputPath: path.join(OUTPUT_DIR, 'final_video.mp4'),
    scriptPath: path.join(INPUT_DIR, 'script.json'),
    voicePath: path.join(INPUT_DIR, 'voice.wav'),
    logoPath: undefined,
  } as any, PIPELINE_ID);
  if (rendererResult.isFailure) { console.error('Renderer failed:', rendererResult.error); process.exit(1); }
  console.log('OK');

  // 3. QC
  console.log('\n═══════════════════════════════════════');
  console.log('  STAGE C: QC Engine');
  const qc = new QualityControlEngine();
  await qc.initialize(context as IAgentContext);
  const qcResult = await qc.execute({
    timelinePath: path.join(TIMELINE_DIR, 'timeline.json'),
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
    timelinePath: path.join(TIMELINE_DIR, 'timeline.json'),
    storyboardPath: path.join(INPUT_DIR, 'storyboard.json'),
    assetPlanPath: path.join(INPUT_DIR, 'asset_plan.json'),
    topic: 'Anti Material',
    contentType: 'educational',
    targetAudience: 'beginners',
    outputDir: OUTPUT_DIR,
    correlationId: PIPELINE_ID,
  } as any, PIPELINE_ID);
  if (publisherResult.isFailure) { console.error('Publisher failed:', publisherResult.error); process.exit(1); }
  console.log('OK');

  console.log('\n═══════════════════════════════════════');
  console.log('  ALL STAGES COMPLETE');
  console.log('═══════════════════════════════════════');
}

run().catch(console.error);
