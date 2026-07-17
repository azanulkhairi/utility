import { ILLMClient, LLMRequest, LLMResponse } from './ILLMClient';
import * as https from 'https';

/**
 * Client untuk Google Gemini (Generative Language API).
 * Membaca GEMINI_API_KEY dari env (atau constructor arg).
 * Dipakai sebagai salah satu provider dalam chain LLM ber-backup,
 * BUKAN menggantikan Ollama/Groq.
 */
export class GeminiClient implements ILLMClient {
  private readonly apiKey: string;
  private readonly defaultModel: string;
  private readonly hostname = 'generativelanguage.googleapis.com';

  constructor(apiKey?: string, defaultModel?: string) {
    this.apiKey = apiKey || process.env.GEMINI_API_KEY || '';
    this.defaultModel = defaultModel || process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  }

  get isAvailable(): boolean {
    return !!this.apiKey;
  }

  async complete(req: LLMRequest): Promise<LLMResponse> {
    if (!this.apiKey) {
      throw new Error('GEMINI_API_KEY tidak tersedia');
    }

    const model = req.model || this.defaultModel;
    const startTime = Date.now();

    // Gemini tidak menerima role "system" di dalam `contents`.
    // System message dipisah ke `systemInstruction`.
    let systemText = '';
    const contents: { role: 'user' | 'model'; parts: { text: string }[] }[] = [];
    for (const m of req.messages) {
      if (m.role === 'system') {
        systemText = m.content;
      } else {
        contents.push({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content }],
        });
      }
    }

    const generationConfig: Record<string, unknown> = {
      temperature: req.temperature ?? 0.7,
      maxOutputTokens: req.maxTokens ?? 8192,
    };
    if (req.format === 'json') {
      generationConfig.responseMimeType = 'application/json';
    }

    const payload: Record<string, unknown> = { contents, generationConfig };
    if (systemText) {
      payload.systemInstruction = { parts: [{ text: systemText }] };
    }

    const body = JSON.stringify(payload);
    const path = `/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(this.apiKey)}`;

    return new Promise((resolve, reject) => {
      const options: https.RequestOptions = {
        hostname: this.hostname,
        port: 443,
        path,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        timeout: 120000,
      };

      const reqHttps = https.request(options, (res) => {
        let data = '';
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => {
          try {
            const parsed = JSON.parse(data);
            if (parsed.error) {
              reject(new Error(`Gemini error: ${parsed.error.message || JSON.stringify(parsed.error)}`));
              return;
            }
            const text =
              parsed.candidates?.[0]?.content?.parts
                ?.map((p: { text?: string }) => p.text || '')
                .join('') || '';
            resolve({ content: text, model, totalDuration: Date.now() - startTime });
          } catch (e) {
            reject(new Error(`Gagal parse respon Gemini: ${e}`));
          }
        });
      });

      reqHttps.on('error', (e) => reject(new Error(`Gemini request gagal: ${e.message}`)));
      reqHttps.on('timeout', () => {
        reqHttps.destroy();
        reject(new Error('Gemini request timeout setelah 120s'));
      });

      reqHttps.write(body);
      reqHttps.end();
    });
  }
}
