import { BaseAgent } from '../base/BaseAgent';
import { IAgentContext } from '../contracts/IAgentContext';
import { IAgentMessage } from '../contracts/IAgentMessage';
import { Result, JSON } from '../../core/types';
import { execSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

export interface TTSGeneratorInput {
  text: string;
  voice?: string;
  rate?: string;
  language?: string;
  platform?: string;
}

export interface TTSGeneratorOutput {
  voicePath: string;
  subtitlePath: string;
  duration: number;
  processingTimeMs: number;
}

export class TTSGenerator extends BaseAgent {
  readonly id = 'tts-generator';
  readonly name = 'TTS Generator';
  readonly version = '1.0.0';
  readonly description = 'Generates voiceover WAV and subtitle SRT using edge-tts';
  readonly capabilities = ['text_to_speech', 'subtitle_generation', 'edge_tts'];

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
      const ttsInput = input as unknown as TTSGeneratorInput;
      if (!ttsInput.text || ttsInput.text.trim().length === 0) {
        return Result.fail(new Error('TTSGenerator: no text provided'));
      }

      const isFacebook = ttsInput.platform === 'facebook' || ttsInput.platform === 'reels';
      const voiceMap: Record<string, string> = {
        id: 'id-ID-ArdiNeural',
        ms: 'ms-MY-OsmanNeural',
        en: 'en-US-AndrewMultilingualNeural',
      };
      const fbVoiceMap: Record<string, string> = {
        id: 'id-ID-ArdiNeural',
        ms: 'ms-MY-OsmanNeural',
        en: 'en-US-AndrewMultilingualNeural',
      };
      const lang = ttsInput.language || 'id';
      const voice = ttsInput.voice || (isFacebook ? fbVoiceMap[lang] : voiceMap[lang]) || 'id-ID-ArdiNeural';
      // Facebook Reels: natural speech rate for Indonesian — jangan tergesa-gesa
      const rate = ttsInput.rate || (isFacebook ? '+0%' : '+0%');

      const outDir = path.join(this.outputDir, correlationId);
      fs.mkdirSync(outDir, { recursive: true });

      const voicePath = path.join(outDir, 'voiceover.wav');
      const subtitlePath = path.join(outDir, 'voiceover.srt');

      const textFile = path.join(outDir, '_tts_input.txt');
      fs.writeFileSync(textFile, ttsInput.text, 'utf-8');

      const rawPath = path.join(outDir, '_voiceover_raw.mp3');
      const cmd = `edge-tts --file "${textFile}" --voice "${voice}" --rate "${rate}" --write-media "${rawPath}" --write-subtitles "${subtitlePath}" 2>&1`;
      execSync(cmd, { encoding: 'utf-8', timeout: 600000, stdio: 'pipe' });

      if (!fs.existsSync(rawPath)) {
        return Result.fail(new Error('TTSGenerator: voice file was not generated'));
      }
      if (!fs.existsSync(subtitlePath)) {
        return Result.fail(new Error('TTSGenerator: subtitle file was not generated'));
      }

      const convCmd = `ffmpeg -y -i "${rawPath}" -acodec pcm_s16le -ar 44100 -ac 1 "${voicePath}" 2>&1`;
      execSync(convCmd, { encoding: 'utf-8', timeout: 120000, stdio: 'pipe' });
      if (fs.existsSync(rawPath)) {
        fs.unlinkSync(rawPath);
      }
      if (!fs.existsSync(voicePath)) {
        return Result.fail(new Error('TTSGenerator: WAV conversion failed'));
      }

      const duration = this.parseSrtDuration(subtitlePath);

      const output: TTSGeneratorOutput = {
        voicePath,
        subtitlePath,
        duration,
        processingTimeMs: Date.now() - startTime,
      };

      if (fs.existsSync(textFile)) {
        fs.unlinkSync(textFile);
      }

      this.setStatus('ready');
      return Result.ok(output as unknown as JSON);
    } catch (error) {
      this.setStatus('error');
      return Result.fail(error instanceof Error ? error : new Error(String(error)));
    }
  }

  private parseSrtDuration(srtPath: string): number {
    try {
      const content = fs.readFileSync(srtPath, 'utf-8');
      const lastTimeMatch = content.match(/(\d{2}):(\d{2}):(\d{2})[,.](\d{3})\s*-->/g);
      if (!lastTimeMatch) return 0;
      const lastMatch = lastTimeMatch[lastTimeMatch.length - 1];
      const endMatch = lastMatch.match(/(\d{2}):(\d{2}):(\d{2})[,.](\d{3})/);
      if (!endMatch) return 0;
      const h = parseInt(endMatch[1], 10);
      const m = parseInt(endMatch[2], 10);
      const s = parseInt(endMatch[3], 10);
      const ms = parseInt(endMatch[4], 10);
      return h * 3600 + m * 60 + s + ms / 1000;
    } catch {
      return 0;
    }
  }

  protected async onMessage(message: IAgentMessage): Promise<Result<JSON>> {
    return Result.ok({ received: true, type: message.type });
  }
}
