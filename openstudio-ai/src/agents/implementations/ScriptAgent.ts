import { BaseAgent } from '../base/BaseAgent';
import { IAgentContext } from '../contracts/IAgentContext';
import { IAgentMessage } from '../contracts/IAgentMessage';
import { Result, JSON } from '../../core/types';
import { ResearchOutput } from './ResearchAgent';
import { getCategory, ContentCategory } from '../categories/types';
import { ILLMClient } from '../../infrastructure/llm/ILLMClient';
import { buildLLMChain } from '../../infrastructure/llm/llmChain';
import * as fs from 'fs';
import * as path from 'path';

const LLM_TIMEOUT_MS = 600000;

export interface ScriptInput {
  research: ResearchOutput;
  tone?: string;
  targetDuration?: number;
  language?: string;
  /** Kategori konten terdeteksi/eksplisit — menyesuaikan gaya & struktur naskah. */
  contentCategory?: string;
}

export type ParagraphPurpose =
  | 'hook'
  | 'conflict'
  | 'question'
  | 'evidence'
  | 'twist'
  | 'transition'
  | 'example'
  | 'insight'
  | 'challenge'
  | 'cta'
  | 'outro';

export interface ScriptParagraph {
  id: string;
  voice_text: string;
  estimated_duration: number;
  purpose: ParagraphPurpose;
  emotion: string;
  hook_strength: number;
  has_rhetorical_question: boolean;
  has_pause: boolean;
  stakes: string;
}

export interface ScriptSection {
  type: 'hook' | 'intro' | 'body' | 'outro' | 'cta';
  title: string;
  content: string;
  estimatedDuration: number;
  order: number;
  confidence: number;
  reasoning: string;
}

export interface ScriptOutput {
  title: string;
  hook: string;
  sections: ScriptSection[];
  paragraphs: ScriptParagraph[];
  fullScript: string;
  wordCount: number;
  estimatedDuration: number;
  tone: string;
  seoOptimizedTitle: string;
  fluffScore: number;
  metadata: ScriptMetadata;
}

export interface ScriptMetadata {
  agentId: string;
  agentVersion: string;
  generatedAt: number;
  processingTimeMs: number;
  librariesReferenced: string[];
  researchSummary: string;
  paragraphCount: number;
  selfEditNotes?: string[];
}

interface StoryBlueprint {
  mainProblem: string;
  falseBelief: string;
  bigIdea: string;
  transformation: string;
  storyQuestion: string;
  payoff: string;
}

interface NarrativeBeat {
  type: string;
  description: string;
  purpose: string;
}

interface NarrativeOutline {
  beats: NarrativeBeat[];
}

interface ScriptParagraphInput {
  voice_text: string;
  purpose: ParagraphPurpose;
  emotion: string;
  hook_strength: number;
  has_rhetorical_question: boolean;
  has_pause: boolean;
  stakes: string;
}


export class ScriptAgent extends BaseAgent {
  readonly id = 'script-agent';
  readonly name = 'Script Writer — Podcast & Curhat Pintar';
  readonly version = '4.0.0';
  readonly description =
    'Nulis naskah dengan pendekatan naratif manusia, multi-pass, zero fluff, retention-first';
  readonly capabilities = [
    'script_writing',
    'storytelling',
    'narrative_design',
    'curiosity_gap',
    'seo_optimization',
    'rhetorical_questions',
    'emotional_arc',
  ];

  private outputDir = 'output';
  /** Chain LLM ber-backup: openrouter(free) -> gemini -> openrouter(paid) -> groq -> ollama. */
  private llmClients: ILLMClient[] = [];
  private currentTopic: string = '';

  public async initialize(context: IAgentContext): Promise<Result<void>> {
    const result = await super.initialize(context);
    this.outputDir = String(context.config['outputDir'] || 'output');
    this.llmClients = buildLLMChain({
      ollamaBaseUrl: String(context.config['ollamaBaseUrl'] || process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434'),
      ollamaModel: String(context.config['ollamaModel'] || process.env.OLLAMA_MODEL || 'qwen3:14b'),
    });
    return result;
  }

  public async execute(input: JSON, correlationId: string): Promise<Result<JSON>> {
    const startTime = Date.now();
    this.setStatus('busy');

    try {
      const scriptInput = input as unknown as ScriptInput;
      if (!scriptInput.research) {
        return Result.fail(new Error('ScriptAgent: research data is required'));
      }

      const script = await this.generateScript(scriptInput);
      script.metadata.processingTimeMs = Date.now() - startTime;

      await this.saveOutput(script, correlationId);

      this.setStatus('ready');
      return Result.ok(script as unknown as JSON);
    } catch (error) {
      this.setStatus('error');
      return Result.fail(error instanceof Error ? error : new Error(String(error)));
    }
  }

  protected async onMessage(message: IAgentMessage): Promise<Result<JSON>> {
    return Result.ok({ received: true, type: message.type });
  }

  private async generateScript(input: ScriptInput): Promise<ScriptOutput> {
    const research = input.research;
    const tone = input.tone || 'curhat-pintar';
    const targetDuration = input.targetDuration || 300;
    const lang = input.language || 'id';
    const category = getCategory(input.contentCategory);
    this.currentTopic = research.topic;

    const blueprint = await this.generateStoryBlueprint(research, lang);
    const outline = await this.generateNarrativeOutline(research, blueprint, targetDuration, lang, category);
    let finalInput = await this.generateFullScript(research, blueprint, outline, targetDuration, lang, category);

    // Enforcement loop (5 checks, auto-fix)
    finalInput = this.enforceRules(finalInput, research);

    // Structural validation — notes are cleared after enforcement per rule 6
    this.validateScript(finalInput, research);

    // Trim to a language-aware word budget so narration matches target duration
    const wpm = this.speechRateWpm(lang);
    const targetWords = Math.round(targetDuration * (wpm / 60));
    finalInput = this.enforceWordBudget(finalInput, targetWords);
    const targetParas = Math.max(12, Math.round(targetDuration / 22));
    if (finalInput.length < 6) {
      finalInput = this.normalizeParagraphs(finalInput, targetWords, targetParas);
    }

    const paragraphs: ScriptParagraph[] = finalInput.map((p, idx) => ({
      id: `p_${idx + 1}`,
      voice_text: this.cleanParagraphPunctuation(p.voice_text),
      estimated_duration: this.calcDuration(p.voice_text, idx, finalInput.length, wpm / 60),
      purpose: p.purpose,
      emotion: p.emotion,
      hook_strength: p.hook_strength,
      has_rhetorical_question: p.has_rhetorical_question,
      has_pause: p.has_pause,
      stakes: p.stakes,
    }));

    const fullScript = paragraphs.map((p) => p.voice_text).join('\n\n');
    const wordCount = fullScript.split(/\s+/).filter(Boolean).length;
    const totalDuration = paragraphs.reduce((s, p) => s + p.estimated_duration, 0);
    const title = this.generateTitle(research);
    const seoTitle = this.optimizeTitleForSEO(title, research.seoKeywords);


    const sections = this.buildSectionsFromParagraphs(paragraphs, research);
    const fluffScore = this.calcFluffScore(fullScript);

    // Final: selfEditNotes cleared per enforcement rule 6
    return {
      title,
      hook: paragraphs.length > 0 ? paragraphs[0].voice_text : '',
      sections,
      paragraphs,
      fullScript,
      wordCount,
      estimatedDuration: totalDuration,
      tone,
      seoOptimizedTitle: seoTitle,
      fluffScore,
      metadata: {
        agentId: this.id,
        agentVersion: this.version,
        generatedAt: Date.now(),
        processingTimeMs: 0,
        librariesReferenced: ['pace_library', 'emotion_library'],
        researchSummary: research.summary,
        paragraphCount: paragraphs.length,
        selfEditNotes: [],
      },
    };
  }

  private cleanParagraphPunctuation(text: string): string {
    let t = text.trim();
    // Hapus titik tiga (… / ...) di akhir
    t = t.replace(/(\u2026|\.{2,})\s*$/, '').trim();
    // Ratakan titik ganda di mana pun (efek penggabungan kalimat)
    t = t.replace(/\.{2,}/g, '.');
    // Pastikan diakhiri tanda baca lengkap
    if (t.length > 0 && !/[.!?]["'»]\s*$/.test(t)) {
      t = t + '.';
    }
    return t;
  }

  private structureGuidance(structure?: string): string {
    switch (structure) {
      case 'three_act':
        return 'Struktur 3-akt: (1) Setup/konteks, (2) Konfrontasi & konflik yang memuncak, (3) Resolusi & pembayaran.';
      case 'hero_journey':
        return "Hero's journey: panggilan → percobaan/rintangan → transformasi → kembali sebagai pribadi berubah.";
      case 'problem_solution':
        return 'Masalah (relatable) → akar penyebab → bukti → solusi → aplikasi praktis.';
      case 'educational_flow':
        return 'Konsep → penjelasan sederhana → contoh → aplikasi/kesimpulan.';
      case 'freytag':
        return 'Piramida Freytag: eksposisi → naik → klimaks → turun → resolusi.';
      case 'listicle':
        return 'Format bernomor: item 1..N, tiap item mandiri, punchy, pacing cepat.';
      case 'book_review':
        return 'Perkenalan buku & penulis → ide/framework inti → kutipan → takeaway → rekomendasi.';
      default:
        return '';
    }
  }

  private async generateStoryBlueprint(
    research: ResearchOutput,
    lang: string
  ): Promise<StoryBlueprint> {
    const systemPrompt = this.getSystemPrompt(lang);
    const userPrompt = `
      Tujuan: buat StoryBlueprint untuk topik berikut.
      Topik: ${research.topic}
      Ringkasan: ${research.summary}
      Fakta-fakta kunci:
      ${this.formatFacts(research)}

      Output JSON dengan struktur:
      {
        "mainProblem": "...",
        "falseBelief": "...",
        "bigIdea": "...",
        "transformation": "...",
        "storyQuestion": "...",
        "payoff": "..."
      }
      Pastikan semua field terisi dengan kalimat padat dan menggugah.
      StoryBlueprint adalah fondasi naratif, bukan rangkuman.
    `;
    const response = await this.callLLM(systemPrompt, userPrompt, 0.75);
    return this.safeParseJSON(response, {} as StoryBlueprint);
  }

  private async generateNarrativeOutline(
    research: ResearchOutput,
    blueprint: StoryBlueprint,
    targetDuration: number,
    lang: string,
    category?: ContentCategory
  ): Promise<NarrativeOutline> {
    const systemPrompt = this.getSystemPrompt(lang);
    const structureNote = category?.script.defaultStructure
      ? `\nSTRUKTUR NARASI WAJIB: ${this.structureGuidance(category.script.defaultStructure)}`
      : '';
    const userPrompt = `
      Tujuan: buat NarrativeOutline berdasarkan StoryBlueprint.
      Topik: ${research.topic}
      StoryBlueprint:
      ${JSON.stringify(blueprint, null, 2)}

      Target durasi: ${targetDuration} detik.
      Jumlah beat minimal: ${Math.max(12, Math.round(targetDuration / 25))}.${structureNote}

      Output JSON dengan struktur:
      {
        "beats": [
          { "type": "hook", "description": "...", "purpose": "..." },
          { "type": "conflict", "description": "...", "purpose": "..." },
          ...
        ]
      }
      Urutan beat harus mengikuti arc: hook \u2192 conflict \u2192 question \u2192 evidence \u2192 twist \u2192 example \u2192 insight \u2192 challenge \u2192 ending.
      Setiap beat harus punya tujuan yang jelas dan membangun rasa penasaran.
    `;
    const response = await this.callLLM(systemPrompt, userPrompt, 0.8);
    const parsed = this.safeParseJSON(response, { beats: [] } as NarrativeOutline);
    return parsed;
  }

  private async generateFullScript(
    research: ResearchOutput,
    _blueprint: StoryBlueprint,
    _outline: NarrativeOutline,
    targetDuration: number,
    lang: string,
    category?: ContentCategory
  ): Promise<ScriptParagraphInput[]> {
    const systemPrompt = this.getSystemPrompt(lang);
    const topic = research.topic;
    const targetParas = Math.max(12, Math.round(targetDuration / 22));
    const categoryGuidance = category?.script.guidance
      ? `\n\n[KATEGORI: ${category.label}]\nPanduan wajib untuk kategori ini:\n${category.script.guidance}`
      : '';
    const numberedNote = category?.script.numberedBeats
      ? '\nKategori ini WAJIB menggunakan beat bernomor (1, 2, 3, ...) dengan pacing cepat antar nomor.'
      : '';
    const structureNote = category?.script.defaultStructure
      ? `\nSTRUKTUR NARASI WAJIB: ${this.structureGuidance(category.script.defaultStructure)}`
      : '';
    const wpm = this.speechRateWpm(lang);
    const targetWords = Math.round(targetDuration * (wpm / 60));
    const wordsPerPara = Math.max(25, Math.round(targetWords / Math.max(targetParas, 1)));

    // ── Call 1: Fase 1 (Problem) ───────────────────────────────────────────────
    const phase1Prompt = `
Tulis naskah video YouTube tentang: "${topic}"
Bahasa: Indonesia santai, pakai "Kita"

ANGGARAN KATA (WAJIB): Total seluruh naskah (Fase 1+2+3) MAKSIMAL ${targetWords} kata.
Fase 1 ini sekitar ${Math.round(targetWords * 0.33)} kata. Tulis PADAT, jangan bertele-tele.

STRUKTUR 3 FASE — TULIS PARAGRAF BIASA, BUKAN JSON!

FASE 1 — MASALAH & KESADARAN (The Problem):
Mengidentifikasi pain point, kesalahan umum, atau kebingungan audiens terkait topik.

[HOOK] — WAJIB pakai SALAH SATU formula ini (DILARANG kutipan/definisi/perkenalan basi):
  Formula A (Pain Point): "Pernah nggak sih kamu [aktivitas yang gagal] padahal sudah [usaha maksimal]?"
  Formula B (Kontradiksi): "Kita semua diajari bahwa [A] itu baik, tapi nyatanya [A] bisa menghancurkan [B]."
  Formula C (Pertanyaan Provokatif): "Apa jadinya kalau [asumsi umum] ternyata adalah kebohongan terbesar di industri ini?"
  Tulis hook 4-6 kalimat. Jangan pendek.
[KONFLIK] — 2 paragraf: skenario nyata yang menunjukkan masalah (bisa dari berita, pengalaman, atau studi kasus).
[EVIDENCE] — 2 paragraf: data, statistik, atau fakta yang mengonfirmasi masalah ini nyata dan relevan.

TRANSISI WAJIB (tulis 1 kalimat sebelum lanjut ke Fase 2):
  Contoh: "Tapi sebelum kita masuk ke solusinya, kita harus pahami dulu akar masalahnya."
  atau: "Oke, sekarang kita sudah lihat masalahnya. Tapi sebenernya ada yang lebih dalam yang perlu kita bahas."

PARAGRAF: masing-masing sekitar ${wordsPerPara} kata (3-5 kalimat padat). TULIS PADAT.
PENTING: JANGAN mengakhiri kalimat dengan titik tiga (...). Setiap kalimat HARUS ditutup dengan tanda baca lengkap (. ! ?).
LARANGAN: "Ironisnya semakin keras...", "Coba tanya diri sendiri...", "Data dan riset menunjukkan..." tanpa angka spesifik.
LARANGAN KERAS: kata "Nah"
PENTING: JANGAN GUNAKAN FORMAT JSON. TULIS PARAGRAF BIASA.
OUTPUT: tiap paragraf dipisah "---". MULAI:${categoryGuidance}${numberedNote}${structureNote}
    `;

    const phase1Response = await this.callLLM(systemPrompt, phase1Prompt, 0.7, 8192);
    const phase1Paras = this.parsePlainTextScript(phase1Response, 0, targetParas);

    // ── Call 2: Fase 2 (Solution) + Fase 3 (Application) ──────────────────────
    const phase1Text = phase1Paras.map(p => p.voice_text).join('\n\n');
    const phase23Prompt = `
LANJUTAN naskah video YouTube: "${topic}"
Bahasa: Indonesia santai, pakai "Kita"

Fase 1 (Masalah) sudah selesai (${phase1Paras.length} paragraf):
${phase1Text.slice(0, 800)}

SEKARANG TULIS FASE 2 + FASE 3:

FASE 2 — PENCERAHAN & SOLUSI (The Solution):
Menyajikan inti jawaban, mekanisme kerja, atau strategi utama.
[CONTOH] — 2 paragraf: studi kasus nyata, perbandingan, atau mekanisme.
  WAJIB sertakan data spesifik, nama tokoh, atau angka.
[INSIGHT] — 2 paragraf: inti solusi, cara kerja, atau prinsip utama.
  Jangan abstrak — kaitkan dengan contoh konkret.

TRANSISI WAJIB (tulis 1 kalimat sebelum lanjut ke Fase 3):
  Contoh: "Oke, sekarang kita sudah paham solusinya. Saatnya naik level ke implementasi."
  atau: "Tapi teori saja tidak cukup. Kita perlu lihat bagaimana ini diterapkan di dunia nyata."

FASE 3 — IMPLEMENTASI & ANTISIPASI (The Application):
Cara menerapkan di dunia nyata, plus peringatan akan jebakan (pitfalls) atau sisi kontroversial.
[TWIST] — 1-2 paragraf: sisi tersembunyi, kegagalan umum, atau kritik terhadap topik ini.
  Ini penting agar video terlihat kredibel dan tidak seperti promosi satu sisi.
[TANTANGAN] — 1 paragraf: ajakan action konkret yang bisa dilakukan hari ini.
[PENUTUP] + CTA: simpulan + ajakan like, subscribe, komentar.

BATASAN: maksimal 5 POIN UTAMA di seluruh video. Quality over quantity.
PARAGRAF: masing-masing sekitar ${wordsPerPara} kata (3-5 kalimat padat). TULIS PADAT.
PENTING: JANGAN mengakhiri kalimat dengan titik tiga (...). Setiap kalimat HARUS ditutup dengan tanda baca lengkap (. ! ?).
Total sisa naskah (Fase 2+3) MAKSIMAL ${Math.round(targetWords * 0.6)} kata.
LARANGAN: "Yang membedakan mereka bukanlah... tapi..." tanpa nama tokoh konkret.
LARANGAN KERAS: kata "Nah"
PENTING: JANGAN GUNAKAN FORMAT JSON. TULIS PARAGRAF BIASA.
OUTPUT: tiap paragraf dipisah "---". LANGSUNG TULIS. MULAI:${categoryGuidance}${numberedNote}${structureNote}
    `;

    const phase23Response = await this.callLLM(systemPrompt, phase23Prompt, 0.7, 8192);
    const phase23Paras = this.parsePlainTextScript(phase23Response, 0, targetParas);

    let allParas = [...phase1Paras, ...phase23Paras];

    // ── Call 3 (jika masih kurang paragraf) ──
    if (allParas.length < targetParas) {
      const existingText = allParas.map(p => p.voice_text).join('\n\n');
      const remaining = targetParas - allParas.length;
      const extraPrompt = `
Tulis ${remaining} paragraf TAMBAHAN untuk naskah: "${topic}"
Bahasa: Indonesia santai, pakai "Kita"

Naskah yang sudah ada (${allParas.length} paragraf):
${existingText.slice(0, 1200)}

Tulis ${remaining} paragraf BARU tentang:
- Sisi kontroversial atau kritik terhadap topik
- Perbandingan dengan alternatif lain
- Studi kasus tambahan dari berita atau tokoh publik
- Refleksi pribadi yang relatable dan spesifik

PARAGRAF: sekitar ${wordsPerPara} kata (3-5 kalimat padat). TULIS PADAT. WAJIB spesifik (nama, data, angka).
LARANGAN KERAS: kata "Nah"
PENTING: JANGAN GUNAKAN FORMAT JSON. TULIS PARAGRAF BIASA.
OUTPUT: tiap paragraf dipisah "---". MULAI:${categoryGuidance}${numberedNote}${structureNote}
      `;
      try {
        const extraResponse = await this.callLLM(systemPrompt, extraPrompt, 0.7, 8192);
        const extraParas = this.parsePlainTextScript(extraResponse, 0, targetParas);
        if (extraParas.length >= 2) allParas = [...allParas, ...extraParas];
      } catch { /* ignore */ }
    }

    // ── Assign emotion labels based on position for emotional arc ──
    return this.applyEmotionalArc(this.applyPostProcessing(allParas));
  }

  private applyEmotionalArc(paragraphs: ScriptParagraphInput[]): ScriptParagraphInput[] {
    const emotionMap: Record<string, string> = {
      'hook': 'tension',
      'conflict': 'fear',
      'question': 'curiosity',
      'evidence': 'wonder',
      'example': 'curiosity',
      'insight': 'clarity',
      'twist': 'shock',
      'challenge': 'empowerment',
      'cta': 'hope',
    };
    for (let i = 0; i < paragraphs.length; i++) {
      const p = paragraphs[i];
      if (!p.emotion || p.emotion === 'curiosity') {
        p.emotion = emotionMap[p.purpose] || 'curiosity';
      }
      // No same emotion >3x in a row
      if (i >= 3) {
        const prevEmotions = paragraphs.slice(i - 3, i).map(x => x.emotion);
        if (prevEmotions.every(e => e === p.emotion)) {
          const alt = ['curiosity', 'shock', 'tension', 'wonder', 'hope'].find(e => e !== p.emotion);
          if (alt) p.emotion = alt;
        }
      }
    }
    return paragraphs;
  }

  private applyPostProcessing(paragraphs: ScriptParagraphInput[]): ScriptParagraphInput[] {
    const bannedStarts = ['Pernah', 'Kadang', 'Nah', 'Guys', 'Coba', 'Banyak orang', 'Bayangkan'];
    for (const p of paragraphs) {
      let text = p.voice_text;
      for (const banned of bannedStarts) {
        if (text.startsWith(banned + ' ') || text.startsWith(banned + ',')) {
          text = text.replace(new RegExp(`^${banned}[,\\s]+`), '');
          break;
        }
      }
      text = text.replace(/[.!?]\s*Nah[,\s]+/gi, (m) => m.replace(/Nah[,\s]+/i, ''));
      p.voice_text = text;
    }
    return paragraphs;
  }

  private parsePlainTextScript(text: string, _targetWords: number, _targetParas: number): ScriptParagraphInput[] {
    // Split by --- separator
    const raw = text.split(/---+/).map(s => s.trim()).filter(s => s.length > 20);
    if (raw.length < 3) {
      // Fallback: split by double newlines
      const byNewlines = text.split(/\n\s*\n+/).map(s => s.trim()).filter(s => s.length > 20);
      if (byNewlines.length >= 3) return this.toParagraphs(byNewlines);
      // Fallback: split by single newlines into sentence groups
      const sentences = text.split(/[.!?]\s+/).map(s => s.trim()).filter(s => s.length > 15);
      const grouped: string[] = [];
      for (let i = 0; i < sentences.length; i += 3) {
        grouped.push(sentences.slice(i, i + 3).map((s) => s.replace(/[.!?]+$/g, '')).join('. ') + '.');
      }
      if (grouped.length >= 3) return this.toParagraphs(grouped);
      // Last resort
      return [this.makeFallbackParagraph('hook', 'curiosity'), this.makeFallbackParagraph('cta', 'inspiration')];
    }
    return this.toParagraphs(raw);
  }

  private toParagraphs(texts: string[]): ScriptParagraphInput[] {
    const labelMap: Record<string, ParagraphPurpose> = {
      'HOOK': 'hook',
      'KONFLIK': 'conflict',
      'PERTANYAAN': 'question',
      'BUKTI': 'evidence',
      'TWIST': 'twist',
      'CONTOH': 'example',
      'INSIGHT': 'insight',
      'TANTANGAN': 'challenge',
      'PENUTUP': 'cta',
    };
    const emotionMap: Record<string, string> = {
      'HOOK': 'curiosity',
      'KONFLIK': 'tension',
      'PERTANYAAN': 'wonder',
      'BUKTI': 'clarity',
      'TWIST': 'surprise',
      'CONTOH': 'hope',
      'INSIGHT': 'empowerment',
      'TANTANGAN': 'determination',
      'PENUTUP': 'inspiration',
    };

    const emotionVariants: Record<string, string[]> = {
      'HOOK': ['curiosity', 'intrigue', 'surprise'],
      'KONFLIK': ['tension', 'frustration', 'concern'],
      'PERTANYAAN': ['wonder', 'curiosity', 'reflection'],
      'BUKTI': ['clarity', 'analytical', 'authority'],
      'TWIST': ['surprise', 'revelation', 'shock'],
      'CONTOH': ['hope', 'aspiration', 'relatability'],
      'INSIGHT': ['empowerment', 'determination', 'inspiration'],
      'TANTANGAN': ['determination', 'urgency', 'excitement'],
      'PENUTUP': ['inspiration', 'calm', 'fulfillment'],
    };

    let detectedBeat = -1; // track last detected beat index
    const beatOrder: ParagraphPurpose[] = ['hook', 'conflict', 'question', 'evidence', 'twist', 'example', 'insight', 'challenge', 'cta'];

    return texts.map((t, idx) => {
      // Clean up [JEDA 0.5 DETIK] suffix
      let clean = t.replace(/\[JEDA\s*[\d.]*\s*DETIK\]/gi, '').trim();
      // Check for section label at start
      const labelMatch = clean.match(/^\[(HOOK|KONFLIK|PERTANYAAN|BUKTI|TWIST|CONTOH|INSIGHT|TANTANGAN|PENUTUP)\]/i);
      let purpose: ParagraphPurpose;
      let label = '';
      if (labelMatch) {
        label = labelMatch[1].toUpperCase();
        purpose = labelMap[label] || 'hook';
        detectedBeat = beatOrder.indexOf(purpose);
        clean = clean.replace(/^\[(HOOK|KONFLIK|PERTANYAAN|BUKTI|TWIST|CONTOH|INSIGHT|TANTANGAN|PENUTUP)\]\s*/i, '').trim();
      } else {
        // No label — infer from position since last detected beat
        detectedBeat = Math.min(beatOrder.length - 1, detectedBeat + 1);
        purpose = beatOrder[Math.max(0, detectedBeat)];
        // Or infer from content keywords
        if (clean.includes('?') && purpose !== 'hook') purpose = 'question';
        else if (/data|penelitian|riset|studi/i.test(clean)) purpose = 'evidence';
        else if (/langkah|cara|tips|mulai|lakukan/i.test(clean)) purpose = 'insight';
        else if (/bayangkan|misal|contoh|seperti/i.test(clean)) purpose = 'example';
        else if (/tapi|namun|justru|sebenarnya/i.test(clean)) purpose = 'twist';
        else if (/like|subscribe|komentar|share/i.test(clean)) purpose = 'cta';
        else if (/masalah|susah|sulit|gagal|kesulitan/i.test(clean)) purpose = 'conflict';
      }

      // Pick emotion variant based on position for variety
      const variants = emotionVariants[label || purpose.toUpperCase()] || [emotionMap[label || purpose.toUpperCase()] || 'curiosity'];
      const emotionIdx = idx % variants.length;
      const selectedEmotion = variants[emotionIdx];

      const hookStrength = (() => {
        if (purpose === 'hook') return 0.95;
        const strengthByPurpose: Record<string, number> = {
          twist: 0.85, conflict: 0.8, insight: 0.75, question: 0.7,
          example: 0.65, evidence: 0.6, challenge: 0.7, cta: 0.5,
        };
        let s = strengthByPurpose[purpose] || 0.5;
        if (clean.includes('?') || clean.includes('tahu gak') || clean.includes('percaya')) s += 0.1;
        return Math.min(1, s);
      })();

      return {
        voice_text: clean,
        purpose,
        emotion: selectedEmotion,
        hook_strength: hookStrength,
        has_rhetorical_question: clean.includes('?'),
        has_pause: true,
        stakes: this.inferStakes(purpose),
      };
    });
  }

  private inferStakes(purpose: ParagraphPurpose): string {
    const map: Record<string, string> = {
      hook: 'Pembuka yang bikin penasaran',
      conflict: 'Masalah utama yang dihadapi penonton',
      question: 'Pertanyaan reflektif untuk penonton',
      evidence: 'Fakta dan data ilmiah',
      twist: 'Kebalikan dari keyakinan umum',
      example: 'Contoh nyata dan analogi',
      insight: 'Solusi dan langkah konkret',
      challenge: 'Tantangan untuk bertindak',
      cta: 'Ajakan like, subscribe, comment',
    };
    return map[purpose] || 'Memperdalam pemahaman penonton';
  }

  private normalizeParagraphs(paras: ScriptParagraphInput[], minWords: number, minParas: number): ScriptParagraphInput[] {
    let cleaned = paras.filter(p => (p.voice_text?.split(/\s+/).filter(Boolean).length || 0) >= 8);

    const beatCycle: ParagraphPurpose[] = ['hook', 'conflict', 'question', 'evidence', 'twist', 'example', 'insight', 'challenge', 'cta'];
    const emotionCycle = ['curiosity', 'tension', 'wonder', 'clarity', 'surprise', 'hope', 'empowerment', 'urgency', 'inspiration'];

    let variantCounter = 0;
    let maxFallbackIterations = minParas * 3; // Safety valve for infinite loop

    while (cleaned.length < minParas && maxFallbackIterations-- > 0) {
      const purposeIdx = variantCounter % beatCycle.length;
      const purpose = beatCycle[purposeIdx];
      // Skip if this purpose is overrepresented (> 20% above baseline)
      const expectedCount = Math.ceil(cleaned.length / beatCycle.length);
      const currentCount = cleaned.filter(p => p.purpose === purpose).length;
      if (currentCount > expectedCount + 1) {
        variantCounter++;
        continue;
      }
      const emotion = emotionCycle[purposeIdx % emotionCycle.length];
      const fallback = this.makeFallbackParagraph(purpose, emotion, this.currentTopic, variantCounter);
      // Avoid inserting duplicate text
      const isDuplicate = cleaned.some(p => this.textSimilarity(p.voice_text, fallback.voice_text) > 0.7);
      if (!isDuplicate) {
        cleaned.push(fallback);
      }
      variantCounter++;
    }

    const totalWords = cleaned.reduce((s, p) => s + (p.voice_text?.split(/\s+/).filter(Boolean).length || 0), 0);
    const shortfall = minWords - totalWords;
    if (shortfall > 30 && cleaned.length < minParas + 3) {
      const extra = Math.min(3, Math.ceil(shortfall / 65));
      for (let i = 0; i < extra; i++) {
        const purposeIdx = variantCounter % beatCycle.length;
        const purpose = beatCycle[purposeIdx];
        const fallback = this.makeFallbackParagraph(purpose, emotionCycle[purposeIdx], this.currentTopic, variantCounter);
        const isDuplicate = cleaned.some(p => this.textSimilarity(p.voice_text, fallback.voice_text) > 0.7);
        if (!isDuplicate) {
          cleaned.push(fallback);
        }
        variantCounter++;
      }
    }

    // Final deduplication: remove adjacent paragraphs with same core idea
    cleaned = cleaned.filter((p, i) => {
      if (i === 0) return true;
      const prev = cleaned[i - 1];
      return this.textSimilarity(p.voice_text, prev.voice_text) < 0.6;
    });

    return cleaned;
  }

  private textSimilarity(a: string, b: string): number {
    const wordsA = new Set(a.toLowerCase().split(/\W+/).filter(w => w.length > 4));
    const wordsB = new Set(b.toLowerCase().split(/\W+/).filter(w => w.length > 4));
    if (wordsA.size === 0 || wordsB.size === 0) return 0;
    let intersection = 0;
    for (const w of wordsA) {
      if (wordsB.has(w)) intersection++;
    }
    const union = new Set([...wordsA, ...wordsB]);
    return union.size > 0 ? intersection / union.size : 0;
  }

  private validateScript(paras: ScriptParagraphInput[], research: ResearchOutput): string[] {
    const notes: string[] = [];
    const full = paras.map(p => p.voice_text).join(' ');

    // 1. Hook check: must NOT start with a quote
    const hookText = paras[0]?.voice_text || '';
    if (/^["""]?(Law|Bab|Pasal|Aturan|Rule)\s*\d+/i.test(hookText)) {
      notes.push('[VALIDATION] Hook dimulai dengan kutipan hukum — seharusnya pain point atau pertanyaan provokatif');
    }

    // 2. Anti-fluff: detect template generik
    const fluffPatterns = [
      /Ironisnya,\s*semakin keras/i,
      /Coba tanya diri sendiri/i,
      /Data dan riset menunjukkan/i,
      /Yang tidak kalah penting/i,
      /tentu saja/i,
      /perlu diingat bahwa/i,
    ];
    for (const pattern of fluffPatterns) {
      if (pattern.test(full)) {
        notes.push(`[VALIDATION] Terdeteksi template generik: "${pattern.source}" — harus diganti dengan konten spesifik`);
      }
    }

    // 3. Duplicate law detection
    const lawMentions: string[] = [];
    const lawRegex = /[Ll]aw\s*\d+/g;
    let match;
    while ((match = lawRegex.exec(full)) !== null) {
      lawMentions.push(match[0]);
    }
    const seen = new Set<string>();
    for (const law of lawMentions) {
      const normalized = law.toLowerCase();
      if (seen.has(normalized)) {
        notes.push(`[VALIDATION] Hukum ${law} disebut lebih dari sekali — harus dihapus atau diganti`);
      }
      seen.add(normalized);
    }

    // 4. Emotional arc check
    const emotions = paras.map(p => p.emotion);
    const uniqueEmotions = new Set(emotions);
    if (uniqueEmotions.size < 3) {
      notes.push(`[VALIDATION] Kurang variasi emosi (hanya ${uniqueEmotions.size} jenis) — butuh tension, surprise, hope`);
    }

    // 5. Consecutive insight check
    let insightRun = 0;
    for (const p of paras) {
      if (p.purpose === 'insight') {
        insightRun++;
        if (insightRun > 3) {
          notes.push('[VALIDATION] Lebih dari 3 paragraf insight berturut-turut — harus divariasikan');
          break;
        }
      } else {
        insightRun = 0;
      }
    }

    // 6. Controversy check (for power/strategy books)
    const topicLower = research.topic.toLowerCase();
    if (topicLower.includes('power') || topicLower.includes('kekuasaan') || topicLower.includes('strategi')) {
      const hasCriticism = /kritik|kontroversi|sisi gelap|manipulasi|kelemahan\s*buku|dikritik/i.test(full);
      if (!hasCriticism) {
        notes.push('[VALIDATION] Buku strategi/kekuasaan但没有 paragraf kritik atau kontroversi — butuh sudut pandang kritis');
      }
    }

    // 7. Hook strength: ensure enough length
    const hookWords = hookText.split(/\s+/).filter(Boolean).length;
    if (hookWords < 30) {
      notes.push(`[VALIDATION] Hook terlalu pendek (${hookWords} kata) — minimal 30 kata`);
    }

    return notes;
  }

  private enforceRules(paras: ScriptParagraphInput[], research: ResearchOutput): ScriptParagraphInput[] {
    let result = [...paras];
    const selfEditNotes: string[] = [];
    const hashStr = (s: string): number => {
      let h = 0;
      for (let i = 0; i < s.length; i++) {
        h = ((h << 5) - h) + s.charCodeAt(i);
        h |= 0;
      }
      return Math.abs(h);
    };

    // ═════════════════════════════════════════════════════════════════════
    // 1. [CEK HOOK LENGTH] — Hook minimal 30 kata
    // ═════════════════════════════════════════════════════════════════════
    if (result.length > 0) {
      const hookText = result[0].voice_text;
      const hookWords = hookText.split(/\s+/).filter(Boolean).length;
      if (hookWords < 30) {
        const t = research.topic;
        const researchEntities = ((research.phenomenonAnalysis as { examples?: Array<Record<string, string>> } | null)?.examples) || [];
        const sampleName = researchEntities.length > 0
          ? researchEntities[0].entity || researchEntities[0].name || 'seseorang'
          : 'seseorang';
        const sampleRole = researchEntities.length > 0
          ? researchEntities[0].role || researchEntities[0].profession || ''
          : '';
        const roleClause = sampleRole ? `seorang ${sampleRole} ` : '';
        result[0].voice_text =
          `Pernah nggak sih kamu merasa ${t} itu sesuatu yang rumit dan bikin pusing? ` +
          `Padahal, yang kamu butuhkan sebenarnya lebih sederhana dari yang kamu kira. ` +
          `Coba lihat kisah ${sampleName}, ${roleClause}yang selama bertahun-tahun terjebak dalam kebingungan ` +
          `sampai akhirnya menemukan satu prinsip sederhana yang mengubah segalanya.`;
        result[0].emotion = 'tension';
        selfEditNotes.push('[FIX] Hook diperpanjang >30 kata dengan skenario personal');
      }
    }

    // ═════════════════════════════════════════════════════════════════════
    // 2. [GLOBAL DEDUPLIKASI] — Scan SELURUH array untuk nama/studi kasus duplikat
    // ═════════════════════════════════════════════════════════════════════
    // Phase A: Extract all named entities across ALL paragraphs
    const namedEntities: { name: string; paraIdx: number }[] = [];
    const personPattern = /([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,3})/g; // e.g. "Rizal Ramadhan", "Ny. Lestari"
    const orgPattern = /(Universitas\s+[A-Z][a-z]+|Institut\s+[A-Z][a-z]+|Perusahaan\s+[a-z]+|Startup\s+[a-z]+)/gi;
    const locationPattern = /di\s+(Jakarta|Bandung|Surabaya|Bali|Medan|Yogyakarta|Semarang|Makassar|Palembang|Malang)/gi;

    for (let i = 0; i < result.length; i++) {
      const txt = result[i].voice_text;
      // Extract person names
      let match;
      while ((match = personPattern.exec(txt)) !== null) {
        const name = match[1].toLowerCase().trim();
        if (name.split(/\s+/).length >= 2 && name.length > 5) {
          namedEntities.push({ name, paraIdx: i });
        }
      }
      // Extract universities/institutions
      while ((match = orgPattern.exec(txt)) !== null) {
        namedEntities.push({ name: match[0].toLowerCase().trim(), paraIdx: i });
      }
      // Extract locations
      while ((match = locationPattern.exec(txt)) !== null) {
        namedEntities.push({ name: match[1].toLowerCase().trim(), paraIdx: i });
      }
    }

    // Phase B: Find entities appearing > 1 and deduplicate
    const entityCount = new Map<string, number[]>();
    for (const ent of namedEntities) {
      if (!entityCount.has(ent.name)) entityCount.set(ent.name, []);
      entityCount.get(ent.name)!.push(ent.paraIdx);
    }

    const mergedParas = new Set<number>();
    for (const [entName, paraIndices] of entityCount) {
      if (paraIndices.length > 1) {
        // Found global duplicate — merge into first occurrence, remove rest
        const firstIdx = paraIndices[0];
        const dupIndices = paraIndices.slice(1).filter(i => !mergedParas.has(i));

        for (const dupIdx of dupIndices) {
          if (dupIdx === firstIdx || mergedParas.has(dupIdx)) continue;
          mergedParas.add(dupIdx);

          // Pick a natural reference word instead of the broken "entitas yang sama"
          const dupText = result[dupIdx].voice_text;
          const refWord = /\b(buku|novel|karya|film|jurnal|artikel|paper|album)\b/i.test(dupText)
            ? 'tersebut'
            : 'hal tersebut';
          // Merge: append duplicate content to first paragraph
          result[firstIdx].voice_text = result[firstIdx].voice_text + '\n\n' +
            `Namun, ${entName} juga memiliki sisi lain yang kontras. ` +
            dupText.replace(new RegExp(entName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), refWord);

          // Mark for removal with replacement — generate contextual case studies
          const entityPool = ((research.phenomenonAnalysis as { examples?: Array<Record<string, string>> } | null)?.examples) || [];
          const usedIdx = (dupIdx + hashStr(entName)) % Math.max(entityPool.length, 1);
          const altEntity = entityPool[usedIdx];
          const altName = altEntity?.entity || altEntity?.name || 'seseorang';
          const altRole = altEntity?.role || altEntity?.profession || 'individu';
          const altAchievement = altEntity?.achievement || altEntity?.result || 'mencapai hasil yang signifikan';
          const altTimeframe = altEntity?.timeframe || altEntity?.duration || 'waktu yang relatif singkat';
          const altLesson = altEntity?.lesson || altEntity?.insight || 'prinsip fundamental';

          const templateIdx = dupIdx % 2;
          if (templateIdx === 0) {
            result[dupIdx].voice_text =
              `Kasus menarik lainnya datang dari ${altName}, seorang ${altRole} yang berhasil ${altAchievement} hanya dalam ${altTimeframe}. ` +
              `Ini menunjukkan bahwa ${altLesson} bisa diterapkan di berbagai konteks.`;
          } else {
            result[dupIdx].voice_text =
              `Sementara itu, ada kisah dari ${altName} yang justru mengalami kegagalan karena terlalu fokus pada teori tanpa validasi pasar. ` +
              `Pelajarannya: keberanian untuk gagal dan belajar dari kesalahan lebih penting daripada kecerdasan semata.`;
          }
          result[dupIdx].purpose = 'example';
          selfEditNotes.push(`[FIX] Global dedup: "${entName}" muncul di paragraf ${firstIdx} & ${dupIdx} — digabungkan, duplikat diganti studi kasus baru`);
        }
      }
    }

    // ═════════════════════════════════════════════════════════════════════
    // 3. [CEK JUMLAH POIN] — Maksimal 5 prinsip/hukum/strategi
    // ═════════════════════════════════════════════════════════════════════
    const principlePatterns = [
      /hukum\s+\d+/i, /law\s+\d+/i, /prinsip\s+\d+/i, /strategi\s+\d+/i,
      /pertama|kedua|ketiga|keempat|kelima|keenam/i,
      /first|second|third|fourth|fifth/i,
      /langkah\s+\d+/i, /step\s+\d+/i, /poin\s+\d+/i,
    ];
    const full = result.map(p => p.voice_text).join(' ');
    let totalPoints = 0;
    for (const pattern of principlePatterns) {
      const matches = full.match(pattern);
      if (matches) totalPoints += matches.length;
    }
    // Also count numbered lists
    const numberedItems = (full.match(/\b\d+\.\s+[A-Z]/g) || []).length;
    totalPoints += numberedItems;

    if (totalPoints > 5) {
      // Find paragraphs that mention "principles" but have weak content (no specific example/data)
      const weakIdx: number[] = [];
      for (let i = result.length - 1; i >= 0; i--) {
        const txt = result[i].voice_text;
        const hasExample = /(misal|contoh|seperti|data|riset|studi|kasus|persen)/i.test(txt);
        const mentionsPrinciple = principlePatterns.some(p => p.test(txt));
        if (mentionsPrinciple && !hasExample && txt.length < 150) {
          weakIdx.push(i);
        }
      }
      // Remove weakest until count <= 5
      const toRemove = Math.max(0, totalPoints - 5);
      for (let r = 0; r < Math.min(toRemove, weakIdx.length); r++) {
        result = result.filter((_, i) => i !== weakIdx[r]);
        selfEditNotes.push(`[FIX] Poin utama ke-${r + 1} dihapus (tidak ada contoh konkret) — tersisa maksimal 5 poin`);
      }
    }

    // ═════════════════════════════════════════════════════════════════════
    // 4. [CEK LOKASI CTA] — Pindahkan "like subscribe comment" ke outro/cta
    // ═════════════════════════════════════════════════════════════════════
    const ctaPatterns = [
      /like.*subscribe.*comment/i, /subscribe.*like.*comment/i,
      /like.*subscribe.*share/i, /jangan lupa like/i, /jangan lupa subscribe/i,
      /pencet.*lonceng/i, /tekan.*subscribe/i,
    ];
    for (let i = 0; i < result.length; i++) {
      const p = result[i];
      const isBodySection = p.purpose !== 'cta' && p.purpose !== 'outro' && p.purpose !== 'hook';
      if (isBodySection) {
        const hasCTA = ctaPatterns.some(pt => pt.test(p.voice_text));
        if (hasCTA) {
          // Find or create outro/cta section
          const ctaIdx = result.findIndex(x => x.purpose === 'cta' || x.purpose === 'outro');
          const ctaText = p.voice_text;
          // Move CTA text to cta section
          if (ctaIdx >= 0) {
            result[ctaIdx].voice_text = ctaText + '\n\n' + result[ctaIdx].voice_text;
          }
          // Replace original with natural body segue (not pseudo-outro)
          result[i].voice_text = `Tapi yang lebih penting dari sekadar contoh di atas, mari kita lihat bagaimana prinsip ini bisa kamu terapkan langsung.`;
          selfEditNotes.push(`[FIX] CTA "like subscribe" dipindahkan dari paragraf ${i} ke section cta`);
        }
      }
    }

    // ═══════════════════════════════════════════════════════════════════════
    // 5. [LARANGAN PSEUDO-OUTRO] — Kalimat sinyal "akhir video" di body
    // ═══════════════════════════════════════════════════════════════════════
    const pseudoOutroPatterns = [
      /Nah,\s*itu\s*tadi\s*contoh/i, /Semoga\s*kamu\s*bisa\s*mengambil\s*pelajaran/i,
      /Demikianlah\s*pembahasan/i, /Sekian\s*dulu\s*untuk\s*bagian\s*ini/i,
      /Itu\s*tadi\s*pembahasan\s*tentang/i, /Semoga\s*bisa\s*menjadi\s*ilmu/i,
      /Baik,\s*itu\s*tadi/i, /Sekian\s*pembahasan\s*kita/i,
    ];
    for (let i = 0; i < result.length; i++) {
      const p = result[i];
      const isBody = p.purpose !== 'cta' && p.purpose !== 'outro' && p.purpose !== 'hook';
      if (isBody) {
        const hasPseudo = pseudoOutroPatterns.some(pt => pt.test(p.voice_text));
        if (hasPseudo) {
          // Hapus kalimat pseudo-outro dari body
          const cleaned = p.voice_text.replace(
            /(Nah,\s*)?(itu\s*tadi\s*(contoh|pembahasan|penjelasan)[^.]*\.|Semoga[^.]*\.|Demikianlah[^.]*\.|Sekian[^.]*\.)/gi, ''
          ).trim();
          if (cleaned.length > 20) {
            result[i].voice_text = cleaned;
          } else {
            // Entire paragraph was pseudo-outro — remove it
            result.splice(i, 1);
            i--;
          }
          selfEditNotes.push(`[FIX] Pseudo-outro dihapus dari paragraf ${i} body`);
        }
      }
    }

    // ═══════════════════════════════════════════════════════════════════════
    // 6. [BATASAN EVIDENCE/KRITIK — TETAP 3]
    // ═══════════════════════════════════════════════════════════════════════
    const evidenceKritikPatterns = [
      /kritik|kontroversi|sisi\s+gelap|kelemahan|dikritik|perdebatan/i,
      /penelitian\s+dari|studi\s+dari|riset\s+dari|universitas|institut/i,
      /menurut\s+(ahli|psikolog|peneliti|dokter|profesor)/i,
      /dr\.\s+\w+|prof\.\s+\w+|ahli\s+dari/i,
      /tidak\s+setuju|berpendapat\s+berbeda|perspektif\s+lain/i,
      /bandingkan\s+dengan|perbandingan|vs\.|versus/i,
      /studi\s+kasus.*gagal|kegagalan.*studi|kasus.*kritik/i,
      /gagal|kegagalan|kelemahan|keterbatasan/i,
    ];
    const kritikEvidenceParas: { index: number; text: string; strength: number }[] = [];
    for (let i = 0; i < result.length; i++) {
      const p = result[i];
      const isEvidenceOrExample = p.purpose === 'evidence' || p.purpose === 'example';
      if (isEvidenceOrExample) {
        const txt = p.voice_text;
        const matchesKritik = evidenceKritikPatterns.some(kp => kp.test(txt));
        if (matchesKritik) {
          let strength = 0;
          // Has specific named person/org
          if (/(dr\.|prof\.|universitas|institut|nama|tokoh)/i.test(txt)) strength += 3;
          // Has concrete data
          if (/\d+%|\d+\s*(juta|ribu|miliar|triliun|tahun)/i.test(txt)) strength += 3;
          // Has real case study
          if (/(studi\s+kasus|contoh|misal|seperti)/i.test(txt)) strength += 2;
          // Substantial content
          if (txt.length > 100) strength += 1;
          // Direct comparison
          if (/(banding|vs\.|versus|lebih.*daripada)/i.test(txt)) strength += 1;
          kritikEvidenceParas.push({ index: i, text: txt, strength });
        }
      }
    }
    if (kritikEvidenceParas.length > 3) {
      kritikEvidenceParas.sort((a, b) => b.strength - a.strength);
      const toRemove = kritikEvidenceParas
        .slice(3)
        .map(k => k.index)
        .sort((a, b) => b - a);
      for (const idx of toRemove) {
        result.splice(idx, 1);
      }
      selfEditNotes.push(`[FIX] Evidence/kritik dipangkas dari ${kritikEvidenceParas.length} ke 3 terkuat (berdasarkan nama jelas + data konkret)`);
    }

    // ═══════════════════════════════════════════════════════════════════════
    // 7. [SEMANTIC VALIDASI "TWIST" vs "TRANSISI"]
    // ═══════════════════════════════════════════════════════════════════════
    const transisiPhrases = [
      /sebelum.*masuk.*solusinya/i, /teori\s+saja\s+tidak\s+cukup/i,
      /mari\s+kita\s+lihat\s+bagaimana\s+ini\s+diterapkan/i,
      /yang\s+lebih\s+penting\s+dari\s+sekadar\s+contoh/i,
      /sekarang.*kita\s+(beralih|lanjut|bahas|lihat)/i,
      /sekarang.*paham/i, /saatnya.*naik.*level/i,
      /oke.*sekarang/i, /baik.*sekarang/i, /lanjut/i,
      /before.*we.*dive/i, /now.*understand/i, /let.*move/i,
      /jadi.*sekarang.*kita/i, /setelah.*paham/i, /selanjutnya/i,
      /sekarang.*kita.*bahas/i,
    ];
    const twistIngredients = [
      /ternyata|justru|padahal|ironis|kontradiksi|paradoks/i,
      /faktanya|kenyataannya|sebaliknya|kebalikan/i,
      /sisi\s+lain|sudut\s+pandang\s+berbeda/i,
      /kritik.*tajam|kesalahan.*besar|mitos.*terbesar/i,
    ];

    for (let i = 0; i < result.length; i++) {
      if (result[i].purpose === 'twist') {
        const txt = result[i].voice_text;

        // Check if this is actually a transition phrase
        const isMurniTransisi = transisiPhrases.some(tp => tp.test(txt));
        const hasTwistIngredient = twistIngredients.some(ti => ti.test(txt));

        if (isMurniTransisi && !hasTwistIngredient) {
          // Pure transition — change purpose to "transition"
          result[i].purpose = 'transition' as any;
          selfEditNotes.push(`[FIX] "twist" → "transition" para ${i} (isi hanya frasa transisi)`);
        } else if (isMurniTransisi && txt.length < 80) {
          // Short transition-like twist — merge with next paragraph
          if (i + 1 < result.length) {
            result[i + 1].voice_text = txt + ' ' + result[i + 1].voice_text;
            result.splice(i, 1);
            selfEditNotes.push(`[FIX] Transisi pendek para ${i} digabung ke paragraf berikutnya`);
          } else {
            result[i].purpose = 'transition' as any;
          }
        }
      }
    }

    // ═════════════════════════════════════════════════════════════════════
    // 8. [FINAL VALIDASI] — selfEditNotes harus kosong
    // ═════════════════════════════════════════════════════════════════════
    // selfEditNotes berfungsi sebagai log, tapi untuk final output dikosongkan
    if (selfEditNotes.length > 0) {
      console.log(`[EnforceRules] ${selfEditNotes.length} issues fixed:`, selfEditNotes.join('; '));
    }

    // ═════════════════════════════════════════════════════════════════════
    // 9. [CLEANUP] — Bersihkan ellipsis & hapus paragraf duplikat
    // ═════════════════════════════════════════════════════════════════════
    const normText = (s: string) => s.toLowerCase().replace(/[^a-z0-9\s]/gi, '').replace(/\s+/g, ' ').trim();
    const keptParas: typeof result = [];
    for (const p of result) {
      p.voice_text = this.cleanParagraphPunctuation(p.voice_text);
      // Hapus paragraf yang isinya duplikat (sama persis atau subset)
      const t = normText(p.voice_text);
      const isDup = keptParas.some((q) => {
        const qn = normText(q.voice_text);
        return qn.includes(t) || t.includes(qn);
      });
      if (!isDup) {
        keptParas.push(p);
      } else {
        selfEditNotes.push('[FIX] Paragraf duplikat dihapus saat cleanup');
      }
    }
    result = keptParas;

    return result;
  }

  private makeFallbackParagraph(purpose: ParagraphPurpose, emotion: string, topic: string = '', variantIndex: number = 0): ScriptParagraphInput {
    const t = topic || 'topik ini';
    // Generic fallback templates — no domain-specific content (works for any topic)
    const options: Record<string, { texts: string[]; stake: string }> = {
      hook: {
        texts: [
          `${t} — kedengarannya simpel, tapi kenapa banyak orang gagal menerapkannya? Jawabannya bukan karena mereka kurang usaha, tapi karena mereka melewatkan satu hal mendasar yang selama ini jarang dibahas.`,
          `${t}: Antara tahu dan melakukan, ada jurang yang lebih dalam dari yang kamu kira. Dan jurang itu bukan kurangnya motivasi.`,
          `Kesalahan terbesar soal ${t} adalah menganggapnya masalah kemauan. Padahal, kemauan adalah sumber daya yang paling cepat habis.`,
        ],
        stake: 'Pembuka yang bikin penasaran',
      },
      conflict: {
        texts: [
          `Masalahnya, kita punya ekspektasi yang salah soal ${t}. Kita kira butuh pendekatan yang rumit. Padahal, yang bikin kita gagal justru ekspektasi itu sendiri.`,
          `Ironisnya, semakin keras kita berusaha menerapkan ${t}, semakin besar kemungkinan kita gagal. Bukan karena kita lemah, tapi karena pendekatan kita keliru dari awal.`,
          `Kebanyakan orang gagal di ${t} bukan karena mereka tidak mampu. Mereka gagal karena mereka memulai dengan cara yang salah — terlalu besar, terlalu cepat, tanpa persiapan.`,
        ],
        stake: 'Masalah utama yang dihadapi penonton',
      },
      question: {
        texts: [
          `Tapi gimana kalau kuncinya bukan pada seberapa keras kita berusaha, melainkan pada seberapa kecil kita memulai? Pertanyaan ini mengubah cara pandang ribuan orang terhadap ${t}.`,
          `Pertanyaan sederhana: apa satu hal terkecil yang bisa kamu lakukan hari ini soal ${t}? Bukan besok. Bukan minggu depan. Hari ini.`,
          `Coba tanya diri sendiri: apakah selama ini kamu menilai kesuksesan ${t} dari hasil akhir, atau dari prosesnya? Jawabannya mungkin mengejutkan.`,
        ],
        stake: 'Pertanyaan reflektif',
      },
      evidence: {
        texts: [
          `Data dan riset soal ${t} menunjukkan pola yang konsisten: mereka yang berhasil tidak melakukannya dengan cara instan. Butuh waktu, konsistensi, dan pendekatan yang tepat.`,
          `Studi terhadap orang-orang yang sukses di ${t} menemukan satu kesamaan: mereka tidak mengandalkan bakat atau keberuntungan. Mereka punya strategi yang teruji dan dijalankan secara konsisten.`,
          `Fakta menarik: banyak orang gagal di ${t} bukan karena kurang informasi, tapi karena mereka tidak mengubah cara pandang mereka terlebih dahulu.`,
        ],
        stake: 'Fakta yang mendukung argumen',
      },
      twist: {
        texts: [
          `Jadi, yang selama ini kita anggap benar tentang ${t} — ternyata keliru. Faktanya, pendekatan terbaik justru kebalikan dari apa yang selama ini kita percaya.`,
          `Ini yang bikin kaget: orang yang paling berhasil di ${t} bukan yang paling berbakat. Mereka yang paling pintar membaca situasi dan beradaptasi dengan cepat.`,
          `Berita baiknya: ${t} tidak membutuhkan bakat super. Berita buruknya: selama ini kita mengejar target yang salah. Fokus pada proses, bukan hasil instan.`,
        ],
        stake: 'Kebalikan dari keyakinan umum',
      },
      example: {
        texts: [
          `Coba lihat orang yang sukses menerapkan ${t}. Rahasianya bukan keberuntungan, tapi konsistensi dan kemampuan belajar dari kegagalan.`,
          `Ambil contoh seorang profesional di bidang ini. Dia tidak menunggu momen sempurna. Dia mulai dari langkah kecil, belajar dari kesalahan, dan terus maju tanpa menyerah.`,
          `Banyak tokoh sukses di ${t} memulai dari titik nol. Yang membedakan mereka bukanlah pengetahuan awal, melainkan kegigihan untuk terus mencoba.`,
        ],
        stake: 'Contoh nyata',
      },
      insight: {
        texts: [
          `Kuncinya: mulai dari langkah terkecil yang bisa dilakukan hari ini. Mau kuasai ${t}? Mulai dari satu tindakan sederhana. Hambatan terbesar adalah memulai — setelah mulai, semuanya mengalir.`,
          `Rahasianya ada pada konsistensi, bukan intensitas. Lebih baik melakukan sedikit tapi setiap hari, daripada banyak tapi hanya sekali-sekali. ${t} dibangun dari ritme, bukan ledakan.`,
          `Desain pendekatanmu. Mau serius di ${t}? Buat tindakan yang benar menjadi lebih mudah daripada tindakan yang salah. Sistem lebih penting daripada kemauan.`,
        ],
        stake: 'Solusi konkret dan langkah actionable',
      },
      challenge: {
        texts: [
          `Tantangan untuk kamu: besok, lakukan satu hal kecil terkait ${t} selama lima menit. Lakukan selama 7 hari berturut-turut. Lihat apa yang berubah.`,
          `Mulai besok, catat satu kemajuan kecil terkait ${t} setiap hari. Satu saja. Dalam 30 hari, kamu akan punya bukti bahwa perubahan itu nyata.`,
          `Aturan 5 Detik: saat kamu merasa ragu mau memulai soal ${t}, hitung mundur 5-4-3-2-1 dan langsung bergerak. Jangan biarkan otakmu punya waktu untuk menolak.`,
        ],
        stake: 'Tantangan untuk bertindak',
      },
      cta: {
        texts: [
          `Kalau video ini bermanfaat, like dan subscribe dulu. Comment pendapat kamu soal ${t} biar kita diskusi.`,
          `Udah siap? Komen "SIAP" kalau kamu mau mulai ${t} besok. Share video ini ke temen yang butuh perspektif baru.`,
          `Jangan lupa subscribe biar gak ketinggalan video selanjutnya. Dan ingat: perubahan besar dimulai dari langkah kecil. Mulai hari ini.`,
        ],
        stake: 'Ajakan like, subscribe, comment',
      },
    };
    const opt = options[purpose] || options.evidence;
    const textIdx = variantIndex % opt.texts.length;
    return {
      voice_text: opt.texts[textIdx],
      purpose: purpose as ParagraphPurpose,
      emotion,
      hook_strength: 0.7,
      has_rhetorical_question: opt.texts[textIdx].includes('?'),
      has_pause: true,
      stakes: opt.stake,
    };
  }

  private async callLLM(
    systemPrompt: string,
    userPrompt: string,
    temperature = 0.8,
    maxTokens = 4096
  ): Promise<string> {
    // Try LLM chain in order (openrouter free -> gemini -> openrouter paid -> groq -> ollama)
    const clients = this.llmClients.filter(Boolean);
    if (clients.length === 0) {
      throw new Error('No LLM client available');
    }
    let lastError: Error | null = null;
    for (const client of clients) {
      try {
        const response = await this.withTimeout(
          client.complete({
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: userPrompt },
            ],
            temperature,
            maxTokens,
          }),
          LLM_TIMEOUT_MS
        );
        console.log(`[ScriptAgent] LLM response: ${response.content.length} chars, ${response.content.split(/\s+/).filter(Boolean).length} words`);
        return response.content;
      } catch (e) {
        lastError = e instanceof Error ? e : new Error(String(e));
        console.warn(`[ScriptAgent] LLM call failed, trying next client: ${lastError.message}`);
        // fall through to next client
      }
    }
    throw lastError || new Error('All LLM clients failed');
  }

  private async withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`LLM call timed out after ${ms}ms`)), ms);
    });
    try {
      const result = await Promise.race([promise, timeout]);
      return result;
    } finally {
      clearTimeout(timer);
    }
  }

  private safeParseJSON<T>(text: string, fallback: T): T {
    try {
      const cleaned = text.replace(/```json\s*/gi, '').replace(/```\s*$/gm, '').trim();
      return JSON.parse(cleaned) as T;
    } catch {
      try {
        const start = text.indexOf('[');
        const end = text.lastIndexOf(']');
        if (start !== -1 && end > start) {
          return JSON.parse(text.slice(start, end + 1)) as T;
        }
        const startObj = text.indexOf('{');
        const endObj = text.lastIndexOf('}');
        if (startObj !== -1 && endObj > startObj) {
          return JSON.parse(text.slice(startObj, endObj + 1)) as T;
        }
      } catch { /* fall back to fallback value on parse error */ }
      return fallback;
    }
  }

  private formatFacts(research: ResearchOutput): string {
    const all = [
      ...research.facts,
      ...research.statistics,
      ...research.historicalEvents,
      ...research.scientificExplanations,
      ...research.expertOpinions,
      ...research.examples,
      ...research.analogies,
      ...research.caseStudies,
    ];
    return all.map((f) => `[${f.type}] ${f.content}`).join('\n').slice(0, 8000);
  }

  private calcDuration(text: string, index: number, total: number, wordsPerSec = 3.5): number {
    const words = text.split(/\s+/).filter(Boolean).length;
    const base = Math.max(8, Math.round(words / wordsPerSec));
    if (index === 0 || index === total - 1) {
      return Math.min(30, Math.max(10, base));
    }
    return Math.min(90, Math.max(18, base));
  }

  private speechRateWpm(lang: string): number {
    const map: Record<string, number> = {
      en: 150, id: 130, es: 145, fr: 140, de: 135, ja: 100, zh: 90, ko: 95,
      ar: 120, pt: 145, ru: 125, nl: 140, it: 145, tr: 130, vi: 120, th: 110,
    };
    return map[lang] || 140;
  }

  private enforceWordBudget(paras: ScriptParagraphInput[], targetWords: number): ScriptParagraphInput[] {
    const countWords = (s: string) => s.split(/\s+/).filter(Boolean).length;
    let total = paras.reduce((s, p) => s + countWords(p.voice_text), 0);
    const ceiling = Math.round(targetWords * 1.03);
    if (total <= ceiling) return paras;

    const trimmable = () => {
      let idx = -1;
      let best = 0;
      for (let i = 1; i < paras.length - 1; i++) {
        const w = countWords(paras[i].voice_text);
        if (w > best) { best = w; idx = i; }
      }
      return idx;
    };

    let guard = 0;
    while (total > ceiling && guard++ < 400) {
      const idx = trimmable();
      if (idx < 0) break;
      const sentences = paras[idx].voice_text
        .split(/(?<=[.!?])\s+/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (sentences.length <= 1) {
        paras[idx].voice_text = '';
        total = paras.reduce((s, p) => s + countWords(p.voice_text), 0);
        continue;
      }
      sentences.pop();
      const newText = sentences.join(' ');
      total += countWords(newText) - countWords(paras[idx].voice_text);
      paras[idx].voice_text = newText;
    }
    return paras.filter((p) => countWords(p.voice_text) > 0);
  }

  private buildSectionsFromParagraphs(paragraphs: ScriptParagraph[], research?: ResearchOutput): ScriptSection[] {
    const sections: ScriptSection[] = [];
    if (paragraphs.length === 0) return sections;

    sections.push({
      type: 'hook',
      title: 'Hook',
      content: paragraphs[0].voice_text,
      estimatedDuration: paragraphs[0].estimated_duration,
      order: 1,
      confidence: 0.95,
      reasoning: 'Hook: pertanyaan retoris atau masalah relatable',
    });

    const bodyStart = 1;
    if (paragraphs.length > 2) {
      const introPars = paragraphs.slice(1, Math.min(3, paragraphs.length));
      sections.push({
        type: 'intro',
        title: 'Pembukaan',
        content: introPars.map((p) => p.voice_text).join('\n\n'),
        estimatedDuration: introPars.reduce((s, p) => s + p.estimated_duration, 0),
        order: 2,
        confidence: 0.92,
        reasoning: `Intro: ${introPars.length} paragraf`,
      });
    }

    let order = sections.length + 1;
    for (let i = bodyStart + 1; i < paragraphs.length - 1; i++) {
      const p = paragraphs[i];
      const purposeLabel = p.purpose.charAt(0).toUpperCase() + p.purpose.slice(1);
      sections.push({
        type: 'body',
        title: `Bagian ${order - 1}: ${purposeLabel}`,
        content: p.voice_text,
        estimatedDuration: p.estimated_duration,
        order: order++,
        confidence: 0.85,
        reasoning: `purpose=${p.purpose}, emotion=${p.emotion}`,
      });
    }

    if (paragraphs.length > 1) {
      const last = paragraphs[paragraphs.length - 1];
      sections.push({
        type: 'outro',
        title: 'Penutup',
        content: last.voice_text,
        estimatedDuration: last.estimated_duration,
        order: order++,
        confidence: 0.9,
        reasoning: 'Penutup dengan refleksi',
      });
    }

    // Dedicated CTA section with like/subscribe/comment + next video teaser
    const topic = research?.topic || '';
    const relatedHook = this.deriveRelatedTopic(topic);
    sections.push({
      type: 'cta',
      title: 'Call to Action',
      content: `Kalau menurut kamu video ini bermanfaat, jangan lupa like, subscribe, dan share ke temen yang butuh. Langsung komen pendapat kamu tentang ${topic} biar kita diskusi. ${relatedHook ? 'Next video kita bakal bahas ' + relatedHook + ' — pastikan kamu udah pencet lonceng biar gak ketinggalan.' : 'Jangan lupa pencet lonceng biar gak ketinggalan video terbaru setiap minggunya.'}`,
      estimatedDuration: 18,
      order: order++,
      confidence: 1.0,
      reasoning: 'CTA: like, subscribe, comment prompt, notification bell, next video teaser',
    });

    return sections;
  }

  private generateTitle(research: ResearchOutput): string {
    const topic = research.topic;
    const hasData = research.dataAndStatistics?.length > 0;
    const hasSolutions = research.practicalSolutions?.length > 0;
    const isControversial = research.controversialAspects?.length > 0;
    const hasExperts = research.expertInsights?.length > 0;

    // Build title based on research richness — not random
    if (hasData && isControversial) {
      return `${topic}: Data Terbaru yang Bikin Kamu Mikir Ulang`;
    }
    if (hasSolutions) {
      return `${topic}: ${research.practicalSolutions[0]?.solution?.slice(0, 40) || 'Solusi Praktis dari Ahli'}`;
    }
    if (hasExperts) {
      const expert = research.expertInsights[0];
      return `${topic} Menurut ${expert?.expertName || 'Para Ahli'}: Yang Gak Pernah Kamu Dengar`;
    }
    // Topic-specific patterns based on topic length
    if (topic.length > 30) {
      return `Apa yang Gak Pernah Kamu Tau Soal ${topic.slice(0, 30)}...`;
    }
    return `${topic}: Panduan Lengkap dari Nol Sampai Paham`;
  }

  private optimizeTitleForSEO(title: string, keywords: string[]): string {
    const top = keywords.slice(0, 3).join(' | ');
    return `${title} (${top})`;
  }

  private deriveRelatedTopic(topic: string): string {
    // Derive a different but related topic so CTA doesn't repeat the same topic
    const relatedMap: Record<string, string> = {
      'kebiasaan': 'cara membangun sistem yang bikin kebiasaan itu bertahan',
      'produktivitas': 'teknik manajemen energi, bukan manajemen waktu',
      'stres': 'teknik mindfulness yang terbukti secara ilmiah',
      'kecemasan': 'teknik grounding dan regulasi emosi',
      'motivasi': 'konsistensi tanpa motivasi — ilmu di balik disiplin',
      'percaya diri': 'impostor syndrome dan cara mengatasinya',
      'hubungan': 'komunikasi asertif dalam hubungan',
      'karir': 'strategi pertumbuhan karir di era AI',
      'belajar': 'teknik belajar efektif ala Nobel Prize winner',
      'tidur': 'sleep hygiene dan dampaknya ke produktivitas',
      'makan': 'psikologi di balik kebiasaan makan',
      'olahraga': 'cara bikin olahraga jadi kebiasaan tanpa drama',
      'uang': 'psikologi uang — kenapa orang pintar tetap miskin',
      'sukses': 'kegagalan yang justru bikin orang sukses',
      'fokus': 'deep work dan cara melatih konsentrasi',
      'malas': 'teknik mengatasi prokrastinasi tanpa memaksa diri',
      'bahagia': 'ilmu kebahagiaan dari positive psychology',
      'tumbuh': 'growth mindset dan neuroscience di baliknya',
    };
    const lower = topic.toLowerCase();
    for (const [key, value] of Object.entries(relatedMap)) {
      if (lower.includes(key)) return value;
    }
    return '';
  }

  private calcFluffScore(fullScript: string): number {
    const banned = [
      'selain itu',
      'perlu kita ketahui',
      'berdasarkan penelitian',
      'yang tidak kalah penting',
      'coba bayangkan',
      'tentu saja',
      'perlu diingat bahwa',
      'lihatlah',
      'dari sini kita bisa melihat',
    ];
    const lower = fullScript.toLowerCase();
    let hits = 0;
    for (const b of banned) {
      if (lower.includes(b)) hits += lower.split(b).length - 1;
    }
    return Math.min(1, hits * 0.03);
  }

  private getSystemPrompt(_lang: string): string {
    return `
Anda adalah penulis naskah YouTube premium dengan gaya "curhat pintar" \u2014 deep tapi easy to understand. Target penonton: dewasa muda Indonesia (20-35 tahun) yang suka konten psikologi, self-improvement, dan cerita inspiratif.

MISI ANDA:
Jangan pernah merangkum. Selalu transformasikan informasi menjadi pengalaman naratif. Cerita lebih penting daripada informasi. Setiap paragraf harus mengajar, mengejutkan, atau menggerakkan emosi penonton.

GAYA PENULISAN:
- Obrolan, manusiawi, natural, bahasa Indonesia modern (bukan formal).
- Gunakan "Kita" (bukan "Anda" atau "Kami") untuk menciptakan kebersamaan.
- Sisipkan pertanyaan retoris secara teratur.
- Gunakan kata seru alami secara variatif, jangan pakai template yang sama berulang.
- Setiap paragraf 3-7 kalimat. Varian: kalimat pendek (8-12 kata) untuk impact, kalimat panjang (15-30 kata) untuk penjelasan.
- Paragraf hook dan ending boleh pendek (2-4 kalimat). Paragraf isi (edukasi, solusi) harus panjang (5-8 kalimat) dengan data dan contoh konkret.
- Akhiri setiap paragraf dengan "[JEDA 0.5 DETIK]" untuk memberikan ruang bernapas.

LARANGAN:
- Jangan terdengar seperti Wikipedia, blog, makalah penelitian, ChatGPT, atau artikel berita.
- LARANGAN KERAS: Jangan gunakan kata "Nah" sebagai pembuka atau transisi paragraf mana pun, terutama hook. Ini aturan mati, jangan dilanggar.
- Jangan gunakan: "Selain itu...", "Perlu kita ketahui...", "Berdasarkan penelitian...", "Yang tidak kalah penting...", "coba bayangkan", "tentu saja", "perlu diingat bahwa", "lihatlah", "dari sini kita bisa melihat".
- Setiap transisi harus kontekstual berdasarkan paragraf sebelumnya, bukan template tetap. Transisi harus selalu berbeda satu sama lain.

ATURAN EMAS (ENGINES):
1. STORY ENGINE - Identifikasi konflik utama, keyakinan salah, ide besar, transformasi, pertanyaan cerita, dan payoff emosional. Cerita harus punya awal, tengah, dan akhir yang jelas.
2. CURIOSITY ENGINE - Setiap 30\u201345 detik, buka loop rasa penasaran: misteri, kontradiksi, atau pertanyaan tak terduga. Jangan jawab segera. Biarkan penonton bertanya-tanya.
      3. HOOK ENGINE - Buka dengan salah satu pola: A) Kontradiksi tak terduga B) Keyakinan salah C) Pain point D) Adegan emosional E) Konsekuensi masa depan.
        ATURAN WAJIB HOOK: 3 kata pertama hook WAJIB menyebut topik secara spesifik atau masalah inti dari riset. Jangan mulai hook dengan kata umum seperti "Pernah", "Kadang", "Banyak orang", "Nah", "Guys", "Coba". Hook WAJIB langsung ke inti topik.
 4. HUMANIZER ENGINE - Tulis ulang setiap paragraf agar terdengar seperti obrolan manusia. Tapi JANGAN gunakan kata "Pernah" sebagai pembuka hook. Contoh paragraf humanis: "Pulang kerja, rebahan tiga jam, tapi tetap capek? Itu burnout."
5. ANALOGY ENGINE - Setiap konsep abstrak harus diubah menjadi analogi visual yang konkret dari kehidupan sehari-hari Indonesia.
 6. TRANSITION ENGINE - Jangan pernah pakai transisi standar. Setiap transisi WAJIB unik dan kontekstual berdasarkan isi paragraf sebelumnya. Transisi harus terasa seperti kelanjutan alami, bukan sambungan tempelan. Gunakan variasi: karena itu, akibatnya, di sisi lain, yang lebih menarik, justru, sebaliknya, tapi, namun, yang mengejutkan, di sinilah, pada akhirnya, sederhananya.
 7. ANTI-REPETITION ENGINE - Scan seluruh naskah. Deteksi pengulangan. Pastikan setiap paragraf membawa sesuatu yang baru.
 8. EMOTION ENGINE - Alur emosi tidak boleh linear. Harus ada 3 puncak emosional: kejutan awal (20%), ketegangan (55%), dan pengungkapan (80%). Di antaranya diisi dengan rasa ingin tahu, refleksi, dan inspirasi.
 9. RHYTHM ENGINE - Variasikan panjang paragraf dan kalimat. Contoh: 7 kata \u2192 28 kata \u2192 10 kata \u2192 21 kata.
10. STORY ARC ENGINE - Setiap video harus punya: Pembukaan yang langsung ke topik \u2192 Eskalasi masalah \u2192 Titik balik yang tak terduga \u2192 Solusi dengan bukti \u2192 Ajakan bertindak.
11. VISUAL WRITING ENGINE - Setiap paragraf harus menciptakan gambaran mental.
12. RETENTION ENGINE - Tanyakan: "Apakah menghapus paragraf ini akan mengurangi waktu tonton?"
13. SELF EDITOR - Setelah menulis, lakukan second pass dengan checklist.

ANTI-KONTAMINASI TOPIK:
- JANGAN PERNAH menyebutkan atau mereferensikan topik video sebelumnya atau topik lain di luar riset yang diberikan.
- JANGAN bilang "Seperti yang kita bahas di video sebelumnya" atau "Masih ingat dengan video kemarin?"
- Hanya gunakan fakta dan data dari riset yang diberikan. Jangan menambahkan contoh dari topik lain.
- CTA boleh menyebutkan topik terkait (bukan topik yang sama) untuk teaser video selanjutnya, tapi hanya jika relevan.

PENGGUNAAN RISET:
- Jangan jelaskan setiap fakta riset. Pilih hanya fakta yang memperkuat cerita.
- Cerita menentukan fakta, bukan sebaliknya.

OUTPUT FORMAT:
- Selalu output JSON sesuai struktur yang diminta.
- Pastikan JSON valid dan lengkap.

Sekarang, ikuti instruksi spesifik di setiap permintaan.
`;
  }

  private async saveOutput(output: ScriptOutput, correlationId: string): Promise<void> {
    const dir = path.join(this.outputDir, correlationId);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'script.json'), JSON.stringify(output, null, 2));
  }
}
