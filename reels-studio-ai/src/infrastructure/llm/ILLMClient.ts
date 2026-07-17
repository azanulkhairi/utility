export interface LLMMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface LLMRequest {
  model?: string;
  messages: LLMMessage[];
  temperature?: number;
  maxTokens?: number;
  format?: 'json';
}

export interface LLMResponse {
  content: string;
  model: string;
  totalDuration: number;
}

export interface ILLMClient {
  complete(req: LLMRequest): Promise<LLMResponse>;
}
