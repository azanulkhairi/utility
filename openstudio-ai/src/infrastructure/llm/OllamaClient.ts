import { ILLMClient, LLMRequest, LLMResponse } from './ILLMClient';
import * as http from 'http';

export class OllamaClient implements ILLMClient {
  private readonly baseUrl: string;
  private readonly defaultModel: string;
  private readonly agent: http.Agent;

  constructor(baseUrl?: string, defaultModel?: string) {
    this.baseUrl = baseUrl || process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434';
    this.defaultModel = defaultModel || process.env.OLLAMA_MODEL || 'gemma3:12b';
    this.agent = new http.Agent({ keepAlive: true, family: 4 });
  }

  async complete(req: LLMRequest): Promise<LLMResponse> {
    const model = req.model || this.defaultModel;
    const startTime = Date.now();

    const body = JSON.stringify({
      model,
      messages: req.messages,
      stream: false,
      format: req.format,
      think: false,
      options: {
        temperature: req.temperature ?? 0.7,
        num_predict: req.maxTokens ?? 4096,
      },
    });

    return new Promise((resolve, reject) => {
      const url = new URL(`${this.baseUrl}/api/chat`);
      const options: http.RequestOptions = {
        hostname: url.hostname,
        port: url.port,
        path: url.pathname,
        method: 'POST',
        agent: this.agent,
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body),
        },
        timeout: 600000,
      };

      const reqHttp = http.request(options, (res) => {
        let data = '';
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => {
          try {
            const parsed = JSON.parse(data);
            const content = parsed.message?.content || '';
            resolve({
              content,
              model,
              totalDuration: Date.now() - startTime,
            });
          } catch (e) {
            reject(new Error(`Failed to parse Ollama response: ${e}`));
          }
        });
      });

      reqHttp.on('error', (e) => {
        reject(new Error(`Ollama request failed: ${e.message}`));
      });

      reqHttp.on('timeout', () => {
        reqHttp.destroy();
        reject(new Error('Ollama request timed out after 600s'));
      });

      reqHttp.write(body);
      reqHttp.end();
    });
  }
}
