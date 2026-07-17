import './src/loadEnv';
import * as fs from 'fs';
import * as path from 'path';
import * as cp from 'child_process';
import { AgentPipeline } from './src/agents/pipeline/AgentPipeline';
import { VideoComposer } from './src/agents/implementations/VideoComposer';
import { ConsoleLogger, LogLevel } from './src/core/logger';
import { EventBus } from './src/core/event-bus';
import { IAgentContext } from './src/agents/contracts/IAgentContext';
import { exportDaVinci } from './src/export/DaVinciExport';

interface Idea {
  topic: string;
  type: string; // contentType -> maps to genre
  audience: string;
  tone: string;
}

// 5 ide berbeda tipe (facts / mythbust / psychology / finance / opinion)
const IDEAS: Idea[] = [
  { topic: '1% Rule: rahasia compound effect yang bikin orang biasa jadi luar biasa dalam setahun', type: 'reels_finance', audience: 'anak muda Indonesia pekerja dan pelajar yang ingin produktif', tone: 'energetic' },
  { topic: 'Psikologi Dopamine: kenapa kamu susah fokus dan terus buka HP', type: 'reels_psychology', audience: 'anak muda Indonesia yang kecanduan scroll sosmed dan ingin fokus', tone: 'curious' },
  { topic: '5 mitos produktivitas yang salah tapi dipercaya banyak orang', type: 'reels_mythbust', audience: 'anak muda Indonesia yang suka self improvement dan produktivitas', tone: 'bold' },
];

function fmt(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function readWavDurationSec(wavPath: string): number {
  try {
    const buf = fs.readFileSync(wavPath);
    const sampleRate = buf.readInt32LE(24);
    const dataSize = buf.readInt32LE(40);
    const bytesPerSample = 2;
    const channels = buf.readInt16LE(22);
    if (sampleRate > 0 && channels > 0) {
      return dataSize / (sampleRate * channels * bytesPerSample);
    }
  } catch { /* ignore */ }
  return 30;
}

function stripStageTags(text: string): string {
  return text.replace(/\[[^\]]*\]/g, '').replace(/\s{2,}/g, ' ').trim();
}

function generateSubtitleFromScript(script: any, wavPath: string, outPath: string): void {
  const sections: any[] = script?.sections || script?.paragraphs || [];
  const total = readWavDurationSec(wavPath);
  const texts: string[] = sections
    .map((s) => stripStageTags(s.content || s.voice_text || s.text || ''))
    .filter((t) => t.length > 0);
  if (texts.length === 0) texts.push(stripStageTags(script?.content || 'Tidak ada teks tersedia.'));
  const per = total / texts.length;
  const lines: string[] = [];
  texts.forEach((t, i) => {
    const start = i * per;
    const end = (i + 1) * per;
    const f = (x: number) => {
      const h = Math.floor(x / 3600);
      const m = Math.floor((x % 3600) / 60);
      const s = Math.floor(x % 60);
      const ms = Math.floor((x - Math.floor(x)) * 1000);
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
    };
    lines.push(String(i + 1));
    lines.push(`${f(start)} --> ${f(end)}`);
    lines.push(t);
    lines.push('');
  });
  fs.writeFileSync(outPath, lines.join('\n'), 'utf-8');
}

async function generateOne(idea: Idea, index: number): Promise<void> {
  console.log(`\n════════════════════════════════════════════════════════`);
  console.log(`  IDEA ${index + 1}/5  [${idea.type}]  ${idea.topic}`);
  console.log(`════════════════════════════════════════════════════════`);

  const logger = new ConsoleLogger(LogLevel.WARN);
  const eventBus = new EventBus();
  const pipeline = new AgentPipeline(logger, eventBus);
  const result = await pipeline.run({
    topic: idea.topic,
    contentType: idea.type,
    targetAudience: idea.audience,
    tone: idea.tone,
    duration: 45,
    targetLanguage: 'id',
  });

  if (!result.script || !result.storyboard || !result.assetPlan) {
    console.error(`  ✗ Pipeline gagal untuk ide ${index + 1}: ${result.errors.join('; ')}`);
    return;
  }

  const correlationId = result.correlationId;
  const INPUT_DIR = path.join('output', correlationId);
  fs.mkdirSync(INPUT_DIR, { recursive: true });

  // AgentPipeline mengembalikan hasil di memori; simpan ke disk agar
  // VideoComposer & exportDaVinci bisa membacanya (mirip ProductionWorkflow).
  const persist = (name: string, data: unknown) =>
    fs.writeFileSync(path.join(INPUT_DIR, name), JSON.stringify(data, null, 2));
  if (result.research) persist('research.json', result.research);
  if (result.script) persist('script.json', result.script);
  if (result.narrative) persist('story.json', result.narrative);
  if (result.creativeDirection) persist('creative_direction.json', result.creativeDirection);
  if (result.visualPlan) persist('visual_plan.json', result.visualPlan);
  if (result.storyboard) persist('storyboard.json', result.storyboard);
  if (result.assetPlan) persist('asset_plan.json', result.assetPlan);

  console.log(`  ✓ Pipeline OK  (words=${result.script.wordCount}, scenes=${result.storyboard.metadata?.totalShots})`);

  const context: Partial<IAgentContext> = {
    agentId: 'batch-render',
    correlationId,
    eventBus, logger,
    config: { outputDir: INPUT_DIR } as any,
    metadata: {},
    sendMessage: async () => {},
    getState: async () => null,
    setState: async () => {},
  };

  // TTS -> voice.wav + voiceover.srt
  const wavPath = path.join(INPUT_DIR, 'voice.wav').replace(/\\/g, '/');
  console.log('  · Generating voiceover (TTS)...');
  try {
    cp.execSync(`python python/tts_generate.py "${path.resolve(INPUT_DIR, 'script.json')}" "${wavPath}" id`, {
      stdio: 'pipe',
      timeout: 300000,
    });
  } catch (e) {
    console.error('  ✗ TTS gagal:', (e as Error).message.split('\n')[0]);
    return;
  }

  // Pastikan subtitle.srt ada (TTS Python hanya menulis voiceover.srt di
  // jalur streaming fallback; jalur utama tidak menghasilkan SRT sama sekali).
  const subtitlePath = path.join(INPUT_DIR, 'subtitle.srt');
  const voiceoverSrt = path.join(INPUT_DIR, 'voiceover.srt');
  if (!fs.existsSync(subtitlePath)) {
    if (fs.existsSync(voiceoverSrt)) {
      fs.copyFileSync(voiceoverSrt, subtitlePath);
      console.log('  · subtitle.srt dibuat dari voiceover.srt');
    } else {
      generateSubtitleFromScript(
        JSON.parse(fs.readFileSync(path.join(INPUT_DIR, 'script.json'), 'utf-8')),
        wavPath,
        subtitlePath
      );
      console.log('  · subtitle.srt dibuat dari script (fallback)');
    }
  }

  // VideoComposer -> timeline.json (dibutuhkan untuk batas scene)
  console.log('  · Composing timeline...');
  const composer = new VideoComposer();
  await composer.initialize(context as IAgentContext);
  const composerResult = await composer.execute({
    storyboard: result.storyboard,
    assetPlan: result.assetPlan,
    voicePath: wavPath,
    subtitlePath: path.join(INPUT_DIR, 'subtitle.srt'),
    outputDir: INPUT_DIR,
  } as any, correlationId);
  if (composerResult.isFailure) {
    console.error('  ✗ Composer gagal:', composerResult.error);
    return;
  }

  // DaVinci export (scene + audio + subtitle)
  console.log('  · Exporting DaVinci package...');
  const out = exportDaVinci({ inputDir: INPUT_DIR, pipelineId: correlationId, language: 'id' });
  console.log(`  ✓ EXPORT: ${out.exportDir}`);
  console.log(`    Scenes: ${out.scenes.length} | Durasi: ${fmt(out.totalDuration)}`);
  for (const sc of out.scenes) {
    console.log(`    - Scene ${String(sc.sceneNumber).padStart(2, '0')}: ${fmt(sc.duration)}  ${sc.audioFile} + ${sc.srtFile}`);
  }
}

async function main() {
  for (let i = 0; i < IDEAS.length; i++) {
    try {
      await generateOne(IDEAS[i], i);
    } catch (e) {
      console.error(`  ✗ Ide ${i + 1} error:`, (e as Error).message);
    }
  }
  console.log('\n══════════ ALL DONE  ══════════════');
}

main().catch((e) => {
  console.error('Fatal:', e);
  process.exit(1);
});
