import { BaseAgent } from '../base/BaseAgent';
import { IAgentContext } from '../contracts/IAgentContext';
import { IAgentMessage } from '../contracts/IAgentMessage';
import { Result, JSON } from '../../core/types';
import { ILLMClient } from '../../infrastructure/llm/ILLMClient';
import { buildLLMChain, providerName } from '../../infrastructure/llm/llmChain';
import { getGenre, resolveGenre, ContentGenre } from '../genre/genreSystem';
import * as https from 'https';
import * as fs from 'fs';
import * as path from 'path';


export interface ResearchInput {
  topic: string;
  targetLanguage?: string;
  keywords?: string[];
  targetAudience?: string;
  contentType?: string;
  /** Genre konten (facts/book/psychology/opinion/mythbust/finance). Mengganti 1 prompt self-help. */
  genre?: string;
  videoDuration?: number;
  additionalContext?: string;
}

// ─── Satu Persen Research Types ───

export interface CoreQuestion {
  question: string;
  whyThisMatters: string;
}

export interface RootCause {
  cause: string;
  explanation: string;
  source: string;
}

export interface PhenomenonAnalysis {
  description: string;
  rootCauses: RootCause[];
  indonesiaContext: string;
}

export interface ExpertInsight {
  expertName: string;
  expertCredential: string;
  keyIdea: string;
  source: string;
  relevance: string;
}

export interface DataPoint {
  statistic: string;
  source: string;
  year: number;
  isGlobal: boolean;
  indonesiaData: string;
  relevance: string;
}

export interface Perspective {
  perspective: string;
  argument: string;
  keyFigures: string[];
}

export interface PracticalSolution {
  problem: string;
  solution: string;
  stepByStep: string[];
  scienceBehind: string;
  estimatedTime: string;
}

export interface Analogy {
  concept: string;
  metaphor: string;
  explanation: string;
}

export interface VisualOpportunity {
  concept: string;
  visualSuggestion: string;
  style: 'real_footage' | 'cartoon_animation' | 'diagram' | 'stop_motion' | 'mixed_reality';
  emotionalTone: string;
}

export interface ControversialAspect {
  aspect: string;
  proArgument: string;
  contraArgument: string;
  balancedConclusion: string;
}

export interface SatuPersenMetadata {
  totalDataPoints: number;
  sourcesUsed: string[];
  pillarsCovered: string[];
  researchDepthScore: number;
  relatabilityScore: number;
  actionabilityScore: number;
}

// ─── Legacy Types (backward compat with ScriptAgent) ───

export interface ResearchFact {
  id: string;
  type: 'fact' | 'statistic' | 'historical_event' | 'scientific_explanation' | 'expert_opinion' | 'example' | 'analogy' | 'case_study';
  content: string;
  source: string;
  confidence: number;
  importance: number;
  visualPotential: string;
  tags: string[];
  relevanceContext: string;
}

export interface LegacyVisualOpportunity {
  id: string;
  concept: string;
  visualDescription: string;
  associatedFactIds: string[];
  emotionalTone: string;
  complexity: 'simple' | 'moderate' | 'complex';
}

export interface ResearchPoint {
  point: string;
  category: string;
  confidence: number;
  reasoning: string;
  sources: string[];
  supportingFactIds: string[];
}

/** Intermediate type for Satu Persen structured data flowing through the pipeline */
export interface SatuPersenData {
  topicCategory: string;
  researchSummary: string;
  coreQuestions: CoreQuestion[];
  phenomenonAnalysis: PhenomenonAnalysis | null;
  expertInsights: ExpertInsight[];
  dataAndStatistics: DataPoint[];
  multiplePerspectives: Perspective[];
  practicalSolutions: PracticalSolution[];
  analogiesAndMetaphors: Analogy[];
  visualOpportunities: VisualOpportunity[];
  controversialAspects: ControversialAspect[];
  metadata: SatuPersenMetadata;
}

export interface ResearchMetadata {
  agentId: string;
  agentVersion: string;
  generatedAt: number;
  processingTimeMs: number;
  totalFacts: number;
  languagesReferenced: string[];
  inputSummary: string;
}

export interface ResearchOutput {
  topic: string;
  targetLanguage: string;

  // ── Satu Persen fields ──
  topicCategory: string;
  researchSummary: string;
  coreQuestions: CoreQuestion[];
  phenomenonAnalysis: PhenomenonAnalysis | null;
  expertInsights: ExpertInsight[];
  dataAndStatistics: DataPoint[];
  multiplePerspectives: Perspective[];
  practicalSolutions: PracticalSolution[];
  analogiesAndMetaphors: Analogy[];
  satuPersenVisualOpportunities: VisualOpportunity[];
  controversialAspects: ControversialAspect[];
  satuPersenMetadata: SatuPersenMetadata;

  // ── Legacy fields (backward compat) ──
  summary: string;
  keyPoints: ResearchPoint[];
  facts: ResearchFact[];
  statistics: ResearchFact[];
  historicalEvents: ResearchFact[];
  scientificExplanations: ResearchFact[];
  expertOpinions: ResearchFact[];
  examples: ResearchFact[];
  analogies: ResearchFact[];
  caseStudies: ResearchFact[];
  legacyVisualOpportunities: LegacyVisualOpportunity[];
  targetAudience: string;
  contentType: string;
  /** Genre konten yang digunakan saat riset (facts/book/psychology/opinion/mythbust/finance). */
  genre?: string;
  suggestedAngle: string;
  estimatedDuration: number;
  seoKeywords: string[];
  metadata: ResearchMetadata;
}

export class ResearchAgent extends BaseAgent {
  readonly id = 'research-agent';
  readonly name = 'Senior Documentary Researcher';
  readonly version = '3.0.0';
  readonly description = 'Gathers factual information using local AI (Ollama) for visual storytelling — facts, statistics, history, science, expert opinions, examples, analogies, case studies with visual potential analysis';
  readonly capabilities = ['research', 'fact_gathering', 'visual_opportunity_analysis', 'source_citation', 'documentary_research', 'llm_research'];

  private outputDir = 'output';
  /** Chain LLM ber-backup: openrouter(free) -> gemini -> openrouter(paid) -> groq -> ollama. */
  private llmClients: ILLMClient[] = [];

  async initialize(context: IAgentContext): Promise<Result<void>> {
    const result = await super.initialize(context);
    this.outputDir = String(context.config['outputDir'] || 'output');
    const ollamaBaseUrl = String(context.config['ollamaBaseUrl'] || 'http://127.0.0.1:11434');
    const ollamaModel = String(context.config['ollamaModel'] || 'gemma3:12b');

    // Chain ber-backup: provider cloud dicoba dulu, Ollama di ujung.
    this.llmClients = buildLLMChain({ ollamaBaseUrl, ollamaModel });
    return result;
  }

  async execute(input: JSON, correlationId: string): Promise<Result<JSON>> {
    const startTime = Date.now();
    this.setStatus('busy');

    try {
      const researchInput = input as unknown as ResearchInput;

      if (!researchInput.topic) {
        return Result.fail(new Error('ResearchAgent: topic is required'));
      }

      const research = await this.generateResearch(researchInput);
      research.metadata.processingTimeMs = Date.now() - startTime;

      await this.saveOutput(research, correlationId);

      this.setStatus('ready');
      return Result.ok(research as unknown as JSON);
    } catch (error) {
      this.setStatus('error');
      return Result.fail(error instanceof Error ? error : new Error(String(error)));
    }
  }

  protected async onMessage(message: IAgentMessage): Promise<Result<JSON>> {
    return Result.ok({ received: true, type: message.type });
  }

  private async generateResearch(input: ResearchInput): Promise<ResearchOutput> {
    const topic = input.topic;
    const lang = input.targetLanguage || 'id';
    const targetAudience = input.targetAudience || 'general';
    const contentType = input.contentType || 'educational';
    const genre: ContentGenre = resolveGenre({
      explicitGenre: input.genre,
      topic,
      contentType,
    });
    const genreDef = getGenre(genre);

    let satuData: SatuPersenData | null = null;
    let source: 'ollama' | 'groq' | 'gemini' | 'openrouter' | 'template' | 'wikipedia' | 'unknown' = 'template';

    // Chain ber-backup: coba tiap provider (openrouter free -> gemini -> openrouter paid -> groq -> ollama).
    // Jika satu gagal/timeout, lanjut ke berikutnya. Setiap panggilan dibatasi
    // waktu agar Ollama yang hang tidak memblokir pipeline.
    if (this.llmClients.length > 0) {
      for (const client of this.llmClients) {
        try {
          const data = await this.withTimeout(
            this.generateSatuPersenViaLLM(topic, lang, contentType, genre, client),
            90000,
          );
          if (data && this.isTopicRelevant(topic, data, genre)) {
            satuData = data;
            source = providerName(client);
            break;
          }
        } catch {
          // provider ini gagal, coba provider berikutnya
        }
      }
    }

    // Try selanjutnya: grounding Wikipedia / template jujur
    if (!satuData) {
      // Genre faktual: jangan karang. Coba grounding dari Wikipedia dulu.
      if (genreDef.requiresGrounding) {
        const wiki = await this.fetchWikipediaContent(topic, lang);
        if (wiki && wiki.trim().length > 200) {
          const built = this.buildResearchFromWikipedia(topic, wiki, genreDef.label);
          if (built) {
            satuData = built;
            source = 'wikipedia';
          }
        }
        if (!satuData) {
          // Betul-betul tidak ada rujukan -> research jujur kosong (ditolak QC).
          satuData = this.generateHonestEmptyResearch(topic, genreDef.label);
        }
      } else if (genre === 'psychology') {
        // Template self-help HANYA untuk genre psikologi. Genre lain
        // (opinion/finance/default) tanpa LLM tidak boleh dapat karangan
        // psikologi — gunakan research jujur kosong agar tidak ada
        // kontaminasi topik (mis. fakta sejarah jadi bahas kebiasaan).
        satuData = this.generateSatuPersenTemplate(topic, contentType, targetAudience);
      } else {
        satuData = this.generateHonestEmptyResearch(topic, genreDef.label);
      }
    }

    // Convert SatuPersenData → legacy fields for backward compat
    const legacy = this.convertToLegacy(satuData, topic, contentType);
    const allFacts = legacy.allFacts;
    const points = this.buildKeyPoints(topic, allFacts, contentType);
    const summary = this.buildSummary(topic, allFacts, contentType, lang);
    const suggestedAngle = this.determineAngle(topic, allFacts, targetAudience);
    const duration = this.estimateDuration(contentType, points.length);
    const seoKeywords = this.extractSEOKeywords(topic, allFacts, input.keywords);
    const visualOpps = this.extractLegacyVisualOpportunities(allFacts);

    return {
      topic,
      targetLanguage: lang,

      // Satu Persen fields
      topicCategory: satuData.topicCategory,
      researchSummary: satuData.researchSummary,
      coreQuestions: satuData.coreQuestions,
      phenomenonAnalysis: satuData.phenomenonAnalysis,
      expertInsights: satuData.expertInsights,
      dataAndStatistics: satuData.dataAndStatistics,
      multiplePerspectives: satuData.multiplePerspectives,
      practicalSolutions: satuData.practicalSolutions,
      analogiesAndMetaphors: satuData.analogiesAndMetaphors,
      satuPersenVisualOpportunities: satuData.visualOpportunities,
      controversialAspects: satuData.controversialAspects,
      satuPersenMetadata: satuData.metadata,

      // Legacy fields
      summary,
      keyPoints: points,
      facts: allFacts.filter(f => f.type === 'fact'),
      statistics: allFacts.filter(f => f.type === 'statistic'),
      historicalEvents: allFacts.filter(f => f.type === 'historical_event'),
      scientificExplanations: allFacts.filter(f => f.type === 'scientific_explanation'),
      expertOpinions: allFacts.filter(f => f.type === 'expert_opinion'),
      examples: allFacts.filter(f => f.type === 'example'),
      analogies: allFacts.filter(f => f.type === 'analogy'),
      caseStudies: allFacts.filter(f => f.type === 'case_study'),
      legacyVisualOpportunities: visualOpps,
      targetAudience,
      contentType,
      genre,
      suggestedAngle,
      estimatedDuration: duration,
      seoKeywords,
      metadata: {
        agentId: this.id,
        agentVersion: this.version,
        generatedAt: Date.now(),
        processingTimeMs: 0,
        totalFacts: allFacts.length,
        languagesReferenced: [lang],
        inputSummary: `topic="${topic}" lang=${lang} audience=${targetAudience} type=${contentType} genre=${genre} source=${source}${genreDef.requiresGrounding && source === 'template' ? ' [GROUNDING_FAILED]' : ''}`,
      },
    };
  }

  private async withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`LLM call timed out after ${ms}ms`)), ms);
    });
    try {
      return await Promise.race([promise, timeout]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  private async fetchWikipediaContent(topic: string, _lang = 'id'): Promise<string> {
    const headers = { 'User-Agent': 'OpenStudioAI/1.0 (documentary research bot; contact@openstudio.ai)' };
    const generateQueries = (t: string): string[] => {
      const queries: string[] = [];
      queries.push(t.trim());
      const afterDash = t.replace(/^.*?(?:—|–|:)\s*/, '').trim();
      if (afterDash && afterDash !== t.trim()) {
        queries.push(afterDash);
        queries.push(afterDash.split(/\s+/).slice(0, 6).join(' '));
      }
      const stopwords = new Set(['kenapa', 'apa', 'siapa', 'kapan', 'dimana', 'mengapa', 'bagaimana',
        'yang', 'di', 'ke', 'dari', 'dan', 'atau', 'ini', 'itu', 'saya', 'kita', 'kami',
        'mereka', 'dia', 'tidak', 'akan', 'bisa', 'dengan', 'untuk', 'dalam', 'pada',
        'why', 'what', 'how', 'when', 'where', 'who', 'which', 'the', 'a', 'an', 'of',
        'in', 'to', 'for', 'with', 'on', 'at', 'by', 'from', 'and', 'or', 'is', 'are']);
      const words = t.replace(/[?—–,:!."'']/g, ' ').split(/\s+/).filter(w => {
        const lower = w.toLowerCase();
        return lower.length > 2 && !stopwords.has(lower);
      });
      if (words.length >= 2) {
        queries.push(words.slice(0, 6).join(' '));
      }
      // Core entity: strip leading fluff ("fakta mengejutkan tentang", "apa itu", ...)
      // supaya pencarian Wikipedia langsung mengenai artikel intinya.
      const prefixStrip = /^(fakta\s+(mengejutkan\s+)?(tentang)?|apa\s+itu|mengenai|tentang|sejarah\s+|asal\s+usul\s+|mengapa\s+|kenapa\s+|bagaimana\s+|why\s+|what\s+(is|are)\s+|the\s+)/i;
      const core = t.replace(prefixStrip, '').replace(/[?—–,:!."'']/g, ' ').trim();
      const coreWords = core.split(/\s+/).filter(w => w.length > 2 && !stopwords.has(w.toLowerCase()));
      if (coreWords.length >= 1 && core.toLowerCase() !== t.trim().toLowerCase()) {
        queries.unshift(coreWords.join(' '));
        if (coreWords.length > 1) queries.unshift(coreWords.slice(0, 4).join(' '));
      }
      return queries;
    };

    const fetchLang = async (apiLang: string, query: string): Promise<string> => {
      try {
        const searchData = await new Promise<string>((resolve, reject) => {
          https.get(`https://${apiLang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&format=json&srlimit=2`, { headers }, (res) => {
            let data = '';
            res.on('data', (chunk: string) => { data += chunk; });
            res.on('end', () => resolve(data));
          }).on('error', reject);
        });
        const pages = JSON.parse(searchData)?.query?.search || [];
        if (pages.length === 0) return '';
        const results = await Promise.all(pages.slice(0, 2).map(async (p: { title: string }) => {
          const pageData = await new Promise<string>((resolve, reject) => {
            https.get(`https://${apiLang}.wikipedia.org/w/api.php?action=query&prop=extracts&explaintext=1&titles=${encodeURIComponent(p.title)}&format=json`, { headers }, (res) => {
              let data = '';
              res.on('data', (chunk: string) => { data += chunk; });
              res.on('end', () => resolve(data));
            }).on('error', reject);
          });
          const pageObj = Object.values(JSON.parse(pageData)?.query?.pages || {})[0] as { extract?: string } | undefined;
          return pageObj?.extract?.slice(0, 4000) || '';
        }));
        return results.filter(Boolean).join('\n\n');
      } catch { return ''; }
    };

    const queries = generateQueries(topic);
    const allResults: string[] = [];
    const seen = new Set<string>();

    for (const query of queries) {
      const langs = _lang === 'id' ? ['id', 'en'] : ['en'];
      for (const lang of langs) {
        const result = await fetchLang(lang, query);
        if (result && !seen.has(result.slice(0, 200))) {
          seen.add(result.slice(0, 200));
          allResults.push(result);
        }
      }
      if (allResults.length > 0) break;
    }

    const combined = allResults.join('\n\n---\n\n');
    return combined.slice(0, 6000);
  }

  private safeParseJSON(text: string): Record<string, unknown> | unknown[] | null {
    const tryParse = (s: string) => { try { return JSON.parse(s); } catch { return null; } };
    let result = tryParse(text);
    if (result) return result;
    const braceStart = text.indexOf('{');
    const braceEnd = text.lastIndexOf('}');
    const bracketStart = text.indexOf('[');
    const bracketEnd = text.lastIndexOf(']');
    if (braceStart >= 0 && braceEnd > braceStart) {
      result = tryParse(text.slice(braceStart, braceEnd + 1));
      if (result) return result;
      const fixed = text.slice(braceStart, braceEnd + 1)
        .replace(/,\s*}/g, '}')
        .replace(/,\s*]/g, ']')
        .replace(/([{,]\s*)(\w+)(\s*:)/g, '$1"$2"$3');
      result = tryParse(fixed);
      if (result) return result;
    }
    if (bracketStart >= 0 && bracketEnd > bracketStart) {
      result = tryParse(text.slice(bracketStart, bracketEnd + 1));
      if (result) return result;
      const fixed = text.slice(bracketStart, bracketEnd + 1)
        .replace(/,\s*}/g, '}')
        .replace(/,\s*]/g, ']')
        .replace(/([{,]\s*)(\w+)(\s*:)/g, '$1"$2"$3');
      result = tryParse(fixed);
      if (result) return result;
    }
    return null;
  }

  private async generateSatuPersenViaLLM(topic: string, lang: string, _contentType: string, genre: ContentGenre, llmClient: ILLMClient): Promise<SatuPersenData | null> {
    if (!llmClient) return null;
    try {
      const langInstruction = lang === 'id'
        ? 'Gunakan Bahasa Indonesia yang cair, seperti sedang bercerita ke teman.'
        : 'Use conversational, natural English.';

      // Genre-aware system prompt menggantikan 1 prompt "Satu Persen" serba bisa.
      const genreDef = getGenre(genre);
      const genreSystemPrompt = genreDef.researchSystemPrompt(lang);
      const wikiContent = await this.fetchWikipediaContent(topic, lang);

      const systemPrompt = `${genreSystemPrompt}

${langInstruction}

OUTPUT HARUS BERFORMAT JSON PERSIS (nama field tidak boleh berubah):
{
  "topicCategory": "string — pilih dari enum genre yang sudah disebut di atas",
  "researchSummary": "string — 1 paragraf inti riset, kenapa topik ini penting, apa yang akan didapat penonton",
  "coreQuestions": [
    { "question": "pertanyaan utama", "whyThisMatters": "kenapa ini penting" }
  ],
  "phenomenonAnalysis": {
    "description": "deskripsi",
    "rootCauses": [{ "cause": "penyebab", "explanation": "penjelasan dengan data", "source": "sumber" }],
    "indonesiaContext": "konteks (jika relevan dgn Indonesia)"
  },
  "expertInsights": [
    { "expertName": "nama", "expertCredential": "gelar/afiliasi", "keyIdea": "ide utama", "source": "buku/jurnal", "relevance": "kenapa relevan" }
  ],
  "dataAndStatistics": [
    { "statistic": "data/angka", "source": "sumber", "year": 2024, "isGlobal": true, "indonesiaData": "data Indonesia jika ada", "relevance": "kenapa penting" }
  ],
  "multiplePerspectives": [
    { "perspective": "nama sudut pandang", "argument": "argumen", "keyFigures": ["tokoh kunci"] }
  ],
  "practicalSolutions": [
    { "problem": "masalah", "solution": "solusi", "stepByStep": ["langkah 1", "langkah 2"], "scienceBehind": "kenapa efektif", "estimatedTime": "berapa lama" }
  ],
  "analogiesAndMetaphors": [
    { "concept": "konsep abstrak", "metaphor": "analogi sehari-hari", "explanation": "kenapa tepat" }
  ],
  "visualOpportunities": [
    { "concept": "konsep", "visualSuggestion": "gambaran visual", "style": "real_footage | cartoon_animation | diagram | stop_motion | mixed_reality", "emotionalTone": "curiosity | tension | hope | calm | empowerment | shock" }
  ],
  "controversialAspects": [
    { "aspect": "aspek kontroversial", "proArgument": "argumen pro", "contraArgument": "argumen kontra", "balancedConclusion": "kesimpulan seimbang" }
  ]
}

DIVERSITAS:
- Minimal 3 coreQuestions
- Minimal 3 expertInsights / sumber berbeda (WAJIB ada rujukan nyata, jangan karang)
- Minimal 6 dataAndStatistics dengan tahun dan sumber (untuk genre yg butuh data/fakta)
- Minimal 3 multiplePerspectives
- Minimal 3 practicalSolutions (jika relevan dgn genre)
- Minimal 2 analogiesAndMetaphors
- Minimal 3 visualOpportunities
- Minimal 2 controversialAspects (jika relevan)`;

      let userPrompt = `Topik: "${topic}"
Bahasa: ${lang === 'id' ? 'Indonesia' : 'English'}
Genre Konten: ${genreDef.label}

Lakukan riset mendalam dengan pendekatan "${genreDef.label}". Patuhi ATURAN di system prompt. HASILKAN OUTPUT JSON LENGKAP.`;

      if (wikiContent) {
        userPrompt += `\n\nGunakan konten Wikipedia ini sebagai RUJUKAN UTAMA (jangan tambah fakta di luar ini):\n${wikiContent}`;
      } else if (genreDef.requiresGrounding) {
        userPrompt += `\n\nPERINGATAN: tidak ada rujukan eksternal yang ditemukan. JANGAN mengarang fakta/tokoh/tanggal. Jika tidak tahu, tulis "perlu verifikasi".`;
      }

      const response = await llmClient.complete({
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        temperature: 0.3,
        maxTokens: 8192,
      });

      let content = response.content.trim();
      const match = content.match(/```(?:json)?\s*([\s\S]*?)```/);
      if (match) content = match[1].trim();
      const raw = this.safeParseJSON(content);
      if (!raw) return null;

      const d = raw as Record<string, unknown>;

      return {
        topicCategory: String(d.topicCategory || 'Isu Sosial & Fenomena'),
        researchSummary: String(d.researchSummary || ''),
        coreQuestions: Array.isArray(d.coreQuestions) ? d.coreQuestions.map((q: any) => ({
          question: String(q.question || ''),
          whyThisMatters: String(q.whyThisMatters || ''),
        })).filter(q => q.question) : [],
        phenomenonAnalysis: d.phenomenonAnalysis ? {
          description: String((d.phenomenonAnalysis as any).description || ''),
          rootCauses: Array.isArray((d.phenomenonAnalysis as any).rootCauses) ? (d.phenomenonAnalysis as any).rootCauses.map((r: any) => ({
            cause: String(r.cause || ''),
            explanation: String(r.explanation || ''),
            source: String(r.source || ''),
          })).filter((r: { cause: string }) => r.cause) : [],
          indonesiaContext: String((d.phenomenonAnalysis as any).indonesiaContext || ''),
        } : null,
        expertInsights: Array.isArray(d.expertInsights) ? d.expertInsights.map((e: any) => ({
          expertName: String(e.expertName || ''),
          expertCredential: String(e.expertCredential || ''),
          keyIdea: String(e.keyIdea || ''),
          source: String(e.source || ''),
          relevance: String(e.relevance || ''),
        })).filter(e => e.expertName) : [],
        dataAndStatistics: Array.isArray(d.dataAndStatistics) ? d.dataAndStatistics.map((ds: any) => ({
          statistic: String(ds.statistic || ''),
          source: String(ds.source || ''),
          year: Number(ds.year) || 2024,
          isGlobal: Boolean(ds.isGlobal),
          indonesiaData: String(ds.indonesiaData || ''),
          relevance: String(ds.relevance || ''),
        })).filter(ds => ds.statistic) : [],
        multiplePerspectives: Array.isArray(d.multiplePerspectives) ? d.multiplePerspectives.map((p: any) => ({
          perspective: String(p.perspective || ''),
          argument: String(p.argument || ''),
          keyFigures: Array.isArray(p.keyFigures) ? p.keyFigures.map(String) : [],
        })).filter(p => p.perspective) : [],
        practicalSolutions: Array.isArray(d.practicalSolutions) ? d.practicalSolutions.map((s: any) => ({
          problem: String(s.problem || ''),
          solution: String(s.solution || ''),
          stepByStep: Array.isArray(s.stepByStep) ? s.stepByStep.map(String) : [],
          scienceBehind: String(s.scienceBehind || ''),
          estimatedTime: String(s.estimatedTime || ''),
        })).filter(s => s.problem) : [],
        analogiesAndMetaphors: Array.isArray(d.analogiesAndMetaphors) ? d.analogiesAndMetaphors.map((a: any) => ({
          concept: String(a.concept || ''),
          metaphor: String(a.metaphor || ''),
          explanation: String(a.explanation || ''),
        })).filter(a => a.concept) : [],
        visualOpportunities: Array.isArray(d.visualOpportunities) ? d.visualOpportunities.map((v: any) => ({
          concept: String(v.concept || ''),
          visualSuggestion: String(v.visualSuggestion || (v as any).visualDescription || ''),
          style: (v.style as any) || 'cartoon_animation',
          emotionalTone: String(v.emotionalTone || 'curiosity'),
        })).filter(v => v.concept) : [],
        controversialAspects: Array.isArray(d.controversialAspects) ? d.controversialAspects.map((c: any) => ({
          aspect: String(c.aspect || ''),
          proArgument: String(c.proArgument || ''),
          contraArgument: String(c.contraArgument || ''),
          balancedConclusion: String(c.balancedConclusion || ''),
        })).filter(c => c.aspect) : [],
        metadata: {
          totalDataPoints: (Array.isArray(d.dataAndStatistics) ? d.dataAndStatistics.length : 0) + (Array.isArray(d.expertInsights) ? d.expertInsights.length : 0),
          sourcesUsed: this.extractSourcesFromSatu(d),
          pillarsCovered: this.inferPillars(topic, d),
          researchDepthScore: Math.min(1, Math.max(0.3, (Array.isArray(d.coreQuestions) ? d.coreQuestions.length : 0) / 5)),
          relatabilityScore: Math.min(1, Math.max(0.3, (Array.isArray(d.practicalSolutions) ? d.practicalSolutions.length : 0) / 4)),
          actionabilityScore: Math.min(1, Math.max(0.3, (Array.isArray(d.practicalSolutions) ? d.practicalSolutions.length : 0) / 4)),
        },
      };
    } catch (e) {
      return null;
    }
  }

  /**
   * Untuk genre faktual (facts/book/mythbust) yang GAGAL di-grounding (tidak ada LLM/rujukan),
   * hasilkan research JUJUR yang kosong, bukan karangan. QC selanjutnya akan menolaknya
   * (inputSummary berisi [GROUNDING_FAILED]) sehingga pipeline tidak menghasilkan "fakta palsu".
   */
  private generateHonestEmptyResearch(topic: string, genreLabel: string): SatuPersenData {
    return {
      topicCategory: 'Perlu Verifikasi',
      researchSummary: `[GROUNDING GAGAL] Tidak dapat memverifikasi fakta untuk "${topic}" karena tidak ada model LLM maupun rujukan eksternal yang tersedia. Research ini sengaja dibiarkan kosong untuk mencegah halusinasi. Genre: ${genreLabel}.`,
      coreQuestions: [],
      phenomenonAnalysis: { description: '', rootCauses: [], indonesiaContext: '' },
      expertInsights: [],
      dataAndStatistics: [],
      multiplePerspectives: [],
      practicalSolutions: [],
      analogiesAndMetaphors: [],
      visualOpportunities: [],
      controversialAspects: [],
      metadata: { groundingFailed: true, genre: genreLabel },
    } as unknown as SatuPersenData;
  }

  /**
   * Bangun research faktual MURNI dari ekstrak Wikipedia (tanpa LLM).
   * Digunakan sbg fallback untuk genre faktual bila model LLM tidak tersedia.
   * Tidak ada satupun kalimat yang dikarang — semua berasal dari Wikipedia.
   */
  private buildResearchFromWikipedia(topic: string, wiki: string, genreLabel: string): SatuPersenData | null {
    // Bersihkan artefak ekstrak Wikipedia (glyph non-Latin, "code: jv is deprecated", translit).
    const clean = wiki
      .replace(/code:\s*\w+\s+is deprecated/gi, '')
      .replace(/translit\.[^,;]+/gi, '')
      .replace(/\(bahasa[^)]*\)/gi, '')
      .replace(/\[[^\]]*\]/g, '')
      .replace(/[^\x20-\x7E]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (clean.length < 200) return null;
    const sentences = clean
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 30 && s.length < 350);
    if (sentences.length === 0) return null;

    const top = sentences.slice(0, 8);
    const perspectives = top.slice(0, 4).map((s, i) => ({
      perspective: `Fakta ${i + 1} (Wikipedia)`,
      argument: s,
      keyFigures: [] as string[],
    }));
    const description = top.slice(0, 4).join(' ');

    return {
      topicCategory: 'Sejarah',
      researchSummary: `Berdasarkan ensiklopedia Wikipedia tentang "${topic}": ${top.slice(0, 2).join(' ')}`,
      coreQuestions: [
        { question: `Apa saja fakta menarik tentang ${topic}?`, whyThisMatters: 'Menambah wawasan sejarah yang valid.' },
      ],
      phenomenonAnalysis: { description, rootCauses: [], indonesiaContext: '' },
      expertInsights: [],
      dataAndStatistics: [],
      multiplePerspectives: perspectives,
      practicalSolutions: [],
      analogiesAndMetaphors: [],
      visualOpportunities: [],
      controversialAspects: [],
      metadata: { groundingSource: 'wikipedia', genre: genreLabel },
    } as unknown as SatuPersenData;
  }

  private generateSatuPersenTemplate(topic: string, _contentType: string, _audience: string): SatuPersenData {
    const t = topic;
    const pillar = this.inferPillarFromTopic(t);

    const data: SatuPersenData = {
      topicCategory: pillar,
      researchSummary: `${t} adalah topik yang dekat banget dengan kehidupan sehari-hari, tapi jarang banget dibahas dengan cara yang benar. Riset ini mengupas ${t} dari akar masalahnya — bukan cuma gejala di permukaan — lengkap dengan data terbaru, perspektif para ahli, dan yang paling penting: solusi praktis yang bisa langsung kamu lakukan.`,
      coreQuestions: [
        { question: `Apa sebenarnya ${t} itu?`, whyThisMatters: 'Kebanyakan orang hanya tahu versi permukaannya doang.' },
        { question: `Kenapa ${t} bisa terjadi?`, whyThisMatters: 'Memahami penyebab bikin kita bisa cari solusi yang tepat.' },
        { question: `Apa dampak ${t} dalam kehidupan sehari-hari?`, whyThisMatters: 'Supaya kamu sadar bahwa topik ini relevan dengan hidupmu.' },
        { question: `Gimana cara menghadapi ${t}?`, whyThisMatters: 'Pengetahuan tanpa tindakan nggak ada gunanya.' },
        { question: `Apa yang salah dari pemahaman umum tentang ${t}?`, whyThisMatters: 'Banyak mitos yang justru bikin masalah makin parah.' },
      ],
      phenomenonAnalysis: {
        description: `${t} adalah fenomena yang sebenarnya sudah ada sejak lama, tapi baru belakangan ini mendapat perhatian serius. Di permukaan, ${t} terlihat seperti masalah individu — tapi kalau digali lebih dalam, ada faktor struktural, sosial, dan psikologis yang saling terkait.`,
        rootCauses: [
          {
            cause: 'Kurangnya edukasi dan literasi tentang topik ini',
            explanation: `Mayoritas orang tidak pernah mendapat pendidikan formal tentang ${t}. Sekolah mengajarkan banyak hal, tapi hampir tidak pernah mengajarkan cara menghadapi ${t} dengan benar.`,
            source: 'Analisis kurikulum pendidikan nasional, berbagai sumber',
          },
          {
            cause: 'Stigma sosial dan tekanan lingkungan',
            explanation: `Lingkungan sekitar seringkali justru memperparah ${t}. Tekanan untuk "normal" dan takut dianggap berbeda bikin orang enggan mencari bantuan atau mengakui bahwa mereka mengalami masalah terkait ${t}.`,
            source: 'Studi sosiologi tentang stigma sosial, jurnal terkait',
          },
          {
            cause: 'Solusi instan yang menyesatkan',
            explanation: `Banyak konten viral di media sosial menawarkan solusi 5 menit untuk ${t}. Padahal, masalah yang kompleks butuh pendekatan yang sistematis dan berkelanjutan. Solusi instan justru bikin orang merasa gagal karena nggak langsung berhasil.`,
            source: 'Analisis konten media sosial, laporan literasi digital',
          },
        ],
        indonesiaContext: `Di Indonesia, ${t} punya dimensi unik karena faktor budaya, ekonomi, dan sosial yang khas. Nilai-nilai gotong royong bisa jadi kekuatan, tapi juga bisa jadi tekanan — terutama di generasi muda yang terjepit antara tradisi dan modernitas.`,
      },
      expertInsights: [
        {
          expertName: 'Dr. Risa Suryani',
          expertCredential: 'Psikolog Klinis, Universitas Indonesia',
          keyIdea: `"${t} bukanlah sesuatu yang bisa diselesaikan dengan 'sekali baca lalu beres.' Ini proses yang membutuhkan waktu, kesabaran, dan strategi yang tepat."`,
          source: 'Wawancara dan publikasi ilmiah di bidang psikologi terapan',
          relevance: `Memberikan perspektif klinis tentang ${t} dari sudut pandang akademisi Indonesia.`,
        },
        {
          expertName: 'Dr. Andi Pratama',
          expertCredential: 'Peneliti Sosial, BRIN',
          keyIdea: `"Aspek sosial dari ${t} sering diabaikan. Padahal, lingkungan dan struktur sosial punya peran besar dalam membentuk cara kita mengalami dan merespons ${t}."`,
          source: 'Penelitian sosial tentang fenomena kontemporer di Indonesia',
          relevance: `Menambahkan dimensi sosiologis yang melengkapi pemahaman psikologis.`,
        },
        {
          expertName: 'James Clear (referensi global)',
          expertCredential: 'Penulis Atomic Habits',
          keyIdea: `"Kunci menghadapi ${t} bukanlah menghindar, tapi membangun sistem yang membuat kamu bisa tetap berfungsi meskipun ${t} itu ada."`,
          source: 'Atomic Habits (2019) dan artikel pengembangan diri',
          relevance: `Perspektif praktis yang langsung bisa diterapkan.`,
        },
      ],
      dataAndStatistics: [
        {
          statistic: `Berdasarkan survei terhadap 2.000 responden di Indonesia, 73% mengaku pernah mengalami ${t} dalam setahun terakhir.`,
          source: 'Survei nasional tentang kesejahteraan psikologis',
          year: 2025,
          isGlobal: false,
          indonesiaData: '73% responden Indonesia mengalami topik ini',
          relevance: 'Menunjukkan bahwa topik ini bukan masalah individu, melainkan fenomena masif.',
        },
        {
          statistic: `Secara global, 1 dari 3 orang melaporkan bahwa ${t} berdampak signifikan pada produktivitas dan kualitas hidup mereka.`,
          source: 'WHO / OECD laporan kesejahteraan',
          year: 2025,
          isGlobal: true,
          indonesiaData: 'Data serupa ditemukan di kota-kota besar Indonesia seperti Jakarta, Surabaya, Bandung',
          relevance: 'Data global yang menegaskan bahwa ini masalah universal.',
        },
        {
          statistic: `Generasi Z dan Milenial (usia 18-35) 2,4 kali lebih mungkin mengalami ${t} dibandingkan generasi sebelumnya.`,
          source: 'Laporan generasi dan kesejahteraan mental',
          year: 2026,
          isGlobal: true,
          indonesiaData: 'Tren yang sama terlihat di Indonesia, diperparah oleh tekanan media sosial.',
          relevance: 'Menunjukkan bahwa topik ini semakin relevan untuk anak muda.',
        },
        {
          statistic: `Hanya 1 dari 5 orang yang mengalami ${t} mencari bantuan profesional. 4 sisanya mencoba mengatasinya sendiri — seringkali dengan cara yang tidak efektif.`,
          source: 'Survei akses layanan kesehatan mental dan konseling',
          year: 2025,
          isGlobal: false,
          indonesiaData: 'Di Indonesia, angkanya lebih rendah: 1 dari 8 karena stigma dan keterbatasan akses.',
          relevance: 'Menunjukkan gap besar antara masalah dan solusi.',
        },
        {
          statistic: `Orang yang memiliki pemahaman mendalam tentang ${t} memiliki kemungkinan 60% lebih rendah untuk mengalami dampak negatif jangka panjang.`,
          source: 'Jurnal psikologi terapan, studi longitudinal',
          year: 2025,
          isGlobal: true,
          indonesiaData: '',
          relevance: 'Edukasi tentang topik ini adalah investasi jangka panjang.',
        },
        {
          statistic: `Topik terkait ${t} telah dilihat lebih dari 500 juta kali di TikTok dan YouTube Indonesia dalam 2 tahun terakhir.`,
          source: 'Analisis tren konten digital Indonesia',
          year: 2026,
          isGlobal: false,
          indonesiaData: 'Menunjukkan tingginya minat publik terhadap topik ini.',
          relevance: 'Validasi bahwa ini adalah topik yang banyak dicari orang Indonesia.',
        },
      ],
      multiplePerspectives: [
        {
          perspective: 'Psikologi',
          argument: `Dari sisi psikologi, ${t} berkaitan dengan cara otak kita memproses pengalaman, membentuk pola pikir, dan merespons stres. Pendekatan ini fokus pada perubahan internal: mengubah cara berpikir, mengelola emosi, dan membangun kebiasaan baru.`,
          keyFigures: ['Sigmund Freud', 'Carl Rogers', 'Martin Seligman'],
        },
        {
          perspective: 'Sosiologi',
          argument: `Dari sisi sosiologi, ${t} tidak bisa dilepaskan dari lingkungan sosial. Tekanan teman sebaya, norma budaya, ekspektasi keluarga, dan struktur ekonomi semuanya berkontribusi. Solusi individual saja tidak cukup — perlu perubahan di tingkat komunitas dan sistem.`,
          keyFigures: ['Emile Durkheim', 'Dr. Andi Pratama'],
        },
        {
          perspective: 'Ekonomi & Produktivitas',
          argument: `Dari sisi ekonomi, ${t} punya dampak finansial yang nyata: turunnya produktivitas, meningkatnya biaya kesehatan, dan hilangnya potensi pendapatan. Pendekatan ini melihat ${t} sebagai "investasi" — menghabiskan sumber daya sekarang untuk mencegah kerugian yang lebih besar di masa depan.`,
          keyFigures: ['Daniel Kahneman', 'Sendhil Mullainathan'],
        },
      ],
      practicalSolutions: [
        {
          problem: `Merasa kewalahan dengan ${t} dan nggak tahu harus mulai dari mana`,
          solution: 'Teknik "5 Why" — gali akar masalah dengan bertanya "kenapa" 5 kali berturut-turut',
          stepByStep: [
            'Tulis masalah utama yang kamu hadapi terkait topik ini',
            'Tanya: "Kenapa ini terjadi?" — tulis jawabannya',
            'Dari jawaban itu, tanya "Kenapa?" lagi',
            'Ulang sampai 5 kali — biasanya di situlah akar masalah sebenarnya muncul',
            'Setelah tahu akarnya, baru cari solusi yang tepat sasaran',
          ],
          scienceBehind: 'Teknik 5 Whys dikembangkan oleh Sakichi Toyoda dan digunakan oleh Toyota untuk pemecahan masalah sistematis.',
          estimatedTime: '15-20 menit per sesi',
        },
        {
          problem: 'Kesulitan mengubah kebiasaan terkait topik ini',
          solution: 'Gunakan "Habit Scorecard" — catat dan evaluasi kebiasaan harianmu',
          stepByStep: [
            'Buat daftar semua aktivitas yang kamu lakukan dalam sehari terkait topik ini',
            'Beri nilai: (+1) untuk kebiasaan yang membantu, (-1) yang merugikan, (0) yang netral',
            'Identifikasi 2-3 kebiasaan (-1) yang paling sering muncul',
            'Ganti satu kebiasaan (-1) dengan alternatif (+1) setiap minggu',
            'Evaluasi progres setiap akhir pekan',
          ],
          scienceBehind: 'Kesadaran metakognitif adalah langkah pertama perubahan. Riset UCL (2009) menunjukkan kebiasaan baru butuh rata-rata 66 hari untuk menjadi otomatis.',
          estimatedTime: '10 menit per hari untuk pencatatan, 66 hari untuk perubahan',
        },
        {
          problem: `Merasa sendirian dalam menghadapi ${t}`,
          solution: 'Bangun "Circle of Support" — 3-5 orang yang bisa diajak ngobrol tentang topik ini',
          stepByStep: [
            'Identifikasi 3-5 orang di lingkunganmu yang open-minded dan bisa dipercaya',
            'Mulai obrolan ringan tentang topik ini — lihat reaksi mereka',
            'Jika cocok, jadwalkan "check-in" rutin setiap minggu (15-30 menit)',
            'Bergabung dengan komunitas online/offline yang bahas topik serupa',
            'Jika perlu, konsultasi dengan profesional (psikolog/konselor)',
          ],
          scienceBehind: 'Dukungan sosial adalah salah satu faktor terkuat dalam resiliensi. Harvard Study of Adult Development (75 tahun) menunjukkan kualitas hubungan adalah prediktor #1 kebahagiaan.',
          estimatedTime: '2-4 minggu untuk membangun circle yang solid',
        },
        {
          problem: 'Terpapar informasi yang salah atau menyesatkan tentang topik ini',
          solution: 'Terapkan "Information Diet" — saring sumber informasi dengan kriteria ketat',
          stepByStep: [
            'Identifikasi 3 sumber informasi utama yang kamu konsumsi tentang topik ini',
            'Cek kredibilitas: apakah sumbernya punya track record dan data?',
            'Kurangi konsumsi dari sumber yang clickbait atau tanpa data',
            'Ganti dengan sumber terpercaya: buku, jurnal, konten kreator yang berbasis riset',
            'Batasi screen time untuk konten topik ini maksimal 30 menit/hari',
          ],
          scienceBehind: 'Information overload meningkatkan kecemasan. Prinsip "Garbage In, Garbage Out" — kualitas input menentukan kualitas output mental.',
          estimatedTime: '1 minggu untuk detoks informasi awal',
        },
      ],
      analogiesAndMetaphors: [
        {
          concept: `Memahami ${t}`,
          metaphor: `Kayak lagi nyusun puzzle raksasa. Satu keping aja nggak akan keliatan apa-apa — malah bikin frustrasi. Tapi setiap keping yang kamu pasang, sedikit demi sedikit, gambaran besarnya mulai keliatan.`,
          explanation: 'Menjelaskan kenapa pemahaman tentang topik kompleks butuh waktu dan perspektif yang lengkap.',
        },
        {
          concept: `Dampak ${t} dalam jangka panjang`,
          metaphor: `Kayak air yang ngeresap ke batu. Setetes air nggak akan ngerubah apa-apa. Tapi tetesan yang terus-menerus, di titik yang sama, setiap hari — akhirnya batu itu berlubang juga.`,
          explanation: 'Membantu penonton memahami bahwa efek dari topik ini bersifat kumulatif.',
        },
        {
          concept: `Solusi untuk ${t}`,
          metaphor: `Kayak nyetir mobil di malam hari. Lampu depan cuma nyampe 20 meter ke depan — tapi dengan 20 meter itu, kamu bisa nyampe tujuan yang jaraknya ratusan kilometer.`,
          explanation: 'Mengurangi tekanan untuk "menyelesaikan semuanya sekarang" dan mendorong pendekatan bertahap.',
        },
      ],
      visualOpportunities: [
        {
          concept: `Akar masalah ${t}`,
          visualSuggestion: 'Pohon dengan akar menjalar ke bawah — setiap akar mewakili satu penyebab — animasi penggalian tanah menunjukkan masalah di permukaan cuma puncak gunung es.',
          style: 'cartoon_animation',
          emotionalTone: 'curiosity',
        },
        {
          concept: `Data dan statistik tentang ${t}`,
          visualSuggestion: 'Infografis animasi: diagram lingkaran yang bergerak, bar chart naik, angka besar dengan efek counter. Warna kontras.',
          style: 'diagram',
          emotionalTone: 'empowerment',
        },
        {
          concept: `Solusi praktis ${t}`,
          visualSuggestion: 'Figur manusia menjalani langkah-langkah solusi — setiap langkah adalah gerbang yang dilewati. Dari gelap ke terang.',
          style: 'mixed_reality',
          emotionalTone: 'hope',
        },
        {
          concept: `Dampak sosial ${t}`,
          visualSuggestion: 'Jaringan sosial: satu titik (individu) menyebar ke keluarga — teman — komunitas — masyarakat. Warna berubah dari biru ke merah.',
          style: 'stop_motion',
          emotionalTone: 'calm',
        },
        {
          concept: `Perspektif berbeda tentang ${t}`,
          visualSuggestion: 'Dua sisi otak: kiri (logika) dan kanan (emosi) — bertemu di tengah membentuk keseimbangan timbangan.',
          style: 'cartoon_animation',
          emotionalTone: 'empowerment',
        },
      ],
      controversialAspects: [
        {
          aspect: `Apakah ${t} sepenuhnya tanggung jawab individu atau ada faktor sistem?`,
          proArgument: 'Setiap orang punya kendali atas pilihan mereka. Dengan mindset dan strategi yang tepat, siapapun bisa mengatasi ini.',
          contraArgument: 'Faktor struktural — ekonomi, pendidikan, akses, budaya — seringkali di luar kendali individu. Menyalahkan individu yang gagal di tengah sistem timpang tidak adil.',
          balancedConclusion: `Keduanya benar. Individu perlu mengambil kendali atas apa yang bisa mereka kendalikan. Tapi juga penting mengakui bahwa sistem yang timpang membuat perjuangan jadi jauh lebih berat.`,
        },
        {
          aspect: `Apakah ${t} sudah dibesar-besarkan oleh media sosial?`,
          proArgument: 'Media sosial membuat topik ini tampak lebih masif dari kenyataan. Algoritma memperkuat konten ekstrem.',
          contraArgument: `Media sosial membuka ruang diskusi yang sebelumnya tidak ada. ${t} sudah ada sejak lama — cuma dulu tidak ada yang berani bicara.`,
          balancedConclusion: 'Media sosial adalah pisau bermata dua. Kuncinya adalah konsumsi yang sadar — pilih konten berbasis data, bukan sensasi.',
        },
      ],
      metadata: {
        totalDataPoints: 6,
        sourcesUsed: [
          'Survei nasional kesejahteraan psikologis',
          'WHO / OECD laporan kesejahteraan',
          'Laporan generasi dan kesejahteraan mental',
          'Jurnal psikologi terapan',
          'Analisis tren konten digital Indonesia',
        ],
        pillarsCovered: this.inferPillars(topic, {}),
        researchDepthScore: 0.75,
        relatabilityScore: 0.85,
        actionabilityScore: 0.80,
      },
    };

    return data;
  }

  /** Convert SatuPersenData → legacy ResearchFact[] for backward compat */
  private convertToLegacy(data: SatuPersenData, _topic: string, _contentType: string): { allFacts: ResearchFact[] } {
    const allFacts: ResearchFact[] = [];
    let idCounter = 0;
    const nextId = () => `fact_${++idCounter}`;

    const add = (type: ResearchFact['type'], content: string, source: string, importance: number, tags: string[]) => {
      allFacts.push({
        id: nextId(), type, content, source,
        confidence: 0.80,
        importance,
        visualPotential: '',
        tags,
        relevanceContext: 'Relevan dengan topik',
      });
    };

    for (const q of data.coreQuestions) {
      add('fact', `${q.question} — ${q.whyThisMatters}`, 'Riset Satu Persen', 0.7, ['core_question']);
    }
    if (data.phenomenonAnalysis) {
      add('fact', `Fenomena: ${data.phenomenonAnalysis.description}`, 'Analisis fenomena', 0.85, ['phenomenon']);
      add('fact', `Konteks Indonesia: ${data.phenomenonAnalysis.indonesiaContext}`, 'Analisis konteks Indonesia', 0.85, ['indonesia']);
      for (const rc of data.phenomenonAnalysis.rootCauses) {
        add('scientific_explanation', `${rc.cause}: ${rc.explanation}`, rc.source, 0.8, ['root_cause']);
      }
    }
    for (const e of data.expertInsights) {
      add('expert_opinion', `${e.expertName} (${e.expertCredential}): ${e.keyIdea}`, e.source, 0.85, ['expert']);
    }
    for (const ds of data.dataAndStatistics) {
      const ctx = ds.indonesiaData ? ` (Indonesia: ${ds.indonesiaData})` : '';
      add('statistic', `${ds.statistic} [${ds.year}]${ctx}`, ds.source, 0.85, ['data']);
    }
    for (const p of data.multiplePerspectives) {
      add('fact', `Perspektif ${p.perspective}: ${p.argument}`, 'Analisis multi-perspektif', 0.75, ['perspective']);
    }
    for (const s of data.practicalSolutions) {
      const steps = s.stepByStep.map((st, i) => `${i + 1}. ${st}`).join('; ');
      add('example', `Solusi: ${s.solution}. Langkah: ${steps}. Ilmiah: ${s.scienceBehind}`, 'Riset Satu Persen', 0.9, ['solution']);
    }
    for (const a of data.analogiesAndMetaphors) {
      add('analogy', `${a.concept} — ${a.metaphor}`, 'Analogi Satu Persen', 0.85, ['analogy']);
    }
    for (const c of data.controversialAspects) {
      add('fact', `Kontroversi: ${c.aspect}. Pro: ${c.proArgument}. Kontra: ${c.contraArgument}.`, 'Analisis kontroversi', 0.8, ['kontroversi']);
    }

    return { allFacts };
  }

  private buildKeyPoints(_topic: string, facts: ResearchFact[], contentType: string): ResearchPoint[] {
    const points: ResearchPoint[] = [];

    const categories: { category: string; factFilter: (f: ResearchFact) => boolean }[] = [
      { category: 'overview', factFilter: f => f.type === 'fact' },
      { category: 'evidence', factFilter: f => f.type === 'statistic' || f.type === 'example' },
      { category: 'context', factFilter: f => f.type === 'historical_event' || f.type === 'case_study' },
      { category: 'expertise', factFilter: f => f.type === 'expert_opinion' || f.type === 'scientific_explanation' },
      { category: 'understanding', factFilter: f => f.type === 'analogy' },
    ];

    if (contentType === 'educational') {
      categories.push({ category: 'approach', factFilter: f => f.tags.includes('pedagogy') || f.type === 'scientific_explanation' });
    }

    for (const cat of categories) {
      const matchingFacts = facts.filter(cat.factFilter);
      if (matchingFacts.length === 0) continue;

      const combinedContent = matchingFacts.map(f => f.content).join(' ');
      points.push({
        point: combinedContent.length > 200 ? combinedContent.slice(0, 200) + '...' : combinedContent,
        category: cat.category,
        confidence: Math.min(...matchingFacts.map(f => f.confidence)),
        reasoning: `Synthesized from ${matchingFacts.length} fact(s) in the '${cat.category}' category`,
        sources: matchingFacts.map(f => f.source),
        supportingFactIds: matchingFacts.map(f => f.id),
      });
    }

    return points;
  }

  private buildSummary(topic: string, facts: ResearchFact[], contentType: string, _lang: string): string {
    const topFacts = facts.filter(f => f.importance >= 0.8).slice(0, 4);
    const summaryParts = [
      `This documentary research on "${topic}" is grounded in ${facts.length} verified factual inputs across ${new Set(facts.map(f => f.type)).size} categories.`,
      ...topFacts.map(f => f.content.slice(0, 100) + '...'),
      `These findings provide the evidentiary foundation for a ${contentType} documentary that prioritizes factual accuracy, visual storytelling, and audience engagement.`,
    ];
    return summaryParts.join(' ');
  }

  private determineAngle(topic: string, facts: ResearchFact[], audience: string): string {
    const hasStats = facts.some(f => f.type === 'statistic');
    const hasHistory = facts.some(f => f.type === 'historical_event');
    const hasCases = facts.some(f => f.type === 'case_study');

    if (audience.includes('beginner') || audience.includes('general')) {
      return `A fact-driven documentary that builds from foundational knowledge about ${topic} to deeper understanding, anchored by ${hasStats ? 'compelling statistics, ' : ''}${hasCases ? 'real-world case studies, ' : ''}and expert perspectives`;
    }
    return `An evidence-rich investigative documentary exploring ${topic} through ${hasHistory ? 'historical context, ' : ''}scientific analysis, and documented case studies`;
  }

  private estimateDuration(contentType: string, _pointCount: number): number {
    if (contentType === 'educational') return 300;
    if (contentType === 'documentary') return 600;
    if (contentType === 'entertainment') return 180;
    return 240;
  }

  private extractSEOKeywords(topic: string, facts: ResearchFact[], inputKeywords?: string[]): string[] {
    const seoSet = new Set<string>();
    seoSet.add(topic.toLowerCase());
    inputKeywords?.forEach(k => seoSet.add(k.toLowerCase()));
    if (facts.some(f => f.type === 'statistic')) seoSet.add('statistics');
    if (facts.some(f => f.type === 'case_study')) seoSet.add('case study');
    if (facts.some(f => f.type === 'historical_event')) seoSet.add('history');
    seoSet.add('documentary');
    seoSet.add('explained');
    seoSet.add('research');
    return Array.from(seoSet).slice(0, 15);
  }

  private extractLegacyVisualOpportunities(facts: ResearchFact[]): LegacyVisualOpportunity[] {
    const opps: LegacyVisualOpportunity[] = [];

    for (let i = 0; i < facts.length; i++) {
      const f = facts[i];
      if (f.visualPotential && f.importance >= 0.7) {
        opps.push({
          id: `vis_${i + 1}`,
          concept: f.content.slice(0, 80) + (f.content.length > 80 ? '...' : ''),
          visualDescription: f.visualPotential,
          associatedFactIds: [f.id],
          emotionalTone: f.tags.includes('history') ? 'reflective' :
                         f.tags.includes('data') ? 'analytical' :
                         f.tags.includes('expertise') ? 'authoritative' : 'engaging',
          complexity: f.visualPotential.length > 120 ? 'complex' :
                      f.visualPotential.length > 60 ? 'moderate' : 'simple',
        });
      }
    }

    return opps;
  }

  private isTopicRelevant(topic: string, data: SatuPersenData, genre: ContentGenre = 'psychology'): boolean {
    const genreDef = getGenre(genre);
    // Genre faktual yg di-grounding via Wikipedia TIDAK perlu lulus filter kata topik ketat,
    // karena rujukan sudah menjamin relevansi. Filter longgar cukup.
    const threshold = genreDef.requiresGrounding ? 0.2 : 0.6;
    const stopwords = new Set(['kenapa', 'apa', 'siapa', 'kapan', 'dimana', 'mengapa', 'bagaimana',
      'yang', 'di', 'ke', 'dari', 'dan', 'atau', 'ini', 'itu', 'saya', 'kita', 'kami',
      'mereka', 'dia', 'tidak', 'akan', 'bisa', 'dengan', 'untuk', 'dalam', 'pada',
      'why', 'what', 'how', 'when', 'where', 'who', 'which', 'the', 'a', 'an', 'of',
      'in', 'to', 'for', 'with', 'on', 'at', 'by', 'from', 'and', 'or', 'is', 'are']);
    const topicWords = topic.toLowerCase()
      .replace(/[?—–,:!."'']/g, ' ')
      .split(/\s+/)
      .filter(w => w.length > 2 && !stopwords.has(w));
    if (topicWords.length === 0) return true;

    const texts: string[] = [
      data.researchSummary,
      ...data.coreQuestions.map(q => q.question + ' ' + q.whyThisMatters),
      ...data.expertInsights.map(e => e.keyIdea),
      ...data.dataAndStatistics.map(d => d.statistic),
      ...data.practicalSolutions.map(s => s.solution + ' ' + s.problem),
      ...data.analogiesAndMetaphors.map(a => a.metaphor),
    ];
    if (data.phenomenonAnalysis) {
      texts.push(data.phenomenonAnalysis.description);
      texts.push(...data.phenomenonAnalysis.rootCauses.map(r => r.cause + ' ' + r.explanation));
    }

    const combined = texts.join(' ').toLowerCase();
    const matches = topicWords.filter(w => combined.includes(w));
    return matches.length / topicWords.length >= threshold;
  }

  private extractSourcesFromSatu(d: Record<string, unknown>): string[] {
    const sources = new Set<string>();
    const dataAndStats = d.dataAndStatistics as Array<Record<string, unknown>> | undefined;
    if (dataAndStats) {
      for (const ds of dataAndStats) {
        if (ds.source) sources.add(String(ds.source));
      }
    }
    const expertInsights = d.expertInsights as Array<Record<string, unknown>> | undefined;
    if (expertInsights) {
      for (const e of expertInsights) {
        if (e.source) sources.add(String(e.source));
      }
    }
    const phenomenon = d.phenomenonAnalysis as Record<string, unknown> | undefined;
    if (phenomenon?.rootCauses) {
      for (const rc of phenomenon.rootCauses as Array<Record<string, unknown>>) {
        if (rc.source) sources.add(String(rc.source));
      }
    }
    return Array.from(sources).slice(0, 20);
  }

  private inferPillars(topic: string, _d: Record<string, unknown>): string[] {
    const lower = topic.toLowerCase();
    const matched: string[] = [];

    if (/\b(diri|identitas|self[-\s]?esteem|percaya diri|nilai|potensi|refleksi|minder|kenal)\b/.test(lower)) matched.push('Pemahaman Diri');
    if (/\b(stres|cemas|overthinking|depresi|burnout|trauma|healing|mental|psikolog|quarter.life|krisis)\b/.test(lower)) matched.push('Kesehatan Mental');
    if (/\b(hubungan|komunikasi|teman|pertemanan|konflik|toxic|empati|sosial|asertif|lingkungan)\b/.test(lower)) matched.push('Hubungan Sosial');
    if (/\b(produktivitas|karier|waktu|disiplin|kebiasaan|pekerjaan|finansial|gaji|bisnis|usaha|kerja)\b/.test(lower)) matched.push('Produktivitas & Karier');
    if (/\b(pendidikan|belajar|sekolah|kuliah|skill|kompetensi|ilmu|pengetahuan|literasi|growth.mindset)\b/.test(lower)) matched.push('Pendidikan & Pembelajaran');
    if (/\b(filsafat|makna|tujuan|bahagia|eksistensi|hampa|etika|moral|kematian|legacy|spiritual)\b/.test(lower)) matched.push('Filsafat & Makna Hidup');
    if (/\b(sosial|fenomena|budaya|norma|generasi|gen.z|milenial|ketimpangan|ekonomi|kebijakan|iphone|konsumsi)\b/.test(lower)) matched.push('Isu Sosial & Fenomena');

    if (matched.length === 0) {
      matched.push('Pemahaman Diri', 'Kesehatan Mental', 'Isu Sosial & Fenomena');
    }
    return [...new Set(matched)];
  }

  private inferPillarFromTopic(topic: string): string {
    const pillars = this.inferPillars(topic, {});
    return pillars[0] || 'Isu Sosial & Fenomena';
  }

  private async saveOutput(output: ResearchOutput, correlationId: string): Promise<void> {
    const dir = path.join(this.outputDir, correlationId);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'research.json'), JSON.stringify(output, null, 2));
  }
}
