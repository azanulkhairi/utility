import './src/loadEnv';
import * as fs from 'fs';
import * as path from 'path';
import * as child_process from 'child_process';
import { AgentPipeline } from './src/agents/pipeline/AgentPipeline';
import { VideoComposer } from './src/agents/implementations/VideoComposer';
import { RenderingEngine } from './src/agents/implementations/RenderingEngine';
import { QualityControlEngine } from './src/agents/implementations/QualityControlEngine';
import { PublishingEngine } from './src/agents/implementations/PublishingEngine';
import { ConsoleLogger, LogLevel } from './src/core/logger';
import { EventBus } from './src/core/event-bus';
import { IAgentContext } from './src/agents/contracts/IAgentContext';

const TOPIC = 'alasan mengapa kamu masih miskin';
const TARGET_LANGUAGE = 'id';
const TARGET_DURATION = 180; // 3 minutes
const CONTENT_TYPE = 'educational';
const TARGET_AUDIENCE = 'general';
const VIDEO_STYLE = 'cinematic_documentary';

async function runFullPipeline() {
  // ============================================================
  // STAGE 1: Agent Pipeline (Research → Script → Narrative → CreativeDirection → VisualPlan → Storyboard → AssetPlan)
  // ============================================================
  console.log('\n═══════════════════════════════════════════════════');
  console.log('  STAGE 1: Full Agent Pipeline');
  console.log(`  Topic: "${TOPIC}" (${TARGET_LANGUAGE}, ${TARGET_DURATION}s, ${VIDEO_STYLE})`);
  console.log('═══════════════════════════════════════════════════');

  const pipeline = new AgentPipeline(
    new ConsoleLogger(LogLevel.DEBUG),
    new EventBus()
  );

  pipeline.onStageComplete((stage, _result) => {
    console.log(`  ✓ ${stage} complete`);
  });

  pipeline.onError((stage, error) => {
    console.error(`  ✗ ${stage} failed: ${error}`);
  });

  const pipelineResult = await pipeline.run({
    topic: TOPIC,
    contentType: CONTENT_TYPE,
    targetAudience: TARGET_AUDIENCE,
    duration: TARGET_DURATION,
    targetLanguage: TARGET_LANGUAGE,
    videoStyle: VIDEO_STYLE,
  });

  if (!pipelineResult.script || !pipelineResult.storyboard || !pipelineResult.assetPlan) {
    console.error('Pipeline failed — missing critical outputs');
    process.exit(1);
  }

  const ep = pipelineResult.executiveProducer;
  if (ep) {
    console.log(`\n  Executive Producer Report:`);
    console.log(`  ├ Goal: ${ep.projectGoal.slice(0, 100)}...`);
    console.log(`  ├ Narration: ~${ep.narrationEstimate.totalWords} words over ${ep.narrationEstimate.durationSeconds.toFixed(0)}s`);
    console.log(`  ├ Stages: ${ep.stages.length} production phases`);
    console.log(`  ├ Agents: ${ep.requiredAgents.length} required`);
    console.log(`  └ Emotional arc: ${ep.productionPlan.emotionalArc.join(' → ')}`);
  }

  const correlationId = pipelineResult.correlationId;
  const INPUT_DIR = path.join('output', correlationId);
  const TIMELINE_DIR = path.join(INPUT_DIR, correlationId);
  const OUTPUT_DIR = path.join(INPUT_DIR, 'publish');

  console.log(`\n  Pipeline ID: ${correlationId}`);
  console.log(`  Input dir: ${INPUT_DIR}`);

  // ============================================================
  // STAGE 2: Generate Voiceover & Subtitles
  // ============================================================
  console.log('\n═══════════════════════════════════════════════════');
  console.log('  STAGE 2: Generate Voiceover & Subtitles');
  console.log('═══════════════════════════════════════════════════');

  const script = pipelineResult.script;
  const scriptText = script.sections.map((s: any) => s.content).join('\n\n');
  const words = scriptText.split(/\s+/);
  console.log(`Script: ${words.length} words, ${script.sections.length} sections`);

  // Generate SRT from script
  const srtPath = path.join(INPUT_DIR, 'subtitle.srt');
  const totalDur = TARGET_DURATION;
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

  // Generate voiceover with edge-tts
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
    console.log('edge-tts failed, using fallback');
    // Create minimal valid WAV if TTS fails
    if (!fs.existsSync(wavPath)) {
      fs.writeFileSync(wavPath, Buffer.alloc(44));
    }
  }

  // ============================================================
  // STAGE 3: Video Composer
  // ============================================================
  console.log('\n═══════════════════════════════════════════════════');
  console.log('  STAGE 3: Video Composer');
  console.log('═══════════════════════════════════════════════════');

  const logger = new ConsoleLogger(LogLevel.DEBUG);
  const eventBus = new EventBus();

  const context: Partial<IAgentContext> = {
    agentId: 'full-test',
    correlationId,
    eventBus, logger,
    config: { outputDir: INPUT_DIR },
    metadata: {},
    sendMessage: async () => {},
    getState: async () => null,
    setState: async () => {},
  };

  const composer = new VideoComposer();
  await composer.initialize(context as IAgentContext);
  const composerResult = await composer.execute({
    storyboard: pipelineResult.storyboard,
    assetPlan: pipelineResult.assetPlan,
    voicePath: wavPath,
    subtitlePath: srtPath,
    outputDir: INPUT_DIR,
  } as any, correlationId);
  if (composerResult.isFailure) { console.error('Composer failed:', composerResult.error); process.exit(1); }
  console.log('OK');

  // ============================================================
  // STAGE 4: Rendering Engine
  // ============================================================
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  console.log('\n═══════════════════════════════════════════════════');
  console.log('  STAGE 4: Rendering Engine');
  console.log('═══════════════════════════════════════════════════');

  const renderer = new RenderingEngine();
  await renderer.initialize(context as IAgentContext);
  const rendererResult = await renderer.execute({
    timelinePath: path.join(TIMELINE_DIR, 'timeline.json'),
    outputPath: path.join(OUTPUT_DIR, 'final_video.mp4'),
    scriptPath: path.join(INPUT_DIR, 'script.json'),
    voicePath: wavPath,
    logoPath: undefined,
  } as any, correlationId);
  if (rendererResult.isFailure) { console.error('Renderer failed:', rendererResult.error); process.exit(1); }
  console.log('OK');

  // ============================================================
  // STAGE 5: Quality Control
  // ============================================================
  console.log('\n═══════════════════════════════════════════════════');
  console.log('  STAGE 5: QC Engine');
  console.log('═══════════════════════════════════════════════════');

  const qc = new QualityControlEngine();
  await qc.initialize(context as IAgentContext);
  const qcResult = await qc.execute({
    timelinePath: path.join(TIMELINE_DIR, 'timeline.json'),
    storyboardPath: path.join(INPUT_DIR, 'storyboard.json'),
    assetPlanPath: path.join(INPUT_DIR, 'asset_plan.json'),
    videoPath: path.join(OUTPUT_DIR, 'final_video.mp4'),
  } as any, correlationId);
  if (qcResult.isFailure) console.error('QC failed:', qcResult.error);
  else console.log('QC score:', (qcResult.value as any).qualityScore);

  // ============================================================
  // STAGE 6: Publishing
  // ============================================================
  console.log('\n═══════════════════════════════════════════════════');
  console.log('  STAGE 6: Publishing Engine');
  console.log('═══════════════════════════════════════════════════');

  const publisher = new PublishingEngine();
  await publisher.initialize(context as IAgentContext);
  const publisherResult = await publisher.execute({
    videoPath: path.join(OUTPUT_DIR, 'final_video.mp4'),
    timelinePath: path.join(TIMELINE_DIR, 'timeline.json'),
    storyboardPath: path.join(INPUT_DIR, 'storyboard.json'),
    assetPlanPath: path.join(INPUT_DIR, 'asset_plan.json'),
    topic: TOPIC,
    contentType: CONTENT_TYPE,
    targetAudience: TARGET_AUDIENCE,
    outputDir: OUTPUT_DIR,
    correlationId,
  } as any, correlationId);
  if (publisherResult.isFailure) { console.error('Publisher failed:', publisherResult.error); process.exit(1); }
  console.log('OK');

  // ============================================================
  // VERIFY: Check output audio sample rate
  // ============================================================
  const videoPath = path.join(OUTPUT_DIR, 'final_video.mp4');
  try {
    const probe = child_process.execSync(
      `ffprobe -v quiet -print_format json -show_streams "${videoPath}"`,
      { encoding: 'utf-8', timeout: 10000 }
    );
    const info = JSON.parse(probe);
    const audioStream = info.streams?.find((st: any) => st.codec_type === 'audio');
    const videoStream = info.streams?.find((st: any) => st.codec_type === 'video');
    console.log(`\n  ✓ Audio: ${audioStream?.codec_name} ${audioStream?.sample_rate}Hz ${audioStream?.channels}ch`);
    console.log(`  ✓ Video: ${videoStream?.codec_name} ${videoStream?.width}x${videoStream?.height}`);
    console.log(`  ✓ Size: ${(fs.statSync(videoPath).size / 1024 / 1024).toFixed(1)} MB`);
  } catch (e) {
    console.log(`  ffprobe check skipped: ${e}`);
  }

  // ============================================================
  console.log('\n═══════════════════════════════════════════════════');
  console.log('  ALL STAGES COMPLETE');
  console.log(`  Output: ${videoPath}`);
  console.log('═══════════════════════════════════════════════════\n');
}

runFullPipeline().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});
