import { BaseAgent } from '../base/BaseAgent';
import { IAgentContext } from '../contracts/IAgentContext';
import { IAgentMessage } from '../contracts/IAgentMessage';
import { Result, JSON } from '../../core/types';
import { StoryboardOutput } from './StoryboardEngine';
import { AssetPlanOutput, AssetPlanShot, AssetType } from './AssetDirector';
import * as fs from 'fs';
import * as path from 'path';

export interface VideoComposerInput {
  storyboard: StoryboardOutput;
  assetPlan: AssetPlanOutput;
  voicePath: string;
  subtitlePath: string;
  frameRate?: number;
  resolution?: { width: number; height: number };
  /** Format video: 'short' (vertikal 9:16) atau 'standard' (16:9). Default 'standard'. */
  videoType?: string;
}

export interface HighlightWord {
  word: string;
  color: string;
  scale: number;
}

export interface SubtitleStyle {
  fontSize: number;
  color: string;
  highlightWords?: HighlightWord[];
}

export interface SubtitleAnimation {
  entry: string;
  exit: string;
}

export interface SubtitleEntry {
  index: number;
  text: string;
  startTime: number;
  endTime: number;
  animation?: SubtitleAnimation;
  position?: string;
  style?: SubtitleStyle;
}

export interface VoiceoverInfo {
  source: string;
  duration: number;
  sampleRate: number;
  channels: number;
  normalization: string;
  compression: string;
}

export interface BackgroundMusicInfo {
  ducking: { threshold: string; reduction: string; attack: string; release: string };
  level: string;
}

export interface SoundEffectEntry {
  time: number;
  type: string;
  duration: number;
  volume: number;
  offset?: number;
}

export interface TimelineShot {
  shotNumber: number;
  id: string;
  sceneNumber: number;
  description: string;
  assetType: AssetType;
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
  subtitles: SubtitleEntry[];
  confidence: number;
  emotion: string;
  purpose: string;
  matchElement?: string;
  audioCrossfade?: number;
  musicCue?: string;
}

export interface TimelineScene {
  sceneNumber: number;
  name: string;
  startTime: number;
  endTime: number;
  duration: number;
  shots: TimelineShot[];
}

export interface AudioTrackInfo {
  source: string;
  duration: number;
  sampleRate: number;
  channels: number;
}

export interface TimelineValidationResult {
  durationAccuracy: number;
  subtitleWithinShots: boolean;
  noGaps: boolean;
  errors: string[];
}

export interface TimelineMetadata {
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
  validationResults?: TimelineValidationResult;
}

export interface TimelineOutput {
  projectTitle: string;
  totalDuration: number;
  frameRate: number;
  resolution: { width: number; height: number };
  scenes: TimelineScene[];
  voiceover: VoiceoverInfo;
  backgroundMusic: BackgroundMusicInfo;
  soundEffects: SoundEffectEntry[];
  subtitleTrack: { source: string; entries: SubtitleEntry[] };
  metadata: TimelineMetadata;
}

const EMOTION_INTENSITY_MAP: Record<string, number> = {
  curiosity: 0.3,
  intrigue: 0.35,
  hope: 0.4,
  aspiration: 0.5,
  inspiration: 0.55,
  empowerment: 0.55,
  determination: 0.65,
  challenge: 0.7,
  tension: 0.8,
  fear: 0.8,
  revelation: 0.85,
  surprise: 0.85,
  urgency: 0.9,
  excitement: 0.85,
  calm: 0.2,
  reflection: 0.25,
  wonder: 0.45,
  joy: 0.6,
  anticipation: 0.5,
};

export class VideoComposer extends BaseAgent {
  readonly id = 'video-composer';
  readonly name = 'Video Composer';
  readonly version = '1.0.0';
  readonly description = 'Assembles deterministic timeline from storyboard, asset plan, audio, and subtitles';
  readonly capabilities = ['timeline_composition', 'audio_sync', 'subtitle_sync', 'motion_sync', 'transition_sync'];

  private outputDir = 'output';

  public async initialize(context: IAgentContext): Promise<Result<void>> {
    const result = await super.initialize(context);
    this.outputDir = String(context.config['outputDir'] || 'output');
    return result;
  }

  public async execute(input: JSON, correlationId: string): Promise<Result<JSON>> {
    const startTime = Date.now();
    this.setStatus('busy');

    try {
      const composerInput = input as unknown as VideoComposerInput;

      if (!composerInput.storyboard || !composerInput.assetPlan) {
        return Result.fail(new Error('VideoComposer: storyboard and assetPlan are required'));
      }
      if (!composerInput.voicePath || !fs.existsSync(composerInput.voicePath)) {
        return Result.fail(new Error(`VideoComposer: voice file not found: ${composerInput.voicePath}`));
      }
      if (!composerInput.subtitlePath || !fs.existsSync(composerInput.subtitlePath)) {
        return Result.fail(new Error(`VideoComposer: subtitle file not found: ${composerInput.subtitlePath}`));
      }

      const audioInfo = this.parseWav(composerInput.voicePath);
      const subtitleEntries = this.parseSrt(composerInput.subtitlePath);
      const frameRate = composerInput.frameRate || 30;
      const isShort = (composerInput.videoType || 'standard').toLowerCase() === 'short';
      const resolution = composerInput.resolution
        || (isShort ? { width: 1080, height: 1920 } : { width: 1920, height: 1080 });

      const timeline = this.buildTimeline(
        composerInput.storyboard,
        composerInput.assetPlan,
        audioInfo,
        subtitleEntries,
        frameRate,
        resolution,
        correlationId
      );
      timeline.metadata.processingTimeMs = Date.now() - startTime;

      await this.saveOutput(timeline, correlationId);

      this.setStatus('ready');
      return Result.ok(timeline as unknown as JSON);
    } catch (error) {
      this.setStatus('error');
      return Result.fail(error instanceof Error ? error : new Error(String(error)));
    }
  }

  protected async onMessage(message: IAgentMessage): Promise<Result<JSON>> {
    return Result.ok({ received: true, type: message.type });
  }

  private parseWav(filePath: string): AudioTrackInfo {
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

    if (dataSize === 0) {
      throw new Error('Invalid WAV file: no data chunk found');
    }

    const bytesPerSecond = sampleRate * channels * (bitsPerSample / 8);
    const duration = dataSize / bytesPerSecond;

    return {
      source: path.basename(filePath),
      duration: Math.round(duration * 1000) / 1000,
      sampleRate,
      channels,
    };
  }

  private parseSrt(filePath: string): SubtitleEntry[] {
    const content = fs.readFileSync(filePath, 'utf-8');
    const entries: SubtitleEntry[] = [];
    const blocks = content.trim().split(/\n\s*\n/);

    for (const block of blocks) {
      const lines = block.trim().split('\n');
      if (lines.length < 3) continue;

      const index = parseInt(lines[0], 10);
      if (isNaN(index)) continue;

      const timeMatch = lines[1].match(
        /(\d{2}):(\d{2}):(\d{2})[,.](\d{3})\s*-->\s*(\d{2}):(\d{2}):(\d{2})[,.](\d{3})/
      );
      if (!timeMatch) continue;

      const startTime = this.srtTimeToSeconds(
        parseInt(timeMatch[1]), parseInt(timeMatch[2]),
        parseInt(timeMatch[3]), parseInt(timeMatch[4])
      );
      const endTime = this.srtTimeToSeconds(
        parseInt(timeMatch[5]), parseInt(timeMatch[6]),
        parseInt(timeMatch[7]), parseInt(timeMatch[8])
      );

      const text = lines.slice(2).join('\n');

      entries.push({ index, text, startTime, endTime });
    }

    return entries;
  }

  private srtTimeToSeconds(h: number, m: number, s: number, ms: number): number {
    return h * 3600 + m * 60 + s + ms / 1000;
  }

  private getEmotionalIntensity(emotion: string): number {
    return EMOTION_INTENSITY_MAP[emotion.toLowerCase()] ?? 0.5;
  }

  private deriveMatchElement(shot: TimelineShot): string | undefined {
    if (shot.composition.length > 0 && shot.composition[0].length > 0) {
      return shot.composition[0].split(',').map(p => p.trim())[0] || undefined;
    }
    return undefined;
  }

  private deriveMusicCue(purpose: string, emotion: string, transitionIn: string): string | undefined {
    if (transitionIn === 'match_cut' || transitionIn === 'morph') return 'beat_drop';
    if (purpose === 'hook' || purpose === 'climax' || purpose === 'reveal') return 'swell';
    if (purpose === 'conclusion' || purpose === 'resolution') return 'fade_out';
    if (emotion === 'tension' || emotion === 'fear' || emotion === 'urgency') return 'build_up';
    if (emotion === 'calm' || emotion === 'reflection') return 'ambient';
    return undefined;
  }

  // ── Subtitle Animation Enhancement ─────────────────────────────────────

  private readonly SUBTITLE_ANIMATIONS: SubtitleAnimation[] = [
    { entry: 'fade_in', exit: 'fade_out' },
    { entry: 'slide_up', exit: 'fade_out' },
    { entry: 'typewriter', exit: 'fade_out' },
    { entry: 'scale_in', exit: 'scale_out' },
    { entry: 'slide_left', exit: 'slide_right' },
    { entry: 'kinetic_bounce', exit: 'fade_out' },
  ];

  private readonly SUBTITLE_POSITIONS = ['bottom_center', 'bottom_left', 'bottom_right', 'top_left', 'center', 'top_center'];
  private readonly SUBTITLE_COLORS = ['#FFFFFF', '#F0F0FF', '#FFF8E7', '#E8F0FF', '#FFE8E8'];
  private readonly HIGHLIGHT_SCHEMES: { emotion: string; color: string; scale: number }[] = [
    { emotion: 'curiosity', color: '#FFD700', scale: 1.3 },
    { emotion: 'revelation', color: '#00FFAA', scale: 1.4 },
    { emotion: 'tension', color: '#FF4444', scale: 1.25 },
    { emotion: 'hope', color: '#66DDFF', scale: 1.3 },
    { emotion: 'surprise', color: '#FF8800', scale: 1.5 },
    { emotion: 'inspiration', color: '#AA66FF', scale: 1.35 },
    { emotion: 'urgency', color: '#FF3333', scale: 1.4 },
    { emotion: 'calm', color: '#88DDFF', scale: 1.2 },
  ];

  private getSubtitleAnimation(index: number): SubtitleAnimation {
    return this.SUBTITLE_ANIMATIONS[index % this.SUBTITLE_ANIMATIONS.length];
  }

  private getSubtitlePosition(index: number, emotion: string): string {
    // Avoid consecutive same position by mixing emotion-based + index-based
    const emotionPosMap: Record<string, string> = {
      'curiosity': 'center',
      'tension': 'bottom_left',
      'revelation': 'top_center',
      'surprise': 'center',
      'inspiration': 'top_left',
      'calm': 'bottom_center',
      'urgency': 'bottom_right',
    };
    return emotionPosMap[emotion] || this.SUBTITLE_POSITIONS[index % this.SUBTITLE_POSITIONS.length];
  }

  private getSubtitleStyle(text: string, emotion: string): SubtitleStyle {
    const highlightWords: HighlightWord[] = [];
    const words = text.split(/\s+/);
    const scheme = this.HIGHLIGHT_SCHEMES.find(s => s.emotion === emotion) || this.HIGHLIGHT_SCHEMES[0];

    for (const word of words) {
      const cleaned = word.replace(/[^a-zA-Z0-9\u00C0-\u024F]/g, '');
      // Highlight: long words (>=6), ALL CAPS (>1 char), or numbers
      if (cleaned.length >= 6 || (cleaned.length >= 2 && cleaned === cleaned.toUpperCase()) || /^\d+$/.test(cleaned)) {
        highlightWords.push({
          word: cleaned,
          color: scheme.color,
          scale: scheme.scale,
        });
      }
      // Also highlight important keywords
      const importantKws = ['jangan', 'harus', 'wajib', 'paling', 'terbaik', 'kunci', 'rahasia', 'tidak', 'bukan',
        'never', 'always', 'must', 'key', 'secret', 'critical', 'essential', 'only'];
      if (importantKws.includes(cleaned.toLowerCase()) && !highlightWords.some(h => h.word === cleaned)) {
        highlightWords.push({ word: cleaned, color: scheme.color, scale: scheme.scale + 0.1 });
      }
    }

    const colorIdx = Math.abs(text.length % this.SUBTITLE_COLORS.length);
    return {
      fontSize: text.length > 60 ? 36 : text.length > 30 ? 40 : 44,
      color: this.SUBTITLE_COLORS[colorIdx],
      highlightWords: highlightWords.length > 0 ? highlightWords : undefined,
    };
  }

  private buildTimeline(
    storyboard: StoryboardOutput,
    assetPlan: AssetPlanOutput,
    audioInfo: AudioTrackInfo,
    subtitleEntries: SubtitleEntry[],
    frameRate: number,
    resolution: { width: number; height: number },
    _correlationId: string
  ): TimelineOutput {
    const totalVoiceDuration = audioInfo.duration;
    const storyboardTotal = storyboard.metadata.totalDuration;

    const assetMap = this.buildAssetMap(assetPlan);

    const timelineScenes: TimelineScene[] = [];
    let currentTime = 0;
    let gapCount = 0;
    let overlapCount = 0;
    const soundEffects: SoundEffectEntry[] = [];

    for (const sbScene of storyboard.scenes) {
      const sceneDuration = this.scaleDuration(
        sbScene.totalDuration, storyboardTotal, totalVoiceDuration
      );

      const shotCount = sbScene.shots.length;
      const rawDurations = sbScene.shots.map((s) => s.duration);
      const rawTotal = rawDurations.reduce((a, b) => a + b, 0);

      const timelineShots: TimelineShot[] = [];
      let sceneStart = currentTime;
      let shotAccumulator = 0;

      for (let i = 0; i < shotCount; i++) {
        const sbShot = sbScene.shots[i];
        const assetInfo = assetMap.get(sbShot.id);

        const rawRatio = rawDurations[i] / rawTotal;
        const intensity = this.getEmotionalIntensity(sbShot.emotion);

        // Dynamic pacing: emotional beats get LONGER shots, transitions get SHORTER
        const isEmotionalBeat = ['revelation', 'climax', 'hook', 'conclusion', 'emphasis'].includes(sbShot.purpose);
        const isTransition = ['transition', 'filler'].includes(sbShot.purpose);
        const intensityMultiplier = isEmotionalBeat ? 1.3 : isTransition ? 0.7 : 1.0;
        const intensityTarget = (4.5 - intensity * 3) * intensityMultiplier;
        const ratioTarget = rawRatio * sceneDuration;
        const blendedTarget = 0.5 * intensityTarget + 0.5 * ratioTarget;

        const shotDuration = this.roundToFrame(
          Math.max(1, Math.min(6, blendedTarget)), frameRate
        );

        const shotStart = currentTime;
        const shotEnd = currentTime + shotDuration;

        const matchedSubtitles = this.matchSubtitles(
          subtitleEntries, shotStart, shotEnd
        ).map((sub, _idx) => ({
          ...sub,
          animation: this.getSubtitleAnimation(sub.index),
          position: this.getSubtitlePosition(sub.index, sbShot.emotion),
          style: this.getSubtitleStyle(sub.text, sbShot.emotion),
        }));

        // Sound effects: generate based on purpose and emotion
        const soundFx = this.generateSoundEffects(sbShot.purpose, sbShot.emotion, sbShot.transition.inType);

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
          composition: Object.values(sbShot.camera.composition),
          lighting: {
            setup: sbShot.lighting.setup,
            temperature: sbShot.lighting.temperature,
            intensity: sbShot.lighting.intensity,
          },
          startTime: this.roundToFrame(shotStart, frameRate),
          endTime: this.roundToFrame(shotEnd, frameRate),
          duration: shotDuration,
          transitionIn: i === 0 ? 'none' : sbShot.transition.inType,
          transitionOut: i === shotCount - 1 ? 'none' : sbShot.transition.outType,
          transitionDuration: i === 0 || i === shotCount - 1 ? 0 : sbShot.transition.duration / 1000,
          subtitles: matchedSubtitles,
          confidence: assetInfo?.primaryAsset.confidence || 0.5,
          emotion: sbShot.emotion,
          purpose: sbShot.purpose,
          matchElement: i > 0 ? this.deriveMatchElement(timelineShots[i - 1]) : undefined,
          audioCrossfade: i > 0 && i < shotCount - 1 ? Math.min(0.3, (sbShot.transition.duration / 1000) * 0.3) : undefined,
          musicCue: this.deriveMusicCue(sbShot.purpose, sbShot.emotion, sbShot.transition.inType),
        };

        timelineShots.push(timelineShot);
        currentTime = shotEnd;
        shotAccumulator += shotDuration;

        // Collect sound effects into timeline-level list
        if (soundFx) {
          soundEffects.push({ ...soundFx, offset: undefined });
        }
      }

      if (shotAccumulator < sceneDuration) {
        const gap = this.roundToFrame(sceneDuration - shotAccumulator, frameRate);
        if (gap > 0) {
          const lastShot = timelineShots[timelineShots.length - 1];
          lastShot.endTime = this.roundToFrame(lastShot.startTime + lastShot.duration + gap, frameRate);
          lastShot.duration = lastShot.duration + gap;
          currentTime = lastShot.endTime;
        }
      }

      timelineScenes.push({
        sceneNumber: sbScene.sceneNumber,
        name: sbScene.name,
        startTime: this.roundToFrame(sceneStart, frameRate),
        endTime: this.roundToFrame(currentTime, frameRate),
        duration: this.roundToFrame(currentTime - sceneStart, frameRate),
        shots: timelineShots,
      });
    }

    this.validateTimeline(timelineScenes);

    const totalTimelineDuration = this.roundToFrame(currentTime, frameRate);
    const validationResults = this.runOutputValidation(
      totalTimelineDuration,
      totalVoiceDuration,
      timelineScenes
    );

    return {
      projectTitle: storyboard.projectTitle,
      totalDuration: totalTimelineDuration,
      frameRate,
      resolution,
      scenes: timelineScenes,
      voiceover: {
        source: audioInfo.source,
        duration: audioInfo.duration,
        sampleRate: audioInfo.sampleRate,
        channels: audioInfo.channels,
        normalization: 'loudnorm_I=-16',
        compression: 'threshold=-20dB, ratio=4:1',
      },
      backgroundMusic: {
        ducking: {
          threshold: '-30dB',
          reduction: '10dB',
          attack: '50ms',
          release: '500ms',
        },
        level: '-25dB during speech, -15dB during pauses',
      },
      soundEffects,
      subtitleTrack: {
        source: 'subtitle.srt',
        entries: subtitleEntries,
      },
      metadata: {
        agentId: this.id,
        agentVersion: this.version,
        generatedAt: Date.now(),
        processingTimeMs: 0,
        totalDuration: totalTimelineDuration,
        totalScenes: timelineScenes.length,
        totalShots: timelineScenes.reduce((s, sc) => s + sc.shots.length, 0),
        frameRate,
        resolution,
        gapCount,
        overlapCount,
        subtitleCount: subtitleEntries.length,
        inputStoryboardId: storyboard.metadata.inputVisualPlanId,
        validationResults,
      },
    };
  }

  private buildAssetMap(assetPlan: AssetPlanOutput): Map<string, AssetPlanShot> {
    const map = new Map<string, AssetPlanShot>();
    for (const scene of assetPlan.scenes) {
      for (const shot of scene.shots) {
        map.set(shot.id, shot);
      }
    }
    return map;
  }

  private scaleDuration(
    sourceDuration: number, sourceTotal: number, targetTotal: number
  ): number {
    if (sourceTotal <= 0) return targetTotal;
    return Math.max(1, (sourceDuration / sourceTotal) * targetTotal);
  }

  private roundToFrame(value: number, frameRate: number): number {
    const frameDuration = 1 / frameRate;
    return Math.round(value / frameDuration) * frameDuration;
  }

  private matchSubtitles(
    entries: SubtitleEntry[], shotStart: number, shotEnd: number
  ): SubtitleEntry[] {
    return entries.filter(
      (e) => e.startTime < shotEnd && e.endTime > shotStart
    ).map((e) => ({
      ...e,
      startTime: Math.max(0, e.startTime - shotStart),
      endTime: Math.min(shotEnd - shotStart, e.endTime - shotStart),
    }));
  }

  private validateTimeline(scenes: TimelineScene[]): void {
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

  private runOutputValidation(
    totalTimelineDuration: number,
    voiceoverDuration: number,
    scenes: TimelineScene[]
  ): TimelineValidationResult {
    const errors: string[] = [];

    const durationAccuracy = voiceoverDuration > 0
      ? Math.abs(totalTimelineDuration - voiceoverDuration) / voiceoverDuration
      : 0;

    if (durationAccuracy > 0.02) {
      errors.push(
        `Duration mismatch: timeline ${totalTimelineDuration.toFixed(3)}s vs voiceover ` +
        `${voiceoverDuration.toFixed(3)}s (${(durationAccuracy * 100).toFixed(1)}% off, limit ±2%)`
      );
    }

    let subtitleWithinShots = true;
    for (const scene of scenes) {
      for (const shot of scene.shots) {
        for (const sub of shot.subtitles) {
          if (sub.startTime < -0.001 || sub.endTime > shot.duration + 0.001) {
            subtitleWithinShots = false;
            errors.push(
              `Subtitle ${sub.index} in shot ${shot.shotNumber} exceeds shot bounds: ` +
              `sub(${sub.startTime.toFixed(3)}-${sub.endTime.toFixed(3)}) ` +
              `shot(0-${shot.duration.toFixed(3)})`
            );
          }
        }
      }
    }

    let noGaps = true;
    let prevEnd = 0;
    for (const scene of scenes) {
      if (Math.abs(scene.startTime - prevEnd) > 0.001) {
        noGaps = false;
      }
      let shotPrevEnd = scene.startTime;
      for (const shot of scene.shots) {
        if (Math.abs(shot.startTime - shotPrevEnd) > 0.001) {
          noGaps = false;
        }
        shotPrevEnd = shot.endTime;
      }
      prevEnd = scene.endTime;
    }

    return {
      durationAccuracy,
      subtitleWithinShots,
      noGaps,
      errors,
    };
  }

  private generateSoundEffects(purpose: string, emotion: string, transitionIn: string): SoundEffectEntry | null {
    // Generate sound effect suggestions based on shot purpose/emotion/transition
    const purposeFx: Record<string, SoundEffectEntry> = {
      'hook': { time: 0, type: 'whoosh_impact', duration: 0.5, volume: 0.4 },
      'climax': { time: 0, type: 'cymbal_swell', duration: 1.5, volume: 0.5 },
      'revelation': { time: 0, type: 'bell_chime', duration: 1.0, volume: 0.35 },
      'emphasis': { time: 0, type: 'stinger', duration: 0.3, volume: 0.45 },
      'conclusion': { time: 0, type: 'fade_out_tone', duration: 2.0, volume: 0.3 },
      'transition': { time: 0, type: 'whoosh', duration: 0.4, volume: 0.25 },
    };
    const emotionFx: Record<string, SoundEffectEntry> = {
      'surprise': { time: 0, type: 'impact_hit', duration: 0.4, volume: 0.5 },
      'tension': { time: 0, type: 'low_rumble', duration: 1.0, volume: 0.3 },
      'fear': { time: 0, type: 'low_rumble', duration: 1.0, volume: 0.35 },
      'curiosity': { time: 0, type: 'sparkle', duration: 0.6, volume: 0.25 },
      'wonder': { time: 0, type: 'sparkle', duration: 0.8, volume: 0.3 },
      'joy': { time: 0, type: 'bell_chime', duration: 0.5, volume: 0.35 },
      'inspiration': { time: 0, type: 'piano_swell', duration: 1.5, volume: 0.3 },
      'awe': { time: 0, type: 'pad_swell', duration: 2.0, volume: 0.35 },
    };
    const transitionFx: Record<string, SoundEffectEntry> = {
      'match_cut': { time: 0, type: 'swoosh', duration: 0.3, volume: 0.2 },
      'zoom_blur': { time: 0, type: 'whoosh_fast', duration: 0.25, volume: 0.35 },
      'morph': { time: 0, type: 'glide', duration: 0.5, volume: 0.2 },
      'wipe': { time: 0, type: 'sweep', duration: 0.4, volume: 0.25 },
    };

    // Priority: transition > purpose > emotion (use first match)
    if (transitionIn && transitionIn !== 'none' && transitionFx[transitionIn]) {
      return { ...transitionFx[transitionIn] };
    }
    if (purposeFx[purpose]) {
      return { ...purposeFx[purpose] };
    }
    if (emotionFx[emotion]) {
      return { ...emotionFx[emotion] };
    }
    return null;
  }

  private async saveOutput(output: TimelineOutput, correlationId: string): Promise<void> {
    const dir = path.join(this.outputDir, correlationId);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'timeline.json'), JSON.stringify(output, null, 2));
  }
}
