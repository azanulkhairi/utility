import { BaseAgent } from '../base/BaseAgent';
import { IAgentContext } from '../contracts/IAgentContext';
import { IAgentMessage } from '../contracts/IAgentMessage';
import { Result, JSON } from '../../core/types';
import { getCategory, ContentCategory } from '../categories/types';
import { StoryboardOutput, StoryboardScene } from './StoryboardEngine';
import * as fs from 'fs';
import * as path from 'path';

export interface SEOInput {
  storyboard: StoryboardOutput;
  scriptPath?: string;
  topic: string;
  contentType?: string;
  /** Kategori konten terdeteksi/eksplisit — menyesuaikan pola judul SEO. */
  contentCategory?: string;
  targetAudience?: string;
  language?: string;
}

const STOPWORDS: Record<string, Set<string>> = {
  id: new Set([
    'dan', 'yang', 'saja', 'aja', 'atau', 'ini', 'itu', 'adalah', 'akan', 'bisa', 'sudah',
    'juga', 'karena', 'tapi', 'tetapi', 'jadi', 'agar', 'dalam', 'oleh', 'kita', 'kami',
    'mereka', 'dia', 'saya', 'kamu', 'para', 'sih', 'kok', 'nggak', 'gak', 'tidak', 'apa',
    'kenapa', 'mengapa', 'bagaimana', 'sebagai', 'secara', 'lebih', 'sangat', 'seperti',
    'harus', 'punya', 'bikin', 'buat', 'dari', 'untuk', 'dengan', 'pada', 'ke', 'di',
    'ada', 'bukan', 'masih', 'hanya', 'agar', 'supaya', 'namun', 'serta', 'yaitu',
  ]),
  en: new Set([
    'what', 'how', 'why', 'when', 'where', 'who', 'which', 'the', 'and', 'for', 'are',
    'you', 'your', 'this', 'that', 'with', 'from', 'a', 'an', 'of', 'in', 'to', 'on',
    'at', 'by', 'is', 'it', 'its', 'as', 'or', 'be', 'can', 'will', 'about',
  ]),
};

export interface TitleSuggestion {
  title: string;
  score: number;
  reasoning: string;
}

export interface SEOOutput {
  ctrScore: number;
  keywordDensity: Record<string, number>;
  topKeywords: string[];
  suggestedTitle: string;
  titleOptions: TitleSuggestion[];
  suggestedHook: string;
  suggestedThumbnail: string;
  seoRecommendations: string[];
}

export class SEOEngine extends BaseAgent {
  readonly id = 'seo-engine';
  readonly name = 'SEO Engine';
  readonly version = '1.0.0';
  readonly description = 'Analyzes content for SEO optimization: CTR, keywords, titles, hooks, thumbnail strategy';
  readonly capabilities = ['seo_analysis', 'keyword_optimization', 'title_generation', 'ctr_prediction', 'hook_generation'];

  private outputDir = 'output';

  public async initialize(context: IAgentContext): Promise<Result<void>> {
    const result = await super.initialize(context);
    this.outputDir = String(context.config['outputDir'] || 'output');
    return result;
  }

  public async execute(input: JSON, correlationId: string): Promise<Result<JSON>> {
    this.setStatus('busy');
    try {
      const seoInput = input as unknown as SEOInput;
      if (!seoInput.storyboard) {
        return Result.fail(new Error('SEOEngine: storyboard data is required'));
      }

      const scriptText = seoInput.scriptPath && fs.existsSync(seoInput.scriptPath)
        ? fs.readFileSync(seoInput.scriptPath, 'utf-8')
        : seoInput.storyboard.projectTitle;

      const output = this.analyze(seoInput, scriptText);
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

  private analyze(input: SEOInput, scriptText: string): SEOOutput {
    const topic = input.topic || input.storyboard.projectTitle;
    const scenes = input.storyboard.scenes;
    const contentType = input.contentType || 'educational';
    const audience = input.targetAudience || 'general';
    const category = getCategory(input.contentCategory);
    const lang = this.resolveLanguage(input.language, `${topic} ${scriptText}`);

    const keywords = this.extractKeywords(topic, scenes, scriptText, lang);
    const keywordDensity = this.calculateDensity(keywords, scriptText);
    const topKeywords = [...keywordDensity.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([k]) => k);

    const titleOptions = this.generateTitles(topic, scenes, contentType, audience, lang, category);
    const suggestedTitle = titleOptions[0].title;
    const ctrScore = this.predictCTR(suggestedTitle, topKeywords, contentType);
    const suggestedHook = this.generateHook(topic, scenes, audience, lang);
    const suggestedThumbnail = this.suggestThumbnail(scenes, contentType, audience);

    return {
      ctrScore: Math.round(ctrScore * 100) / 100,
      keywordDensity: Object.fromEntries(keywordDensity),
      topKeywords,
      suggestedTitle,
      titleOptions,
      suggestedHook,
      suggestedThumbnail,
      seoRecommendations: this.generateRecommendations(topKeywords, ctrScore, contentType, lang),
    };
  }

  /** Resolve target language: explicit input wins; otherwise detect id vs en from text. */
  private resolveLanguage(explicit: string | undefined, sample: string): 'id' | 'en' {
    if (explicit) {
      const norm = explicit.toLowerCase();
      if (norm.startsWith('id')) return 'id';
      if (norm.startsWith('en')) return 'en';
    }
    const words = sample.toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length === 0) return 'id';
    let idHits = 0;
    for (const w of words) {
      if (STOPWORDS.id.has(w)) idHits++;
    }
    return idHits / words.length >= 0.03 ? 'id' : 'en';
  }

  private extractKeywords(topic: string, _scenes: StoryboardScene[], _scriptText: string, lang: 'id' | 'en'): string[] {
    const stop = STOPWORDS[lang] || STOPWORDS.id;
    const words = topic.toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 2 && !stop.has(w));

    const baseKeywords = new Set<string>([...words, ...this.topicKeywords(topic)]);

    // Strip stopwords from both languages so density is meaningful.
    for (const w of [...STOPWORDS.id, ...STOPWORDS.en]) baseKeywords.delete(w);

    // Drop overly long phrases (e.g. the raw topic) and punctuation-laden entries.
    return [...baseKeywords].filter((w) => w.length > 2 && !w.includes('?') && w.split(/\s+/).length <= 3);
  }

  private topicKeywords(topic: string): string[] {
    const map: Record<string, string[]> = {
      quantum: ['quantum computing', 'qubits', 'superposition', 'entanglement', 'quantum mechanics', 'quantum physics'],
      ai: ['artificial intelligence', 'machine learning', 'deep learning', 'neural networks', 'AI technology'],
      programming: ['coding', 'software development', 'programming language', 'web development', 'software engineering'],
      marketing: ['digital marketing', 'social media', 'content marketing', 'seo', 'marketing strategy'],
      science: ['science', 'technology', 'engineering', 'research', 'innovation', 'discovery'],
    };

    const lower = topic.toLowerCase();
    for (const [key, vals] of Object.entries(map)) {
      if (lower.includes(key)) return vals;
    }
    return [topic];
  }

  private calculateDensity(keywords: string[], text: string): Map<string, number> {
    const density = new Map<string, number>();
    const lower = text.toLowerCase();
    const totalWords = lower.split(/\s+/).length || 1;

    for (const kw of keywords) {
      const count = (lower.match(new RegExp(kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length;
      density.set(kw, Math.round((count / totalWords) * 1000) / 1000);
    }

    return density;
  }

  private generateTitles(topic: string, _scenes: StoryboardScene[], _contentType: string, _audience: string, lang: 'id' | 'en', category?: ContentCategory): TitleSuggestion[] {
    const c = topic.replace(/[?？]+\s*$/, '').trim();
    const year = new Date().getFullYear();
    // Avoid doubling an interrogative if the topic already starts with one.
    const startsInterrogativeId = /^(kenapa|mengapa|apa|bagaimana|siapa|kapan|dimana)\b/i.test(c);
    const questionId = startsInterrogativeId ? `${c}? Ini Penjelasannya` : `Kenapa ${c}? Ini Penjelasannya`;

    // Kategori: pakai pola judul spesifik kategori bila tersedia.
    if (category && category.seo.titlePatterns.length > 0) {
      const listNumber = (topic.match(/\b(\d+)\b/)?.[1]) || '5';
      const catTitles = category.seo.titlePatterns.map((p, i) => ({
        title: p.replace(/\{topic\}/gi, c).replace(/\{N\}/gi, listNumber),
        score: 0.95 - i * 0.02,
        reasoning: `Pola judul kategori "${category.label}" — CTR & relevance tinggi untuk jenis konten ini`,
      }));
      const generic = this.genericTitlePatterns(lang, questionId, year).map((p) => ({
        title: p.template(c),
        score: p.score,
        reasoning: p.reason,
      }));
      return [...catTitles, ...generic].slice(0, 8);
    }

    const patterns = this.genericTitlePatterns(lang, questionId, year);

    return patterns.map((p) => ({
      title: p.template(c),
      score: p.score,
      reasoning: p.reason,
    }));
  }

  private genericTitlePatterns(
    lang: 'id' | 'en',
    questionId: string,
    year: number,
  ): { template: (c: string) => string; score: number; reason: string }[] {
    return lang === 'id'
      ? [
          { template: (t) => `${t}: Penjelasan Lengkap`, score: 0.92, reason: 'CTR tinggi — "Penjelasan Lengkap" menandakan nilai komprehensif' },
          { template: (t) => `${t} — Dijelaskan dengan Sederhana`, score: 0.88, reason: 'Kuat untuk konten edukasi — menjanjikan kejelasan' },
          { template: () => questionId, score: 0.85, reason: 'Format pertanyaan mendorong klik sesuai niat pencarian' },
          { template: (t) => `${t} — dari Dasar sampai Mahir`, score: 0.82, reason: 'Rentang cakupan menjangkau audiens lebih luas' },
          { template: (t) => `${t} (${year})`, score: 0.78, reason: 'Elemen tahun meningkatkan relevansi & CTR' },
          { template: (t) => `${t} — Semua yang Perlu Kamu Tahu`, score: 0.80, reason: 'Janji komprehensif mendorong engagement' },
        ]
      : [
          { template: (t) => `${t}: A Complete Guide`, score: 0.92, reason: 'High CTR — "Complete Guide" signals comprehensive value' },
          { template: (t) => `${t} Explained Simply`, score: 0.88, reason: 'Strong for educational content — promises clarity' },
          { template: (t) => `What Is ${t}?`, score: 0.85, reason: 'Question format drives search intent clicks' },
          { template: (t) => `${t} — Beginner to Advanced`, score: 0.82, reason: 'Range-based title captures broader audience' },
          { template: (t) => `${t} in ${year}`, score: 0.78, reason: 'Year-based timeliness boosts CTR' },
          { template: (t) => `${t} — Everything You Need to Know`, score: 0.80, reason: 'Comprehensive promise drives engagement' },
        ];
  }

  private predictCTR(title: string, keywords: string[], _contentType: string): number {
    const titleLen = title.length;
    let score = 0.5;

    if (titleLen >= 30 && titleLen <= 60) score += 0.15;
    else if (titleLen > 60) score -= 0.1;

    const powerWords = [
      'complete', 'ultimate', 'essential', 'best', 'top', 'guide', 'explained', 'simple', 'easy', 'advanced', 'beginner', '2024', '2025', '2026',
      'lengkap', 'rahasia', 'terbukti', 'penting', 'terbaik', 'mudah', 'sederhana', 'penjelasan', 'dijelaskan', 'mahir', 'dasar', 'ampuh', 'wajib',
    ];
    const hasPowerWord = powerWords.some((w) => title.toLowerCase().includes(w));
    if (hasPowerWord) score += 0.1;

    if (title.includes(':')) score += 0.05;
    if (title.includes('?')) score += 0.08;
    if (title.includes('-')) score += 0.03;

    const keywordInTitle = keywords.some((k) => title.toLowerCase().includes(k.toLowerCase()));
    if (keywordInTitle) score += 0.1;

    const numbers = title.match(/\d+/g);
    if (numbers) score += 0.05;

    return Math.min(Math.max(score, 0), 0.99);
  }

  private generateHook(topic: string, _scenes: StoryboardScene[], _audience: string, lang: 'id' | 'en'): string {
    const t = topic.replace(/[?？]+\s*$/, '').trim();
    if (lang === 'id') {
      return `Pernah kepikiran soal ${t.toLowerCase()}? Di video ini kita bahas tuntas — dari dasar sampai insight yang jarang dibicarakan.`;
    }
    return `Ever wondered how ${t.toLowerCase()} actually works? In this video, we will break it down from the basics to the advanced concepts that are shaping the future.`;
  }

  private suggestThumbnail(scenes: StoryboardScene[], _contentType: string, _audience: string): string {
    const coreScenes = scenes.filter((s) => s.name.includes('Core') || s.name.includes('Content'));
    const focusScene = coreScenes.length > 0 ? coreScenes[0] : scenes[1] || scenes[0];
    const shot = focusScene?.shots?.[0];
    const emotion = shot?.emotion || 'curiosity';

    return `Split composition: left side shows ${shot?.camera?.shotType || 'medium shot'} of main subject with ${emotion} expression, right side has bold text overlay with title, gradient background in blue/purple tones`;
  }

  private generateRecommendations(topKeywords: string[], ctrScore: number, _contentType: string, lang: 'id' | 'en'): string[] {
    const recs: string[] = [];
    const kw = topKeywords.slice(0, 5).join(', ');
    if (lang === 'id') {
      if (ctrScore < 0.7) recs.push('Buat judul lebih pendek dan kaya keyword untuk menaikkan CTR');
      if (topKeywords.length < 5) recs.push('Tambahkan keyword relevan ke deskripsi dan tag');
      recs.push(`Target keyword: ${kw}`);
      recs.push('Sertakan timestamp di deskripsi untuk meningkatkan watch time');
      recs.push('Tambahkan end screen dan cards untuk mendorong retensi');
      return recs;
    }
    if (ctrScore < 0.7) recs.push('Consider shorter, more keyword-rich title to improve CTR');
    if (topKeywords.length < 5) recs.push('Add more topic-relevant keywords to description and tags');
    recs.push(`Target keywords: ${kw}`);
    recs.push('Include timestamps in description for better watch time');
    recs.push('Add end screen elements and cards to boost retention');
    return recs;
  }

  private async saveOutput(output: SEOOutput, correlationId: string): Promise<void> {
    const dir = path.join(this.outputDir, correlationId);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'seo_analysis.json'), JSON.stringify(output, null, 2));
  }
}
