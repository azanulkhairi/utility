import './src/loadEnv';
import * as fs from 'fs';
import * as path from 'path';
import { VideoComposer } from './src/agents/implementations/VideoComposer';
import { ConsoleLogger, LogLevel } from './src/core/logger';
import { EventBus } from './src/core/event-bus';
import { IAgentContext } from './src/agents/contracts/IAgentContext';
import { exportDaVinci } from './src/export/DaVinciExport';

const PIPELINE_ID = process.argv[2] || 'pipeline_1783597175799_rbvel';
const INPUT_DIR = path.join('output', PIPELINE_ID);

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

  // 2. DaVinci Export (scene + audio + subtitle package)
  //    Replaces the slow synthetic-video RenderingEngine. You finish the
  //    edit manually in DaVinci Resolve using the per-scene clips + SRTs.
  console.log('\n=== STAGE 2: DaVinci Export (scene + audio + subtitle) ===');
  const result = exportDaVinci({
    inputDir: INPUT_DIR,
    pipelineId: PIPELINE_ID,
    language: (script.targetLanguage as string) || 'id',
  });

  console.log('\n═══════════════════════════════════════');
  console.log('  DAVINCI EXPORT COMPLETE');
  console.log('═══════════════════════════════════════');
  console.log(`  Export dir : ${result.exportDir}`);
  console.log(`  Voice      : ${path.basename(result.voicePath)} (${result.totalDuration.toFixed(1)}s)`);
  console.log(`  Scenes     : ${result.scenes.length}`);
  for (const sc of result.scenes) {
    console.log(`    Scene ${String(sc.sceneNumber).padStart(2, '0')}: ${sc.duration.toFixed(1)}s  ${sc.audioFile} + ${sc.srtFile}`);
  }
  console.log(`  Manifest   : ${result.manifestPath}`);
  console.log('═══════════════════════════════════════');
}

main().catch(console.error);
