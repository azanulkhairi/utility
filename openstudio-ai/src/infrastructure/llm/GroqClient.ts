import { ILLMClient, LLMRequest, LLMResponse } from './ILLMClient';
import * as https from 'https';

export class GroqClient implements ILLMClient {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly defaultModel: string;

  constructor(apiKey?: string, defaultModel = 'llama-3.3-70b-versatile') {
    this.apiKey = apiKey || process.env.GROQ_API_KEY || '';
    this.baseUrl = 'https://api.groq.com/openai/v1';
    this.defaultModel = defaultModel;
  }

  get isAvailable(): boolean {
    return !!this.apiKey;
  }

  async complete(req: LLMRequest): Promise<LLMResponse> {
    if (!this.apiKey) {
      throw new Error('GROQ_API_KEY tidak tersedia');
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
        },
        timeout: 300000,
      };

      const reqHttps = https.request(options, (res) => {
        let data = '';
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => {
          if (res.statusCode && res.statusCode >= 400) {
            reject(new Error(`Groq HTTP ${res.statusCode}: ${data.slice(0, 200)}`));
            return;
          }
          try {
            const parsed = JSON.parse(data);
            const content = parsed.choices?.[0]?.message?.content || '';
            if (!content) {
              reject(new Error(`Groq respon kosong (status ${res.statusCode})`));
              return;
            }
            resolve({
              content,
              model,
              totalDuration: Date.now() - startTime,
            });
          } catch (e) {
            reject(new Error(`Gagal parse respon Groq: ${e}`));
          }
        });
      });

      reqHttps.on('error', (e) => {
        reject(new Error(`Groq request gagal: ${e.message}`));
      });

      reqHttps.on('timeout', () => {
        reqHttps.destroy();
        reject(new Error('Groq request timeout setelah 120s'));
      });

      reqHttps.write(body);
      reqHttps.end();
    });
  }
}
