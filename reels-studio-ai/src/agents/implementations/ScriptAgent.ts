import { BaseAgent } from '../base/BaseAgent';
import { IAgentContext } from '../contracts/IAgentContext';
import { IAgentMessage } from '../contracts/IAgentMessage';
import { Result, JSON } from '../../core/types';
import { ResearchOutput } from './ResearchAgent';
import { ILLMClient } from '../../infrastructure/llm/ILLMClient';
import { buildLLMChain } from '../../infrastructure/llm/llmChain';
import { getGenre } from '../genre/genreSystem';
import * as fs from 'fs';
import * as path from 'path';

const LLM_TIMEOUT_MS = 300000;

export interface ScriptInput {
  research: ResearchOutput;
  tone?: string;
  targetDuration?: number;
  language?: string;
  platform?: string;
  /** Genre konten (facts/book/psychology/opinion/mythbust/finance). Menentukan struktur & hook naskah. */
  genre?: string;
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
  | 'outro'
  | 'cta'
  | 'context'
  | 'argument'
  | 'counter';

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

interface SelfCriticResult {
  score: number;
  script: ScriptParagraphInput[];
  notes: string[];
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

  public async initialize(context: IAgentContext): Promise<Result<void>> {
    const result = await super.initialize(context);
    this.outputDir = String(context.config['outputDir'] || 'output');
    this.llmClients = buildLLMChain({
      ollamaBaseUrl: String(context.config['ollamaBaseUrl'] || 'http://127.0.0.1:11434'),
      ollamaModel: String(context.config['ollamaModel'] || 'gemma3:12b'),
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
    const lang = input.language || 'id';
    const isReels = input.platform === 'facebook' || input.platform === 'reels';

    // Facebook Reels: much shorter, realistic pace for edge-tts Indonesian
    const targetDuration = input.targetDuration || (isReels ? 30 : 300);
    // Realistic: edge-tts Indonesia ~130 WPM + 20% rate = ~156 WPM = 2.6 wps
    const wordsPerSec = isReels ? 2.0 : 3.5;
    const parasPerSec = isReels ? 0.25 : 0.045;
    const minParas = isReels ? 5 : 12;

    if (isReels) {
      // Reels: skip blueprint & self-critic loop for speed, just do outline + draft
      const outline = await this.generateReelsOutline(research, targetDuration, lang);
      let draft = await this.generateReelsScript(research, outline, targetDuration, lang, input.genre);

      // Apply post-processing and enforcement
      draft = this.applyPostProcessing(draft);
      draft = this.applyEmotionalArc(draft);
      draft = this.enforceRules(draft, research, input.genre);

      const targetWords = Math.round(targetDuration * wordsPerSec);
      const targetParas = Math.max(minParas, Math.round(targetDuration * parasPerSec));
      const genreDef = getGenre(input.genre || (research as unknown as { genre?: string }).genre);
      const spec = genreDef.reelsScriptSpec(lang);
      const factPool = this.buildFactPool(research);
      const specPurposes: ParagraphPurpose[] = spec.blocks.map((b) => this.tagToPurpose(b.tag));
      const normalized = this.normalizeParagraphs(draft, targetWords, targetParas, factPool, specPurposes, lang, genreDef.requiresGrounding, research.topic);

      // Run validation for diagnostics
      const validationNotes = this.validateScript(normalized, research);

      const paragraphs: ScriptParagraph[] = normalized.map((p, idx) => ({
        id: `p_${idx + 1}`,
        voice_text: p.voice_text.trim(),
        estimated_duration: this.calcDuration(p.voice_text, idx, normalized.length),
        purpose: p.purpose,
        emotion: p.emotion,
        hook_strength: p.hook_strength,
        has_rhetorical_question: p.has_rhetorical_question,
        has_pause: p.has_pause,
        stakes: p.stakes,
      }));

      const sections = this.buildSectionsFromParagraphs(paragraphs);
      const scriptText = paragraphs.map((p) => p.voice_text).join(' ');
      const wordCount = scriptText.split(/\s+/).filter(Boolean).length;

      const fullMetadata: ScriptMetadata = {
        agentId: this.id,
        agentVersion: this.version,
        generatedAt: Date.now(),
        processingTimeMs: 0,
        librariesReferenced: [],
        researchSummary: research.researchSummary || research.summary,
        paragraphCount: paragraphs.length,
        selfEditNotes: validationNotes,
      };

      return {
        title: research.topic,
        hook: paragraphs[0]?.voice_text || '',
        sections,
        paragraphs,
        fullScript: scriptText,
        wordCount,
        estimatedDuration: targetDuration,
        tone,
        seoOptimizedTitle: research.topic,
        fluffScore: this.calcFluffScore(scriptText),
        metadata: fullMetadata,
      };
    }

    const blueprint = await this.generateStoryBlueprint(research, lang);
    const outline = await this.generateNarrativeOutline(research, blueprint, targetDuration, lang);
    const draft = await this.generateFullScript(research, blueprint, outline, targetDuration, lang);
    const humanized = await this.humanizeScript(draft, lang);
    const antiRep = await this.antiRepetitionPass(humanized, lang);

    let finalInput = antiRep;
    let selfEditNotes: string[] = [];
    for (let i = 0; i < 3; i++) {
      const result = await this.selfCriticPass(finalInput, lang);
      selfEditNotes = result.notes || [];
      if (result.score >= 9.5) {
        finalInput = result.script;
        break;
      }
      finalInput = result.script;
    }

    // Apply post-processing and enforcement rules before final normalization
    finalInput = this.applyPostProcessing(finalInput);
    finalInput = this.applyEmotionalArc(finalInput);
    finalInput = this.enforceRules(finalInput, research, input.genre);

    // Run validation for diagnostics
    const validationNotes = this.validateScript(finalInput, research);

    // Pad to target duration AFTER all LLM passes and enforcement
    const targetWords = Math.round(targetDuration * wordsPerSec);
    const targetParas = Math.max(minParas, Math.round(targetDuration * parasPerSec));
    const genreDef2 = getGenre(input.genre || (research as unknown as { genre?: string }).genre);
    const spec2 = genreDef2.reelsScriptSpec(lang);
    const factPool2 = this.buildFactPool(research);
    const specPurposes2: ParagraphPurpose[] = spec2.blocks.map((b) => this.tagToPurpose(b.tag));
    finalInput = this.normalizeParagraphs(finalInput, targetWords, targetParas, factPool2, specPurposes2, lang, genreDef2.requiresGrounding, research.topic);

    const paragraphs: ScriptParagraph[] = finalInput.map((p, idx) => ({
      id: `p_${idx + 1}`,
      voice_text: p.voice_text.trim(),
      estimated_duration: this.calcDuration(p.voice_text, idx, finalInput.length),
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

    const sections = this.buildSectionsFromParagraphs(paragraphs);
    const fluffScore = this.calcFluffScore(fullScript);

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
        selfEditNotes: [...selfEditNotes, ...validationNotes],
      },
    };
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
    lang: string
  ): Promise<NarrativeOutline> {
    const systemPrompt = this.getSystemPrompt(lang);
    const userPrompt = `
      Tujuan: buat NarrativeOutline berdasarkan StoryBlueprint.
      Topik: ${research.topic}
      StoryBlueprint:
      ${JSON.stringify(blueprint, null, 2)}

      Target durasi: ${targetDuration} detik.
      Jumlah beat minimal: ${Math.max(12, Math.round(targetDuration / 25))}.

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
    lang: string
  ): Promise<ScriptParagraphInput[]> {
    const systemPrompt = this.getSystemPrompt(lang);
    const targetWords = Math.round(targetDuration * 2.5);
    const targetParas = Math.max(5, Math.round(targetDuration / 25));
    const facts = research.facts?.slice(0, 5).map(f => f.content).join('\n') || '';

    const userPrompt = `
NASKAH VIDEO: "${research.topic}"
TARGET: ${targetWords} kata (${targetDuration} detik)
BAHASA: Indonesia santai, pake "Kita"

STRUKTUR (WAJIB IKUTI URUTAN INI):
[HOOK] → pembuka penasaran
[KONFLIK] → masalah relatable
[PERTANYAAN] → pertanyaan reflektif
[BUKTI] → edukasi, data ilmiah
[TWIST] → kebalikan keyakinan umum
[CONTOH] → cerita nyata, analogi
[INSIGHT] → solusi konkret
[TANTANGAN] → ajakan action
[PENUTUP] + CTA

SETIAP BAGIAN: 1-2 paragraf. Total: 12-20 paragraf.
ALIRAN: Hook → Conflict → Question → Evidence → Twist → Example → Insight → Challenge → Ending.
HARUS: minimal 3 paragraf edukasi (data), minimal 3 paragraf solusi (langkah).

Data riset: ${facts}

OUTPUT: tiap paragraf dipisah "---". MULAI:
    `;
    const response = await this.callLLM(systemPrompt, userPrompt, 0.7);
    return this.parsePlainTextScript(response, targetWords, targetParas);
  }

  // ── Facebook Reels: short-form script generation ─────────────────────

  private async generateReelsOutline(
    research: ResearchOutput,
    targetDuration: number,
    lang: string
  ): Promise<NarrativeOutline> {
    const systemPrompt = `Anda adalah penulis naskah Facebook Reels viral. Gaya: super padat, emosional, scroll-stopping.`;
    const userPrompt = `
      Tujuan: buat outline Reels 30-60 detik untuk topik: ${research.topic}
      Target durasi: ${targetDuration} detik (${Math.round(targetDuration * 2.5)} kata).
      BAHASA: ${lang === 'id' ? '100% Bahasa Indonesia, santai, pake "Kamu"' : 'English casual'}.

      STRUKTUR REELS (WAJIB):
      1. HOOK (0-2 detik) — kalimat SCROLL-STOPPER. Kejutan, pertanyaan, atau angka shocking.
      2. PROBLEM (2-10 detik) — masalah relatable. Bikin orang ngerasa "Ih iya!"
      3. INSIGHT (10-20 detik) — jawaban/pembalasan/revelasi. Data atau analogi.
      4. TIP / TAKEAWAY (20-40 detik) — actionable. Bisa dilakukan HARI INI.
      5. CTA (40-60 detik) — follow, share, tag teman (BUKAN subscribe).

      Output JSON:
      { "beats": [{ "type": "hook|problem|insight|tip|cta", "description": "...", "purpose": "..." }] }
      Maksimal 5 beat. Setiap beat 1-2 kalimat.
    `;
    const response = await this.callLLM(systemPrompt, userPrompt, 0.8);
    return this.safeParseJSON(response, { beats: [
      { type: 'hook', description: 'Pembuka yang bikin penasaran', purpose: 'scroll_stopper' },
      { type: 'problem', description: 'Masalah relatable', purpose: 'engagement' },
      { type: 'insight', description: 'Revelasi / jawaban', purpose: 'value' },
      { type: 'tip', description: 'Tips actionable', purpose: 'takeaway' },
      { type: 'cta', description: 'Ajakan share & follow', purpose: 'conversion' },
    ]});
  }

  private async generateReelsScript(
    research: ResearchOutput,
    _outline: NarrativeOutline,
    targetDuration: number,
    lang: string,
    genre?: string
  ): Promise<ScriptParagraphInput[]> {
    const targetWords = Math.round(targetDuration * 2.0);
    const targetParas = Math.max(3, Math.round(targetDuration * 0.15));

    const genreDef = getGenre(genre || (research as unknown as { genre?: string }).genre);
    const spec = genreDef.reelsScriptSpec(lang);

    // Ambil bukti dari field research yg diwajibkan oleh genre (bukan cuma facts).
    const evidenceText = spec.evidenceFields
      .map((field) => {
        const val = (research as unknown as Record<string, unknown>)[field];
        if (Array.isArray(val)) {
          return (val as Array<{ content?: string; statistic?: string; keyIdea?: string; metaphor?: string }>)
            .map((e) => e.content || e.statistic || e.keyIdea || e.metaphor || '')
            .filter(Boolean)
            .join('\n');
        }
        return '';
      })
      .filter(Boolean)
      .join('\n')
      .slice(0, 1500);

    const isId = lang === 'id';
    const grounded = genreDef.requiresGrounding;
    const toneLine = grounded
      ? (isId
          ? 'Gaya: informatif, objektif, berbasis fakta, tapi tetap catchy & mudah ditangkap. JANGAN pakai gaya "personal / relatable / self-help".'
          : 'Style: informative, objective, fact-based, yet catchy. Do NOT use a "personal / relatable / self-help" tone.')
      : (isId
          ? 'Gaya: personal & relatable, tapi jujur sebagai opini/studi (bukan fakta mutlak).'
          : 'Style: personal & relatable, but honest as opinion/study (not absolute fact).');
    const systemPrompt = isId
      ? `Anda penulis naskah Facebook Reels untuk genre "${genreDef.label}". ${toneLine} Setiap kalimat berdiri sendiri. Patuhi STRUKTUR & ATURAN genre di bawah secara ketat.`
      : `You write Facebook Reels scripts for genre "${genreDef.label}". ${toneLine} Each sentence stands alone. Strictly follow the genre STRUCTURE & RULES below.`;

    const hookLine = spec.hookArchetypes
      .map((h, i) => `${i + 1}. ${h}`)
      .join('\n');

    const structureLine = spec.blocks
      .map((b) => `[${b.tag}] → ${b.instruction}`)
      .join('\n');

    const rulesLine = spec.rules.map((r) => `- ${r}`).join('\n');

    const userPrompt = `
NASKAH REELS: "${research.topic}"
GENRE: ${genreDef.label}
TARGET: ${targetWords} kata (${targetDuration} detik)
BAHASA: ${isId ? 'WAJIB 100% Bahasa Indonesia. TIDAK BOLEH bahasa Inggris sama sekali.' : 'English only.'}

      HOOK WAJIB: gunakan PERSIS salah satu dari daftar berikut (jangan modifikasi, jangan karang sendiri):
      ${hookLine}
      LARANGAN HOOK: jangan pakai pola "Pernah nggak sih kamu merasa..." atau gaya "personal / relatable / self-help" (itu untuk genre psikologi, bukan genre ini).
      
      STRUKTUR REELS (WAJIB persis ${spec.blocks.length} BAGIAN dengan TAG di bawah, JANGAN membuat tag lain selain yang tertulis):
      ${structureLine}

Data riset (WAJIB dipakai, jangan karang di luar ini):
${evidenceText || '(tidak ada data riset — jika genre faktual, tulis "perlu verifikasi" jangan mengarang)'}

ATURAN GENRE:
${rulesLine}

      UMUM:
      - Setiap bagian maksimal 2 kalimat
      - Total ${targetWords} kata
      - Akhiri dengan CTA FB-style (Follow, Share, Tag, Comment — BUKAN subscribe/like)
      - TIDAK ADA kata pengantar. LANGSUNG ke isi.
      - GUNAKAN ${isId ? 'bahasa obrolan sehari-hari, singkatan wajar' : 'conversational language, common contractions'}
      - JIKA kekurangan contoh/data: ulang fakta nyata dari riset di atas atau tulis "perlu verifikasi". JANGAN karang tokoh, kisah, atau "prinsip umum" yang tidak ada di riset.

      OUTPUT: tiap bagian diawali tag [TAG] lalu dipisah "---". MULAI SEKARANG:
    `;
    const response = await this.callLLM(systemPrompt, userPrompt, grounded ? 0.4 : 0.7);
    const parsed = this.parsePlainTextScript(response, targetWords, targetParas);
    // Guard: genre faktual TIDAK BOLEH pakai hook/paragraf gaya self-help/psikologi.
    // Jika LLM mengabaikan instruksi, ganti dengan fakta dari riset.
    if (genreDef.requiresGrounding && parsed.length) {
      const fp = this.buildFactPool(research);
      let fi = 0;
      const nextFact = () => fp.length ? fp[fi++ % fp.length] : research.topic;
      const selfHelp = /pernah nggak sih kamu merasa|kamu nggak sendiri|berusaha keras|disiplin baja|kebiasaan|bikin pusing|rumit dan bikin|merasa.*rumit|tokoh yang berhasil|prinsip fundamental|kisah lain yang|terlalu fokus pada teori|pola yang dialami/i;
      parsed.forEach((p, i) => {
        // Hook tidak lengkap ("Tahukah kamu?" tanpa fakta) → lengkapi dengan fakta.
        if (p.purpose === 'hook' && /^(tahukah kamu\?|did you know\?)\s*$/i.test(p.voice_text.trim())) {
          const fact = nextFact();
          p.voice_text = isId ? `Tahukah kamu? ${fact}` : `Did you know? ${fact}`;
          p.emotion = 'curiosity';
          p.hook_strength = 8;
          p.has_rhetorical_question = true;
          return;
        }
        if (selfHelp.test(p.voice_text)) {
          const fact = nextFact();
          if (i === 0) {
            p.voice_text = isId ? `Tahukah kamu? ${fact}` : `Did you know? ${fact}`;
            p.emotion = 'curiosity';
            p.hook_strength = 8;
            p.has_rhetorical_question = true;
          } else {
            p.voice_text = isId ? `Fakta: ${fact}` : `Fact: ${fact}`;
            p.emotion = 'clarity';
          }
        }
      });
    }
    // Ensure minimum paragraphs for Reels
    if (parsed.length < 3) {
      return [
        { purpose: 'hook', voice_text: `Tahukah kamu? ${research.topic} itu tidak seperti yang kamu kira.`, emotion: 'curiosity', hook_strength: 8, has_rhetorical_question: true, has_pause: false, stakes: 'high' },
        { purpose: 'insight', voice_text: `Yuk simak sampai habis!`, emotion: 'surprise', hook_strength: 5, has_rhetorical_question: false, has_pause: true, stakes: 'medium' },
        { purpose: 'cta', voice_text: `Tag temanmu yang perlu tahu ini!`, emotion: 'urgency', hook_strength: 7, has_rhetorical_question: false, has_pause: false, stakes: 'high' },
      ];
    }
    return parsed;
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
        grouped.push(sentences.slice(i, i + 3).join('. ') + '.');
      }
      if (grouped.length >= 3) return this.toParagraphs(grouped);
      // Last resort
      return [this.makeFallbackParagraph('hook', 'curiosity', [], 0, 'id', false, ''), this.makeFallbackParagraph('cta', 'inspiration', [], 1, 'id', false, '')];
    }
    return this.toParagraphs(raw);
  }

  private toParagraphs(texts: string[]): ScriptParagraphInput[] {
    const labelMap: Record<string, ParagraphPurpose> = {
      'HOOK': 'hook',
      'KONFLIK': 'conflict',
      'PERTANYAAN': 'question',
      'PROBLEM': 'conflict',
      'KONTEKS': 'context',
      'FAKTA': 'evidence',
      'BUKTI': 'evidence',
      'TWIST': 'twist',
      'CONTOH': 'example',
      'INSIGHT': 'insight',
      'TIP': 'insight',
      'TESIS': 'insight',
      'POIN': 'insight',
      'ARGUMEN': 'argument',
      'KONTRAS': 'counter',
      'SINTESIS': 'insight',
      'MASALAH': 'conflict',
      'SHIFT': 'twist',
      'AKSI': 'challenge',
      'KEBENARAN': 'evidence',
      'KENAPA': 'question',
      'DATA': 'evidence',
      'STRATEGI': 'challenge',
      'IMPLIKASI': 'insight',
      'WHY': 'question',
      'TANTANGAN': 'challenge',
      'CTA': 'cta',
      'PENUTUP': 'cta',
    };
    const emotionMap: Record<string, string> = {
      'HOOK': 'curiosity',
      'KONFLIK': 'tension',
      'PROBLEM': 'tension',
      'KONTEKS': 'calm',
      'FAKTA': 'clarity',
      'BUKTI': 'clarity',
      'PERTANYAAN': 'wonder',
      'TWIST': 'surprise',
      'CONTOH': 'hope',
      'INSIGHT': 'empowerment',
      'TIP': 'empowerment',
      'TESIS': 'empowerment',
      'POIN': 'empowerment',
      'ARGUMEN': 'tension',
      'KONTRAS': 'tension',
      'SINTESIS': 'empowerment',
      'MASALAH': 'tension',
      'SHIFT': 'surprise',
      'AKSI': 'determination',
      'KEBENARAN': 'clarity',
      'KENAPA': 'wonder',
      'DATA': 'clarity',
      'STRATEGI': 'determination',
      'IMPLIKASI': 'empowerment',
      'WHY': 'wonder',
      'TANTANGAN': 'determination',
      'CTA': 'urgency',
      'PENUTUP': 'inspiration',
    };

    let detectedBeat = -1; // track last detected beat index
    const beatOrder: ParagraphPurpose[] = ['hook', 'conflict', 'context', 'question', 'evidence', 'twist', 'example', 'insight', 'argument', 'counter', 'challenge', 'cta'];

    const ALL_TAGS = 'HOOK|KONFLIK|KONTEKS|PERTANYAAN|PROBLEM|FAKTA|BUKTI|TWIST|CONTOH|INSIGHT|TIP|TESIS|POIN|ARGUMEN|KONTRAS|SINTESIS|MASALAH|SHIFT|AKSI|KEBENARAN|KENAPA|DATA|STRATEGI|IMPLIKASI|WHY|TANTANGAN|CTA|PENUTUP';

    return texts.map((t) => {
      // Clean up markers
      let clean = t
        .replace(/\[JEDA\s*[\d.]*\s*DETIK\]/gi, '')
        .replace(/\[TYPOGRAPHY:[^\]]*\]/gi, '')
        .trim();
      // Check for section label at start
      const labelMatch = clean.match(new RegExp(`^\\[(${ALL_TAGS})\\]`, 'i'));
      let purpose: ParagraphPurpose;
      if (labelMatch) {
        const label = labelMatch[1].toUpperCase();
        purpose = labelMap[label] || 'hook';
        detectedBeat = beatOrder.indexOf(purpose);
        clean = clean.replace(new RegExp(`^\\[(${ALL_TAGS})\\]\\s*`, 'i'), '').trim();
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

      return {
        voice_text: clean,
        purpose,
        emotion: emotionMap[purpose.toUpperCase()] || 'curiosity',
        hook_strength: Math.min(1, 0.3 + Math.random() * 0.5),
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
      cta: 'Ajakan follow, share, comment',
    };
    return map[purpose] || 'Memperdalam pemahaman penonton';
  }

  private tagToPurpose(tag: string): ParagraphPurpose {
    const t = (tag || '').toUpperCase().trim();
    const map: Record<string, ParagraphPurpose> = {
      HOOK: 'hook', KONFLIK: 'conflict', PERTANYAAN: 'question', PROBLEM: 'conflict',
      KONTEKS: 'context', CONTEXT: 'context', FAKTA: 'evidence', FACT: 'evidence', BUKTI: 'evidence',
      KEBENARAN: 'evidence', TRUTH: 'evidence', EVIDENCE: 'evidence', DATA: 'evidence',
      TWIST: 'twist', SHIFT: 'twist', CONTOH: 'example', EXAMPLE: 'example',
      INSIGHT: 'insight', TIP: 'insight', TESIS: 'insight', THESIS: 'insight',
      POIN: 'insight', POINTS: 'insight', SINTESIS: 'insight', SYNTHESIS: 'insight', IMPLIKASI: 'insight', WHY: 'question',
      ARGUMEN: 'argument', ARGUMENT: 'argument', KONTRAS: 'counter', COUNTER: 'counter',
      MASALAH: 'conflict', AKSI: 'challenge', ACTION: 'challenge', TANTANGAN: 'challenge',
      STRATEGI: 'challenge', STRATEGY: 'challenge', KENAPA: 'question',
      CTA: 'cta', PENUTUP: 'cta',
    };
    return map[t] || 'evidence';
  }

  private buildFactPool(research: any): string[] {
    const out: string[] = [];
    const push = (s?: unknown) => {
      if (typeof s !== 'string') return;
      const t = s.trim();
      if (t.length >= 12 && t.length <= 200) out.push(t);
    };
    const arr = (v: unknown): any[] => (Array.isArray(v) ? (v as any[]) : []);
    arr(research?.statistics).forEach((x: any) => { push(x?.statistic); push(x?.indonesiaData); });
    arr(research?.dataAndStatistics).forEach((x: any) => { push(x?.statistic); push(x?.indonesiaData); });
    arr(research?.facts).forEach((x: any) => push(x?.content));
    arr(research?.historicalEvents).forEach((x: any) => push(x?.content));
    arr(research?.scientificExplanations).forEach((x: any) => push(x?.content));
    arr(research?.expertOpinions).forEach((x: any) => push(x?.keyIdea));
    arr(research?.coreQuestions).forEach((x: any) => push(x?.question));
    arr(research?.keyPoints).forEach((x: any) => push(x?.point));
    return Array.from(new Set(out)).slice(0, 24);
  }

  /**
   * Potong teks di BATAS KALIMAT (titik/!/?), bukan di batas kata,
   * supaya tidak ada kalimat yang terputus di tengah.
   * Jika satu kalimat saja sudah melebihi maxWords, kalimat itu dipertahankan utuh
   * (overflow diperbolehkan) agar tidak terpotong.
   */
  private trimToSentence(text: string, maxWords: number): string {
    const raw = text.match(/[^.!?]+[.!?]+(\s|$)/g) || [text];
    const sentences = raw.map((s) => s.trim()).filter(Boolean);
    if (sentences.length <= 1) return text;
    const kept: string[] = [];
    let count = 0;
    for (const s of sentences) {
      const w = s.split(/\s+/).filter(Boolean).length;
      if (count + w > maxWords && kept.length > 0) break;
      kept.push(s);
      count += w;
    }
    return kept.length ? kept.join(' ') : sentences[0];
  }

  private normalizeParagraphs(
    paras: ScriptParagraphInput[],
    minWords: number,
    minParas: number,
    factPool: string[] = [],
    beatCycleOverride?: ParagraphPurpose[],
    lang: string = 'id',
    grounded: boolean = false,
    topic: string = '',
  ): ScriptParagraphInput[] {
    let cleaned = paras.filter(p => (p.voice_text?.split(/\s+/).filter(Boolean).length || 0) >= 8);

    const beatCycle: ParagraphPurpose[] = beatCycleOverride && beatCycleOverride.length
      ? beatCycleOverride
      : ['hook', 'context', 'evidence', 'insight', 'cta'];
    const emotionCycle = ['curiosity', 'tension', 'wonder', 'clarity', 'surprise', 'hope', 'empowerment', 'urgency', 'inspiration'];

    let variantCounter = 0;
    let maxFallbackIterations = minParas * 3;

    while (cleaned.length < minParas && maxFallbackIterations-- > 0) {
      const purposeIdx = variantCounter % beatCycle.length;
      const purpose = beatCycle[purposeIdx];
      const expectedCount = Math.ceil(cleaned.length / beatCycle.length);
      const currentCount = cleaned.filter(p => p.purpose === purpose).length;
      if (currentCount > expectedCount + 1) {
        variantCounter++;
        continue;
      }
      const emotion = emotionCycle[purposeIdx % emotionCycle.length];
      const fallback = this.makeFallbackParagraph(purpose, emotion, factPool, variantCounter, lang, grounded, topic);
      const isDuplicate = cleaned.some(p => this.textSimilarity(p.voice_text, fallback.voice_text) > 0.7);
      if (!isDuplicate) {
        cleaned.push(fallback);
      }
      variantCounter++;
    }

    // === AGGRESSIVE WORD BUDGET ENFORCEMENT ===
    // Target: minWords words. Hard cap at minWords * 1.3.
    const hardCap = Math.round(minWords * 1.3);
    let totalWords = cleaned.reduce((s, p) => s + (p.voice_text?.split(/\s+/).filter(Boolean).length || 0), 0);

    // Phase 1: Remove excess paragraphs (down to 3 minimum for Reels)
    while (totalWords > hardCap && cleaned.length > 3) {
      const removed = cleaned.pop()!;
      totalWords -= (removed.voice_text?.split(/\s+/).filter(Boolean).length || 0);
    }

    // Phase 2: Trim words from paragraphs (start from last, go backwards)
    if (totalWords > hardCap) {
      for (let i = cleaned.length - 1; i >= 0 && totalWords > hardCap; i--) {
        if (cleaned[i].purpose === 'hook' || cleaned[i].purpose === 'question') continue;
        const words = cleaned[i].voice_text.split(/\s+/);
        const excess = totalWords - hardCap;
        const keep = Math.max(5, words.length - excess - 3);
         if (keep < words.length) {
           cleaned[i].voice_text = this.trimToSentence(cleaned[i].voice_text, keep);
           totalWords = cleaned.reduce((s, p) => s + (p.voice_text?.split(/\s+/).filter(Boolean).length || 0), 0);
         }
      }
    }

    // Phase 3: Overwrite any paragraph still > max allowed per para (potong di batas kalimat)
    const maxPerPara = Math.max(20, Math.round(minWords / Math.max(3, cleaned.length)));
    for (let i = 0; i < cleaned.length; i++) {
      if (cleaned[i].purpose === 'hook' || cleaned[i].purpose === 'question') continue;
      const wc = cleaned[i].voice_text?.split(/\s+/).filter(Boolean).length || 0;
      if (wc > maxPerPara) {
        cleaned[i].voice_text = this.trimToSentence(cleaned[i].voice_text, maxPerPara);
      }
    }
    totalWords = cleaned.reduce((s, p) => s + (p.voice_text?.split(/\s+/).filter(Boolean).length || 0), 0);

    const shortfall = minWords - totalWords;
    if (shortfall > 30 && cleaned.length < minParas + 3) {
      const extra = Math.min(3, Math.ceil(shortfall / 65));
      for (let i = 0; i < extra; i++) {
        const purposeIdx = variantCounter % beatCycle.length;
        const purpose = beatCycle[purposeIdx];
        const fallback = this.makeFallbackParagraph(purpose, emotionCycle[purposeIdx], factPool, variantCounter, lang, grounded, topic);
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

  private makeFallbackParagraph(purpose: ParagraphPurpose, emotion: string, factPool: string[], idx: number, lang: string, grounded: boolean = false, topic: string = ''): ScriptParagraphInput {
    const fact = factPool.length ? factPool[idx % factPool.length] : '';
    const isId = lang === 'id';
    let text: string;
    let stake = this.inferStakes(purpose);
    switch (purpose) {
      case 'hook':
        if (grounded) {
          const h = fact || topic || (isId ? 'fakta mengejutkan ini' : 'this surprising fact');
          text = isId ? `Tahukah kamu? ${h}` : `Did you know? ${h}`;
        } else {
          text = isId ? `Pernah nggak sih kamu merasa ${topic}?` : `Have you ever felt ${topic}?`;
        }
        break;
      case 'context':
        text = fact ? (isId ? `Konteksnya: ${fact}` : `Context: ${fact}`) : (isId ? 'Mari kita lihat konteksnya.' : 'Here is the context.');
        break;
      case 'evidence':
        text = fact ? (isId ? `Fakta: ${fact}` : `Fact: ${fact}`) : (isId ? 'Data ini perlu verifikasi.' : 'This data needs verification.');
        break;
      case 'question':
        text = fact ? (isId ? `Pertanyaannya: ${fact}` : `The question: ${fact}`) : (isId ? 'Apa yang sebenarnya terjadi?' : 'What actually happened?');
        break;
      case 'twist':
        text = fact ? (isId ? `Tapi ternyata: ${fact}` : `But it turns out: ${fact}`) : (isId ? 'Kebenarannya mungkin mengejutkan.' : 'The truth may surprise you.');
        break;
      case 'example':
        text = fact ? (isId ? `Contohnya: ${fact}` : `For example: ${fact}`) : (isId ? 'Mari kita telusuri contohnya.' : 'Let us look at an example.');
        break;
      case 'insight':
        text = fact ? (isId ? `Artinya: ${fact}` : `Which means: ${fact}`) : (isId ? 'Ini penting untuk dipahami.' : 'This is important to understand.');
        break;
      case 'challenge':
        text = fact ? (isId ? `Coba renungkan: ${fact}` : `Consider this: ${fact}`) : (isId ? 'Yuk simak sampai habis.' : 'Watch till the end.');
        break;
      case 'cta':
        text = isId
          ? 'Kalau menarik, follow dan share ke temanmu biar makin banyak yang tahu! Tag juga yang perlu melihat ini.'
          : 'If this was interesting, follow and share with a friend so more people know! Tag someone who needs to see this.';
        break;
      default:
        text = fact || (isId ? 'Tahukah kamu?' : 'Did you know?');
    }
    return {
      voice_text: text,
      purpose: purpose as ParagraphPurpose,
      emotion,
      hook_strength: 0.7,
      has_rhetorical_question: text.includes('?'),
      has_pause: true,
      stakes: stake,
    };
  }

  private async humanizeScript(
    paragraphs: ScriptParagraphInput[],
    lang: string
  ): Promise<ScriptParagraphInput[]> {
    const systemPrompt = this.getSystemPrompt(lang);
    const userPrompt = `
      Tujuan: humanisasi naskah berikut. Ubah agar terdengar seperti obrolan manusia, bukan AI.
      Naskah saat ini (array JSON):
      ${JSON.stringify(paragraphs, null, 2)}

      Aturan humanisasi:
      - Hilangkan frasa robotik: "Selain itu", "Perlu kita ketahui", "Berdasarkan penelitian", "Yang tidak kalah penting", "coba bayangkan", "tentu saja", "perlu diingat bahwa", "lihatlah", "dari sini kita bisa melihat".
      - Ganti dengan transisi kontekstual: "Tapi masalahnya...", "Nah...", "Yang sering gak disadari...", "Di sinilah semuanya berubah...".
      - Setiap paragraf harus membangkitkan citra mental (visual writing).
      - Gunakan pertanyaan retoris dan "Kita" secara alami.
      - Variasikan panjang kalimat dan struktur.
      - Jangan ulangi pembuka paragraf yang sama.

      Output JSON array dengan field yang sama (voice_text, purpose, emotion, hook_strength, has_rhetorical_question, has_pause, stakes).
      Pastikan voice_text sudah dimanusiakan.
    `;
    const response = await this.callLLM(systemPrompt, userPrompt, 0.7);
    const parsed = this.safeParseJSON(response, [] as ScriptParagraphInput[]);
    return parsed;
  }

  private async antiRepetitionPass(
    paragraphs: ScriptParagraphInput[],
    lang: string
  ): Promise<ScriptParagraphInput[]> {
    const systemPrompt = this.getSystemPrompt(lang);
    const userPrompt = `
      Tujuan: periksa dan hilangkan repetisi dalam naskah berikut (array JSON).
      Naskah:
      ${JSON.stringify(paragraphs, null, 2)}

      Deteksi repetisi:
      - kata/frasa yang diulang terlalu sering (threshold > 15% dari total paragraf)
      - pola pembuka kalimat yang sama
      - analogi yang mirip
      - transisi yang sama
      - ide yang diulang

      Jika ditemukan, tulis ulang paragraf yang bermasalah.
      Output JSON array dengan field yang sama.
      Jangan ubah struktur dasar, hanya perbaiki repetisi.
    `;
    const response = await this.callLLM(systemPrompt, userPrompt, 0.7);
    const parsed = this.safeParseJSON(response, [] as ScriptParagraphInput[]);
    return parsed;
  }

  private async selfCriticPass(
    paragraphs: ScriptParagraphInput[],
    lang: string
  ): Promise<SelfCriticResult> {
    const systemPrompt = this.getSystemPrompt(lang);
    const userPrompt = `
      Tujuan: lakukan self-critic terhadap naskah berikut (array JSON) dan tingkatkan.
      Naskah:
      ${JSON.stringify(paragraphs, null, 2)}

      Checklist kritik:
      - Ide berulang?
      - Pembuka paragraf berulang?
      - Transisi berulang?
      - Analogi berulang?
      - Struktur kalimat berulang?
      - Apakah setiap paragraf mengajarkan sesuatu yang baru?
      - Hook cukup kuat?
      - Ending memorable?
      - Bisa dipersingkat 30% tanpa kehilangan esensi?
      - Edukasi: apakah ada minimal 40% paragraf yang memberikan pengetahuan baru (education/solution)?
      - Solusi: apakah penonton bisa melakukan sesuatu setelah nonton video ini?
      - Depth: apakah setiap beat cuma 1 paragraf superficial? Setiap beat harus 2-3 paragraf.

      Berikan skor 0\u201310 (10 = sempurna).
      Jika skor < 9.5, tulis ulang paragraf yang lemah.
      Output JSON:
      {
        "score": 9.5,
        "script": [ ... ],
        "notes": [ "catatan perbaikan", ... ]
      }
      Gunakan skor objektif. Jangan ragu memberi nilai rendah jika masih ada kelemahan.
    `;
    const response = await this.callLLM(systemPrompt, userPrompt, 0.6);
    const parsed = this.safeParseJSON(response, { score: 0, script: [], notes: [] } as SelfCriticResult);
    return parsed;
  }

  private async callLLM(
    systemPrompt: string,
    userPrompt: string,
    temperature = 0.8
  ): Promise<string> {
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
            maxTokens: 8192,
          }),
          LLM_TIMEOUT_MS
        );
        return response.content;
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));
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
      } catch {}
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

  private calcDuration(text: string, index: number, total: number): number {
    const words = text.split(/\s+/).filter(Boolean).length;
    const base = Math.max(8, Math.round(words / 3.5));
    if (index === 0 || index === total - 1) {
      return Math.min(30, Math.max(10, base));
    }
    return Math.min(90, Math.max(18, base));
  }

  private buildSectionsFromParagraphs(paragraphs: ScriptParagraph[]): ScriptSection[] {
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

    // Dedicated CTA section — Facebook style: follow/share/tag/comment
    sections.push({
      type: 'cta',
      title: 'Call to Action',
      content: `Kalau video ini bermanfaat, follow akun ini biar gak ketinggalan konten seru. Share ke temen yang butuh, dan komen pendapat kamu di bawah!`,
      estimatedDuration: 18,
      order: order++,
      confidence: 1.0,
      reasoning: 'CTA: follow, share, comment — Facebook style',
    });

    return sections;
  }

  private generateTitle(research: ResearchOutput): string {
    const topic = research.topic;
    const patterns = [
      `Gak Nyangka! ${topic} Ternyata Gini Caranya`,
      `${topic}: Kamu Selama Ini Salah Paham`,
      `Rahasia ${topic} yang Gak Pernah Diajarin di Sekolah`,
      `Kenapa ${topic} Penting Banget Buat Kamu?`,
      `${topic} Itu Sebenernya SIMPLE, Asal Kamu Tau Caranya`,
      `Cuma 5 Menit! Kamu Paham ${topic} Dari Awal`,
    ];
    return patterns[Math.floor(Math.random() * patterns.length)];
  }

  private optimizeTitleForSEO(title: string, keywords: string[]): string {
    const top = keywords.slice(0, 3).join(' | ');
    return `${title} (${top})`;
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

  private enforceRules(paras: ScriptParagraphInput[], research: ResearchOutput, genre?: string): ScriptParagraphInput[] {
    let result = [...paras];
    const g = getGenre(genre || (research as unknown as { genre?: string }).genre);
    const grounded = g.requiresGrounding;
    const isId = (research.targetLanguage || 'id') === 'id';
    const fp = this.buildFactPool(research);
    let fi = 0;

    // R1: Hook minimal 30 kata — tapi SESUAI genre (faktual = fakta, bukan self-help)
    if (result.length > 0) {
      const hookText = result[0].voice_text;
      const hookWords = hookText.split(/\s+/).filter(Boolean).length;
      if (hookWords < 30) {
        if (grounded) {
          const fact = fp[0] || research.topic;
          result[0].voice_text = isId ? `Tahukah kamu? ${fact}` : `Did you know? ${fact}`;
          result[0].emotion = 'curiosity';
        } else {
          const t = research.topic;
          result[0].voice_text = isId ? `Pernah nggak sih kamu merasa ${t}?` : `Have you ever felt ${t}?`;
          result[0].emotion = 'tension';
        }
      }
    }

    // R1b: Lengkapi SEMUA paragraf hook yang tidak lengkap ("Tahukah kamu?" tanpa fakta),
    // dari mana pun asalnya (LLM maupun fallback).
    result.forEach((p) => {
      if (p.purpose === 'hook' && /^(tahukah kamu\?|did you know\?)\s*$/i.test((p.voice_text || '').trim())) {
        const fact = fp.length ? fp[fi++ % fp.length] : research.topic;
        p.voice_text = isId ? `Tahukah kamu? ${fact}` : `Did you know? ${fact}`;
        p.emotion = 'curiosity';
        p.has_rhetorical_question = true;
      }
    });

    // R2: Global deduplikasi named entities
    const namedEntities: { name: string; paraIdx: number }[] = [];
    const personPattern = /([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,3})/g;
    const orgPattern = /(Universitas\s+[A-Z][a-z]+|Institut\s+[A-Z][a-z]+)/gi;
    const locationPattern = /di\s+(Jakarta|Bandung|Surabaya|Bali|Medan|Yogyakarta|Semarang|Makassar|Palembang|Malang)/gi;

    for (let i = 0; i < result.length; i++) {
      const txt = result[i].voice_text;
      let match;
      while ((match = personPattern.exec(txt)) !== null) {
        const name = match[1].toLowerCase().trim();
        if (name.split(/\s+/).length >= 2 && name.length > 5) {
          namedEntities.push({ name, paraIdx: i });
        }
      }
      while ((match = orgPattern.exec(txt)) !== null) {
        namedEntities.push({ name: match[0].toLowerCase().trim(), paraIdx: i });
      }
      while ((match = locationPattern.exec(txt)) !== null) {
        namedEntities.push({ name: match[1].toLowerCase().trim(), paraIdx: i });
      }
    }

    const entityCount = new Map<string, number[]>();
    for (const ent of namedEntities) {
      if (!entityCount.has(ent.name)) entityCount.set(ent.name, []);
      entityCount.get(ent.name)!.push(ent.paraIdx);
    }

    const mergedParas = new Set<number>();
    for (const [, paraIndices] of entityCount) {
      if (paraIndices.length > 1) {
        const firstIdx = paraIndices[0];
        const dupIndices = paraIndices.slice(1).filter(i => !mergedParas.has(i));
        for (const dupIdx of dupIndices) {
          if (dupIdx === firstIdx || mergedParas.has(dupIdx)) continue;
          mergedParas.add(dupIdx);
          if (grounded) {
            const fact = fp.length ? fp[fi++ % fp.length] : research.topic;
            result[dupIdx].voice_text = isId ? `Fakta: ${fact}` : `Fact: ${fact}`;
            result[dupIdx].emotion = 'clarity';
          } else {
            const templateIdx = dupIdx % 2;
            if (templateIdx === 0) {
              result[dupIdx].voice_text =
                `Kasus menarik lainnya datang dari seorang tokoh yang berhasil mencapai hasil signifikan. ` +
                `Ini menunjukkan bahwa prinsip fundamental bisa diterapkan di berbagai konteks.`;
            } else {
              result[dupIdx].voice_text =
                `Sementara itu, ada kisah lain yang justru mengalami kegagalan karena terlalu fokus pada teori tanpa validasi. ` +
                `Pelajarannya: keberanian untuk gagal dan belajar dari kesalahan lebih penting daripada kecerdasan semata.`;
            }
          }
          result[dupIdx].purpose = 'example';
        }
      }
    }

    // R3: Maksimal 5 prinsip
    const principlePatterns = [
      /hukum\s+\d+/i, /prinsip\s+\d+/i, /strategi\s+\d+/i,
      /pertama|kedua|ketiga|keempat|kelima|keenam/i,
      /langkah\s+\d+/i, /poin\s+\d+/i,
    ];
    const full = result.map(p => p.voice_text).join(' ');
    let totalPoints = 0;
    for (const pattern of principlePatterns) {
      const matches = full.match(pattern);
      if (matches) totalPoints += matches.length;
    }
    const numberedItems = (full.match(/\b\d+\.\s+[A-Z]/g) || []).length;
    totalPoints += numberedItems;

    if (totalPoints > 5) {
      const weakIdx: number[] = [];
      for (let i = result.length - 1; i >= 0; i--) {
        const txt = result[i].voice_text;
        const hasExample = /(misal|contoh|seperti|data|riset|studi|kasus|persen)/i.test(txt);
        const mentionsPrinciple = principlePatterns.some(p => p.test(txt));
        if (mentionsPrinciple && !hasExample && txt.length < 150) {
          weakIdx.push(i);
        }
      }
      const toRemove = Math.max(0, totalPoints - 5);
      for (let r = 0; r < Math.min(toRemove, weakIdx.length); r++) {
        result = result.filter((_, i) => i !== weakIdx[r]);
      }
    }

    // R4: CTA location enforcement
    const ctaPatterns = [
      /like.*subscribe.*comment/i, /jangan lupa like/i, /jangan lupa subscribe/i,
      /pencet.*lonceng/i, /tekan.*subscribe/i,
    ];
    for (let i = 0; i < result.length; i++) {
      const p = result[i];
      const isBodySection = p.purpose !== 'cta' && p.purpose !== 'outro' && p.purpose !== 'hook';
      if (isBodySection) {
        const hasCTA = ctaPatterns.some(pt => pt.test(p.voice_text));
        if (hasCTA) {
          const ctaIdx = result.findIndex(x => x.purpose === 'cta' || x.purpose === 'outro');
          if (ctaIdx >= 0) {
            result[ctaIdx].voice_text = p.voice_text + '\n\n' + result[ctaIdx].voice_text;
          }
          result[i].voice_text = `Tapi yang lebih penting dari sekadar contoh di atas, mari kita lihat bagaimana prinsip ini bisa kamu terapkan langsung.`;
        }
      }
    }

    // R5: Pseudo-outro removal
    const pseudoOutroPatterns = [
      /Nah,\s*itu\s*tadi\s*contoh/i, /Semoga\s*kamu\s*bisa\s*mengambil\s*pelajaran/i,
      /Demikianlah\s*pembahasan/i, /Sekian\s*dulu\s*untuk\s*bagian\s*ini/i,
      /Itu\s*tadi\s*pembahasan\s*tentang/i,
      /Baik,\s*itu\s*tadi/i, /Sekian\s*pembahasan\s*kita/i,
    ];
    for (let i = 0; i < result.length; i++) {
      const p = result[i];
      const isBody = p.purpose !== 'cta' && p.purpose !== 'outro' && p.purpose !== 'hook';
      if (isBody) {
        const hasPseudo = pseudoOutroPatterns.some(pt => pt.test(p.voice_text));
        if (hasPseudo) {
          const cleaned = p.voice_text.replace(
            /(Nah,\s*)?(itu\s*tadi\s*(contoh|pembahasan|penjelasan)[^.]*\.|Semoga[^.]*\.|Demikianlah[^.]*\.|Sekian[^.]*\.)/gi, ''
          ).trim();
          if (cleaned.length > 20) {
            result[i].voice_text = cleaned;
          } else {
            result.splice(i, 1);
            i--;
          }
        }
      }
    }

    // R6: Batasi evidence/kritik ke 3 terkuat
    const evidenceKritikPatterns = [
      /kritik|kontroversi|sisi\s+gelap|kelemahan|dikritik/i,
      /penelitian\s+dari|studi\s+dari|riset\s+dari|universitas|institut/i,
      /menurut\s+(ahli|psikolog|peneliti|dokter|profesor)/i,
      /gagal|kegagalan|kelemahan|keterbatasan/i,
    ];
    const kritikEvidenceParas: { index: number; strength: number }[] = [];
    for (let i = 0; i < result.length; i++) {
      const p = result[i];
      const isEvidenceOrExample = p.purpose === 'evidence' || p.purpose === 'example';
      if (isEvidenceOrExample) {
        const txt = p.voice_text;
        const matchesKritik = evidenceKritikPatterns.some(kp => kp.test(txt));
        if (matchesKritik) {
          let strength = 0;
          if (/(dr\.|prof\.|universitas|institut)/i.test(txt)) strength += 3;
          if (/\d+%|\d+\s*(juta|ribu|miliar|triliun|tahun)/i.test(txt)) strength += 3;
          if (/(studi\s+kasus|contoh|misal|seperti)/i.test(txt)) strength += 2;
          if (txt.length > 100) strength += 1;
          kritikEvidenceParas.push({ index: i, strength });
        }
      }
    }
    if (kritikEvidenceParas.length > 3) {
      kritikEvidenceParas.sort((a, b) => b.strength - a.strength);
      const toRemove = kritikEvidenceParas.slice(3).map(k => k.index).sort((a, b) => b - a);
      for (const idx of toRemove) {
        result.splice(idx, 1);
      }
    }

    // R7: Semantic "twist" vs "transition"
    const transisiPhrases = [
      /sebelum.*masuk.*solusinya/i, /mari\s+kita\s+lihat\s+bagaimana\s+ini\s+diterapkan/i,
      /sekarang.*kita\s+(beralih|lanjut|bahas|lihat)/i,
      /lanjut/i, /selanjutnya/i, /sekarang.*kita.*bahas/i,
    ];
    const twistIngredients = [
      /ternyata|justru|padahal|ironis|kontradiksi|paradoks/i,
      /faktanya|kenyataannya|sebaliknya|kebalikan/i,
      /sisi\s+lain|sudut\s+pandang\s+berbeda/i,
    ];
    for (let i = 0; i < result.length; i++) {
      if (result[i].purpose === 'twist') {
        const txt = result[i].voice_text;
        const isMurniTransisi = transisiPhrases.some(tp => tp.test(txt));
        const hasTwistIngredient = twistIngredients.some(ti => ti.test(txt));
        if (isMurniTransisi && !hasTwistIngredient) {
          result[i].purpose = 'transition' as any;
        } else if (isMurniTransisi && txt.length < 80) {
          if (i + 1 < result.length) {
            result[i + 1].voice_text = txt + ' ' + result[i + 1].voice_text;
            result.splice(i, 1);
          } else {
            result[i].purpose = 'transition' as any;
          }
        }
      }
    }

    return result;
  }

  private validateScript(paras: ScriptParagraphInput[], _research: ResearchOutput): string[] {
    const notes: string[] = [];
    const full = paras.map(p => p.voice_text).join(' ');

    const hookText = paras[0]?.voice_text || '';
    if (/^["""]?(Law|Bab|Pasal|Aturan|Rule)\s*\d+/i.test(hookText)) {
      notes.push('[VALIDATION] Hook dimulai dengan kutipan hukum — seharusnya pain point atau pertanyaan provokatif');
    }

    const fluffPatterns = [
      /Ironisnya,\s*semakin keras/i, /Coba tanya diri sendiri/i,
      /Data dan riset menunjukkan/i, /Yang tidak kalah penting/i,
      /tentu saja/i, /perlu diingat bahwa/i,
    ];
    for (const pattern of fluffPatterns) {
      if (pattern.test(full)) {
        notes.push(`[VALIDATION] Terdeteksi template generik: "${pattern.source}"`);
      }
    }

    const emotions = paras.map(p => p.emotion);
    const uniqueEmotions = new Set(emotions);
    if (uniqueEmotions.size < 3) {
      notes.push(`[VALIDATION] Kurang variasi emosi (hanya ${uniqueEmotions.size} jenis)`);
    }

    let insightRun = 0;
    for (const p of paras) {
      if (p.purpose === 'insight') {
        insightRun++;
        if (insightRun > 3) {
          notes.push('[VALIDATION] Lebih dari 3 paragraf insight berturut-turut');
          break;
        }
      } else {
        insightRun = 0;
      }
    }

    const hookWords = hookText.split(/\s+/).filter(Boolean).length;
    if (hookWords < 30) {
      notes.push(`[VALIDATION] Hook terlalu pendek (${hookWords} kata) — minimal 30 kata`);
    }

    return notes;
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
- Gunakan kata seru alami: "Guys", "Coba deh", "Nah", "Tapi".
- Setiap paragraf 3-7 kalimat. Varian: kalimat pendek (8-12 kata) untuk impact, kalimat panjang (15-30 kata) untuk penjelasan.
- Paragraf hook dan ending boleh pendek (2-4 kalimat). Paragraf isi (edukasi, solusi) harus panjang (5-8 kalimat) dengan data dan contoh konkret.
- Akhiri setiap paragraf dengan "[JEDA 0.5 DETIK]" untuk memberikan ruang bernapas.

LARANGAN:
- Jangan terdengar seperti Wikipedia, blog, makalah penelitian, ChatGPT, atau artikel berita.
- Jangan gunakan: "Selain itu...", "Perlu kita ketahui...", "Berdasarkan penelitian...", "Yang tidak kalah penting...", "coba bayangkan", "tentu saja", "perlu diingat bahwa", "lihatlah", "dari sini kita bisa melihat".
- Ganti dengan transisi kontekstual: "Tapi masalahnya...", "Nah...", "Yang sering gak disadari...", "Di sinilah semuanya berubah...", "Gini sebenernya...", "Yang lebih parahnya...", "Ini dia yang bikin kaget...".

ATURAN EMAS (ENGINES):
1. STORY ENGINE - Identifikasi konflik utama, keyakinan salah, ide besar, transformasi, pertanyaan cerita, dan payoff emosional. Cerita harus punya awal, tengah, dan akhir yang jelas.
2. CURIOSITY ENGINE - Setiap 30\u201345 detik, buka loop rasa penasaran: misteri, kontradiksi, atau pertanyaan tak terduga. Jangan jawab segera. Biarkan penonton bertanya-tanya.
3. HOOK ENGINE - Buka dengan salah satu pola: A) Kontradiksi tak terduga B) Keyakinan salah C) Pain point D) Adegan emosional E) Konsekuensi masa depan.
4. HUMANIZER ENGINE - Tulis ulang setiap paragraf agar terdengar seperti obrolan manusia. Contoh: "Pernah pulang kerja, rebahan tiga jam, tapi tetap capek? Itu burnout."
5. ANALOGY ENGINE - Setiap konsep abstrak harus diubah menjadi analogi visual yang konkret dari kehidupan sehari-hari Indonesia.
6. TRANSITION ENGINE - Jangan pernah pakai transisi standar. Buat transisi yang bergantung pada paragraf sebelumnya.
7. ANTI-REPETITION ENGINE - Scan seluruh naskah. Deteksi pengulangan. Pastikan setiap paragraf membawa sesuatu yang baru.
8. EMOTION ENGINE - Ikuti alur emosi yang dinamis: Rasa ingin tahu \u2192 Kekhawatiran \u2192 Harapan \u2192 Kejutan \u2192 Refleksi \u2192 Inspirasi.
9. RHYTHM ENGINE - Variasikan panjang paragraf dan kalimat. Contoh: 7 kata \u2192 28 kata \u2192 10 kata \u2192 21 kata.
10. STORY ARC ENGINE - Gunakan: Hook \u2192 Konflik \u2192 Pertanyaan \u2192 Bukti \u2192 Twist \u2192 Contoh \u2192 Insight \u2192 Tantangan \u2192 Penutup.
11. VISUAL WRITING ENGINE - Setiap paragraf harus menciptakan gambaran mental.
12. RETENTION ENGINE - Tanyakan: "Apakah menghapus paragraf ini akan mengurangi waktu tonton?"
13. SELF EDITOR - Setelah menulis, lakukan second pass dengan checklist.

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
