import * as fs from 'fs';
import * as path from 'path';
import { VideoComposer } from './src/agents/implementations/VideoComposer';
import { RenderingEngine } from './src/agents/implementations/RenderingEngine';
import { ConsoleLogger, LogLevel } from './src/core/logger';
import { EventBus } from './src/core/event-bus';
import { IAgentContext } from './src/agents/contracts/IAgentContext';

const PIPELINE_ID = process.argv[2] || 'pipeline_1783597175799_rbvel';
const INPUT_DIR = path.join('output', PIPELINE_ID);
const OUTPUT_DIR = path.join(INPUT_DIR, 'publish');

async function main() {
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

  // 0. Generate SRT
  console.log('\n=== STAGE 0: SRT Subtitles ===');
  const script = JSON.parse(fs.readFileSync(path.join(INPUT_DIR, 'script.json'), 'utf-8'));
  const paragraphs = script.paragraphs;
  const wavPath = path.join(INPUT_DIR, 'voice.wav');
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

  // 1. Video Composer
  console.log('\n=== STAGE 1: Video Composer ===');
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
  console.log('\n=== STAGE 2: Rendering Engine (Python) ===');
  const renderer = new RenderingEngine();
  await renderer.initialize(context as IAgentContext);
  const rendererResult = await renderer.execute({
    timelinePath: path.join(INPUT_DIR, PIPELINE_ID, 'timeline.json'),
    outputPath: path.join(OUTPUT_DIR, 'final_video.mp4'),
    scriptPath: path.join(INPUT_DIR, 'script.json'),
    voicePath: wavPath,
    logoPath: undefined,
  } as any, PIPELINE_ID);
  if (rendererResult.isFailure) { console.error('Renderer failed:', rendererResult.error); process.exit(1); }
  const renderOutput = rendererResult.value as any;
  console.log(`Render output: ${renderOutput.outputPath}`);

  // Done
  const videoPath = path.join(OUTPUT_DIR, 'final_video.mp4');
  if (fs.existsSync(videoPath)) {
    const stats = fs.statSync(videoPath);
    console.log('\n═══════════════════════════════════════');
    console.log('  RENDER COMPLETE');
    console.log('═══════════════════════════════════════');
    console.log(`  Video: ${videoPath}`);
    console.log(`  Size: ${(stats.size / 1024 / 1024).toFixed(1)} MB`);
    console.log('═══════════════════════════════════════');
  }
}

main().catch(console.error);
