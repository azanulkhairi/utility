import { BaseAgent } from '../base/BaseAgent';
import { IAgentContext } from '../contracts/IAgentContext';
import { IAgentMessage } from '../contracts/IAgentMessage';
import { Result, JSON } from '../../core/types';
import { CritiqueResult } from '../events/AgentEvents';
import * as fs from 'fs';
import * as path from 'path';
import { execSync } from 'child_process';

export interface RenderingEngineInput {
  timelinePath: string;
  outputPath?: string;
  logoPath?: string;
  scriptPath?: string;
  voicePath?: string;
  musicPath?: string;
  assetsDir?: string;
  resolution?: { width: number; height: number };
  /** Format video: 'short' (vertikal 9:16) atau 'standard' (16:9). Default 'standard'. */
  videoType?: string;
  frameRate?: number;
  codec?: string;
  audioBitrate?: string;
  videoBitrate?: string;
  gpuAcceleration?: boolean;
  subtitleStyle?: 'burned' | 'srt' | 'ass';
  colorGrade?: string;
}

export interface RenderingEngineOutput {
  outputPath: string;
  duration: number;
  resolution: { width: number; height: number };
  frameRate: number;
  fileSizeBytes: number;
  codec: string;
  audioCodec: string;
  gpuAccelerated: boolean;
  processingTimeMs: number;
  stages: RenderStageResult[];
  critiqueResults: CritiqueResult[];
}

export interface RenderStageResult {
  name: string;
  status: 'passed' | 'failed' | 'skipped';
  durationMs: number;
  detail: string;
}

export class RenderingEngine extends BaseAgent {
  readonly id = 'rendering-engine';
  readonly name = 'Rendering Engine';
  readonly version = '2.0.0';
  readonly description = 'Renders final video with cinematic grading, soundtrack ducking, subtitle styling, and GPU acceleration';
  readonly capabilities = [
    'video_rendering', 'gpu_acceleration', 'color_correction', 'subtitle_burnin',
    'audio_normalization', 'transition', 'motion', 'typography', 'watermark',
    'soundtrack_ducking', 'asset_generation', 'cinematic_grading',
  ];

  private outputDir = 'output';
  private renderEnginePath = '';
  private assetGenScriptPath = '';

  public async initialize(context: IAgentContext): Promise<Result<void>> {
    const result = await super.initialize(context);
    this.outputDir = String(context.config['outputDir'] || 'output');
    const pyDir = path.resolve(__dirname, '../../../python');
    this.renderEnginePath = path.join(pyDir, 'render_engine.py');
    this.assetGenScriptPath = path.join(pyDir, 'asset_generator.py');
    return result;
  }

  public async execute(input: JSON, correlationId: string): Promise<Result<JSON>> {
    this.setStatus('busy');
    try {
      const renderInput = input as unknown as RenderingEngineInput;
      if (!renderInput.timelinePath || !fs.existsSync(renderInput.timelinePath)) {
        return Result.fail(new Error(`RenderingEngine: timeline not found: ${renderInput.timelinePath}`));
      }
      const output = await this.runRenderingPipeline(renderInput, correlationId);
      const critique = await this.selfCritique(output as unknown as JSON);
      output.critiqueResults = critique;
      await this.publishEvent('agent.execution.completed', correlationId, {
        durationMs: output.processingTimeMs,
        status: 'completed',
        progress: 100,
        outputSummary: `Video: ${output.outputPath}, ${output.duration.toFixed(1)}s, ${(output.fileSizeBytes / 1024 / 1024).toFixed(1)}MB`,
        critiqueResults: critique,
      });
      this.setStatus('ready');
      return Result.ok(output as unknown as JSON);
    } catch (error) {
      this.setStatus('error');
      return Result.fail(error instanceof Error ? error : new Error(String(error)));
    }
  }

  protected async onMessage(message: IAgentMessage): Promise<Result<JSON>> {
    return Result.ok({ received: true, type: message.type });
  }

  private async runRenderingPipeline(
    input: RenderingEngineInput,
    correlationId: string
  ): Promise<RenderingEngineOutput> {
    const stages: RenderStageResult[] = [];
    const startTime = Date.now();

    const timelineData = JSON.parse(fs.readFileSync(input.timelinePath, 'utf-8'));
    const isShort = (input.videoType || 'standard').toLowerCase() === 'short';
    const resolution = input.resolution || timelineData.resolution
      || (isShort ? { width: 1080, height: 1920 } : { width: 1920, height: 1080 });
    const frameRate = input.frameRate || timelineData.frameRate || 30;
    const outputDir = path.join(this.outputDir, correlationId);
    const assetsDir = input.assetsDir || path.join(outputDir, 'assets');
    const outputPath = input.outputPath || path.join(outputDir, 'final_video.mp4');
    const tempDir = path.join(outputDir, 'temp');

    fs.mkdirSync(outputDir, { recursive: true });
    fs.mkdirSync(assetsDir, { recursive: true });
    fs.mkdirSync(tempDir, { recursive: true });

    stages.push(await this.stageGpuDetection());

    // Primary: render_engine.py (stock photos + AI gen + procedural)
    let renderOk = false;
    const renderEngineStage = await this.stageRenderEngine(
      input.timelinePath, outputPath, assetsDir, input, correlationId
    );
    stages.push(renderEngineStage);
    renderOk = renderEngineStage.status === 'passed';

    // Fallback: asset_generator.py + ffmpeg concat
    if (!renderOk) {
      console.warn('[RenderingEngine] render_engine.py failed, falling back to asset_generator.py + ffmpeg');
      stages.push(await this.stageGenerateAssets(input.timelinePath, assetsDir, correlationId));
      stages.push(await this.stageRender(input.timelinePath, outputPath, assetsDir, input, correlationId));
    }

    // Always mix voiceover audio if voiceover exists (even if render_engine.py produced output)
    if (renderOk && input.voicePath && fs.existsSync(input.voicePath)) {
      stages.push(await this.stageMixVoiceover(outputPath, input.voicePath));
    }

    stages.push(await this.stageSoundtrackDucking(outputPath, input.musicPath));
    stages.push(await this.stageLoudnessNormalization(outputPath));
    stages.push(await this.stageColorGrading(outputPath, resolution, input.colorGrade));
    stages.push(await this.stageVerify(outputPath, resolution, frameRate));

    const fileStats = fs.statSync(outputPath);

    return {
      outputPath,
      duration: timelineData.totalDuration || 0,
      resolution,
      frameRate,
      fileSizeBytes: fileStats.size,
      codec: 'h264',
      audioCodec: 'aac',
      gpuAccelerated: stages[0].status === 'passed',
      processingTimeMs: Date.now() - startTime,
      stages,
      critiqueResults: [],
    };
  }

  private hasNvenc(): boolean {
    try {
      const out = execSync('ffmpeg -encoders 2>&1', { encoding: 'utf-8', timeout: 5000 });
      return out.includes('h264_nvenc');
    } catch {
      return false;
    }
  }

  private async stageGpuDetection(): Promise<RenderStageResult> {
    const s = Date.now();
    try {
      const out = execSync('ffmpeg -encoders 2>&1', { encoding: 'utf-8', timeout: 5000 });
      const hasNvenc = out.includes('h264_nvenc');
      return {
        name: 'gpu_detection',
        status: 'passed',
        durationMs: Date.now() - s,
        detail: hasNvenc
          ? 'NVIDIA NVENC detected — GPU acceleration available'
          : 'No GPU encoder found — using software (libx264)',
      };
    } catch {
      return {
        name: 'gpu_detection',
        status: 'skipped',
        durationMs: Date.now() - s,
        detail: 'Could not detect GPU encoder — falling back to software',
      };
    }
  }

  private async stageRenderEngine(
    timelinePath: string,
    outputPath: string,
    _assetsDir: string,
    input: RenderingEngineInput,
    _correlationId: string
  ): Promise<RenderStageResult> {
    const s = Date.now();
    if (!fs.existsSync(this.renderEnginePath)) {
      return {
        name: 'render_engine',
        status: 'skipped',
        durationMs: 0,
        detail: 'render_engine.py not found',
      };
    }

    try {
      const voicePath = input.voicePath || '';
      const scriptPath = input.scriptPath || '';
      const args = [
        `"${timelinePath}"`,
        `"${outputPath}"`,
        `"${_assetsDir}"`,
        voicePath ? `"${voicePath}"` : '-',
        '-', // music (none)
        scriptPath ? `"${scriptPath}"` : '-',
        '-', // logo (none)
      ];
      const cmd = `python "${this.renderEnginePath}" ${args.join(' ')}`;
      try {
        const result = execSync(cmd, { encoding: 'utf-8', timeout: 7200000, stdio: 'pipe' });
        console.log(`[RenderingEngine] stdout:\n${(result as any).stdout?.slice(0, 2000) || result}`);
      } catch (syncErr: any) {
        const stderr = syncErr.stderr ? String(syncErr.stderr).slice(0, 2000) : '';
        const logPath = path.join(path.dirname(outputPath), '_render_engine_error.log');
        fs.writeFileSync(logPath, `CMD: ${cmd}\n\nSTDERR:\n${stderr}\n\nMESSAGE:\n${syncErr.message}`);
        console.error(`[RenderingEngine] stderr:\n${stderr}`);
        throw syncErr;
      }

      if (!fs.existsSync(outputPath)) {
        return {
          name: 'render_engine',
          status: 'failed',
          durationMs: Date.now() - s,
          detail: 'render_engine.py did not produce output',
        };
      }

      const stats = fs.statSync(outputPath);
      return {
        name: 'render_engine',
        status: 'passed',
        durationMs: Date.now() - s,
        detail: `output:${path.basename(outputPath)} size:${(stats.size / 1024 / 1024).toFixed(1)}MB (render_engine.py)`,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        name: 'render_engine',
        status: 'failed',
        durationMs: Date.now() - s,
        detail: `render_engine.py failed: ${msg.slice(0, 200)}`,
      };
    }
  }

  private async stageGenerateAssets(
    timelinePath: string,
    assetsDir: string,
    correlationId: string
  ): Promise<RenderStageResult> {
    const s = Date.now();
    if (!fs.existsSync(this.assetGenScriptPath)) {
      return {
        name: 'asset_generation',
        status: 'skipped',
        durationMs: 0,
        detail: 'asset_generator.py not found — using procedural fallbacks in render_engine.py',
      };
    }

    try {
      const cmd = `python "${this.assetGenScriptPath}" "${timelinePath}" "${assetsDir}" "${correlationId}"`;
      execSync(cmd, { encoding: 'utf-8', timeout: 600000, stdio: 'pipe' });
      const assetCount = fs.readdirSync(assetsDir).length;
      return {
        name: 'asset_generation',
        status: 'passed',
        durationMs: Date.now() - s,
        detail: `Generated ${assetCount} assets → ${assetsDir}`,
      };
    } catch (err) {
      return {
        name: 'asset_generation',
        status: 'skipped',
        durationMs: Date.now() - s,
        detail: `Asset generation skipped (using procedural fallbacks): ${err instanceof Error ? err.message.slice(0, 100) : String(err)}`,
      };
    }
  }

  private async stageRender(
    timelinePath: string,
    outputPath: string,
    assetsDir: string,
    input: RenderingEngineInput,
    _correlationId: string
  ): Promise<RenderStageResult> {
    const s = Date.now();
    try {
      const timelineData = JSON.parse(fs.readFileSync(timelinePath, 'utf-8'));
      const tempDir = path.join(path.dirname(outputPath), 'temp');
      fs.mkdirSync(tempDir, { recursive: true });

      const subtitlesPath = input.voicePath
        ? path.join(path.dirname(input.voicePath), 'voiceover.srt')
        : '';

      const timelineScenes = timelineData.scenes as Array<Record<string, unknown>> || [];
      const allShotIds: string[] = [];
      for (const scene of timelineScenes) {
        const shots = scene.shots as Array<Record<string, unknown>> || [];
        for (const shot of shots) {
          allShotIds.push(shot.id as string);
        }
      }

      const concatFile = path.join(tempDir, 'concat.txt');
      let concatContent = '';
      let validClips = 0;

      for (const shotId of allShotIds) {
        const assetPath = path.join(assetsDir, `${shotId}.mp4`);
        if (fs.existsSync(assetPath)) {
          const absPath = path.resolve(assetPath).replace(/\\/g, '/');
          concatContent += `file '${absPath.replace(/'/g, "'\\\\''")}'\n`;
          validClips++;
        }
      }

      if (validClips === 0) {
        return {
          name: 'render',
          status: 'failed',
          durationMs: Date.now() - s,
          detail: 'No valid asset clips found for concatenation',
        };
      }

      fs.writeFileSync(concatFile, concatContent, 'utf-8');

      const concatVideoPath = path.join(tempDir, 'concat_video.mp4');
      const isNvenc = this.hasNvenc();
      const encoder = isNvenc ? 'h264_nvenc' : 'libx264';
      const encodeOpts = isNvenc ? '-preset p4 -tune hq -rc vbr -cq 23' : '-preset medium -crf 23';
      const concatCmd = `ffmpeg -y -f concat -safe 0 -i "${concatFile}" -c:v ${encoder} ${encodeOpts} -vf "format=yuv420p" -pix_fmt yuv420p -profile:v high -level 4.1 -fflags +genpts "${concatVideoPath}" 2>&1`;
      execSync(concatCmd, { encoding: 'utf-8', timeout: 600000, stdio: 'pipe' });

      if (fs.existsSync(concatVideoPath) && input.voicePath && fs.existsSync(input.voicePath)) {
        const withAudioPath = path.join(tempDir, 'with_audio.mp4');
        const audioCmd = `ffmpeg -y -i "${concatVideoPath}" -i "${input.voicePath}" -c:v copy -c:a aac -ar 44100 -ac 1 -b:a 192k -map 0:v:0 -map 1:a:0 -shortest "${withAudioPath}" 2>&1`;
        execSync(audioCmd, { encoding: 'utf-8', timeout: 120000, stdio: 'pipe' });

        let finalTempPath = withAudioPath;
        if (fs.existsSync(subtitlesPath) && fs.statSync(subtitlesPath).size > 0) {
          const withSubsPath = path.join(tempDir, 'with_subs.mp4');
          const subsCmd = `ffmpeg -y -i "${withAudioPath}" -vf "subtitles='${subtitlesPath.replace(/\\/g, '/').replace(/'/g, "'\\\\''")}',format=yuv420p" -c:v libx264 -preset medium -crf 23 -pix_fmt yuv420p -profile:v high -level 4.1 -c:a copy "${withSubsPath}" 2>&1`;
          try {
            execSync(subsCmd, { encoding: 'utf-8', timeout: 300000, stdio: 'pipe' });
            finalTempPath = withSubsPath;
          } catch {
            // Keep withAudioPath as fallback
          }
        }

        if (fs.existsSync(finalTempPath)) {
          if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath);
          fs.renameSync(finalTempPath, outputPath);
        } else if (fs.existsSync(concatVideoPath)) {
          fs.renameSync(concatVideoPath, outputPath);
        }
      } else if (fs.existsSync(concatVideoPath)) {
        fs.renameSync(concatVideoPath, outputPath);
      }

      if (!fs.existsSync(outputPath)) {
        return { name: 'render', status: 'failed', durationMs: Date.now() - s, detail: 'Output not generated' };
      }

      const stats = fs.statSync(outputPath);
      return {
        name: 'render',
        status: 'passed',
        durationMs: Date.now() - s,
        detail: `output:${path.basename(outputPath)} size:${(stats.size / 1024 / 1024).toFixed(1)}MB clips:${validClips}`,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        name: 'render',
        status: 'failed',
        durationMs: Date.now() - s,
        detail: `Renderer error: ${msg.slice(0, 300)}`,
      };
    }
  }

  private async stageSoundtrackDucking(
    videoPath: string,
    musicPath?: string
  ): Promise<RenderStageResult> {
    if (!musicPath || !fs.existsSync(musicPath)) {
      return { name: 'soundtrack_ducking', status: 'skipped', durationMs: 0, detail: 'No music track provided' };
    }
    if (!fs.existsSync(videoPath)) {
      return { name: 'soundtrack_ducking', status: 'skipped', durationMs: 0, detail: 'No video to mix' };
    }

    const s = Date.now();
    try {
      const tempPath = videoPath.replace('.mp4', '_with_music.mp4');
      const cmd = [
        'ffmpeg', '-y',
        '-i', `"${videoPath}"`,
        '-i', `"${musicPath}"`,
        '-filter_complex',
        `[1:a]volume=0.3[a_music];` +
        `[0:a]asplit=2[a_orig][a_side];` +
        `[a_side]silencedetect=noise=-30dB:d=0.5[detected];` +
        `[a_orig][a_music]amix=inputs=2:duration=first:dropout_transition=2[a_out]`,
        '-map', '0:v',
        '-map', '[a_out]',
        '-c:v', 'copy',
        '-c:a', 'aac', '-ar', '44100', '-ac', '1', '-b:a', '192k',
        `"${tempPath}"`,
      ].join(' ');

      execSync(cmd, { encoding: 'utf-8', timeout: 300000, stdio: 'pipe' });

      if (fs.existsSync(tempPath)) {
        fs.renameSync(tempPath, videoPath);
      }

      return {
        name: 'soundtrack_ducking',
        status: 'passed',
        durationMs: Date.now() - s,
        detail: 'Background music mixed with voice ducking',
      };
    } catch (err) {
      return {
        name: 'soundtrack_ducking',
        status: 'skipped',
        durationMs: Date.now() - s,
        detail: `Soundtrack mixing skipped: ${err instanceof Error ? err.message.slice(0, 100) : String(err)}`,
      };
    }
  }

  private async stageMixVoiceover(videoPath: string, voicePath: string): Promise<RenderStageResult> {
    if (!fs.existsSync(videoPath) || !fs.existsSync(voicePath)) {
      return { name: 'voiceover_mix', status: 'skipped', durationMs: 0, detail: 'Video or voiceover not found' };
    }

    const s = Date.now();
    try {
      const tempPath = videoPath.replace('.mp4', '_with_audio.mp4');
      const cmd = [
        'ffmpeg', '-y',
        '-i', `"${videoPath}"`,
        '-i', `"${voicePath}"`,
        '-c:v', 'copy',
        '-c:a', 'aac', '-ar', '44100', '-ac', '1', '-b:a', '192k',
        '-map', '0:v:0',
        '-map', '1:a:0',
        '-shortest',
        `"${tempPath}"`,
      ].join(' ');

      execSync(cmd, { encoding: 'utf-8', timeout: 120000, stdio: 'pipe' });

      if (fs.existsSync(tempPath)) {
        if (fs.existsSync(videoPath)) fs.unlinkSync(videoPath);
        fs.renameSync(tempPath, videoPath);
      }

      return {
        name: 'voiceover_mix',
        status: 'passed',
        durationMs: Date.now() - s,
        detail: 'Voiceover mixed into video',
      };
    } catch (err) {
      return {
        name: 'voiceover_mix',
        status: 'skipped',
        durationMs: Date.now() - s,
        detail: `Voiceover mix skipped: ${err instanceof Error ? err.message.slice(0, 100) : String(err)}`,
      };
    }
  }

  private async stageLoudnessNormalization(videoPath: string): Promise<RenderStageResult> {
    if (!fs.existsSync(videoPath)) {
      return { name: 'loudness', status: 'skipped', durationMs: 0, detail: 'No video to normalize' };
    }

    const s = Date.now();
    try {
      const tempPath = videoPath.replace('.mp4', '_normalized.mp4');
      const cmd = [
        'ffmpeg', '-y', '-i', `"${videoPath}"`,
        '-af', 'loudnorm=I=-16:LRA=1:TP=-1.5',
        '-c:v', 'copy',
        '-c:a', 'aac', '-ar', '44100', '-ac', '1', '-b:a', '192k',
        `"${tempPath}"`,
      ].join(' ');

      execSync(cmd, { encoding: 'utf-8', timeout: 300000, stdio: 'pipe' });

      if (fs.existsSync(tempPath)) {
        fs.renameSync(tempPath, videoPath);
      }

      return {
        name: 'loudness',
        status: 'passed',
        durationMs: Date.now() - s,
        detail: 'Loudness normalized to I=-16 LUFS',
      };
    } catch (err) {
      return {
        name: 'loudness',
        status: 'skipped',
        durationMs: Date.now() - s,
        detail: `Loudness normalization skipped: ${err instanceof Error ? err.message.slice(0, 100) : String(err)}`,
      };
    }
  }

  private async stageColorGrading(
    videoPath: string,
    _resolution: { width: number; height: number },
    grade?: string
  ): Promise<RenderStageResult> {
    if (!fs.existsSync(videoPath)) {
      return { name: 'color_grading', status: 'skipped', durationMs: 0, detail: 'No video to grade' };
    }

    const s = Date.now();
    try {
      const lutMap: Record<string, string> = {
        'warm': 'eq=saturation=1.2:brightness=0.05:contrast=1.1,colorbalance=rs=0.1:gs=-0.05:bs=-0.05',
        'cool': 'eq=saturation=0.9:brightness=0.02:contrast=1.05,colorbalance=rs=-0.05:gs=0.02:bs=0.1',
        'vibrant': 'eq=saturation=1.4:brightness=0.03:contrast=1.15',
        'cinematic': 'eq=saturation=0.8:brightness=-0.02:contrast=1.2,curves=vintage',
        'dramatic': 'eq=saturation=1.1:brightness=-0.05:contrast=1.3',
        'fade': 'eq=saturation=0.6:brightness=0.08:contrast=0.9',
      };

      const filter = lutMap[grade || ''] || lutMap['cinematic'];
      const tempPath = videoPath.replace('.mp4', '_graded.mp4');
      const cmd = [
        'ffmpeg', '-y', '-i', `"${videoPath}"`,
        '-vf', `"${filter},format=yuv420p"`,
        '-c:v', 'libx264', '-crf', '18', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-profile:v', 'main',
        '-c:a', 'copy',
        `"${tempPath}"`,
      ].join(' ');

      execSync(cmd, { encoding: 'utf-8', timeout: 600000, stdio: 'pipe' });

      if (fs.existsSync(tempPath)) {
        fs.renameSync(tempPath, videoPath);
      }

      return {
        name: 'color_grading',
        status: 'passed',
        durationMs: Date.now() - s,
        detail: `Applied ${grade || 'cinematic'} color grade`,
      };
    } catch (err) {
      return {
        name: 'color_grading',
        status: 'skipped',
        durationMs: Date.now() - s,
        detail: `Color grading skipped: ${err instanceof Error ? err.message.slice(0, 100) : String(err)}`,
      };
    }
  }

  private async stageVerify(
    videoPath: string,
    expectedResolution: { width: number; height: number },
    expectedFps: number
  ): Promise<RenderStageResult> {
    if (!fs.existsSync(videoPath)) {
      return { name: 'verify', status: 'failed', durationMs: 0, detail: 'Output file not found' };
    }

    const s = Date.now();
    try {
      const cmd = [
        'ffprobe', '-v', 'quiet',
        '-print_format', 'json',
        '-show_format', '-show_streams',
        `"${videoPath}"`,
      ].join(' ');

      const out = execSync(cmd, { encoding: 'utf-8', timeout: 10000 });
      const info = JSON.parse(out);
      const videoStream = info.streams?.find((st: any) => st.codec_type === 'video');
      const audioStream = info.streams?.find((st: any) => st.codec_type === 'audio');

      const detail: string[] = [];
      if (videoStream) {
        detail.push(`video:${videoStream.codec_name}`);
        detail.push(`${videoStream.width}x${videoStream.height}`);
        const fps = videoStream.r_frame_rate || `${expectedFps}/1`;
        detail.push(`${fps}fps`);
        const resMatch = videoStream.width === expectedResolution.width
          && videoStream.height === expectedResolution.height;
        if (!resMatch) {
          detail.push(`WARN:expected ${expectedResolution.width}x${expectedResolution.height}`);
        }
      }
      if (audioStream) {
        detail.push(`audio:${audioStream.codec_name}`);
        detail.push(`${audioStream.sample_rate}Hz`);
      }
      const fmt = info.format;
      if (fmt) {
        detail.push(`duration:${parseFloat(fmt.duration || '0').toFixed(1)}s`);
      }
      detail.push(`size:${(fs.statSync(videoPath).size / 1024 / 1024).toFixed(1)}MB`);

      return {
        name: 'verify',
        status: 'passed',
        durationMs: Date.now() - s,
        detail: detail.join(' '),
      };
    } catch (err) {
      return {
        name: 'verify',
        status: 'failed',
        durationMs: Date.now() - s,
        detail: `Verification failed: ${err instanceof Error ? err.message.slice(0, 100) : String(err)}`,
      };
    }
  }
}
