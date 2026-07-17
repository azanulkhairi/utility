import { ILLMClient, LLMRequest, LLMResponse } from './ILLMClient';
import * as https from 'https';

/**
 * Client untuk OpenRouter (openrouter.ai) — OpenAI-compatible
 * (`https://openrouter.ai/api/v1/chat/completions`).
 * Membaca OPENROUTER_API_KEY dari env (atau constructor arg).
 * Satu key akses banyak model (GPT, Gemini, Claude, DeepSeek, dll).
 * Format request sama dengan OpenAI/Groq, sehingga mudah menjadi
 * bagian dari chain LLM ber-backup.
 */
export class OpenRouterClient implements ILLMClient {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly defaultModel: string;

  constructor(apiKey?: string, defaultModel = 'google/gemini-2.5-flash') {
    this.apiKey = apiKey || process.env.OPENROUTER_API_KEY || '';
    this.baseUrl = 'https://openrouter.ai/api/v1';
    this.defaultModel = defaultModel || process.env.OPENROUTER_MODEL || 'google/gemini-flash-1.5';
  }

  get isAvailable(): boolean {
    return !!this.apiKey;
  }

  async complete(req: LLMRequest): Promise<LLMResponse> {
    if (!this.apiKey) {
      throw new Error('OPENROUTER_API_KEY tidak tersedia');
    }

    const model = req.model || this.defaultModel;
    const startTime = Date.now();

    const body = JSON.stringify({
      model,
      messages: req.messages,
      temperature: req.temperature ?? 0.7,
      max_tokens: req.maxTokens ?? 8192,
      stream: false,
    });

    return new Promise((resolve, reject) => {
      const url = new URL(`${this.baseUrl}/chat/completions`);
      const options: https.RequestOptions = {
        hostname: url.hostname,
        port: url.port || 443,
        path: url.pathname,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
          // Header opsional yang disarankan OpenRouter untuk analytics.
          'HTTP-Referer': 'https://reels-studio-ai.local',
          'X-Title': 'Reels Studio AI',
        },
        timeout: 120000,
      };

      const reqHttps = https.request(options, (res) => {
        let data = '';
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => {
          try {
            const parsed = JSON.parse(data);
            if (parsed.error) {
              reject(new Error(`OpenRouter error: ${parsed.error.message || JSON.stringify(parsed.error)}`));
              return;
            }
            const content = parsed.choices?.[0]?.message?.content || '';
            resolve({
              content,
              model,
              totalDuration: Date.now() - startTime,
            });
          } catch (e) {
            reject(new Error(`Gagal parse respon OpenRouter: ${e}`));
          }
        });
      });

      reqHttps.on('error', (e) => {
        reject(new Error(`OpenRouter request gagal: ${e.message}`));
      });

      reqHttps.on('timeout', () => {
        reqHttps.destroy();
        reject(new Error('OpenRouter request timeout setelah 120s'));
      });

      reqHttps.write(body);
      reqHttps.end();
    });
  }
}
