import { ILLMClient } from './ILLMClient';
import { OllamaClient } from './OllamaClient';
import { GroqClient } from './GroqClient';
import { GeminiClient } from './GeminiClient';
import { OpenRouterClient } from './OpenRouterClient';

export interface LLMChainOptions {
  geminiApiKey?: string;
  openrouterApiKey?: string;
  /** Model free OpenRouter yang diutamakan (default: llama-3.3-70b-instruct:free). */
  openrouterFreeModel?: string;
  /** Model berbayar OpenRouter sebagai fallback (default: google/gemini-2.5-flash). */
  openrouterModel?: string;
  groqApiKey?: string;
  ollamaBaseUrl?: string;
  ollamaModel?: string;
  /** Set false bila ingin mengecualikan Ollama dari chain (mis. di CI). */
  includeOllama?: boolean;
}

/**
 * Menyusun daftar LLM client ber-backup, diurutkan dari yang paling
 * disukai ke paling fallback. Strategi: GRATIS dulu, baru berbayar.
 *
 *   1. OpenRouter FREE  (jika OPENROUTER_API_KEY ada) — gratis & cukup bagus
 *   2. Gemini           (jika GEMINI_API_KEY ada)
 *   3. Groq             (jika GROQ_API_KEY ada)
 *   4. Ollama           (lokal, free — selalu dicoba sebelum berbayar)
 *   5. OpenRouter PAID  (jika OPENROUTER_API_KEY ada) — BARU pakai saldo
 *      bila SEMUA LLM free (OR free, Gemini, Groq, Ollama) gagal/limit.
 *
 * Provider yang tidak punya kunci tidak dimasukkan, sehingga chain
 * otomatis menyesuaikan dengan env yang tersedia. Berbayar selalu di
 * ujung agar kredit tidak terpakai selama masih ada opsi free yang bisa.
 * Bila model free == model paid, entri paid dilewati (hindari duplikat).
 */
export function buildLLMChain(opts: LLMChainOptions = {}): ILLMClient[] {
  const chain: ILLMClient[] = [];

  const openrouterKey = opts.openrouterApiKey;
  const openrouterFreeModel =
    opts.openrouterFreeModel || process.env.OPENROUTER_FREE_MODEL || 'meta-llama/llama-3.3-70b-instruct:free';
  const openrouterPaidModel =
    opts.openrouterModel || process.env.OPENROUTER_MODEL || 'google/gemini-2.5-flash';

  // 1) OpenRouter FREE — diutamakan (gratis & cukup bagus)
  if (openrouterKey) {
    const freeClient = new OpenRouterClient(openrouterKey, openrouterFreeModel);
    if (freeClient.isAvailable) chain.push(freeClient);
  }

  // 2) Gemini
  const gemini = new GeminiClient(opts.geminiApiKey);
  if (gemini.isAvailable) chain.push(gemini);

  // 3) Groq
  const groq = new GroqClient(opts.groqApiKey);
  if (groq.isAvailable) chain.push(groq);

  // 4) Ollama (lokal, free) — dicoba sebelum berbayar
  if (opts.includeOllama !== false) {
    try {
      chain.push(
        new OllamaClient(
          opts.ollamaBaseUrl || process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434',
          opts.ollamaModel || process.env.OLLAMA_MODEL || 'qwen3:14b',
        ),
      );
    } catch {
      // abaikan jika gagal membuat instance
    }
  }

  // 5) OpenRouter PAID — fallback BERBAYAR, hanya bila semua LLM free gagal
  if (openrouterKey && openrouterPaidModel !== openrouterFreeModel) {
    const paidClient = new OpenRouterClient(openrouterKey, openrouterPaidModel);
    if (paidClient.isAvailable) chain.push(paidClient);
  }

  return chain;
}

export type LLMProviderName = 'gemini' | 'openrouter' | 'groq' | 'ollama';

/** Mengidentifikasi nama provider dari instance client (untuk field `source`). */
export function providerName(client: ILLMClient): LLMProviderName | 'unknown' {
  if (client instanceof GeminiClient) return 'gemini';
  if (client instanceof OpenRouterClient) return 'openrouter';
  if (client instanceof GroqClient) return 'groq';
  if (client instanceof OllamaClient) return 'ollama';
  return 'unknown';
}
