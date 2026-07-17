import dotenv from 'dotenv';
dotenv.config({ override: true });

import * as fs from 'fs';
import * as path from 'path';
import * as child_process from 'child_process';
import { AgentPipeline, PipelineResult } from './src/agents/pipeline/AgentPipeline';
import { VideoComposer } from './src/agents/implementations/VideoComposer';
import { RenderingEngine } from './src/agents/implementations/RenderingEngine';
import { QualityControlEngine } from './src/agents/implementations/QualityControlEngine';
import { PublishingEngine } from './src/agents/implementations/PublishingEngine';
import { ConsoleLogger, LogLevel } from './src/core/logger';
import { EventBus } from './src/core/event-bus';
import { IAgentContext } from './src/agents/contracts/IAgentContext';

const OUTPUT_BASE = path.join(process.cwd(), 'output');

const TOPICS = [
  {
    topic: 'Cara Kerja Otakmu Diam-diam Menyabotase Hidupmu (Neuroscience of Self-Sabotage)',
    duration: 360,
    audience: 'orang yang merasa potensinya terhambat oleh kebiasaan dan pola pikir sendiri',
    contentType: 'educational',
    videoStyle: 'cinematic_documentary',
  },
];

function createProgressBar(current: number, total: number, label: string): string {
  const barWidth = 40;
  const filled = Math.round((current / total) * barWidth);
  const empty = barWidth - filled;
  const bar = '\u2588'.repeat(filled) + '\u2591'.repeat(empty);
  const pct = ((current / total) * 100).toFixed(1);
  return `[${bar}] ${pct}% | ${label}`;
}

async function runFullPipeline(topicConfig: typeof TOPICS[0], topicIndex: number): Promise<void> {
  const { topic, duration, audience, contentType, videoStyle } = topicConfig;

  console.log('\n' + '='.repeat(70));
  console.log(`  VIDEO ${topicIndex + 1}/${TOPICS.length}`);
  console.log(`  "${topic}"`);
  console.log(`  ${duration}s (${Math.round(duration / 60)} menit)`);
  console.log('='.repeat(70) + '\n');

  // ============================================================
  // STAGE 1: Agent Pipeline (Research → Script → Narrative → Creative → Visual → Storyboard → Asset)
  // ============================================================
  console.log('\n--- STAGE 1: Agent Pipeline ---');
  console.log(createProgressBar(0, 8, 'Starting pipeline...'));

  const pipeline = new AgentPipeline(
    new ConsoleLogger(LogLevel.INFO),
    new EventBus()
  );

  let completedStages = 0;
  const totalStages = 8;

  pipeline.onStageComplete((stage, _result) => {
    completedStages++;
    process.stdout.write('\r' + createProgressBar(completedStages, totalStages, `Stage: ${stage}`) + '\n');
  });

  pipeline.onError((stage, error) => {
    console.error(`\n  [FAIL] ${stage}: ${error}`);
  });

  const pipelineResult: PipelineResult = await pipeline.run({
    topic,
    duration,
    contentType,
    targetLanguage: 'id',
    targetAudience: audience,
    videoStyle,
    tone: 'educational',
  });

  if (!pipelineResult.script || !pipelineResult.storyboard || !pipelineResult.assetPlan) {
    throw new Error(`Pipeline failed — missing critical outputs for "${topic}"`);
  }

  const correlationId = pipelineResult.correlationId;
  const INPUT_DIR = path.join(OUTPUT_BASE, correlationId);
  const OUTPUT_DIR = path.join(INPUT_DIR, 'publish');
  const TIMELINE_DIR = path.join(INPUT_DIR, correlationId); // VideoComposer saves to nested dir

  fs.mkdirSync(INPUT_DIR, { recursive: true });
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });

  console.log(`\n  Pipeline ID: ${correlationId}`);
  console.log(`  Output dir: ${OUTPUT_DIR}`);

  // Save pipeline outputs
  const scriptOutput = pipelineResult.script;
  fs.writeFileSync(path.join(INPUT_DIR, 'script.json'), JSON.stringify(scriptOutput, null, 2));
  if (pipelineResult.storyboard) {
    fs.writeFileSync(path.join(INPUT_DIR, 'storyboard.json'), JSON.stringify(pipelineResult.storyboard, null, 2));
  }
  if (pipelineResult.assetPlan) {
    fs.writeFileSync(path.join(INPUT_DIR, 'asset_plan.json'), JSON.stringify(pipelineResult.assetPlan, null, 2));
  }
  const ep = pipelineResult.executiveProducer;
  if (ep) {
    fs.writeFileSync(path.join(INPUT_DIR, 'executive_producer.json'), JSON.stringify(ep, null, 2));
  }
  if (pipelineResult.narrative) {
    fs.writeFileSync(path.join(INPUT_DIR, 'narrative.json'), JSON.stringify(pipelineResult.narrative, null, 2));
  }
  if (pipelineResult.creativeDirection) {
    fs.writeFileSync(path.join(INPUT_DIR, 'creative_direction.json'), JSON.stringify(pipelineResult.creativeDirection, null, 2));
  }
  if (pipelineResult.visualPlan) {
    fs.writeFileSync(path.join(INPUT_DIR, 'visual_plan.json'), JSON.stringify(pipelineResult.visualPlan, null, 2));
  }

  const scriptText = scriptOutput.sections ? scriptOutput.sections.map((s: any) => s.content).join('\n\n') : '';
  const wordCount = scriptText.split(/\s+/).filter(Boolean).length;
  console.log(`  Script: ${wordCount} words`);

  // Save pipeline summary
  const summary = {
    topic,
    correlationId,
    duration,
    contentType,
    targetAudience: audience,
    wordCount,
    estimatedDuration: scriptOutput.estimatedDuration,
    generatedAt: new Date().toISOString(),
  };
  fs.writeFileSync(path.join(INPUT_DIR, 'pipeline_summary.json'), JSON.stringify(summary, null, 2));

  // ============================================================
  // STAGE 2: Generate Voiceover & Subtitles
  // ============================================================
  console.log('\n--- STAGE 2: Voiceover & Subtitles ---');

  const wavPath = path.join(INPUT_DIR, 'voice.wav');

  // TTS via edge-tts
  console.log('  Generating voiceover via edge-tts...');
  try {
    const ttsScript = path.resolve(INPUT_DIR, 'script.json');
    const outWav = wavPath.replace(/\\/g, '/');
    child_process.execSync(
      `python python/tts_generate.py "${ttsScript}" "${outWav}" id`,
      { timeout: 600000, stdio: 'pipe', cwd: process.cwd() }
    );
    if (fs.existsSync(wavPath)) {
      const size = fs.statSync(wavPath).size;
      console.log(`  Voiceover: ${(size / 1024).toFixed(0)} KB`);
    } else {
      throw new Error('No WAV generated');
    }
  } catch (e) {
    console.log('  edge-tts failed, generating silent fallback...');
    const wc = scriptText.split(/\s+/).filter(Boolean).length;
    const totalEstimated = Math.max(60, Math.min(duration, wc * 0.35));
    const sampleRate = 44100;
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
    console.log(`  Silent WAV: ${(buffer.length / 1024).toFixed(0)} KB, ${totalEstimated.toFixed(0)}s`);
  }

  // Generate SRT from script paragraphs or sections
  console.log('  Generating subtitles...');
  const srtPath = path.join(INPUT_DIR, 'subtitle.srt');
  const paragraphs = (scriptOutput as any).paragraphs || [];
  const sections = (scriptOutput as any).sections || [];
  const items = paragraphs.length > 0 ? paragraphs : sections.map((s: any) => ({
    voice_text: s.content,
    estimated_duration: s.estimatedDuration || (wordCount > 0 ? (s.content.split(/\s+/).length / wordCount) * (scriptOutput.estimatedDuration || duration) : 5),
  }));
  const srtLines: string[] = [];
  let srtIdx = 0;
  let currentTime = 0;

  for (const item of items) {
    const words = (item.voice_text || item.content || '').split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;
    const itemDur = item.estimated_duration || 5;
    const numChunks = Math.max(1, Math.ceil(words.length / 10));
    const chunkDur = itemDur / numChunks;
    for (let c = 0; c < numChunks; c++) {
      const start = currentTime + c * chunkDur;
      const end = Math.min(currentTime + (c + 1) * chunkDur, currentTime + itemDur);
      const segWords = words.slice(c * 10, (c + 1) * 10);
      const text = segWords.join(' ');
      if (!text.trim()) continue;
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
    currentTime += itemDur;
  }
  fs.writeFileSync(srtPath, srtLines.join('\n'));
  console.log(`  SRT: ${srtIdx} entries`);

  // ============================================================
  // STAGE 3: Video Composer
  // ============================================================
  console.log('\n--- STAGE 3: Video Composer ---');

  const logger = new ConsoleLogger(LogLevel.DEBUG);
  const eventBus = new EventBus();

  const context: Partial<IAgentContext> = {
    agentId: `runner-${correlationId}`,
    correlationId,
    eventBus, logger,
    config: { outputDir: INPUT_DIR } as any,
    metadata: {},
    sendMessage: async () => {},
    getState: async () => null,
    setState: async () => {},
  };

  const composer = new VideoComposer();
  await composer.initialize(context as IAgentContext);

  const storyboard = pipelineResult.storyboard!;
  const assetPlan = pipelineResult.assetPlan!;

  try {
    const composerResult = await composer.execute({
      storyboard,
      assetPlan,
      voicePath: wavPath,
      subtitlePath: srtPath,
      outputDir: INPUT_DIR,
    } as any, correlationId);
    if (composerResult.isFailure) {
      console.log(`  Composer warning: ${composerResult.error}, using fallback timeline...`);
    } else {
      console.log('  Timeline composed successfully');
    }
  } catch (e: any) {
    console.log(`  Composer error: ${e.message}, continuing...`);
  }

  // ============================================================
  // STAGE 4: Rendering Engine (Python)
  // ============================================================
  console.log('\n--- STAGE 4: Rendering Engine ---');

  const timelinePath = path.join(TIMELINE_DIR, 'timeline.json');

  // Ensure timeline.json exists
  if (!fs.existsSync(timelinePath)) {
    console.log('  Timeline not found at ' + timelinePath + ', using storyboard directly for render');
  }

  const renderer = new RenderingEngine();
  await renderer.initialize(context as IAgentContext);

  const finalVideoPath = path.join(OUTPUT_DIR, 'final_video.mp4');
  console.log('  Rendering video (this may take several minutes)...');

  try {
    const rendererResult = await renderer.execute({
      timelinePath,
      outputPath: finalVideoPath,
      scriptPath: path.join(INPUT_DIR, 'script.json'),
      voicePath: wavPath,
      logoPath: undefined,
    } as any, correlationId);

    if (rendererResult.isFailure) {
      console.log(`  Renderer warning: ${rendererResult.error}`);
    } else {
      const renderOutput = rendererResult.value as any;
      console.log(`  Render complete: ${renderOutput.outputPath}`);
      if (renderOutput.stages) {
        for (const stage of renderOutput.stages) {
          console.log(`    ${stage.name}: ${stage.status} (${(stage.durationMs / 1000).toFixed(1)}s)`);
        }
      }
    }
  } catch (e: any) {
    console.log(`  Renderer error: ${e.message}`);
  }

  // ============================================================
  // STAGE 5: Quality Control
  // ============================================================
  console.log('\n--- STAGE 5: Quality Control ---');

  const qc = new QualityControlEngine();
  await qc.initialize(context as IAgentContext);
  try {
    const qcResult = await qc.execute({
      timelinePath,
      storyboardPath: path.join(INPUT_DIR, 'storyboard.json'),
      assetPlanPath: path.join(INPUT_DIR, 'asset_plan.json'),
      videoPath: finalVideoPath,
    } as any, correlationId);
    if (qcResult.isFailure) {
      console.log(`  QC warning: ${qcResult.error}`);
    } else {
      const qcVal = qcResult.value as any;
      console.log(`  QC Score: ${qcVal.qualityScore ?? 'N/A'}`);
      if (qcVal.checks) {
        for (const c of qcVal.checks) {
          const icon = c.status === 'pass' ? '\u2713' : c.status === 'warn' ? '\u26A0' : '\u2717';
          console.log(`    ${icon} ${c.name}: ${c.score ?? c.status}`);
        }
      }
    }
  } catch (e: any) {
    console.log(`  QC error: ${e.message}`);
  }

  // ============================================================
  // STAGE 6: Publishing Engine
  // ============================================================
  console.log('\n--- STAGE 6: Publishing Engine ---');

  const publisher = new PublishingEngine();
  await publisher.initialize(context as IAgentContext);
  try {
    const publisherResult = await publisher.execute({
      videoPath: finalVideoPath,
      timelinePath,
      storyboardPath: path.join(INPUT_DIR, 'storyboard.json'),
      assetPlanPath: path.join(INPUT_DIR, 'asset_plan.json'),
      topic,
      contentType,
      targetAudience: audience,
      outputDir: OUTPUT_DIR,
      correlationId,
    } as any, correlationId);
    if (publisherResult.isFailure) {
      console.log(`  Publishing warning: ${publisherResult.error}`);
    } else {
      console.log('  Publishing metadata generated');
    }
  } catch (e: any) {
    console.log(`  Publishing error: ${e.message}`);
  }

  // ============================================================
  // VERIFICATION
  // ============================================================
  console.log('\n--- Verification ---');

  let verified = false;
  if (fs.existsSync(finalVideoPath)) {
    const stats = fs.statSync(finalVideoPath);
    const sizeMB = (stats.size / 1024 / 1024).toFixed(1);
    if (stats.size > 1000) {
      console.log(`  \u2713 Video: ${finalVideoPath}`);
      console.log(`  \u2713 Size: ${sizeMB} MB`);
      verified = true;
    } else {
      console.log(`  \u26A0 Video file too small (${sizeMB} MB), may be incomplete`);
    }
  } else {
    console.log('  \u2717 Video file not found');
  }

  // Try ffprobe
  try {
    const probe = child_process.execSync(
      `ffprobe -v quiet -print_format json -show_streams "${finalVideoPath}"`,
      { encoding: 'utf-8', timeout: 15000 }
    );
    const info = JSON.parse(probe);
    const audioStream = info.streams?.find((st: any) => st.codec_type === 'audio');
    const videoStream = info.streams?.find((st: any) => st.codec_type === 'video');
    if (videoStream) {
      console.log(`  \u2713 Video: ${videoStream.codec_name} ${videoStream.width}x${videoStream.height}`);
    }
    if (audioStream) {
      console.log(`  \u2713 Audio: ${audioStream.codec_name} ${audioStream.sample_rate}Hz`);
    }
    verified = true;
  } catch {
    console.log('  ffprobe check skipped');
  }

  console.log(`\n  === VIDEO ${topicIndex + 1} DONE ===`);
  console.log(`  Correlation ID: ${correlationId}`);
  console.log(`  Output folder: ${OUTPUT_DIR}`);
  console.log(`  Video: ${finalVideoPath}`);
  if (verified) {
    console.log(`  Status: \u2713 READY TO UPLOAD`);
  } else {
    console.log(`  Status: \u26A0 CHECK REQUIRED`);
  }
  console.log('');
}

async function main() {
  console.log('='.repeat(70));
  console.log('  OpenStudio AI — Batch Video Generator');
  console.log('  Generating ' + TOPICS.length + ' videos sequentially');
  console.log('='.repeat(70));

  const startTime = Date.now();

  for (let i = 0; i < TOPICS.length; i++) {
    try {
      await runFullPipeline(TOPICS[i], i);
    } catch (err) {
      console.error(`\n!!! Video ${i + 1} FAILED: ${err instanceof Error ? err.message : String(err)}`);
      console.error(err instanceof Error ? err.stack : '');
    }
  }

  const totalElapsed = ((Date.now() - startTime) / 1000 / 60).toFixed(1);
  console.log('='.repeat(70));
  console.log(`  ALL DONE — Total time: ${totalElapsed} minutes`);
  console.log('='.repeat(70));

  // Final summary
  console.log('\n--- OUTPUT SUMMARY ---');
  for (let i = 0; i < TOPICS.length; i++) {
    const topic = TOPICS[i].topic;
    const outputDirs = fs.readdirSync(OUTPUT_BASE).filter(d => d.startsWith('pipeline_'));
    if (outputDirs.length > 0) {
      console.log(`\n[${i + 1}] ${topic.slice(0, 60)}...`);
      console.log(`     Output: ${path.join(OUTPUT_BASE, outputDirs[outputDirs.length - 1 - (TOPICS.length - 1 - i) >= 0 ? outputDirs.length - 1 - (TOPICS.length - 1 - i) : 0], 'publish', 'final_video.mp4')}`);
    }
  }
  console.log('\nAll videos ready! Check the output directories above.');
}

main().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});
