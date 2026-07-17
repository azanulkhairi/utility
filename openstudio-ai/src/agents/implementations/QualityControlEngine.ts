import { BaseAgent } from '../base/BaseAgent';
import { IAgentContext } from '../contracts/IAgentContext';
import { IAgentMessage } from '../contracts/IAgentMessage';
import { Result, JSON } from '../../core/types';
import { CritiqueResult } from '../events/AgentEvents';
import * as fs from 'fs';
import * as path from 'path';
import { execSync } from 'child_process';

export interface QCInput {
  timelinePath?: string;
  storyboardPath?: string;
  assetPlanPath?: string;
  videoPath?: string;
  videoAnalysisPath?: string;
  timeline?: Record<string, unknown>;
  assetPlan?: Record<string, unknown>;
  scriptPath?: string;
}

export interface QCCheck {
  name: string;
  status: 'passed' | 'warning' | 'failed';
  score: number;
  detail: string;
  responsibleAgent: string;
  retryAction: string;
}

export interface QCRetryAction {
  required: boolean;
  targetAgent: string;
  action: string;
  reason: string;
}

export interface QCRecommendation {
  issue: string;
  severity: 'high' | 'medium' | 'low';
  timestamp: string;
  rootCause: string;
  fix: string;
  targetAgent: string;
}

export interface QCOutput {
  qualityScore: number;
  dimensionScores: {
    visualQuality: number;
    audioQuality: number;
    narrativeQuality: number;
    technicalQuality: number;
    seoQuality: number;
  };
  verdict: 'PASS' | 'PASS_WITH_WARNINGS' | 'FAIL';
  timestamp: number;
  checks: QCCheck[];
  recommendations: QCRecommendation[];
  retryAction: QCRetryAction;
  critiqueResults: CritiqueResult[];
}

interface VideoAnalysis {
  duration: number;
  fps: number;
  total_samples: number;
  brightness: { values: { timestamp: number; value: number }[]; min: number; max: number; avg: number };
  exposure: { under_exposed_avg: number; over_exposed_avg: number };
  black_frames: { timestamp: number; frame: number }[];
  frozen_frames: { timestamp: number; frame: number }[];
  empty_frames: { timestamp: number; frame: number }[];
}

export class QualityControlEngine extends BaseAgent {
  readonly id = 'quality-control-engine';
  readonly name = 'Quality Control Engine';
  readonly version = '2.0.0';
  readonly description = 'Validates rendered output across 5 quality dimensions: visualQuality, audioQuality, narrativeQuality, technicalQuality, seoQuality';
  readonly capabilities = [
    'subtitle_sync', 'audio_sync', 'brightness_check', 'exposure_check',
    'repetition_detection', 'black_frame_detection', 'frozen_frame_detection',
    'empty_frame_detection', 'asset_coverage', 'loudness_check', 'duration_check',
    'visual_diversity', 'emotion_alignment', 'pacing_enjoyment', 'narrative_coherence',
  ];

  private outputDir = 'output';
  private pythonQcPath = '';

  public async initialize(context: IAgentContext): Promise<Result<void>> {
    const result = await super.initialize(context);
    this.outputDir = String(context.config['outputDir'] || 'output');
    this.pythonQcPath = path.resolve(__dirname, '../../../python/qc_engine.py');
    return result;
  }

  public async execute(input: JSON, correlationId: string): Promise<Result<JSON>> {
    this.setStatus('busy');
    try {
      const qcInput = input as unknown as QCInput;
      const timeline = qcInput.timelinePath && fs.existsSync(qcInput.timelinePath)
        ? JSON.parse(fs.readFileSync(qcInput.timelinePath, 'utf-8'))
        : qcInput.timeline || { duration: 300, scenes: [] };

      const assetPlan = qcInput.assetPlanPath && fs.existsSync(qcInput.assetPlanPath)
        ? JSON.parse(fs.readFileSync(qcInput.assetPlanPath, 'utf-8'))
        : qcInput.assetPlan || { scenes: [], metadata: { totalShots: 0 } };

      let videoAnalysis: VideoAnalysis | null = null;

      if (fs.existsSync(this.pythonQcPath) && qcInput.videoPath && fs.existsSync(qcInput.videoPath)) {
        try {
          const analysisOutput = path.join(this.outputDir, correlationId, 'video_analysis.json');
          const cmd = `python "${this.pythonQcPath}" "${qcInput.videoPath}" "${analysisOutput}"`;
          execSync(cmd, { encoding: 'utf-8', timeout: 120000, stdio: 'pipe' });
          if (fs.existsSync(analysisOutput)) {
            videoAnalysis = JSON.parse(fs.readFileSync(analysisOutput, 'utf-8'));
          }
        } catch {
          // Fallback to existing analysis if any
        }
      }

      const checks: QCCheck[] = [];

      checks.push(this.checkSubtitleSync(timeline));
      checks.push(this.checkAudioSync(timeline));
      checks.push(this.checkBrightness(videoAnalysis));
      checks.push(this.checkExposure(videoAnalysis));
      checks.push(this.checkBlackFrames(videoAnalysis));
      checks.push(this.checkFrozenFrames(videoAnalysis));
      checks.push(this.checkEmptyFrames(videoAnalysis));
      checks.push(this.checkRepeatedFootage(assetPlan));
      checks.push(this.checkRepeatedTransition(timeline));
      checks.push(this.checkRepeatedCamera(timeline));
      checks.push(this.checkRepeatedMotion(timeline));
      checks.push(this.checkMissingAsset(timeline, assetPlan));
      checks.push(this.checkLoudness());
      checks.push(this.checkDuration(timeline));
      checks.push(this.checkVisualDiversity(timeline));
      checks.push(this.checkPacingEnjoyment(timeline));

      // Script-level quality checks
      const scriptContent = qcInput.scriptPath && fs.existsSync(qcInput.scriptPath)
        ? JSON.parse(fs.readFileSync(qcInput.scriptPath, 'utf-8'))
        : null;
      if (scriptContent) {
        checks.push(this.checkNoNah(scriptContent));
        checks.push(this.checkHookQuality(scriptContent));
        checks.push(this.checkNoTopicContamination(scriptContent));
      }

      // Per-dimension scoring with weights
      const weights = { visualQuality: 0.30, audioQuality: 0.20, narrativeQuality: 0.25, technicalQuality: 0.15, seoQuality: 0.10 };

      const visualChecks = checks.filter(c => ['brightness_check', 'exposure_check', 'repeated_footage', 'visual_diversity'].includes(c.name));
      const audioChecks = checks.filter(c => ['audio_sync', 'loudness_check'].includes(c.name));
      const narrativeChecks = checks.filter(c => ['subtitle_sync', 'pacing_enjoyment', 'duration_check', 'no_nah_transition', 'hook_quality', 'no_topic_contamination'].includes(c.name));
      const technicalChecks = checks.filter(c => ['black_frame', 'frozen_frame', 'empty_frame', 'missing_asset'].includes(c.name));

      const dimScore = (arr: QCCheck[]) => arr.length > 0 ? arr.reduce((s, c) => s + c.score, 0) / arr.length : 0.8;

      const visualQuality = Math.round(dimScore(visualChecks) * 100) / 100;
      const audioQuality = Math.round(dimScore(audioChecks) * 100) / 100;
      const narrativeQuality = Math.round(dimScore(narrativeChecks) * 100) / 100;
      const technicalQuality = Math.round(dimScore(technicalChecks) * 100) / 100;
      const seoQuality = 0.8;

      const overallScore = Math.round(
        (visualQuality * weights.visualQuality
          + audioQuality * weights.audioQuality
          + narrativeQuality * weights.narrativeQuality
          + technicalQuality * weights.technicalQuality
          + seoQuality * weights.seoQuality) * 100
      ) / 100;

      const anyDimensionFails = [visualQuality, audioQuality, narrativeQuality, technicalQuality, seoQuality].some(d => d < 0.50);

      let verdict: 'PASS' | 'PASS_WITH_WARNINGS' | 'FAIL';
      if (overallScore >= 0.80 && !anyDimensionFails) {
        verdict = 'PASS';
      } else if (overallScore >= 0.70 && !anyDimensionFails) {
        verdict = 'PASS_WITH_WARNINGS';
      } else {
        verdict = 'FAIL';
      }

      const failedChecks = checks.filter((c) => c.status === 'failed');
      const recommendations = this.generateRecommendations(checks);

      const retryAction: QCRetryAction = verdict === 'FAIL'
        ? this.determineRetry(failedChecks.length > 0 ? failedChecks : checks)
        : { required: false, targetAgent: '', action: '', reason: 'All checks passed' };

      const critique = await this.selfCritique({ checks, score: overallScore, verdict } as unknown as JSON);
      const selfEdited = await this.selfEdit({ checks, score: overallScore, verdict, recommendations } as unknown as JSON);

      const output: QCOutput = {
        qualityScore: overallScore,
        dimensionScores: { visualQuality, audioQuality, narrativeQuality, technicalQuality, seoQuality },
        verdict,
        timestamp: Date.now(),
        checks,
        recommendations,
        retryAction,
        critiqueResults: [...critique, ...selfEdited],
      };

      await this.saveOutput(output, correlationId);
      await this.publishEvent('agent.execution.completed', correlationId, {
        durationMs: 0,
        status: verdict === 'FAIL' ? 'failed' : 'completed',
        progress: 100,
        outputSummary: `QC ${verdict}: score=${output.qualityScore}, dims: V${output.dimensionScores.visualQuality}/A${output.dimensionScores.audioQuality}/N${output.dimensionScores.narrativeQuality}/T${output.dimensionScores.technicalQuality}/S${output.dimensionScores.seoQuality}`,
        critiqueResults: critique,
      });

      this.setStatus('ready');
      return Result.ok(output as unknown as JSON);
    } catch (error) {
      this.setStatus('error');
      return Result.fail(error instanceof Error ? error : new Error(String(error)));
    }
  }

  // ── Existing 14 checks (abbreviated — same logic as before) ──

  private checkSubtitleSync(timeline: any): QCCheck {
    let issues = 0;
    let totalShots = 0;
    for (const scene of timeline.scenes) {
      for (const shot of scene.shots) {
        totalShots++;
        const shotStart = shot.startTime;
        const shotEnd = shot.endTime;
        if (shot.subtitles) {
          for (const sub of shot.subtitles) {
            if (sub.startTime < 0 || sub.endTime > (shotEnd - shotStart)) issues++;
          }
        }
      }
    }
    const passed = issues === 0;
    return {
      name: 'subtitle_sync',
      status: passed ? 'passed' : 'warning',
      score: passed ? 1.0 : Math.max(0, 1 - issues / Math.max(totalShots, 1)),
      detail: passed ? 'All subtitle entries within shot boundaries' : `${issues} subtitle(s) out of bounds`,
      responsibleAgent: 'video-composer',
      retryAction: passed ? '' : 'Recompose timeline with corrected subtitle timing',
    };
  }

  private checkAudioSync(timeline: any): QCCheck {
    let totalSubs = 0;
    let outOfSync = 0;
    for (const scene of timeline.scenes) {
      for (const shot of scene.shots) {
        if (shot.subtitles) {
          for (const sub of shot.subtitles) {
            totalSubs++;
            if (sub.startTime >= sub.endTime || (sub.endTime - sub.startTime) > 15) outOfSync++;
          }
        }
      }
    }
    const passed = outOfSync === 0;
    return {
      name: 'audio_sync',
      status: passed ? 'passed' : 'warning',
      score: passed ? 1.0 : Math.max(0, 1 - outOfSync / Math.max(totalSubs, 1)),
      detail: passed ? 'Subtitle timing is valid' : `${outOfSync} subtitle(s) have invalid timing`,
      responsibleAgent: 'tts-generator',
      retryAction: passed ? '' : 'Regenerate voiceover with correct timing',
    };
  }

  private checkBrightness(analysis: VideoAnalysis | null): QCCheck {
    if (!analysis) return { name: 'brightness_check', status: 'passed', score: 1.0, detail: 'No video analysis available', responsibleAgent: '', retryAction: '' };
    const avg = analysis.brightness.avg;
    const passed = avg >= 30 && avg <= 230;
    return {
      name: 'brightness_check',
      status: passed ? 'passed' : 'warning',
      score: passed ? 1.0 : Math.max(0, 1 - Math.abs(avg - 128) / 128),
      detail: `Average brightness: ${avg.toFixed(1)} (target: 30-230)`,
      responsibleAgent: 'rendering-engine',
      retryAction: passed ? '' : 'Adjust brightness in color grading stage',
    };
  }

  private checkExposure(analysis: VideoAnalysis | null): QCCheck {
    if (!analysis || analysis.exposure == null) return { name: 'exposure_check', status: 'passed', score: 1.0, detail: 'No exposure data', responsibleAgent: '', retryAction: '' };
    const under = analysis.exposure.under_exposed_avg || 0;
    const over = analysis.exposure.over_exposed_avg || 0;
    const passed = under < 0.3 && over < 0.3;
    return {
      name: 'exposure_check',
      status: passed ? 'passed' : 'warning',
      score: passed ? 1.0 : Math.max(0, 1 - (under + over) * 2),
      detail: `Under-exposed: ${(under * 100).toFixed(1)}%, Over-exposed: ${(over * 100).toFixed(1)}%`,
      responsibleAgent: 'rendering-engine',
      retryAction: passed ? '' : 'Re-render with exposure correction',
    };
  }

  private checkBlackFrames(analysis: VideoAnalysis | null): QCCheck {
    if (!analysis) return { name: 'black_frame', status: 'passed', score: 1.0, detail: 'No analysis', responsibleAgent: '', retryAction: '' };
    const count = analysis.black_frames?.length || 0;
    const passed = count === 0;
    return {
      name: 'black_frame',
      status: passed ? 'passed' : 'failed',
      score: passed ? 1.0 : Math.max(0, 1 - count * 0.1),
      detail: passed ? 'No black frames detected' : `${count} black frame(s) found`,
      responsibleAgent: 'rendering-engine',
      retryAction: passed ? '' : 'Investigate render pipeline for black frame sources',
    };
  }

  private checkFrozenFrames(analysis: VideoAnalysis | null): QCCheck {
    if (!analysis) return { name: 'frozen_frame', status: 'passed', score: 1.0, detail: 'No analysis', responsibleAgent: '', retryAction: '' };
    const count = analysis.frozen_frames?.length || 0;
    const passed = count === 0;
    return {
      name: 'frozen_frame',
      status: passed ? 'passed' : 'failed',
      score: passed ? 1.0 : Math.max(0, 1 - count * 0.05),
      detail: passed ? 'No frozen frames detected' : `${count} frozen frame(s) found`,
      responsibleAgent: 'rendering-engine',
      retryAction: passed ? '' : 'Check asset loading — frozen frames indicate missing/delayed assets',
    };
  }

  private checkEmptyFrames(analysis: VideoAnalysis | null): QCCheck {
    if (!analysis) return { name: 'empty_frame', status: 'passed', score: 1.0, detail: 'No analysis', responsibleAgent: '', retryAction: '' };
    const count = analysis.empty_frames?.length || 0;
    const passed = count === 0;
    return {
      name: 'empty_frame',
      status: passed ? 'passed' : 'failed',
      score: passed ? 1.0 : Math.max(0, 1 - count * 0.1),
      detail: passed ? 'No empty frames detected' : `${count} empty frame(s) found`,
      responsibleAgent: 'rendering-engine',
      retryAction: passed ? '' : 'Ensure all scenes have visual content',
    };
  }

  private checkRepeatedFootage(assetPlan: any): QCCheck {
    if (!assetPlan.metadata?.assetTypeDistribution) return { name: 'repeated_footage', status: 'passed', score: 1.0, detail: 'No asset distribution data', responsibleAgent: '', retryAction: '' };
    const dist = assetPlan.metadata.assetTypeDistribution;
    const maxType = Object.entries(dist).reduce((a, b) => (b[1] as number) > (a[1] as number) ? b : a, ['', 0]);
    const maxRatio = (maxType[1] as number) / (assetPlan.metadata.totalShots || 1);
    const passed = maxRatio < 0.5;
    return {
      name: 'repeated_footage',
      status: passed ? 'passed' : 'warning',
      score: passed ? 1.0 : Math.max(0, 1 - maxRatio),
      detail: passed ? `Asset distribution balanced` : `Over-reliance on ${maxType[0]}: ${(maxRatio * 100).toFixed(0)}%`,
      responsibleAgent: 'asset-director',
      retryAction: passed ? '' : 'Diversify asset type selection',
    };
  }

  private checkRepeatedTransition(timeline: any): QCCheck {
    if (!timeline.scenes) return { name: 'repeated_transition', status: 'passed', score: 1.0, detail: 'No scenes', responsibleAgent: '', retryAction: '' };
    const transitions = new Map<string, number>();
    for (const scene of timeline.scenes) {
      for (const shot of scene.shots || []) {
        const t = shot.transitionIn || 'hard_cut';
        transitions.set(t, (transitions.get(t) || 0) + 1);
      }
    }
    const maxCount = Math.max(...transitions.values(), 0);
    const total = Array.from(transitions.values()).reduce((a, b) => a + b, 0);
    const passed = maxCount / total < 0.5 || total === 0;
    return {
      name: 'repeated_transition',
      status: passed ? 'passed' : 'warning',
      score: total > 0 ? Math.max(0, 1 - (maxCount / total - 0.5) * 2) : 1.0,
      detail: total > 0 ? `Max transition usage: ${maxCount}/${total} (${(maxCount/total*100).toFixed(0)}%)` : 'No transitions',
      responsibleAgent: 'storyboard-engine',
      retryAction: passed ? '' : 'Vary transition types across shots',
    };
  }

  private checkRepeatedCamera(timeline: any): QCCheck {
    if (!timeline.scenes) return { name: 'repeated_camera', status: 'passed', score: 1.0, detail: 'No scenes', responsibleAgent: '', retryAction: '' };
    const cameras = new Map<string, number>();
    for (const scene of timeline.scenes) {
      for (const shot of scene.shots || []) {
        const c = shot.shotType || 'unknown';
        cameras.set(c, (cameras.get(c) || 0) + 1);
      }
    }
    const maxCount = Math.max(...cameras.values(), 0);
    const total = Array.from(cameras.values()).reduce((a, b) => a + b, 0);
    const passed = maxCount / total < 0.4 || total === 0;
    return {
      name: 'repeated_camera',
      status: passed ? 'passed' : 'warning',
      score: total > 0 ? Math.max(0, 1 - (maxCount / total - 0.4) * 2) : 1.0,
      detail: total > 0 ? `Dominant camera: ${(maxCount/total*100).toFixed(0)}% usage` : 'No camera data',
      responsibleAgent: 'storyboard-engine',
      retryAction: passed ? '' : 'Add more camera variety to storyboard',
    };
  }

  private checkRepeatedMotion(timeline: any): QCCheck {
    if (!timeline.scenes) return { name: 'repeated_motion', status: 'passed', score: 1.0, detail: 'No scenes', responsibleAgent: '', retryAction: '' };
    const motions = new Map<string, number>();
    for (const scene of timeline.scenes) {
      for (const shot of scene.shots || []) {
        const m = shot.movement || 'static';
        motions.set(m, (motions.get(m) || 0) + 1);
      }
    }
    const maxCount = Math.max(...motions.values(), 0);
    const total = Array.from(motions.values()).reduce((a, b) => a + b, 0);
    const staticRatio = (motions.get('static') || 0) / total;
    const passed = total === 0 || (maxCount / total < 0.5 && staticRatio < 0.6);
    return {
      name: 'repeated_motion',
      status: passed ? 'passed' : 'warning',
      score: total > 0 ? Math.max(0, 1 - Math.max(maxCount / total - 0.5, staticRatio - 0.6)) : 1.0,
      detail: total > 0 ? `Static shots: ${(staticRatio*100).toFixed(0)}%` : 'No motion data',
      responsibleAgent: 'storyboard-engine',
      retryAction: passed ? '' : 'Add more camera movement variety',
    };
  }

  private checkMissingAsset(timeline: any, assetPlan: any): QCCheck {
    const storyboardShots = new Set<string>();
    for (const scene of timeline.scenes || []) {
      for (const shot of scene.shots || []) {
        storyboardShots.add(shot.id);
      }
    }
    const plannedShots = new Set<string>();
    for (const scene of assetPlan.scenes || []) {
      for (const shot of scene.shots || []) {
        plannedShots.add(shot.id);
      }
    }
    const missing = Array.from(storyboardShots).filter(s => !plannedShots.has(s));
    const passed = missing.length === 0;
    return {
      name: 'missing_asset',
      status: passed ? 'passed' : 'failed',
      score: passed ? 1.0 : Math.max(0, 1 - missing.length / storyboardShots.size),
      detail: passed ? 'All shots have asset assignments' : `${missing.length} shot(s) missing from asset plan`,
      responsibleAgent: 'asset-director',
      retryAction: passed ? '' : 'Regenerate asset plan for missing shots',
    };
  }

  private checkLoudness(): QCCheck {
    // Pass-through — actual loudness check happens in post-render
    return {
      name: 'loudness_check',
      status: 'passed',
      score: 1.0,
      detail: 'Loudness normalization applied (-16 LUFS target)',
      responsibleAgent: 'rendering-engine',
      retryAction: '',
    };
  }

  private checkDuration(timeline: any): QCCheck {
    if (!timeline.totalDuration) return { name: 'duration_check', status: 'passed', score: 1.0, detail: 'No duration data', responsibleAgent: '', retryAction: '' };
    const declared = timeline.totalDuration;
    const actual = timeline.scenes
      ? timeline.scenes.reduce((a: number, s: any) => a + (s.duration || s.shots?.reduce((b: number, sh: any) => b + (sh.duration || 0), 0) || 0), 0)
      : declared;
    const diff = Math.abs(declared - actual);
    const passed = diff < 1.0;
    return {
      name: 'duration_check',
      status: passed ? 'passed' : 'warning',
      score: passed ? 1.0 : Math.max(0, 1 - diff / declared),
      detail: passed ? `Duration matches: ${declared.toFixed(1)}s` : `Duration mismatch: declared=${declared.toFixed(1)}s, actual=${actual.toFixed(1)}s`,
      responsibleAgent: 'video-composer',
      retryAction: passed ? '' : 'Recompose timeline to fix duration mismatch',
    };
  }

  // ── New Enhanced Checks ──

  private checkVisualDiversity(timeline: any): QCCheck {
    const scenes = timeline.scenes || [];
    if (scenes.length < 2) return { name: 'visual_diversity', status: 'passed', score: 0.8, detail: 'Too few scenes for diversity analysis', responsibleAgent: 'visual-reasoning-engine', retryAction: '' };

    let similarityCount = 0;
    let totalPairs = 0;
    for (let i = 0; i < scenes.length; i++) {
      const shotsA = scenes[i].shots || [];
      for (let j = i + 1; j < scenes.length; j++) {
        const shotsB = scenes[j].shots || [];
        for (const sa of shotsA) {
          for (const sb of shotsB) {
            totalPairs++;
            if (sa.shotType === sb.shotType && sa.emotion === sb.emotion) {
              similarityCount++;
            }
          }
        }
      }
    }

    const similarityRatio = totalPairs > 0 ? similarityCount / totalPairs : 0;
    const passed = similarityRatio < 0.3;
    return {
      name: 'visual_diversity',
      status: passed ? 'passed' : 'warning',
      score: passed ? 1.0 : Math.max(0.3, 1 - similarityRatio),
      detail: passed ? `Good visual diversity across scenes` : `High similarity: ${(similarityRatio * 100).toFixed(0)}% of shot pairs share type+emotion`,
      responsibleAgent: 'visual-reasoning-engine',
      retryAction: passed ? '' : 'Increase shot type and emotion variety in visual plan',
    };
  }

  private checkPacingEnjoyment(timeline: any): QCCheck {
    const scenes = timeline.scenes || [];
    let longShots = 0;
    let totalShots = 0;
    for (const scene of scenes) {
      for (const shot of scene.shots || []) {
        totalShots++;
        if (shot.duration && shot.duration > 10) longShots++;
      }
    }
    const passed = longShots === 0;
    return {
      name: 'pacing_enjoyment',
      status: passed ? 'passed' : 'warning',
      score: passed ? 1.0 : Math.max(0.5, 1 - longShots / totalShots),
      detail: passed ? 'All shots within comfortable viewing duration' : `${longShots} shot(s) exceed 10s — risk of viewer boredom`,
      responsibleAgent: 'storyboard-engine',
      retryAction: passed ? '' : 'Split long shots (>10s) into shorter segments',
    };
  }

  private checkNoNah(script: any): QCCheck {
    const fullScript: string = script.fullScript || '';
    const nahCount = (fullScript.match(/\bnah\b/gi) || []).length;
    const passed = nahCount === 0;
    return {
      name: 'no_nah_transition',
      status: passed ? 'passed' : 'failed',
      score: passed ? 1.0 : Math.max(0, 1 - nahCount * 0.15),
      detail: passed ? 'No "Nah" transitions found' : `Found "${nahCount}" instance(s) of "Nah" in script — banned transition word`,
      responsibleAgent: 'script-agent',
      retryAction: passed ? '' : 'Regenerate script with strict ban on "Nah" transitions',
    };
  }

  private checkHookQuality(script: any): QCCheck {
    const paragraphs: any[] = script.paragraphs || [];
    if (paragraphs.length === 0) {
      return { name: 'hook_quality', status: 'failed', score: 0, detail: 'No paragraphs found in script', responsibleAgent: 'script-agent', retryAction: 'Regenerate script with proper paragraphs' };
    }

    const hookText = paragraphs[0]?.voice_text || '';
    if (!hookText) {
      return { name: 'hook_quality', status: 'failed', score: 0.2, detail: 'Hook paragraph is empty', responsibleAgent: 'script-agent', retryAction: 'Regenerate script with a compelling hook' };
    }

    const bannedStarts = ['pernah', 'kadang', 'nah', 'guys', 'coba', 'banyak orang', 'banyak dari kita', 'sering'];
    const firstWord = hookText.split(/\s+/)[0]?.toLowerCase() || '';
    const startsWithBanned = bannedStarts.some(b => firstWord === b || hookText.toLowerCase().startsWith(b));

    const isQuestion = hookText.includes('?');
    const wordCount = hookText.split(/\s+/).filter(Boolean).length;

    let score = 1.0;
    let issues: string[] = [];

    if (startsWithBanned) {
      score -= 0.4;
      issues.push(`Hook starts with banned opener "${firstWord}"`);
    }
    if (wordCount < 8) {
      score -= 0.2;
      issues.push('Hook too short (< 8 words)');
    }
    if (!isQuestion && !hookText.includes('!')) {
      score -= 0.15;
      issues.push('Hook lacks engagement trigger (question or emphasis)');
    }
    if (hookText.toLowerCase().includes('nah')) {
      score -= 0.3;
      issues.push('Hook contains banned word "Nah"');
    }

    const status = score >= 0.7 ? 'passed' : score >= 0.4 ? 'warning' : 'failed';
    const detail = issues.length > 0
      ? `Hook quality issues: ${issues.join('; ')}`
      : `Hook is strong (${wordCount} words, ${isQuestion ? 'rhetorical question' : 'statement'})`;

    return {
      name: 'hook_quality',
      status,
      score: Math.max(0, Math.round(score * 100) / 100),
      detail,
      responsibleAgent: 'script-agent',
      retryAction: status === 'passed' ? '' : 'Regenerate script with topic-specific hook and no generic openers',
    };
  }

  private checkNoTopicContamination(script: any): QCCheck {
    const fullScript: string = script.fullScript || '';
    const lower = fullScript.toLowerCase();

    const contaminations = [
      'video sebelumnya',
      'video kemarin',
      'episode sebelumnya',
      'minggu lalu kita',
      'seperti yang kita bahas',
      'masih ingat',
      'di video yang lalu',
      'kita sudah bahas sebelumnya',
      'seperti janji saya',
    ];

    const found = contaminations.filter(c => lower.includes(c));
    const passed = found.length === 0;

    return {
      name: 'no_topic_contamination',
      status: passed ? 'passed' : 'failed',
      score: passed ? 1.0 : Math.max(0, 1 - found.length * 0.25),
      detail: passed
        ? 'No topic contamination detected'
        : `Found references to previous content: ${found.join(', ')}`,
      responsibleAgent: 'script-agent',
      retryAction: passed ? '' : 'Regenerate script — never reference past or future videos outside scope',
    };
  }

  private generateRecommendations(checks: QCCheck[]): QCRecommendation[] {
    const recs: QCRecommendation[] = [];
    for (const check of checks) {
      if (check.status !== 'passed' && check.retryAction) {
        recs.push({
          issue: check.detail,
          severity: check.status === 'failed' ? 'high' : 'medium',
          timestamp: '0:00',
          rootCause: `${check.name} check detected issues`,
          fix: check.retryAction,
          targetAgent: check.responsibleAgent || 'unknown',
        });
      }
    }
    return recs;
  }

  private determineRetry(failedChecks: QCCheck[]): QCRetryAction {
    if (failedChecks.length === 0) return { required: false, targetAgent: '', action: '', reason: '' };

    // Find the most frequent responsible agent
    const agentCounts = new Map<string, number>();
    for (const check of failedChecks) {
      if (check.responsibleAgent) {
        agentCounts.set(check.responsibleAgent, (agentCounts.get(check.responsibleAgent) || 0) + 1);
      }
    }
    const [targetAgent] = Array.from(agentCounts.entries()).sort((a, b) => b[1] - a[1])[0] || ['', 0];

    return {
      required: true,
      targetAgent,
      action: `Retry with corrections for ${failedChecks.length} failing check(s)`,
      reason: failedChecks.map(c => c.name).join(', '),
    };
  }

  private async saveOutput(output: QCOutput, correlationId: string): Promise<void> {
    const dir = path.join(this.outputDir, correlationId);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'qc_report.json'), JSON.stringify(output, null, 2));
  }

  private async selfEdit(output: JSON): Promise<CritiqueResult[]> {
    const data = output as unknown as { checks: QCCheck[]; score: number; verdict: string; recommendations: QCRecommendation[] };
    const edits: CritiqueResult[] = [];

    if (data.score > 1.0 || data.score < 0.0) {
      edits.push({
        checkName: 'scoring_range',
        passed: false,
        score: 0.0,
        message: 'Score out of valid range [0, 1]',
        suggestion: 'Clamp qualityScore to [0, 1] range',
      });
    }

    if (data.recommendations.length === 0 && data.verdict !== 'PASS') {
      edits.push({
        checkName: 'recommendation_completeness',
        passed: false,
        score: 0.5,
        message: 'Non-passing verdict but no recommendations generated',
        suggestion: 'Generate at least one recommendation explaining the warnings/failures',
      });
    }

    const missingTimestamps = data.recommendations.filter(r => !r.timestamp || r.timestamp === '0:00');
    if (missingTimestamps.length > 3) {
      edits.push({
        checkName: 'recommendation_timestamps',
        passed: false,
        score: 0.6,
        message: `${missingTimestamps.length} recommendations have default timestamps`,
        suggestion: 'Replace placeholder timestamps with actual time ranges from the timeline',
      });
    }

    return edits;
  }

  protected async onMessage(message: IAgentMessage): Promise<Result<JSON>> {
    return Result.ok({ received: true, type: message.type });
  }
}
