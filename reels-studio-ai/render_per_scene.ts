import './src/loadEnv';
import * as fs from 'fs';
import * as path from 'path';
import { ConsoleLogger, LogLevel } from './src/core/logger';
import { EventBus } from './src/core/event-bus';
import { IAgentContext } from './src/agents/contracts/IAgentContext';
import { VideoComposer } from './src/agents/implementations/VideoComposer';
import { execSync } from 'child_process';

const PIPELINE_ID = process.argv[2];
if (!PIPELINE_ID) { console.error('Usage: npx ts-node render_per_scene.ts <PIPELINE_ID>'); process.exit(1); }
const INPUT_DIR = path.join('output', PIPELINE_ID);

async function run() {
  const logger = new ConsoleLogger(LogLevel.WARN);
  const eventBus = new EventBus();
  const context: Partial<IAgentContext> = {
    agentId: 'per-scene', correlationId: PIPELINE_ID, eventBus, logger,
    config: { outputDir: INPUT_DIR } as any, metadata: {},
    sendMessage: async () => {}, getState: async () => null, setState: async () => {},
  };

  const storyboard = JSON.parse(fs.readFileSync(path.join(INPUT_DIR, 'storyboard.json'), 'utf-8'));
  const assetPlan = JSON.parse(fs.readFileSync(path.join(INPUT_DIR, 'asset_plan.json'), 'utf-8'));
  const wavPath = path.join(INPUT_DIR, 'voice.wav').replace(/\\/g, '/');

  // Build subtitle.srt from script paragraphs if missing
  const srtPath = path.join(INPUT_DIR, 'subtitle.srt');
  if (!fs.existsSync(srtPath)) {
    const script = JSON.parse(fs.readFileSync(path.join(INPUT_DIR, 'script.json'), 'utf-8'));
    const paragraphs = script.paragraphs || script.sections || [];
    const srtLines: string[] = [];
    let srtIdx = 0; let currentTime = 0;
    const fmt = (sec: number) => {
      const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = Math.floor(sec % 60), ms = Math.floor((sec % 1) * 1000);
      return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')},${String(ms).padStart(3,'0')}`;
    };
    for (const p of paragraphs) {
      const words = (p.voice_text || p.content || p.text || '').split(/\s+/);
      const numChunks = Math.max(1, Math.ceil(words.length / 8));
      const chunkDur = (p.estimated_duration || 5) / numChunks;
      for (let c = 0; c < numChunks; c++) {
        const start = currentTime + c * chunkDur;
        const end = Math.min(currentTime + (c + 1) * chunkDur, currentTime + (p.estimated_duration || 5));
        const text = words.slice(c * 8, (c + 1) * 8).join(' ');
        srtLines.push(`${++srtIdx}`, `${fmt(start)} --> ${fmt(end)}`, text, '');
      }
      currentTime += (p.estimated_duration || 5);
    }
    fs.writeFileSync(srtPath, srtLines.join('\n'));
    console.log('· Built subtitle.srt (' + srtIdx + ' entries)');
  }

  // Build voiceover.srt (full, sentence-level, absolute timing) for per-scene slicing
  const voiceSrtPath = path.join(INPUT_DIR, 'voiceover.srt');
  if (!fs.existsSync(voiceSrtPath)) {
    const script = JSON.parse(fs.readFileSync(path.join(INPUT_DIR, 'script.json'), 'utf-8'));
    const paragraphs = script.paragraphs || script.sections || [];
    const estTotal = (paragraphs as any[]).reduce((s: number, p: any) => s + (p.estimated_duration || 5), 0);
    let realDur = 0;
    try {
      const probe = execSync(`ffprobe -v quiet -print_format json -show_format "${wavPath}"`, { encoding: 'utf-8', timeout: 15000 });
      realDur = parseFloat(JSON.parse(probe)?.format?.duration || '0') || 0;
    } catch {}
    const scale = realDur > 0 ? realDur / (estTotal || realDur) : 1;
    const fmt = (sec: number) => {
      const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = Math.floor(sec % 60), ms = Math.floor((sec % 1) * 1000);
      return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')},${String(ms).padStart(3,'0')}`;
    };
    const splitSents = (t: string) => (t.match(/[^.!?]+[.!?]+"?|[^.!?]+$/g) || [t]).map((x: string) => x.trim()).filter(Boolean);
    const vLines: string[] = []; let vi = 0; let cur = 0;
    for (const p of paragraphs) {
      const sents = splitSents(p.voice_text || p.content || p.text || '');
      const seg = (p.estimated_duration || 5) / Math.max(1, sents.length);
      for (let i = 0; i < sents.length; i++) {
        const st = (cur + i * seg) * scale, en = (cur + (i + 1) * seg) * scale;
        vLines.push(`${++vi}`, `${fmt(st)} --> ${fmt(en)}`, sents[i], '');
      }
      cur += (p.estimated_duration || 5);
    }
    fs.writeFileSync(voiceSrtPath, vLines.join('\n'));
    console.log('· Built voiceover.srt (' + vi + ' sentences)');
  }

  console.log('· Composing timeline...');
  const composer = new VideoComposer();
  await composer.initialize(context as IAgentContext);
  const r = await composer.execute({ storyboard, assetPlan, voicePath: wavPath, subtitlePath: path.join(INPUT_DIR, 'subtitle.srt'), outputDir: INPUT_DIR } as any, PIPELINE_ID);
  if (r.isFailure) { console.error('Composer failed:', r.error); process.exit(1); }
  console.log('✓ Timeline composed');

  const voiceSrtArg = voiceSrtPath.replace(/\\/g, '/');
  const timelinePath = (() => {
    const direct = path.join(INPUT_DIR, 'timeline.json');
    if (fs.existsSync(direct)) return direct.replace(/\\/g, '/');
    let found = '';
    const walk = (dir: string, depth: number) => {
      if (found || depth > 3) return;
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (found) break;
        const full = path.join(dir, e.name);
        if (e.isDirectory()) walk(full, depth + 1);
        else if (e.name === 'timeline.json') found = full;
      }
    };
    walk(INPUT_DIR, 0);
    return found.replace(/\\/g, '/');
  })();
  const outMp4 = path.join(INPUT_DIR, 'placeholder_final.mp4').replace(/\\/g, '/');
  console.log('· Rendering per-scene (MP4 + WAV + SRT)...');
  execSync(`python python/render_engine.py "${timelinePath}" "${outMp4}" "${path.join(INPUT_DIR, 'assets').replace(/\\/g, '/')}" "${wavPath}" - "${voiceSrtArg}" --per-scene`, { stdio: 'inherit', timeout: 7200000 });
  console.log('✓ Per-scene done. See output/' + PIPELINE_ID + '/scenes/');
}
run().catch((e) => { console.error(e); process.exit(1); });
