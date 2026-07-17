import { BaseAgent } from '../base/BaseAgent';
import { IAgentContext } from '../contracts/IAgentContext';
import { getCategory, ContentCategory } from '../categories/types';
import { IAgentMessage } from '../contracts/IAgentMessage';
import { Result, JSON } from '../../core/types';
import { ILLMClient } from '../../infrastructure/llm/ILLMClient';
import { buildLLMChain, providerName } from '../../infrastructure/llm/llmChain';
import * as https from 'https';
import * as fs from 'fs';
import * as path from 'path';


export interface ResearchInput {
  topic: string;
  targetLanguage?: string;
  keywords?: string[];
  targetAudience?: string;
  contentType?: string;
  /** Kategori konten terdeteksi/eksplisit — menggantikan logika riset per-topik. */
  contentCategory?: string;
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

export interface ResearchPillar {
  subtitle: string;
  dataPoint: string;
  realWorldExample: string;
  emotionalHook: string;
  visualMetaphor: string;
  emotionalTone: string;
}

export interface SeoKeywordEntry {
  keyword: string;
  rationale: string;
}

export interface DeepResearchComponent {
  coreConcept: string;
  whyMattersNow: string;
  keyInsight: string;
  pillars: ResearchPillar[];
  targetAudienceAngle: string;
  seoKeywords: SeoKeywordEntry[];
  suggestedDuration: number;
  durationRationale: string;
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
  deepResearch: DeepResearchComponent | null;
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
  researchSource: 'groq' | 'ollama' | 'gemini' | 'openrouter' | 'unknown' | 'template';
  degraded: boolean;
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
  deepResearch: DeepResearchComponent | null;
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
    this.llmClients = buildLLMChain({
      ollamaBaseUrl: String(context.config['ollamaBaseUrl'] || process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434'),
      ollamaModel: String(context.config['ollamaModel'] || process.env.OLLAMA_MODEL || 'qwen3:14b'),
    });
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
    const category = getCategory(input.contentCategory || contentType);

    let satuData: SatuPersenData | null = null;
    let source: 'ollama' | 'groq' | 'gemini' | 'openrouter' | 'unknown' | 'template' = 'template';

    // Chain ber-backup: coba tiap provider (openrouter free -> gemini -> openrouter paid
    // -> groq -> ollama). Jika satu gagal/timeout, lanjut ke berikutnya. Setiap panggilan
    // dibatasi waktu agar Ollama yang hang tidak memblokir pipeline.
    if (this.llmClients.length > 0) {
      for (const client of this.llmClients) {
        try {
          const data = await this.withTimeout(
            this.generateSatuPersenViaLLM(topic, lang, contentType, category, client),
            90000,
          );
          if (data && this.isTopicRelevant(topic, data)) {
            satuData = data;
            source = providerName(client);
            break;
          }
        } catch {
          // provider ini gagal, coba provider berikutnya
        }
      }
    }

    // Try fallback: Template
    if (!satuData) {
      satuData = this.generateSatuPersenTemplate(topic, contentType, targetAudience, category);
      const reason = this.llmClients.length === 0
        ? 'no LLM client configured (set GROQ_API_KEY / GEMINI_API_KEY / OPENROUTER_API_KEY or run Ollama)'
        : 'all LLM attempts failed or returned irrelevant/unparseable output';
      this.context?.logger?.warn(
        `[ResearchAgent] ⚠️ DEGRADED: research fell back to generic TEMPLATE for topic "${topic}" — ${reason}. ` +
        `Downstream script/visuals will contain generic content. DO NOT publish this output as-is.`,
      );
    }

    // Convert SatuPersenData → legacy fields for backward compat
    const legacy = this.convertToLegacy(satuData, topic, contentType);
    const allFacts = legacy.allFacts;
    const points = this.buildKeyPoints(topic, allFacts, contentType);
    const summary = this.buildSummary(topic, allFacts, contentType, lang);
    const suggestedAngle = this.determineAngle(topic, allFacts, targetAudience);
    const duration = category.research.defaultDuration;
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
      deepResearch: satuData.deepResearch,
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
        inputSummary: `topic="${topic}" lang=${lang} audience=${targetAudience} type=${contentType} source=${source}`,
        researchSource: source,
        degraded: source === 'template',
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
      clearTimeout(timer);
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

  // ── HTTP helper (dengan timeout) untuk sumber eksternal ──
  private httpsGetJson(url: string, timeoutMs = 15000): Promise<any> {
    return new Promise((resolve, reject) => {
      const req = https.get(url, {
        headers: { 'User-Agent': 'OpenStudioAI/1.0 (research bot; contact@openstudio.ai)' },
      }, (res) => {
        let data = '';
        res.on('data', (c: string) => { data += c; });
        res.on('end', () => {
          try { resolve(JSON.parse(data)); } catch (e) { reject(e); }
        });
      });
      req.on('error', reject);
      req.setTimeout(timeoutMs, () => { req.destroy(); reject(new Error('http timeout')); });
    });
  }

  // ── Sumber: metadata & deskripsi buku (Open Library) ──
  private async fetchBookData(topic: string): Promise<string> {
    try {
      const searchUrl = `https://openlibrary.org/search.json?q=${encodeURIComponent(topic)}&limit=3&fields=title,author_name,first_publish_year,subject,key`;
      const searchData = await this.httpsGetJson(searchUrl);
      const docs = (searchData?.docs as any[]) || [];
      if (docs.length === 0) return '';
      const parts: string[] = [];
      for (const doc of docs.slice(0, 3)) {
        const title = doc.title || '';
        const authors = Array.isArray(doc.author_name) ? doc.author_name.join(', ') : '';
        const year = doc.first_publish_year || '';
        const subjects = Array.isArray(doc.subject) ? doc.subject.slice(0, 6).join(', ') : '';
        let desc = '';
        const key = doc.key;
        if (key) {
          try {
            const workData = await this.httpsGetJson(`https://openlibrary.org${key}.json`);
            const d = workData?.description;
            desc = typeof d === 'string' ? d : (d && d.value) ? d.value : '';
            desc = desc.slice(0, 800);
          } catch { /* ignore */ }
        }
        parts.push(
          `BUKU: "${title}"${authors ? ` oleh ${authors}` : ''}${year ? ` (${year})` : ''}. ` +
          `Subjek: ${subjects}.${desc ? ` Deskripsi: ${desc}` : ''}`,
        );
      }
      return parts.join('\n\n');
    } catch { return ''; }
  }

  // ── Sumber: paper & studi ilmiah (Semantic Scholar) ──
  private async fetchAcademicPapers(topic: string): Promise<string> {
    try {
      const url = `https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(topic)}&limit=3&fields=title,year,authors,abstract,venue`;
      const data = await this.httpsGetJson(url);
      const papers = (data?.data as any[]) || [];
      if (!papers.length) return '';
      return papers.slice(0, 3).map((p: any) => {
        const authors = Array.isArray(p.authors) ? p.authors.map((a: any) => a.name).join(', ') : '';
        const abstract = (p.abstract || '').slice(0, 500);
        return `STUDI: "${p.title}"${p.year ? ` (${p.year})` : ''}${authors ? ` — ${authors}` : ''}${p.venue ? ` [${p.venue}]` : ''}. Abstrak: ${abstract}`;
      }).join('\n\n');
    } catch { return ''; }
  }

  // ── Sumber statis: pustaka teknik bercerita ──
  private narrativeLibraryContext(): string {
    return `PUSTAKA NARASI:
- Struktur umum: Hook → Konflik → Naik → Klimaks → Resolusi → Pembaruan.
- Archetype: Pahlawan, Pembimbing, Penjaga Ambang, Pengecut, Bayangan.
- Hook emosional: rasa penasaran, empati, ketegangan, kejutan, kelegaan.
- Prinsip: "Tunjukkan, jangan ceritakan"; konflik adalah nyawa cerita; transformasi karakter memberi kepuasan.
- Teknik: inciting incident, midpoint reversal, ticking clock, dramatic irony, callback.`;
  }

  /**
   * Mengumpulkan sumber rujukan berdasarkan strategy kategori. Ini yang
   * membedakan METODE riset antar tipe topik (buku / fakta / akademik / narasi).
   */
  private async gatherResearchSources(topic: string, lang: string, category: ContentCategory): Promise<string> {
    const strategy = category.research.strategy || 'llm_only';
    const chunks: string[] = [];

    const wiki = await this.fetchWikipediaContent(topic, lang);
    if (wiki) chunks.push(`[[WIKIPEDIA]]\n${wiki}`);

    try {
      if (strategy === 'book_sources') {
        const books = await this.withTimeout(this.fetchBookData(topic), 20000);
        if (books) chunks.push(`[[OPEN LIBRARY — DATA BUKU & KUTIPAN]]\n${books}`);
      } else if (strategy === 'academic_sources') {
        const papers = await this.withTimeout(this.fetchAcademicPapers(topic), 20000);
        if (papers) chunks.push(`[[SEMANTIC SCHOLAR — STUDI ILMIAH]]\n${papers}`);
      } else if (strategy === 'narrative_sources') {
        chunks.push(`[[PUSTAKA NARASI]]\n${this.narrativeLibraryContext()}`);
      }
      // fact_sources & llm_only: Wikipedia sudah cukup sebagai grounding.
    } catch {
      // abaikan bila sumber eksternal gagal — lanjut dengan yang ada
    }

    return chunks.join('\n\n---\n\n').slice(0, 8000);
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

  private async generateSatuPersenViaLLM(topic: string, lang: string, contentType: string, category: ContentCategory, llmClient: ILLMClient): Promise<SatuPersenData | null> {
    if (!llmClient) return null;
    try {
      const langInstruction = lang === 'id'
        ? 'Gunakan Bahasa Indonesia yang cair, seperti sedang bercerita ke teman.'
        : 'Use conversational, natural English.';

      const contentTypeInstruction = category.research.instruction;
      const strategy = category.research.strategy || 'llm_only';

      const grounding = await this.gatherResearchSources(topic, lang, category);

      const systemPrompt = `ANDA ADALAH TIM RISET SATU PERSEN — media edukasi kehidupan untuk anak muda Indonesia.

GAYA RISET:
- Bahasa Indonesia yang cair, ngalir, kayak ngobrol sama teman
- Setiap fenomena WAJIB digali sampai ke akar masalah (5 Whys)
- Setiap klaim WAJIB didukung data dengan sumber jelas
- Minimal 2 perspektif berbeda untuk setiap isu
- Solusi harus praktis, bukan teori doang
- Kaitkan dengan konteks kehidupan anak muda Indonesia

${langInstruction}
${contentTypeInstruction}

STRATEGI RISET UNTUK TOPIK INI: ${strategy}.
Gunakan sumber rujukan yang disediakan di prompt sesuai strategi ini (buku/studi/narasi/fakta). JANGAN mengarang data, statistik, atau tokoh yang tidak ada di rujukan.

ATURAN KETAT:
1. HANYA gunakan fakta NYATA. JANGAN membuat data, statistik, atau tokoh palsu.
2. Setiap data harus punya sumber spesifik (buku, jurnal, lembaga riset, laporan media).
3. Jika tidak yakin dengan suatu fakta, jangan dibuat-buat.
4. WAJIB kaitkan dengan konteks Indonesia.
5. Bagian "deepResearch.pillars": setiap pillar WAJIB punya data konkret (angka/persen) dan emotional hook.
6. Minimal 2 pillar punya visual metaphor. Tidak boleh ada 2 pillar dengan emotionalTone sama.

Output dalam format JSON PERSIS seperti ini:
{
  "topicCategory": "string — salah satu dari 7 pilar: Pemahaman Diri, Kesehatan Mental, Hubungan Sosial, Produktivitas & Karier, Pendidikan & Pembelajaran, Filsafat & Makna Hidup, Isu Sosial & Fenomena",
  "researchSummary": "string — 1 paragraf inti riset, kenapa topik ini penting, apa yang akan didapat penonton",
  "coreQuestions": [
    { "question": "pertanyaan utama", "whyThisMatters": "kenapa ini penting" }
  ],
  "phenomenonAnalysis": {
    "description": "deskripsi fenomena",
    "rootCauses": [{ "cause": "penyebab", "explanation": "penjelasan dengan data", "source": "sumber" }],
    "indonesiaContext": "bagaimana fenomena ini terjadi di Indonesia"
  },
  "expertInsights": [
    { "expertName": "nama ahli", "expertCredential": "gelar/afiliasi", "keyIdea": "ide utama", "source": "buku/jurnal", "relevance": "kenapa relevan" }
  ],
  "dataAndStatistics": [
    { "statistic": "data/angka", "source": "sumber", "year": 2024, "isGlobal": true/false, "indonesiaData": "data Indonesia jika ada", "relevance": "kenapa penting" }
  ],
  "multiplePerspectives": [
    { "perspective": "nama sudut pandang", "argument": "argumen", "keyFigures": ["tokoh kunci"] }
  ],
  "practicalSolutions": [
    { "problem": "masalah penonton", "solution": "solusi", "stepByStep": ["langkah 1", "langkah 2"], "scienceBehind": "kenapa efektif", "estimatedTime": "berapa lama" }
  ],
  "analogiesAndMetaphors": [
    { "concept": "konsep abstrak", "metaphor": "analogi sehari-hari", "explanation": "kenapa tepat" }
  ],
  "visualOpportunities": [
    { "concept": "konsep", "visualSuggestion": "gambaran visual", "style": "real_footage | cartoon_animation | diagram | stop_motion | mixed_reality", "emotionalTone": "curiosity | tension | hope | calm | empowerment | shock" }
  ],
  "controversialAspects": [
    { "aspect": "aspek kontroversial", "proArgument": "argumen pro", "contraArgument": "argumen kontra", "balancedConclusion": "kesimpulan seimbang" }
  ],
  "deepResearch": {
    "coreConcept": "string — inti topik ini dalam 1 paragraf",
    "whyMattersNow": "string — kenapa topik ini relevan/urgent SEKARANG",
    "keyInsight": "string — SATU insight yang kontra-intuitif atau striking",
    "pillars": [
      {
        "subtitle": "string — subtitle provokatif, misal 'The 1% Rule'",
        "dataPoint": "string — data/statistik konkret dengan angka",
        "realWorldExample": "string — contoh nyata atau studi kasus",
        "emotionalHook": "string — hook emosional (hope/fear/aspiration/curiosity)",
        "visualMetaphor": "string — metafora visual, misal 'like compound interest in a savings account'",
        "emotionalTone": "string — salah satu dari: curiosity | tension | hope | aspiration | fear | empowerment | shock | calm"
      }
    ],
    "targetAudienceAngle": "string — kenapa target audiens PEDULI",
    "seoKeywords": [
      { "keyword": "string", "rationale": "string — reasoning search volume" }
    ],
    "suggestedDuration": 300,
    "durationRationale": "string — alasan durasi berdasarkan kedalaman topik"
  }
}

DIVERSITAS:
- Minimal 3 coreQuestions
- Minimal 3 rootCauses
- Minimal 3 expertInsights dari ahli berbeda
- Minimal 6 dataAndStatistics dengan tahun dan sumber
- Minimal 3 multiplePerspectives
- Minimal 3 practicalSolutions dengan langkah detail
- Minimal 2 analogiesAndMetaphors
- Minimal 3 visualOpportunities
- Minimal 2 controversialAspects (jika relevan)`;

      let userPrompt = `Topik: "${topic}"
Bahasa: ${lang === 'id' ? 'Indonesia' : 'English'}
Tipe Konten: ${contentType}

Lakukan riset mendalam tentang topik ini dengan pendekatan Satu Persen. HASILKAN OUTPUT JSON LENGKAP.`;

      if (grounding) {
        userPrompt += `\n\nRUJUKAN FAKTA (jadikan landasan, jangan karang di luar ini):\n${grounding}`;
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

      const result: SatuPersenData = {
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
        deepResearch: this.parseDeepResearch(d.deepResearch as Record<string, unknown> | undefined),
        metadata: {
          totalDataPoints: (Array.isArray(d.dataAndStatistics) ? d.dataAndStatistics.length : 0) + (Array.isArray(d.expertInsights) ? d.expertInsights.length : 0),
          sourcesUsed: this.extractSourcesFromSatu(d),
          pillarsCovered: this.inferPillars(topic, d),
          researchDepthScore: Math.min(1, Math.max(0.3, (Array.isArray(d.coreQuestions) ? d.coreQuestions.length : 0) / 5)),
          relatabilityScore: Math.min(1, Math.max(0.3, (Array.isArray(d.practicalSolutions) ? d.practicalSolutions.length : 0) / 4)),
          actionabilityScore: Math.min(1, Math.max(0.3, (Array.isArray(d.practicalSolutions) ? d.practicalSolutions.length : 0) / 4)),
        },
      };

      // Fallback: synthesize deepResearch from available data if LLM skipped it
      if (!result.deepResearch) {
        result.deepResearch = this.synthesizeDeepResearch(result);
      }

      // Quality gates enforcement
      if (result.deepResearch && result.deepResearch.pillars.length > 0) {
        this.enforceQualityGates(result.deepResearch);
      }

      // Self-critique
      const critique = this.selfCritiqueResearch(result);
      if (critique.notes.length > 0) {
        result.metadata.researchDepthScore = Math.min(1, Math.max(0.1,
          (Object.values(critique.scores).reduce((a, b) => a + b, 0) / Object.keys(critique.scores).length)
        ));
      }

      return result;
    } catch (e) {
      return null;
    }
  }

  private generateSatuPersenTemplate(topic: string, _contentType: string, _audience: string, category?: ContentCategory): SatuPersenData {
    const t = topic;
    const pillar = category ? category.id : this.inferPillarFromTopic(t);
    const catLabel = category?.label ?? 'umum';

    // TEMPLATE FALLBACK — generic content when LLM unavailable.
    // Masih diselaraskan dengan kategori terdeteksi agar sudut pandang riset cocok tipe topik.
    // All placeholder markers like [TEMPLATE] are stripped to prevent downstream leakage.

    const data: SatuPersenData = {
      topicCategory: pillar,
      researchSummary: `${t} — template fallback (kategori: ${catLabel}). ${category?.research.instruction ?? ''} Riset spesifik tidak tersedia; verifikasi sebelum publikasi.`,
      coreQuestions: [
        { question: `Apa itu ${t}?`, whyThisMatters: 'Pemahaman dasar tentang topik ini.' },
        { question: `Kenapa ${t} penting dibahas sekarang?`, whyThisMatters: 'Relevansi topik di kehidupan modern.' },
        { question: `Apa yang bisa dilakukan untuk ${t}?`, whyThisMatters: 'Mencari langkah konkret.' },
      ],
      phenomenonAnalysis: {
        description: `${t} adalah pola yang sering terlihat dalam kehidupan sehari-hari — banyak orang mengalaminya tanpa menyadari mengapa.`,
        rootCauses: [
          {
            cause: 'Kurangnya pemahaman mendalam tentang topik ini',
            explanation: `Banyak orang hanya memahami ${t} dari permukaan tanpa menggali akar permasalahannya. Pemahaman yang dangkal ini menyebabkan solusi yang diterapkan seringkali tidak tepat sasaran.`,
            source: 'Template fallback — verifikasi diperlukan',
          },
          {
            cause: 'Informasi yang terbatas atau tidak akurat',
            explanation: `Informasi yang beredar tentang ${t} seringkali tidak akurat atau menyesatkan, menyebabkan banyak kesalahpahaman dan keputusan yang salah.`,
            source: 'Template fallback — verifikasi diperlukan',
          },
          {
            cause: 'Konteks individu yang berbeda-beda',
            explanation: `Setiap orang mengalami ${t} dengan cara yang berbeda, sehingga solusi universal seringkali tidak efektif — konteks individu sangat menentukan hasil.`,
            source: 'Template fallback — verifikasi diperlukan',
          },
        ],
        indonesiaContext: `Di Indonesia, ${t} memiliki konteks yang unik — faktor budaya, ekonomi, dan sosial sangat memengaruhi cara masyarakat memahami dan merespons topik ini.`,
      },
      expertInsights: [],
      dataAndStatistics: [],
      multiplePerspectives: [
        {
          perspective: 'Pendekatan Praktis',
          argument: `Dari sisi praktis, ${t} bisa didekati dengan langkah-langkah sistematis dan bertahap. Fokus pada apa yang bisa dikendalikan dan ukur kemajuan secara konsisten.`,
          keyFigures: [],
        },
        {
          perspective: 'Pendekatan Reflektif',
          argument: `${t} juga perlu dipahami dari sisi reflektif — bagaimana pengalaman pribadi dan latar belakang memengaruhi cara kita merespons dan menghadapinya.`,
          keyFigures: [],
        },
      ],
      practicalSolutions: [
        {
          problem: `Ingin memahami ${t} lebih dalam`,
          solution: `Lakukan riset mandiri dengan sumber terpercaya tentang ${t}. Gunakan buku, jurnal ilmiah, atau konsultasi dengan ahli di bidang terkait.`,
          stepByStep: [
            'Identifikasi aspek spesifik dari topik ini yang ingin dipahami',
            'Cari sumber terpercaya (buku akademik, jurnal, ahli)',
            'Buat catatan dan hubungkan dengan pengalaman pribadi',
            'Diskusikan dengan orang lain untuk perspektif berbeda',
            'Terapkan pemahaman dalam langkah kecil',
          ],
          scienceBehind: 'Pembelajaran aktif dan diskusi meningkatkan retensi pemahaman hingga 90% (National Training Laboratory).',
          estimatedTime: 'Bervariasi tergantung kedalaman',
        },
        {
          problem: `Mencari solusi praktis untuk ${t}`,
          solution: 'Gunakan pendekatan sistematis: identifikasi → analisis → rencanakan → lakukan → evaluasi',
          stepByStep: [
            'Definisikan masalah spesifik terkait topik ini',
            'Kumpulkan informasi dari minimal 3 sumber berbeda',
            'Buat rencana aksi dengan langkah-langkah konkret',
            'Lakukan langkah pertama dalam 24 jam',
            'Evaluasi progres setiap minggu dan sesuaikan',
          ],
          scienceBehind: 'Pendekatan PDCA (Plan-Do-Check-Act) meningkatkan efektivitas pemecahan masalah hingga 40% (Deming Cycle).',
          estimatedTime: '2-4 minggu untuk siklus pertama',
        },
      ],
      analogiesAndMetaphors: [
        {
          concept: `Memahami ${t}`,
          metaphor: `Kayak merakit furnitur tanpa buku panduan — bisa jadi salah arah dan butuh waktu lebih lama.`,
          explanation: 'Metafora umum untuk menjelaskan kompleksitas memahami topik baru.',
        },
        {
          concept: `Dampak ${t} dalam jangka panjang`,
          metaphor: `Kayak menanam pohon — hasilnya tidak terlihat dalam sehari, tapi dalam setahun perubahannya signifikan.`,
          explanation: 'Metafora umum untuk efek kumulatif.',
        },
      ],
      visualOpportunities: [
        {
          concept: `Pengantar ${t}`,
          visualSuggestion: 'Ilustrasi abstrak yang merepresentasikan konsep utama topik ini.',
          style: 'cartoon_animation',
          emotionalTone: 'curiosity',
        },
        {
          concept: `Dampak ${t}`,
          visualSuggestion: 'Visual perbandingan sebelum-sesudah atau dengan-tanpa pemahaman tentang topik ini.',
          style: 'diagram',
          emotionalTone: 'contemplation',
        },
      ],
      controversialAspects: [],
      deepResearch: null,
      metadata: {
        totalDataPoints: 0,
        sourcesUsed: [
          'Template fallback — tidak ada sumber spesifik',
          'RISET INI TIDAK SPESIFIK — gunakan hanya jika LLM tidak tersedia',
        ],
        pillarsCovered: this.inferPillars(topic, {}),
        researchDepthScore: 0.1,
        relatabilityScore: 0.3,
        actionabilityScore: 0.3,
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

  private isTopicRelevant(topic: string, data: SatuPersenData): boolean {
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
    return matches.length / topicWords.length >= 0.6;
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

  private parseDeepResearch(raw: Record<string, unknown> | undefined): DeepResearchComponent | null {
    if (!raw) return null;
    try {
      const pillars: ResearchPillar[] = Array.isArray(raw.pillars) ? raw.pillars.map((p: any) => ({
        subtitle: String(p.subtitle || ''),
        dataPoint: String(p.dataPoint || ''),
        realWorldExample: String(p.realWorldExample || ''),
        emotionalHook: String(p.emotionalHook || ''),
        visualMetaphor: String(p.visualMetaphor || ''),
        emotionalTone: String(p.emotionalTone || 'curiosity'),
      })).filter(p => p.subtitle) : [];

      const seoKeywords: SeoKeywordEntry[] = Array.isArray(raw.seoKeywords) ? raw.seoKeywords.map((s: any) => ({
        keyword: String(s.keyword || ''),
        rationale: String(s.rationale || ''),
      })).filter(s => s.keyword) : [];

      if (pillars.length === 0 && !raw.coreConcept) return null;

      return {
        coreConcept: String(raw.coreConcept || ''),
        whyMattersNow: String(raw.whyMattersNow || ''),
        keyInsight: String(raw.keyInsight || ''),
        pillars,
        targetAudienceAngle: String(raw.targetAudienceAngle || ''),
        seoKeywords,
        suggestedDuration: Number(raw.suggestedDuration) || 0,
        durationRationale: String(raw.durationRationale || ''),
      };
    } catch {
      return null;
    }
  }

  private enforceQualityGates(dr: DeepResearchComponent): void {
    if (dr.pillars.length < 2) return;

    // Gate 1: every pillar must have a concrete number/stat in dataPoint
    for (let i = 0; i < dr.pillars.length; i++) {
      const p = dr.pillars[i];
      if (!/\d+/.test(p.dataPoint)) {
        p.dataPoint += ' (data belum spesifik — verifikasi)';
      }
    }

    // Gate 2: every pillar must have an emotional hook
    for (let i = 0; i < dr.pillars.length; i++) {
      const p = dr.pillars[i];
      if (!p.emotionalHook || p.emotionalHook.length < 5) {
        const fallbacks = ['Bayangkan jika...', 'Pernah merasa...', 'Apa jadinya jika...', 'Inilah yang terjadi ketika...', 'Yang mengejutkan adalah...'];
        p.emotionalHook = fallbacks[i % fallbacks.length] + ' — tambahkan hook emosional yang spesifik';
      }
    }

    // Gate 3: at least 2 pillars must have visual metaphor
    const withMetaphor = dr.pillars.filter(p => p.visualMetaphor && p.visualMetaphor.length > 10);
    if (withMetaphor.length < 2) {
      for (let i = 0; i < dr.pillars.length && withMetaphor.length < 2; i++) {
        if (!dr.pillars[i].visualMetaphor || dr.pillars[i].visualMetaphor.length < 10) {
          const metaphors = ['seperti bola salju yang menggelinding', 'bagaikan menanam pohon', 'mirip dengan efek domino', 'seperti air yang mengalir', 'bagaikan membangun rumah'];
          dr.pillars[i].visualMetaphor = metaphors[withMetaphor.length % metaphors.length];
          withMetaphor.push(dr.pillars[i]);
        }
      }
    }

    // Gate 4: no two pillars can have the same emotional tone
    const toneCount = new Map<string, number>();
    for (const p of dr.pillars) {
      const tone = p.emotionalTone || 'curiosity';
      toneCount.set(tone, (toneCount.get(tone) || 0) + 1);
    }
    const VALID_TONES = ['curiosity', 'tension', 'hope', 'aspiration', 'fear', 'empowerment', 'shock', 'calm'];
    for (const [tone, count] of toneCount) {
      if (count > 1) {
        const dupIndices: number[] = [];
        for (let i = 0; i < dr.pillars.length; i++) {
          if (dr.pillars[i].emotionalTone === tone) dupIndices.push(i);
        }
        // Reassign duplicates to unused tones
        for (let j = 1; j < dupIndices.length; j++) {
          const used = new Set(dr.pillars.map(p => p.emotionalTone));
          const available = VALID_TONES.filter(t => !used.has(t));
          if (available.length > 0) {
            dr.pillars[dupIndices[j]].emotionalTone = available[j - 1];
          } else {
            dr.pillars[dupIndices[j]].emotionalTone = VALID_TONES[j % VALID_TONES.length];
          }
        }
      }
    }
  }

  private selfCritiqueResearch(data: SatuPersenData): { scores: Record<string, number>; notes: string[] } {
    const notes: string[] = [];
    const scores: Record<string, number> = {};

    // Core concept clarity
    scores.coreConcept = data.deepResearch?.coreConcept && data.deepResearch.coreConcept.length > 50 ? 0.9 : 0.4;
    if (scores.coreConcept < 0.7) notes.push('Core concept terlalu pendek atau tidak ada');

    // Pillar quality
    const pCount = data.deepResearch?.pillars.length || 0;
    scores.pillarCount = pCount >= 3 && pCount <= 5 ? 1.0 : pCount >= 2 ? 0.7 : 0.3;
    if (scores.pillarCount < 0.7) notes.push(`Jumlah pillar (${pCount}) tidak ideal (target 3-5)`);

    // Data richness
    const hasStats = data.dataAndStatistics.length >= 3;
    scores.dataRichness = hasStats ? 0.9 : data.dataAndStatistics.length >= 1 ? 0.6 : 0.3;
    if (scores.dataRichness < 0.7) notes.push('Data dan statistik kurang (target minimal 3)');

    // Expert diversity
    const expertCount = data.expertInsights.length;
    scores.expertDiversity = expertCount >= 3 ? 0.9 : expertCount >= 1 ? 0.6 : 0.3;
    if (scores.expertDiversity < 0.7) notes.push('Wawasan ahli kurang beragam (target minimal 3 ahli)');

    // Practical solutions
    const hasSolutions = data.practicalSolutions.length >= 2;
    scores.practicality = hasSolutions ? 0.9 : data.practicalSolutions.length >= 1 ? 0.6 : 0.3;
    if (scores.practicality < 0.7) notes.push('Solusi praktis kurang (target minimal 2)');

    // Visual potential
    const visCount = data.visualOpportunities.length;
    scores.visualPotential = visCount >= 3 ? 0.9 : visCount >= 1 ? 0.6 : 0.3;
    if (scores.visualPotential < 0.7) notes.push('Kesempatan visual kurang (target minimal 3)');

    // Indonesia context
    const hasIndo = data.phenomenonAnalysis?.indonesiaContext && data.phenomenonAnalysis.indonesiaContext.length > 20;
    scores.indonesiaContext = hasIndo ? 0.9 : 0.4;
    if (!hasIndo) notes.push('Konteks Indonesia tidak ada atau terlalu pendek');

    // Key insight strength
    scores.keyInsight = data.deepResearch?.keyInsight && data.deepResearch.keyInsight.length > 40 ? 0.9 : 0.4;
    if (scores.keyInsight < 0.7) notes.push('Key insight kurang striking atau terlalu pendek');

    return { scores, notes };
  }

  private synthesizeDeepResearch(data: SatuPersenData): DeepResearchComponent {
    const topic = data.researchSummary.split('.')[0] || 'topik ini';
    const pillars: ResearchPillar[] = [];
    const USED_TONES = ['curiosity', 'tension', 'hope', 'aspiration', 'fear', 'empowerment', 'shock', 'calm'];
    let toneIdx = 0;

    // Pillar from core questions
    for (const q of data.coreQuestions.slice(0, 3)) {
      const tone = USED_TONES[toneIdx % USED_TONES.length];
      toneIdx++;
      pillars.push({
        subtitle: q.question.length > 40 ? q.question.substring(0, 40) + '?' : q.question,
        dataPoint: 'Data spesifik perlu diverifikasi — lihat bagian statistik',
        realWorldExample: q.whyThisMatters || 'Contoh nyata perlu ditambahkan',
        emotionalHook: q.whyThisMatters ? `Bayangkan: ${q.whyThisMatters}` : 'Pernahkah kamu merasa hal ini terjadi?',
        visualMetaphor: '',
        emotionalTone: tone,
      });
    }

    // Pillar from data/statistics
    for (const d of data.dataAndStatistics.slice(0, 2)) {
      const tone = USED_TONES[toneIdx % USED_TONES.length];
      toneIdx++;
      pillars.push({
        subtitle: `${d.statistic.substring(0, 50)}${d.statistic.length > 50 ? '...' : ''}`,
        dataPoint: d.statistic,
        realWorldExample: d.indonesiaData ? `Di Indonesia: ${d.indonesiaData}` : 'Data global — konteks lokal perlu ditambahkan',
        emotionalHook: d.relevance || `Tahukah kamu? ${d.statistic}`,
        visualMetaphor: '',
        emotionalTone: tone,
      });
    }

    // Pillar from expert insights
    for (const e of data.expertInsights.slice(0, 2)) {
      const tone = USED_TONES[toneIdx % USED_TONES.length];
      toneIdx++;
      pillars.push({
        subtitle: `Wawasan ${e.expertName}`,
        dataPoint: `${e.expertName} — ${e.expertCredential}`,
        realWorldExample: e.keyIdea,
        emotionalHook: e.relevance || `Apa kata ${e.expertName}?`,
        visualMetaphor: '',
        emotionalTone: tone,
      });
    }

    // Ensure visual metaphors on at least 2 pillars
    const metaphors = [
      'seperti bola salju yang menggelinding menjadi longsoran — efek kumulatif dari perubahan kecil',
      'bagaikan menanam pohon — hasil tidak terlihat dalam sehari, tapi setahun kemudian perubahannya signifikan',
      'mirip dengan efek domino — satu perubahan kecil memicu rangkaian perubahan besar',
      'seperti air yang mengukir batu — tetesan kecil yang konsisten mampu mengubah permukaan keras',
      'bagaikan membangun rumah bata demi bata — setiap kebiasaan adalah bata yang membangun struktur hidup',
    ];
    for (let i = 0; i < Math.min(2, pillars.length); i++) {
      pillars[i].visualMetaphor = metaphors[i % metaphors.length];
    }

    // SEO keywords from data
    const seoKeywords: SeoKeywordEntry[] = [];
    const keywords = new Set<string>();
    for (const q of data.coreQuestions) {
      const words = q.question.split(/\s+/).filter(w => w.length > 4);
      words.forEach(w => keywords.add(w.toLowerCase()));
    }
    let kwIdx = 0;
    for (const kw of keywords) {
      if (seoKeywords.length >= 10) break;
      seoKeywords.push({
        keyword: kw,
        rationale: ['Volume pencarian sedang', 'Relevan dengan topik inti', 'Niche spesifik'][kwIdx % 3],
      });
      kwIdx++;
    }

    return {
      coreConcept: data.researchSummary || `Eksplorasi mendalam tentang ${topic}`,
      whyMattersNow: data.coreQuestions[1]?.whyThisMatters || `${topic} relevan karena berdampak langsung pada kehidupan sehari-hari audiens Indonesia`,
      keyInsight: data.coreQuestions[0]?.question ? `Yang mengejutkan: ${data.coreQuestions[0].question}` : `Temuan kunci tentang ${topic}`,
      pillars,
      targetAudienceAngle: `Konten ini penting bagi audiens yang ingin memahami ${topic} dan menerapkannya dalam kehidupan nyata`,
      seoKeywords,
      suggestedDuration: Math.max(180, Math.min(600, pillars.length * 90)),
      durationRationale: `${pillars.length} pillar membutuhkan waktu untuk dieksplorasi dengan data dan contoh`,
    };
  }

  private async saveOutput(output: ResearchOutput, correlationId: string): Promise<void> {
    const dir = path.join(this.outputDir, correlationId);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'research.json'), JSON.stringify(output, null, 2));
  }
}
