#!/usr/bin/env npx ts-node
/**
 * compose_timeline.ts
 *
 * MISSION: Compose the entire video automatically.
 *
 * Reads storyboard.json, asset_plan.json, voice.wav, subtitle.srt
 * Produces timeline.json with:
 *   - Shot durations driven by narration (subtitle timestamps)
 *   - J-cuts and L-cuts at shot boundaries
 *   - Music + SFX track metadata
 *   - Sophisticated subtitle styling
 *   - No gaps, no overlaps, frame-accurate
 *
 * Usage:
 *   npx ts-node src/compose_timeline.ts <pipeline_dir>
 *
 * Where <pipeline_dir> contains storyboard.json, asset_plan.json,
 * voice.wav, and subtitle.srt.
 */

import * as fs from 'fs';
import * as path from 'path';

// ─── Types ─────────────────────────────────────────────────────────────────

interface StoryboardShot {
  shotNumber: number;
  id: string;
  description: string;
  camera: {
    shotType: string;
    angle: string;
    movement: string;
    focalLength: string;
    framing: string;
    composition: string[];
  };
  motion: string;
  lighting: { setup: string; temperature: string; intensity: string };
  duration: number;
  transition: { inType: string; outType: string; duration: number };
  purpose: string;
  emotion: string;
  retentionGoal?: string;
  visualDiversityScore?: number;
  repetitionWarnings?: string[];
  optimizationNotes?: string[];
  pacingNotes?: string[];
}

interface StoryboardScene {
  sceneNumber: number;
  name: string;
  totalDuration: number;
  shots: StoryboardShot[];
  diversityScore?: number;
  repetitionAlerts?: string[];
  optimizationSummary?: string;
}

interface StoryboardOutput {
  projectTitle: string;
  scenes: StoryboardScene[];
  metadata: {
    totalDuration: number;
    inputVisualPlanId?: string;
    [key: string]: unknown;
  };
}

interface AssetAssignment {
  assetType: string;
  searchKeyword: string;
  confidence: number;
  reasoning: string;
}

interface AssetPlanShot {
  shotNumber: number;
  id: string;
  sceneNumber: number;
  sceneName: string;
  primaryAsset: AssetAssignment;
  fallbackChain: AssetAssignment[];
}

interface AssetPlanScene {
  sceneNumber: number;
  name: string;
  shots: AssetPlanShot[];
}

interface AssetPlanOutput {
  projectTitle: string;
  scenes: AssetPlanScene[];
  metadata: Record<string, unknown>;
}

interface SubtitleEntry {
  index: number;
  text: string;
  startTime: number;
  endTime: number;
}

interface AudioInfo {
  source: string;
  duration: number;
  sampleRate: number;
  channels: number;
}

interface HighlightWord {
  word: string;
  color: string;
  scale: number;
}

interface SubtitleStyle {
  position: string;
  animation: { entry: string; exit: string };
  highlightWords: HighlightWord[];
}

interface SoundEffect {
  time: number;
  type: string;
  duration: number;
  volume: number;
}

interface MusicDucking {
  threshold: string;
  reduction: string;
  attack: string;
  release: string;
}

interface AudioCrossfade {
  fromShot: number;
  toShot: number;
  duration: number;
}

interface TimelineShot {
  shotNumber: number;
  id: string;
  sceneNumber: number;
  description: string;
  assetType: string;
  searchKeyword: string;
  shotType: string;
  angle: string;
  movement: string;
  motion: string;
  focalLength: string;
  framing: string;
  composition: string[];
  lighting: { setup: string; temperature: string; intensity: string };
  startTime: number;
  endTime: number;
  duration: number;
  transitionIn: string;
  transitionOut: string;
  transitionDuration: number;
  audioOffset: number;
  subtitles: SubtitleEntry[];
  subtitleStyle?: SubtitleStyle;
  confidence: number;
  emotion: string;
  purpose: string;
}

interface TimelineScene {
  sceneNumber: number;
  name: string;
  startTime: number;
  endTime: number;
  duration: number;
  shots: TimelineShot[];
}

interface TimelineOutput {
  projectTitle: string;
  totalDuration: number;
  frameRate: number;
  resolution: { width: number; height: number };
  scenes: TimelineScene[];
  audioTrack: {
    voiceover: { source: string; duration: number; sampleRate: number; channels: number };
    backgroundMusic?: {
      track: string;
      ducking: MusicDucking;
      level: string;
    };
    soundEffects?: SoundEffect[];
    crossfades?: AudioCrossfade[];
  };
  subtitleTrack: { source: string; entries: SubtitleEntry[] };
  metadata: {
    agentId: string;
    agentVersion: string;
    generatedAt: number;
    processingTimeMs: number;
    totalDuration: number;
    totalScenes: number;
    totalShots: number;
    frameRate: number;
    resolution: { width: number; height: number };
    gapCount: number;
    overlapCount: number;
    subtitleCount: number;
    inputStoryboardId: string;
    jCutCount: number;
    lCutCount: number;
  };
}

// ─── Helpers ────────────────────────────────────────────────────────────────

const FRAME_RATE = 30;
const FRAME_DUR = 1 / FRAME_RATE;
const RESOLUTION = { width: 1920, height: 1080 };

function roundToFrame(value: number): number {
  return Math.round(value / FRAME_DUR) * FRAME_DUR;
}

function parseWav(filePath: string): AudioInfo {
  const buffer = fs.readFileSync(filePath);
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);

  if (String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3)) !== 'RIFF') {
    throw new Error('Invalid WAV file: missing RIFF header');
  }
  if (String.fromCharCode(view.getUint8(8), view.getUint8(9), view.getUint8(10), view.getUint8(11)) !== 'WAVE') {
    throw new Error('Invalid WAV file: missing WAVE format identifier');
  }

  let offset = 12;
  let channels = 1;
  let sampleRate = 44100;
  let bitsPerSample = 16;
  let dataSize = 0;

  while (offset < buffer.length - 8) {
    const chunkId = String.fromCharCode(
      view.getUint8(offset), view.getUint8(offset + 1),
      view.getUint8(offset + 2), view.getUint8(offset + 3)
    );
    const chunkSize = view.getUint32(offset + 4, true);
    if (chunkId === 'fmt ') {
      channels = view.getUint16(offset + 10, true);
      sampleRate = view.getUint32(offset + 12, true);
      bitsPerSample = view.getUint16(offset + 22, true);
    } else if (chunkId === 'data') {
      dataSize = chunkSize;
      break;
    }
    offset += 8 + chunkSize + (chunkSize % 2);
  }

  if (dataSize === 0) throw new Error('Invalid WAV file: no data chunk found');
  const bytesPerSecond = sampleRate * channels * (bitsPerSample / 8);
  return {
    source: path.basename(filePath),
    duration: Math.round((dataSize / bytesPerSecond) * 1000) / 1000,
    sampleRate,
    channels,
  };
}

function parseSrt(filePath: string): SubtitleEntry[] {
  const content = fs.readFileSync(filePath, 'utf-8');
  const entries: SubtitleEntry[] = [];
  const blocks = content.trim().split(/\n\s*\n/);

  for (const block of blocks) {
    const lines = block.trim().split('\n');
    if (lines.length < 3) continue;

    const index = parseInt(lines[0], 10);
    if (isNaN(index)) continue;

    const m = lines[1].match(
      /(\d{2}):(\d{2}):(\d{2})[,.](\d{3})\s*-->\s*(\d{2}):(\d{2}):(\d{2})[,.](\d{3})/
    );
    if (!m) continue;

    const startTime = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4]) / 1000;
    const endTime = Number(m[5]) * 3600 + Number(m[6]) * 60 + Number(m[7]) + Number(m[8]) / 1000;
    const text = lines.slice(2).join('\n');
    entries.push({ index, text, startTime, endTime });
  }
  return entries;
}

function buildAssetMap(assetPlan: AssetPlanOutput): Map<string, AssetPlanShot> {
  const map = new Map<string, AssetPlanShot>();
  for (const scene of assetPlan.scenes) {
    for (const shot of scene.shots) {
      map.set(shot.id, shot);
    }
  }
  return map;
}

function transitionLabel(t: string): string {
  if (!t || t === 'Hard Cut' || t === 'Cut') return 'Hard Cut';
  if (/dissolve|crossfade|cross/i.test(t)) return 'Cross Dissolve';
  if (/fade/i.test(t)) return t;
  if (/wipe/i.test(t)) return t;
  if (/slide/i.test(t)) return t;
  return 'Hard Cut';
}

function isTransitional(t: string): boolean {
  return /dissolve|crossfade|fade|wipe|slide/i.test(t);
}

// ─── Highlight Words Extraction ────────────────────────────────────────────

function extractHighlightWords(text: string): HighlightWord[] {
  const highlights: HighlightWord[] = [];
  const patterns = [
    /\b(KEY|KEYS|CRITICAL|ESSENTIAL|VITAL|FUNDAMENTAL|IMPORTANT|SIGNIFICANT)\b/gi,
    /\b(MOST|BEST|WORST|NEVER|ALWAYS|ONLY|EVERY|ALL|NONE)\b/gi,
    /\b(\d+[%x]|\d+[\-]?\d*[%x]?)\b/g,
    /\b(NOT|BUT|WHY|HOW|WHAT|TRUTH|REAL|ACTUAL|SECRET|SIMPLE|POWERFUL|PROVEN)\b/gi,
    /\b([A-Z]{2,})\b/g,
  ];
  const seen = new Set<string>();
  for (const re of patterns) {
    let match: RegExpExecArray | null;
    while ((match = re.exec(text)) !== null) {
      const word = match[1] || match[0];
      if (!word || word.length < 2) continue;
      const lower = word.toLowerCase();
      if (!seen.has(lower)) {
        seen.add(lower);
        highlights.push({ word, color: '#FFD700', scale: 1.3 });
        if (highlights.length >= 5) return highlights;
      }
    }
  }
  return highlights;
}

// ─── J/L-cut Detection ────────────────────────────────────────────────────

const MAX_JL_OFFSET = 0.5; // Maximum J/L-cut offset in seconds

interface CutInfo {
  audioOffset: number;
  cutType: 'J' | 'L' | 'none';
}

function detectCut(
  prevShotSubs: SubtitleEntry[],
  nextShotSubs: SubtitleEntry[],
  cutTime: number
): CutInfo {
  // L-cut: audio from previous shot bleeds into current shot
  // Look for subtitle in prev shot whose end time is slightly past the cut
  const prevBleed = prevShotSubs
    .filter(s => s.endTime > cutTime && s.endTime < cutTime + MAX_JL_OFFSET)
    .sort((a, b) => b.endTime - a.endTime);
  if (prevBleed.length > 0) {
    const bleed = roundToFrame(prevBleed[0].endTime - cutTime);
    return { audioOffset: bleed, cutType: 'L' };
  }

  // J-cut: audio from next shot starts before video cut
  // Look for subtitle in next shot whose start time is slightly before the cut
  const nextPre = nextShotSubs
    .filter(s => s.startTime < cutTime && s.startTime > cutTime - MAX_JL_OFFSET)
    .sort((a, b) => a.startTime - b.startTime);
  if (nextPre.length > 0) {
    const pre = roundToFrame(cutTime - nextPre[0].startTime);
    return { audioOffset: -pre, cutType: 'J' };
  }

  return { audioOffset: 0, cutType: 'none' };
}

// ─── Main Composition Logic ────────────────────────────────────────────────

function composeTimeline(
  storyboard: StoryboardOutput,
  assetPlan: AssetPlanOutput,
  audioInfo: AudioInfo,
  subtitleEntries: SubtitleEntry[],
): TimelineOutput {
  const startTime = Date.now();
  const totalVoiceDuration = audioInfo.duration;

  // If we have subtitles, use their last end time as the effective total.
  // The voice WAV duration may differ; we prefer the subtitle track timing
  // since it represents the actual narration segmentation.
  const effectiveDuration = subtitleEntries.length > 0
    ? Math.max(totalVoiceDuration, subtitleEntries[subtitleEntries.length - 1].endTime)
    : totalVoiceDuration;

  const assetMap = buildAssetMap(assetPlan);
  const timelineScenes: TimelineScene[] = [];
  let currentTime = 0;
  let gapCount = 0;
  let overlapCount = 0;
  let jCutCount = 0;
  let lCutCount = 0;

  // ── Pre-compute shot weights ─────────────────────────────────────────
  interface ShotWeight {
    sceneIdx: number;
    shotIdx: number;
    rawDuration: number;
    rawRatio: number;
  }

  const allWeights: ShotWeight[] = [];
  for (const [si, sbScene] of storyboard.scenes.entries()) {
    const rawTotal = sbScene.shots.reduce((a, s) => a + s.duration, 0);
    for (const [shi, sbShot] of sbScene.shots.entries()) {
      allWeights.push({
        sceneIdx: si,
        shotIdx: shi,
        rawDuration: sbShot.duration,
        rawRatio: rawTotal > 0 ? sbShot.duration / rawTotal : 1 / sbScene.shots.length,
      });
    }
  }
  const allRawTotal = allWeights.reduce((a, w) => a + w.rawDuration, 0);

  // ── Build scenes with narration-driven durations ──────────────────────

  for (const [si, sbScene] of storyboard.scenes.entries()) {
    const sceneWeights = allWeights.filter(w => w.sceneIdx === si);
    const sceneWeight = sceneWeights.reduce((a, w) => a + w.rawDuration, 0);
    const sceneRatio = allRawTotal > 0 ? sceneWeight / allRawTotal : 1 / storyboard.scenes.length;
    const sceneDuration = roundToFrame(Math.max(1, sceneRatio * effectiveDuration));
    const sceneStart = roundToFrame(currentTime);

    // Map subtitles into this scene's time window
    const sceneSubs = subtitleEntries.filter(
      s => s.startTime < sceneStart + sceneDuration && s.endTime > sceneStart
    );

    // Compute per-shot narration-driven durations
    const shotCount = sceneWeights.length;
    const rawDurations = sceneWeights.map(w => w.rawDuration);
    const rawTotal = rawDurations.reduce((a, b) => a + b, 0);

    const timelineShots: TimelineShot[] = [];
    let shotAccumulator = 0;

    for (let i = 0; i < shotCount; i++) {
      const sbShot = sbScene.shots[i];
      const assetInfo = assetMap.get(sbShot.id);

      // Compute proportional time window for this shot within the scene
      const propWindowStart = sceneStart + (sceneWeights
        .slice(0, i).reduce((a, ww) => a + ww.rawDuration, 0) / rawTotal) * sceneDuration;
      const propWindowEnd = sceneStart + (sceneWeights
        .slice(0, i + 1).reduce((a, ww) => a + ww.rawDuration, 0) / rawTotal) * sceneDuration;

      // Find subtitles that overlap this proportional window (preliminary)
      const shotSubs = sceneSubs.filter(
        s => s.startTime < propWindowEnd && s.endTime > propWindowStart
      );

      let shotDuration: number;

      if (shotSubs.length > 0) {
        const firstSubStart = Math.min(...shotSubs.map(s => s.startTime));
        const lastSubEnd = Math.max(...shotSubs.map(s => s.endTime));
        const subSpan = lastSubEnd - firstSubStart;
        shotDuration = roundToFrame(Math.max(0.5, Math.min(subSpan + 0.2, sceneDuration - shotAccumulator)));
      } else {
        const rawRatio = rawDurations[i] / rawTotal;
        shotDuration = roundToFrame(Math.max(0.5, Math.min(rawRatio * sceneDuration, sceneDuration - shotAccumulator)));
      }

      // Don't let the last shot's duration be absurdly long
      if (i === shotCount - 1) {
        shotDuration = roundToFrame(Math.max(0.5, sceneDuration - shotAccumulator));
      } else {
        const remainingShots = shotCount - i - 1;
        const minRemaining = remainingShots * 0.5;
        if (shotDuration > sceneDuration - shotAccumulator - minRemaining) {
          shotDuration = roundToFrame(Math.max(0.5, sceneDuration - shotAccumulator - minRemaining));
        }
      }

      const shotStart = roundToFrame(currentTime);
      const shotEnd = roundToFrame(shotStart + shotDuration);

      // Match subtitles against ACTUAL shot boundaries (not proportional windows)
      const actualShotSubs = sceneSubs.filter(
        s => s.startTime < shotEnd && s.endTime > shotStart
      );

      // Build subtitle entries relative to shot start using actual boundaries
      const matchedSubtitles = actualShotSubs.map(e => ({
        ...e,
        startTime: roundToFrame(Math.max(0, e.startTime - shotStart)),
        endTime: roundToFrame(Math.min(shotEnd - shotStart, Math.max(0, e.endTime - shotStart))),
      }));

      // Detect J/L-cut at this shot's boundary
      let audioOffset = 0;
      if (i > 0) {
        const prevShot = timelineShots[i - 1];
        if (prevShot.subtitles.length > 0 && actualShotSubs.length > 0) {
          const prevSubsGlobal = prevShot.subtitles.map(s => ({
            ...s,
            startTime: prevShot.startTime + s.startTime,
            endTime: prevShot.startTime + s.endTime,
          }));
          const nextSubsGlobal = actualShotSubs.map(s => ({
            ...s,
            startTime: s.startTime,
            endTime: s.endTime,
          }));
          const cutInfo = detectCut(prevSubsGlobal, nextSubsGlobal, shotStart);
          audioOffset = cutInfo.audioOffset;
          if (cutInfo.cutType === 'J') jCutCount++;
          if (cutInfo.cutType === 'L') lCutCount++;
        }
      }

      // Subtitle styling with highlight words
      const allText = matchedSubtitles.map(s => s.text).join(' ');
      const highlights = extractHighlightWords(allText);

      const timelineShot: TimelineShot = {
        shotNumber: sbShot.shotNumber,
        id: sbShot.id,
        sceneNumber: sbScene.sceneNumber,
        description: sbShot.description,
        assetType: assetInfo?.primaryAsset.assetType || 'ai_image',
        searchKeyword: assetInfo?.primaryAsset.searchKeyword || sbShot.description,
        shotType: sbShot.camera.shotType,
        angle: sbShot.camera.angle,
        movement: sbShot.camera.movement,
        motion: sbShot.motion,
        focalLength: sbShot.camera.focalLength,
        framing: sbShot.camera.framing,
        composition: sbShot.camera.composition || [],
        lighting: {
          setup: sbShot.lighting.setup,
          temperature: sbShot.lighting.temperature,
          intensity: sbShot.lighting.intensity,
        },
        startTime: shotStart,
        endTime: shotEnd,
        duration: shotDuration,
        transitionIn: i === 0 ? 'none' : transitionLabel(sbShot.transition.inType),
        transitionOut: i === shotCount - 1 ? 'none' : transitionLabel(sbShot.transition.outType),
        transitionDuration: i === 0 || i === shotCount - 1
          ? 0
          : roundToFrame(sbShot.transition.duration / 1000),
        audioOffset,
        subtitles: matchedSubtitles,
        subtitleStyle: highlights.length > 0 ? {
          position: 'bottom_center',
          animation: { entry: 'fade_in', exit: 'fade_out' },
          highlightWords: highlights,
        } : undefined,
        confidence: assetInfo?.primaryAsset.confidence || 0.5,
        emotion: sbShot.emotion,
        purpose: sbShot.purpose,
      };

      timelineShots.push(timelineShot);
      currentTime = shotEnd;
      shotAccumulator += shotDuration;
    }

    // Fill any remaining gap in the scene by extending the last shot
    if (shotAccumulator < sceneDuration) {
      const gap = roundToFrame(sceneDuration - shotAccumulator);
      if (gap > 0) {
        const lastShot = timelineShots[timelineShots.length - 1];
        lastShot.endTime = roundToFrame(lastShot.startTime + lastShot.duration + gap);
        lastShot.duration = roundToFrame(lastShot.duration + gap);
        currentTime = lastShot.endTime;
        gapCount++; // Count this as a gap fill (not an error)
      }
    }

    timelineScenes.push({
      sceneNumber: sbScene.sceneNumber,
      name: sbScene.name,
      startTime: sceneStart,
      endTime: roundToFrame(currentTime),
      duration: roundToFrame(currentTime - sceneStart),
      shots: timelineShots,
    });
  }

  // ── Generate transition crossfades ────────────────────────────────────
  const crossfades: AudioCrossfade[] = [];
  for (const scene of timelineScenes) {
    for (const shot of scene.shots) {
      if (shot.transitionDuration > 0 && isTransitional(shot.transitionOut)) {
        crossfades.push({
          fromShot: shot.shotNumber,
          toShot: shot.shotNumber + 1,
          duration: roundToFrame(shot.transitionDuration),
        });
      }
    }
  }

  // ── Generate sound effects at key moments ─────────────────────────────
  const soundEffects: SoundEffect[] = [];
  // SFX at each scene transition (whoosh for scene changes)
  for (const scene of timelineScenes) {
    if (scene.startTime > 0) {
      soundEffects.push({
        time: roundToFrame(scene.startTime - 0.1),
        type: 'whoosh',
        duration: 0.4,
        volume: -12,
      });
    }
    // Emphasis ding at first shot of each scene
    if (scene.shots.length > 0) {
      soundEffects.push({
        time: roundToFrame(scene.shots[0].startTime + 0.5),
        type: 'ding',
        duration: 0.3,
        volume: -15,
      });
    }
  }

  // ── Validation ────────────────────────────────────────────────────────
  validateTimeline(timelineScenes);

  const totalDuration = timelineScenes.length > 0
    ? timelineScenes[timelineScenes.length - 1].endTime
    : 0;

  return {
    projectTitle: storyboard.projectTitle,
    totalDuration: roundToFrame(totalDuration),
    frameRate: FRAME_RATE,
    resolution: RESOLUTION,
    scenes: timelineScenes,
    audioTrack: {
      voiceover: {
        source: audioInfo.source,
        duration: audioInfo.duration,
        sampleRate: audioInfo.sampleRate,
        channels: audioInfo.channels,
      },
      backgroundMusic: {
        track: 'background_music.wav',
        ducking: {
          threshold: '-30dB',
          reduction: '10dB',
          attack: '50ms',
          release: '500ms',
        },
        level: '-25dB during speech, -15dB during pauses',
      },
      soundEffects,
      crossfades,
    },
    subtitleTrack: {
      source: 'subtitle.srt',
      entries: subtitleEntries,
    },
    metadata: {
      agentId: 'video-composer',
      agentVersion: '2.0.0',
      generatedAt: Date.now(),
      processingTimeMs: Date.now() - startTime,
      totalDuration: roundToFrame(totalDuration),
      totalScenes: timelineScenes.length,
      totalShots: timelineScenes.reduce((s, sc) => s + sc.shots.length, 0),
      frameRate: FRAME_RATE,
      resolution: RESOLUTION,
      gapCount,
      overlapCount,
      subtitleCount: subtitleEntries.length,
      inputStoryboardId: storyboard.metadata.inputVisualPlanId || '',
      jCutCount,
      lCutCount,
    },
  };
}

// ─── Validation ────────────────────────────────────────────────────────────

function validateTimeline(scenes: TimelineScene[]): void {
  let previousEnd = 0;
  for (const scene of scenes) {
    if (Math.abs(scene.startTime - previousEnd) > 0.001) {
      throw new Error(
        `Timeline gap detected: scene ${scene.sceneNumber} starts at ${scene.startTime}s ` +
        `but previous scene ends at ${previousEnd}s`
      );
    }
    let shotPrevEnd = scene.startTime;
    for (const shot of scene.shots) {
      if (Math.abs(shot.startTime - shotPrevEnd) > 0.001) {
        throw new Error(
          `Timeline gap detected in scene ${scene.sceneNumber}: shot ${shot.shotNumber} ` +
          `starts at ${shot.startTime}s but previous shot ends at ${shotPrevEnd}s`
        );
      }
      if (shot.endTime <= shot.startTime) {
        throw new Error(
          `Timeline overlap/zero duration in scene ${scene.sceneNumber}: ` +
          `shot ${shot.shotNumber} (${shot.startTime}s - ${shot.endTime}s)`
        );
      }
      shotPrevEnd = shot.endTime;
    }
    previousEnd = scene.endTime;
  }
}

// ─── Main ──────────────────────────────────────────────────────────────────

function main(): void {
  const args = process.argv.slice(2);
  if (args.length < 1) {
    console.error('Usage: npx ts-node src/compose_timeline.ts <pipeline_dir>');
    console.error('  <pipeline_dir> must contain: storyboard.json, asset_plan.json, voice.wav, subtitle.srt');
    process.exit(1);
  }

  const pipelineDir = path.resolve(args[0]);
  const storyboardPath = path.join(pipelineDir, 'storyboard.json');
  const assetPlanPath = path.join(pipelineDir, 'asset_plan.json');
  const voicePath = path.join(pipelineDir, 'voice.wav');
  const subtitlePath = path.join(pipelineDir, 'subtitle.srt');
  const timelineDir = args.length > 1 ? path.resolve(args[1]) : path.join(pipelineDir, pipelineDir.split(/[/\\]/).pop() || 'timeline');
  const outputPath = path.join(timelineDir, 'timeline.json');

  // Validate inputs
  for (const [name, p] of [['storyboard.json', storyboardPath], ['asset_plan.json', assetPlanPath],
                            ['voice.wav', voicePath], ['subtitle.srt', subtitlePath]]) {
    if (!fs.existsSync(p)) {
      console.error(`Missing input: ${name} not found at ${p}`);
      process.exit(1);
    }
  }

  console.log(`\n╔══════════════════════════════════════════════╗`);
  console.log(`║      Reels Studio AI — Video Composer v1      ║`);
  console.log(`╚══════════════════════════════════════════════╝\n`);

  console.log(`Pipeline: ${pipelineDir}`);

  // Load inputs
  const storyboard = JSON.parse(fs.readFileSync(storyboardPath, 'utf-8')) as StoryboardOutput;
  const assetPlan = JSON.parse(fs.readFileSync(assetPlanPath, 'utf-8')) as AssetPlanOutput;
  const audioInfo = parseWav(voicePath);
  const subtitleEntries = parseSrt(subtitlePath);

  console.log(`Storyboard: ${storyboard.metadata.totalScenes || storyboard.scenes.length} scenes, ` +
    `${storyboard.metadata.totalShots || storyboard.scenes.reduce((a: number, s: any) => a + s.shots.length, 0)} shots`);
  console.log(`Voice:      ${audioInfo.duration.toFixed(2)}s, ${audioInfo.sampleRate}Hz, ${audioInfo.channels}ch`);
  console.log(`Subtitles:  ${subtitleEntries.length} entries (last at ${subtitleEntries[subtitleEntries.length - 1]?.endTime.toFixed(2) || 0}s)`);

  // Compose timeline
  console.log(`\nComposing...`);
  const timeline = composeTimeline(storyboard, assetPlan, audioInfo, subtitleEntries);

  // Write output
  fs.mkdirSync(timelineDir, { recursive: true });
  fs.writeFileSync(outputPath, JSON.stringify(timeline, null, 2));
  console.log(`\n✓ Timeline written: ${outputPath}`);

  // Summary
  const shots = timeline.scenes.reduce((a, s) => a + s.shots.length, 0);
  console.log(`\nSummary:`);
  console.log(`  Duration:       ${timeline.totalDuration.toFixed(2)}s`);
  console.log(`  Scenes:         ${timeline.scenes.length}`);
  console.log(`  Shots:          ${shots}`);
  console.log(`  Subtitles:      ${timeline.subtitleTrack.entries.length}`);
  console.log(`  J-cuts:         ${timeline.metadata.jCutCount}`);
  console.log(`  L-cuts:         ${timeline.metadata.lCutCount}`);
  console.log(`  Transitions:    ${timeline.audioTrack.crossfades?.length || 0} crossfades`);
  console.log(`  Sound Effects:  ${timeline.audioTrack.soundEffects?.length || 0}`);
  console.log(`  Gaps/Overlaps:  ${timeline.metadata.gapCount}/${timeline.metadata.overlapCount}\n`);
}

main();
