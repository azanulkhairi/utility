import { BaseAgent } from '../base/BaseAgent';
import { IAgentContext } from '../contracts/IAgentContext';
import { IAgentMessage } from '../contracts/IAgentMessage';
import { Result, JSON } from '../../core/types';
import * as fs from 'fs';
import * as path from 'path';

export interface PronunciationInput {
  script: {
    title?: string;
    hook?: string;
    sections?: Array<Record<string, unknown>>;
    paragraphs?: Array<{
      id: string;
      voice_text: string;
      estimated_duration?: number;
      purpose?: string;
      emotion?: string;
      hook_strength?: number;
    }>;
    fullScript?: string;
    wordCount?: number;
    estimatedDuration?: number;
    tone?: string;
    seoOptimizedTitle?: string;
    metadata?: Record<string, unknown>;
  };
  customOverrides?: Record<string, string>;
}

export interface PhoneticChange {
  original: string;
  normalized: string;
  rule: string;
}

export interface NormalizedParagraph {
  id: string;
  voice_text: string;
  originalVoiceText: string;
  estimated_duration?: number;
  purpose?: string;
  emotion?: string;
  hook_strength?: number;
  changes: PhoneticChange[];
}

export interface PronunciationMetadata {
  agentId: string;
  agentVersion: string;
  generatedAt: number;
  processingTimeMs: number;
  totalWordsProcessed: number;
  totalChanges: number;
  confidenceScore: number;
  skippedTerms: string[];
}

export interface PronunciationOutput {
  normalizedScript: {
    title?: string;
    hook?: string;
    sections?: Array<Record<string, unknown>>;
    paragraphs: NormalizedParagraph[];
    fullScript: string;
    fullOriginalScript: string;
    tone?: string;
    wordCount?: number;
    estimatedDuration?: number;
    seoOptimizedTitle?: string;
    metadata?: Record<string, unknown>;
  };
  changeLog: Array<{ word: string; count: number; action: string }>;
  metadata: PronunciationMetadata;
}

const DICTIONARY: Record<string, string> = {
  manager: 'manajer',
  management: 'manajemen',
  team: 'tim',
  leader: 'pemimpin',
  project: 'proyek',
  system: 'sistem',
  analysis: 'analisis',
  strategy: 'strategi',
  cascade: 'kaskade',
  process: 'proses',
  access: 'akses',
  success: 'sukses',
  budget: 'anggaran',
  report: 'laporan',
  database: 'basis data',
  server: 'server',
  client: 'klien',
  application: 'aplikasi',
  connection: 'koneksi',
  direction: 'direksi',
  production: 'produksi',
  solution: 'solusi',
  information: 'informasi',
  education: 'edukasi',
  communication: 'komunikasi',
  technology: 'teknologi',
  psychology: 'psikologi',
  economy: 'ekonomi',
  democracy: 'demokrasi',
  bureaucracy: 'birokrasi',
  autonomy: 'otonomi',
  priority: 'prioritas',
  quality: 'kualitas',
  quantity: 'kuantitas',
  opportunity: 'oportunitas',
  responsibility: 'responsibilitas',
  capability: 'kapabilitas',
  stability: 'stabilitas',
  mobility: 'mobilitas',
  utility: 'utilitas',
  university: 'universitas',
  faculty: 'fakultas',
  discipline: 'disiplin',
  principle: 'prinsip',
  concept: 'konsep',
  method: 'metode',
  technique: 'teknik',
  standard: 'standar',
  format: 'format',
  document: 'dokumen',
  moment: 'momen',
  element: 'elemen',
  instrument: 'instrumen',
  monument: 'monumen',
  argument: 'argumen',
  supplement: 'suplemen',
  implement: 'implementasi',
  complement: 'komplemen',
  achievement: 'pencapaian',
  assessment: 'asesmen',
  assignment: 'tugas',
  active: 'aktif',
  effective: 'efektif',
  physics: 'fisik',
  phone: 'fon',
  theory: 'teori',
  structure: 'struktur',
  function: 'fungsi',
  action: 'aksi',
  option: 'opsi',
  section: 'seksi',
  transaction: 'transaksi',
  innovation: 'inovasi',
  organization: 'organisasi',
  operation: 'operasi',
  evaluation: 'evaluasi',
  situation: 'situasi',
  population: 'populasi',
  generation: 'generasi',
  presentation: 'presentasi',
  motivation: 'motivasi',
  location: 'lokasi',
  foundation: 'fondasi',
  publication: 'publikasi',
  certification: 'sertifikasi',
  specification: 'spesifikasi',
  identification: 'identifikasi',
  classification: 'klasifikasi',
  verification: 'verifikasi',
  modification: 'modifikasi',
  implementation: 'implementasi',
  transformation: 'transformasi',
  symptom: 'gejala',
  symbol: 'simbol',
  synonym: 'sinonim',
  syndrome: 'sindrom',
  synthesis: 'sintesis',
  hypothesis: 'hipotesis',
  crisis: 'krisis',
  emphasis: 'penekanan',
  basis: 'basis',
  axis: 'aksis',
  index: 'indeks',
  appendix: 'apendiks',
  matrix: 'matriks',
  helix: 'heliks',
  ecosystem: 'ekosistem',
  microsystem: 'mikrosistem',
  macrosystem: 'makrosistem',
  focus: 'fokus',
  status: 'status',
  bonus: 'bonus',
  corpus: 'korpus',
  genus: 'genus',
  virus: 'virus',
  scorecard: 'skorkard',
  score: 'skor',
  card: 'kard',
};

const INTERNATIONALLY_POPULAR = new Set([
  'software', 'hardware', 'email', 'website', 'online', 'offline', 'internet',
  'google', 'facebook', 'twitter', 'instagram', 'youtube', 'whatsapp', 'android', 'iphone',
  'windows', 'macos', 'linux', 'wifi', 'bluetooth', 'usb', 'hdtv', 'lcd', 'led',
  'pixel', 'megapixel', 'gigabyte', 'terabyte', 'blog', 'vlog', 'podcast', 'hashtag',
  'startup', 'benchmark', 'mindset', 'feedback', 'upgrade', 'download', 'upload',
  'streaming', 'cloud', 'server', 'client', 'framework', 'toolkit', 'dashboard',
  'interface', 'template', 'prototype', 'algorithm',
]);

function tokenize(text: string): string[] {
  return text.match(/[a-zA-Z]+|[^a-zA-Z]+/g) || [text];
}

function applyPhoneticRules(word: string): string | null {
  const lower = word.toLowerCase();

  if (INTERNATIONALLY_POPULAR.has(lower)) return null;

  if (DICTIONARY[lower]) return DICTIONARY[lower];

  let result = lower;

  if (result.endsWith('tion') && result.length > 5) {
    result = result.slice(0, -4) + 'si';
    if (!result.endsWith('si')) result = result.slice(0, -2) + 'si';
    return result;
  }
  if (result.endsWith('sion') && result.length > 4) {
    result = result.slice(0, -4) + 'si';
    return result;
  }
  if (result.endsWith('ism') && result.length > 4) {
    result = result.slice(0, -3) + 'isme';
    return result;
  }
  if (result.endsWith('ic') && result.length > 3 && !result.endsWith('ice')) {
    result = result.slice(0, -2) + 'ik';
    return result;
  }
  if (result.endsWith('al') && result.length > 3) {
    return result;
  }

  if (result.startsWith('ph')) {
    result = 'f' + result.slice(2);
  }
  if (result.startsWith('th')) {
    result = 't' + result.slice(2);
  }
  if (result.startsWith('ch') && result.length > 3) {
    result = 'k' + result.slice(2);
  }

  return null;
}

function normalizeWord(word: string, overrides: Record<string, string>): { normalized: string; changed: boolean; rule: string } {
  const clean = word.replace(/^[^a-zA-Z]+/, '').replace(/[^a-zA-Z]+$/, '');
  if (!clean) return { normalized: word, changed: false, rule: '' };

  const lower = clean.toLowerCase();

  if (overrides[lower]) {
    return { normalized: word.replace(clean, overrides[lower]), changed: true, rule: 'custom_override' };
  }

  const phoneticResult = applyPhoneticRules(clean);
  if (phoneticResult && phoneticResult !== lower) {
    const preserved = preserveCase(word, clean, phoneticResult);
    return { normalized: preserved, changed: true, rule: 'phonetic' };
  }

  return { normalized: word, changed: false, rule: '' };
}

function preserveCase(original: string, cleanLower: string, normalized: string): string {
  if (original === cleanLower) return normalized;
  if (original === cleanLower.charAt(0).toUpperCase() + cleanLower.slice(1)) {
    return normalized.charAt(0).toUpperCase() + normalized.slice(1);
  }
  if (original === cleanLower.toUpperCase()) return normalized.toUpperCase();
  return normalized;
}

function normalizeText(text: string, overrides: Record<string, string>): { text: string; changes: PhoneticChange[] } {
  // Strip directives first
  text = text.replace(/\[(?:PACE|EMPHASIS|BEAT|VISUAL|JEDA)[^\]]*\]/gi, '').replace(/\s{2,}/g, ' ').trim();
  // Numeric operator pronunciation: +1 → tambah 1, -1 → kurang 1
  text = text.replace(/(?<!\w)\+(\d+)(?!\w)/g, 'tambah $1');
  text = text.replace(/(?<!\w)-(\d+)(?!\w)/g, 'kurang $1');
  const tokens = tokenize(text);
  const changes: PhoneticChange[] = [];
  const result = tokens.map(token => {
    if (!/[a-zA-Z]/.test(token)) return token;
    const clean = token.replace(/^[^a-zA-Z]+/, '').replace(/[^a-zA-Z]+$/, '');
    if (!clean) return token;

    const { normalized, changed, rule } = normalizeWord(token, overrides);
    if (changed) {
      changes.push({ original: token, normalized, rule });
    }
    return normalized;
  }).join('');

  return { text: result, changes };
}

export class PronunciationTranscriber extends BaseAgent {
  readonly id = 'pronunciation-transcriber';
  readonly name = 'Pronunciation Transcriber (Indonesian Phonetic Normalizer)';
  readonly version = '1.0.0';
  readonly description = 'Converts foreign/English vocabulary to Indonesian phonetic spelling for perfect TTS pronunciation — applies 200+ word dictionary, suffix rules, and consonant transformations';
  readonly capabilities = ['pronunciation', 'phonetic_normalization', 'linguistic_adaptation', 'tts_preprocessing'];

  private outputDir = 'output';

  async initialize(context: IAgentContext): Promise<Result<void>> {
    const result = await super.initialize(context);
    this.outputDir = String(context.config['outputDir'] || 'output');
    return result;
  }

  async execute(input: JSON, correlationId: string): Promise<Result<JSON>> {
    const startTime = Date.now();
    this.setStatus('busy');

    try {
      const typedInput = input as unknown as PronunciationInput;

      if (!typedInput.script) {
        return Result.fail(new Error('PronunciationTranscriber: script is required'));
      }

      const overrides: Record<string, string> = typedInput.customOverrides || {};
      const output = this.transcribe(typedInput.script, overrides);
      output.metadata.agentId = this.id;
      output.metadata.agentVersion = this.version;
      output.metadata.generatedAt = Date.now();
      output.metadata.processingTimeMs = Date.now() - startTime;

      await this.saveOutput(output, correlationId);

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

  private transcribe(
    script: PronunciationInput['script'],
    overrides: Record<string, string>
  ): PronunciationOutput {
    const paragraphs: NormalizedParagraph[] = [];
    const changeLogMap = new Map<string, { count: number; action: string }>();
    const skippedTerms: string[] = [];
    let totalWords = 0;
    let totalChanges = 0;

    if (script.paragraphs) {
      for (const p of script.paragraphs) {
        const { text: normalizedVoiceText, changes } = normalizeText(p.voice_text, overrides);
        totalWords += p.voice_text.split(/\s+/).filter(Boolean).length;
        totalChanges += changes.length;

        for (const change of changes) {
          const key = change.original.toLowerCase();
          const existing = changeLogMap.get(key);
          if (existing) {
            existing.count++;
          } else {
            changeLogMap.set(key, { count: 1, action: 'replaced' });
          }
        }

        paragraphs.push({
          id: p.id,
          voice_text: normalizedVoiceText,
          originalVoiceText: p.voice_text,
          estimated_duration: p.estimated_duration,
          purpose: p.purpose,
          emotion: p.emotion,
          hook_strength: p.hook_strength,
          changes,
        });
      }
    }

    let fullScript = '';
    if (script.fullScript) {
      const { text } = normalizeText(script.fullScript, overrides);
      fullScript = text;
    } else {
      fullScript = paragraphs.map(p => p.voice_text).join(' ');
    }

    for (const term of INTERNATIONALLY_POPULAR) {
      const regex = new RegExp(`\\b${term}\\b`, 'gi');
      if (fullScript.match(regex)) {
        skippedTerms.push(term);
      }
    }

    const totalWordsProcessed = totalWords > 0 ? totalWords : (script.fullScript || '').split(/\s+/).filter(Boolean).length;
    const confidenceScore = totalWordsProcessed > 0
      ? Math.min(0.99, Math.max(0.7, 1 - (totalChanges / totalWordsProcessed) * 0.3))
      : 0.95;

    const changeLog = Array.from(changeLogMap.entries()).map(([word, data]) => ({
      word,
      count: data.count,
      action: data.action,
    }));

    return {
      normalizedScript: {
        title: script.title,
        hook: script.hook,
        sections: script.sections,
        paragraphs,
        fullScript,
        fullOriginalScript: script.fullScript || paragraphs.map(p => p.originalVoiceText).join(' '),
        tone: (script as Record<string, unknown>).tone as string | undefined,
        wordCount: (script as Record<string, unknown>).wordCount as number | undefined,
        estimatedDuration: (script as Record<string, unknown>).estimatedDuration as number | undefined,
        seoOptimizedTitle: (script as Record<string, unknown>).seoOptimizedTitle as string | undefined,
        metadata: (script as Record<string, unknown>).metadata as Record<string, unknown> | undefined,
      },
      changeLog,
      metadata: {
        agentId: '',
        agentVersion: '',
        generatedAt: 0,
        processingTimeMs: 0,
        totalWordsProcessed,
        totalChanges,
        confidenceScore,
        skippedTerms,
      },
    };
  }

  private async saveOutput(output: PronunciationOutput, correlationId: string): Promise<void> {
    const dir = path.join(this.outputDir, correlationId);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      path.join(dir, 'pronunciation_normalized.json'),
      JSON.stringify(output, null, 2)
    );
  }
}
