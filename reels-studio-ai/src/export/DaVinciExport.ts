import * as fs from 'fs';
import * as path from 'path';
import * as cp from 'child_process';

/**
 * DaVinciExport
 *
 * Produces a "manual render" package from a pipeline output directory:
 *   - one audio clip per scene (sliced from the voiceover WAV)
 *   - one subtitle file per scene (complete sentences, never cut off,
 *     re-based to start at 0:00 so it lines up with the scene audio)
 *   - a manifest (davinci_export.json) + a CSV + a reference full SRT
 *
 * This replaces the slow synthetic-video RenderingEngine. The user finishes
 * the edit manually in DaVinci Resolve, where each scene = one audio track +
 * one subtitle track that already match.
 */

export interface SrtEntry {
  index: number;
  start: number; // seconds, absolute on the full voiceover
  end: number;
  text: string; // a COMPLETE sentence (never truncated)
}

export interface SceneExport {
  sceneNumber: number;
  name: string;
  startTime: number; // absolute on the full voiceover (real seconds)
  endTime: number;
  duration: number;
  audioFile: string; // path relative to the export dir
  srtFile: string;
  emotion?: string;
  purpose?: string;
  keyPoints: string[]; // the complete sentences spoken in this scene
}

export interface DaVinciExportOptions {
  inputDir: string;
  pipelineId?: string;
  language?: string;
  exportDirName?: string; // default: "davinci_export"
}

export interface DaVinciExportResult {
  exportDir: string;
  voicePath: string;
  totalDuration: number;
  scenes: SceneExport[];
  manifestPath: string;
  fullSrtPath: string;
  csvPath: string;
}

function fmt(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  const ms = Math.floor((sec % 1) * 1000);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

/**
 * Split text into complete sentences. Punctuation is preserved and no
 * sentence is ever returned truncated. Handles Indonesian + English breaks.
 */
export function splitSentences(text: string): string[] {
  const cleaned = (text || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  // Match runs ending in . ! ? optionally followed by "
  const matches = cleaned.match(/[^.!?]+[.!?]+"?|[^.!?]+$/g);
  if (!matches) return [cleaned];
  return matches.map((m) => m.trim()).filter(Boolean);
}

export function parseSrt(content: string): SrtEntry[] {
  const blocks = content.replace(/\r/g, '').trim().split(/\n\s*\n/);
  const out: SrtEntry[] = [];
  let idx = 0;
  for (const block of blocks) {
    const lines = block.split('\n').filter((l) => l.trim().length > 0);
    if (lines.length < 2) continue;
    // lines[0] may be the index; lines[1] is the timecode
    let timeLine = lines[0];
    let textLines = lines.slice(1);
    if (!/-->/.test(timeLine)) {
      timeLine = lines[1];
      textLines = lines.slice(2);
    }
    const m = timeLine.match(/(\d+):(\d+):(\d+),(\d+)\s*-->\s*(\d+):(\d+):(\d+),(\d+)/);
    if (!m) continue;
    const toSec = (a: string, b: string, c: string, d: string) =>
      parseInt(a, 10) * 3600 + parseInt(b, 10) * 60 + parseInt(c, 10) + parseInt(d, 10) / 1000;
    const start = toSec(m[1], m[2], m[3], m[4]);
    const end = toSec(m[5], m[6], m[7], m[8]);
    out.push({ index: ++idx, start, end, text: textLines.join(' ').trim() });
  }
  return out;
}

function loadVoiceDuration(wavPath: string): number {
  try {
    const probe = cp.execSync(`ffprobe -v quiet -print_format json -show_format "${wavPath.replace(/\\/g, '/')}"`, {
      encoding: 'utf-8',
      timeout: 15000,
    });
    const info = JSON.parse(probe);
    const d = parseFloat(info?.format?.duration || '0');
    return d > 0 ? d : 0;
  } catch {
    return 0;
  }
}

/**
 * Build a sentence-level SRT from the script when a pre-aligned voiceover.srt
 * is not available. Timing is allocated per paragraph using its
 * estimated_duration, then rescaled to the real voiceover length so it still
 * lines up with the audio and scene slices.
 */
export function buildScriptSrt(script: any, realVoiceDur: number): SrtEntry[] {
  const paragraphs: any[] = script.paragraphs || [];
  const estTotal = paragraphs.reduce((s, p) => s + (p.estimated_duration || 0), 0) || script.estimatedDuration || 0;
  const scale = estTotal > 0 ? realVoiceDur / estTotal : 1;
  const out: SrtEntry[] = [];
  let cursor = 0;
  let idx = 0;
  for (const p of paragraphs) {
    const est = p.estimated_duration || 0;
    const sents = splitSentences(p.voice_text || p.content || '');
    const seg = est / Math.max(1, sents.length);
    for (let i = 0; i < sents.length; i++) {
      const start = (cursor + i * seg) * scale;
      const end = (cursor + (i + 1) * seg) * scale;
      out.push({ index: ++idx, start, end, text: sents[i] });
    }
    cursor += est;
  }
  return out;
}

function findVoiceWav(inputDir: string): string | null {
  for (const name of ['voice.wav', 'voiceover.wav']) {
    const p = path.join(inputDir, name);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

/** Locate timeline.json regardless of how deep the composer nested it. */
function findTimeline(inputDir: string): string | null {
  const direct = path.join(inputDir, 'timeline.json');
  if (fs.existsSync(direct)) return direct;
  let found: string | null = null;
  const walk = (dir: string, depth: number) => {
    if (found || depth > 3) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (found) break;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full, depth + 1);
      else if (entry.name === 'timeline.json') found = full;
    }
  };
  walk(inputDir, 0);
  return found;
}

function ensureVoiceover(inputDir: string, language: string): string {
  const existing = findVoiceWav(inputDir);
  if (existing) return existing;
  const scriptPath = path.join(inputDir, 'script.json');
  if (!fs.existsSync(scriptPath)) throw new Error(`No script.json in ${inputDir}`);
  const outWav = path.join(inputDir, 'voice.wav').replace(/\\/g, '/');
  console.log('Generating voiceover via edge-tts...');
  try {
    cp.execSync(`python python/tts_generate.py "${path.resolve(scriptPath)}" "${outWav}" ${language}`, {
      stdio: 'pipe',
      timeout: 300000,
    });
  } catch (e) {
    console.log('edge-tts failed; attempting gTTS fallback inside tts_generate.py');
  }
  const created = findVoiceWav(inputDir);
  if (!created) throw new Error('Voiceover generation failed — no WAV produced');
  return created;
}

function sliceAudio(voicePath: string, start: number, end: number, outPath: string): void {
  const s = Math.max(0, start).toFixed(3);
  const e = Math.max(0, end).toFixed(3);
  cp.execSync(
    `ffmpeg -y -ss ${s} -to ${e} -i "${voicePath.replace(/\\/g, '/')}" -acodec pcm_s16le -ar 44100 -ac 1 "${outPath.replace(/\\/g, '/')}"`,
    { stdio: 'pipe', timeout: 60000 }
  );
}

/**
 * Main entry point. Reads script.json + timeline.json + voiceover WAV and
 * writes the DaVinci package into <inputDir>/<exportDirName>.
 */
export function exportDaVinci(opts: DaVinciExportOptions): DaVinciExportResult {
  const { inputDir } = opts;
  const language = opts.language || 'id';
  const exportDirName = opts.exportDirName || 'davinci_export';

  if (!fs.existsSync(inputDir)) throw new Error(`Input dir not found: ${inputDir}`);
  const scriptPath = path.join(inputDir, 'script.json');
  const timelinePath = findTimeline(inputDir);
  if (!fs.existsSync(scriptPath)) throw new Error('script.json missing');
  if (!timelinePath) throw new Error('timeline.json missing (run the Video Composer / agent pipeline first)');

  const script = JSON.parse(fs.readFileSync(scriptPath, 'utf-8'));
  const timeline = JSON.parse(fs.readFileSync(timelinePath, 'utf-8'));
  const scenes: any[] = timeline.scenes || [];

  const voicePath = ensureVoiceover(inputDir, language);
  const realVoiceDur = loadVoiceDuration(voicePath) || (timeline.totalDuration || 0);

  // ---- Subtitles (complete sentences, aligned to the real audio) ----
  const preSrtPath = path.join(inputDir, 'voiceover.srt');
  let srt: SrtEntry[] = [];
  if (fs.existsSync(preSrtPath)) {
    srt = parseSrt(fs.readFileSync(preSrtPath, 'utf-8'));
  }
  if (srt.length === 0) {
    srt = buildScriptSrt(script, realVoiceDur);
  }
  if (srt.length === 0) throw new Error('No subtitle sentences could be derived from script/voiceover');

  // ---- Rescale timeline scenes from their (estimated) time base to the
  //      real voiceover time base so audio + subtitles share one clock. ----
  const tlTotal = timeline.totalDuration || realVoiceDur || 0;
  const sceneScale = tlTotal > 0 ? realVoiceDur / tlTotal : 1;
  const realScenes = scenes.map((sc) => ({
    sceneNumber: sc.sceneNumber,
    name: sc.name || `Scene ${sc.sceneNumber}`,
    startTime: (sc.startTime || 0) * sceneScale,
    endTime: (sc.endTime || 0) * sceneScale,
    emotion: aggregateField(sc, 'emotion'),
    purpose: aggregateField(sc, 'purpose'),
  }));

  // ---- Assign every sentence to the scene that contains its start time ----
  const sentencesByScene = new Map<number, SrtEntry[]>();
  for (const entry of srt) {
    let target = realScenes.findIndex(
      (sc) => entry.start >= sc.startTime - 0.05 && entry.start < sc.endTime + 0.05
    );
    if (target === -1) {
      // clamp to nearest scene by midpoint
      let best = 0;
      let bestDist = Infinity;
      realScenes.forEach((sc, i) => {
        const mid = (sc.startTime + sc.endTime) / 2;
        const d = Math.abs(entry.start - mid);
        if (d < bestDist) {
          bestDist = d;
          best = i;
        }
      });
      target = best;
    }
    const arr = sentencesByScene.get(realScenes[target].sceneNumber) || [];
    arr.push(entry);
    sentencesByScene.set(realScenes[target].sceneNumber, arr);
  }

  // ---- Write the package ----
  const exportDir = path.join(inputDir, exportDirName);
  fs.mkdirSync(exportDir, { recursive: true });

  const sceneExports: SceneExport[] = [];
  const fullSrtLines: string[] = [];
  let fullIdx = 0;

  // Sort scenes by number for stable output
  const sorted = [...realScenes].sort((a, b) => a.sceneNumber - b.sceneNumber);
  for (const sc of sorted) {
    const start = Math.max(0, sc.startTime);
    const end = Math.min(realVoiceDur || sc.endTime, sc.endTime);
    const audioFile = `scene_${String(sc.sceneNumber).padStart(2, '0')}.wav`;
    const srtFile = `scene_${String(sc.sceneNumber).padStart(2, '0')}.srt`;
    const audioOut = path.join(exportDir, audioFile);
    const srtOut = path.join(exportDir, srtFile);

    sliceAudio(voicePath, start, end, audioOut);

    const entries = (sentencesByScene.get(sc.sceneNumber) || []).sort((a, b) => a.start - b.start);
    const srtLines: string[] = [];
    let sIdx = 0;
    for (const e of entries) {
      const relStart = Math.max(0, e.start - start);
      const relEnd = Math.min(end - start, e.end - start);
      if (relEnd <= relStart) continue;
      srtLines.push(`${++sIdx}`);
      srtLines.push(`${fmt(relStart)} --> ${fmt(relEnd)}`);
      srtLines.push(e.text);
      srtLines.push('');
      // full reference srt keeps absolute timing
      fullSrtLines.push(`${++fullIdx}`);
      fullSrtLines.push(`${fmt(e.start)} --> ${fmt(e.end)}`);
      fullSrtLines.push(e.text);
      fullSrtLines.push('');
    }
    fs.writeFileSync(srtOut, srtLines.join('\n'));

    sceneExports.push({
      sceneNumber: sc.sceneNumber,
      name: sc.name,
      startTime: start,
      endTime: end,
      duration: end - start,
      audioFile,
      srtFile,
      emotion: sc.emotion,
      purpose: sc.purpose,
      keyPoints: entries.map((e) => e.text),
    });
  }

  const fullSrtPath = path.join(exportDir, 'subtitle_full.srt');
  fs.writeFileSync(fullSrtPath, fullSrtLines.join('\n'));

  // ---- Manifest ----
  const manifest = {
    projectTitle: script.title || timeline.projectTitle || 'untitled',
    language,
    totalDuration: realVoiceDur,
    voiceSource: path.basename(voicePath),
    generatedAt: Date.now(),
    importNotes:
      'Each scene is one audio clip + one subtitle file already time-aligned. ' +
      'In DaVinci Resolve, add scene_NN.wav to the timeline at its startTime, then import scene_NN.srt as a subtitle track.',
    scenes: sceneExports,
  };
  const manifestPath = path.join(exportDir, 'davinci_export.json');
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));

  // ---- CSV (spreadsheet-friendly import plan) ----
  const csvLines: string[] = ['scene,start,end,duration,audio_file,srt_file,emotion,purpose,key_points'];
  for (const sc of sceneExports) {
    const kp = `"${(sc.keyPoints.join(' | ')).replace(/"/g, "'")}"`;
    csvLines.push(
      [
        sc.sceneNumber,
        fmt(sc.startTime),
        fmt(sc.endTime),
        sc.duration.toFixed(2),
        sc.audioFile,
        sc.srtFile,
        sc.emotion || '',
        sc.purpose || '',
        kp,
      ].join(',')
    );
  }
  const csvPath = path.join(exportDir, 'davinci_scenes.csv');
  fs.writeFileSync(csvPath, csvLines.join('\n'));

  return { exportDir, voicePath, totalDuration: realVoiceDur, scenes: sceneExports, manifestPath, fullSrtPath, csvPath };
}

function aggregateField(scene: any, field: string): string | undefined {
  const shots: any[] = scene.shots || [];
  if (shots.length === 0) return undefined;
  const counts = new Map<string, number>();
  for (const sh of shots) {
    const v = sh[field];
    if (v) counts.set(v, (counts.get(v) || 0) + 1);
  }
  let best: string | undefined;
  let bestC = 0;
  for (const [k, c] of counts) {
    if (c > bestC) {
      best = k;
      bestC = c;
    }
  }
  return best;
}
