import { BaseAgent } from '../base/BaseAgent';
import { IAgentContext } from '../contracts/IAgentContext';
import { IAgentMessage } from '../contracts/IAgentMessage';
import { Result, JSON } from '../../core/types';
import { StoryboardOutput, StoryboardScene } from './StoryboardEngine';
import * as fs from 'fs';
import * as path from 'path';

export interface SEOInput {
  storyboard: StoryboardOutput;
  scriptPath?: string;
  topic: string;
  contentType?: string;
  targetAudience?: string;
}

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

    const keywords = this.extractKeywords(topic, scenes, scriptText);
    const keywordDensity = this.calculateDensity(keywords, scriptText);
    const topKeywords = [...keywordDensity.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([k]) => k);

    const titleOptions = this.generateTitles(topic, scenes, contentType, audience);
    const suggestedTitle = titleOptions[0].title;
    const ctrScore = this.predictCTR(suggestedTitle, topKeywords, contentType);
    const suggestedHook = this.generateHook(topic, scenes, audience);
    const suggestedThumbnail = this.suggestThumbnail(scenes, contentType, audience);

    return {
      ctrScore: Math.round(ctrScore * 100) / 100,
      keywordDensity: Object.fromEntries(keywordDensity),
      topKeywords,
      suggestedTitle,
      titleOptions,
      suggestedHook,
      suggestedThumbnail,
      seoRecommendations: this.generateRecommendations(topKeywords, ctrScore, contentType),
    };
  }

  private extractKeywords(topic: string, _scenes: StoryboardScene[], _scriptText: string): string[] {
    const words = topic.toLowerCase()
      .replace(/[^a-z0-9\s]/g, '')
      .split(/\s+/)
      .filter((w) => w.length > 2);

    const baseKeywords = new Set<string>([...words, ...this.topicKeywords(topic)]);

    const common = ['what', 'how', 'why', 'when', 'where', 'the', 'and', 'for', 'are', 'you', 'your', 'this', 'that', 'with', 'from'];
    for (const w of common) baseKeywords.delete(w);

    return [...baseKeywords];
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

  private generateTitles(topic: string, scenes: StoryboardScene[], _contentType: string, _audience: string): TitleSuggestion[] {
    const sceneNames = scenes.map((s) => s.name);
    const coreParts = sceneNames.filter((n) => n.includes('Core') || n.includes('Content'));
    const mainConcept = coreParts.length > 0
      ? topic
      : topic;

    const patterns: { template: (c: string) => string; score: number; reason: string }[] = [
      { template: (c) => `${c}: A Complete Guide`, score: 0.92, reason: 'High CTR — "Complete Guide" signals comprehensive value' },
      { template: (c) => `${c} Explained Simply`, score: 0.88, reason: 'Strong for educational content — promises clarity' },
      { template: (c) => `What Is ${c}?`, score: 0.85, reason: 'Question format drives search intent clicks' },
      { template: (c) => `${c} — Beginner to Advanced`, score: 0.82, reason: 'Range-based title captures broader audience' },
      { template: (c) => `${c} in ${new Date().getFullYear()}`, score: 0.78, reason: 'Year-based timeliness boosts CTR' },
      { template: (c) => `${c} — Everything You Need to Know`, score: 0.80, reason: 'Comprehensive promise drives engagement' },
    ];

    return patterns.map((p) => ({
      title: p.template(mainConcept),
      score: p.score,
      reasoning: p.reason,
    }));
  }

  private predictCTR(title: string, keywords: string[], _contentType: string): number {
    const titleLen = title.length;
    let score = 0.5;

    if (titleLen >= 30 && titleLen <= 60) score += 0.15;
    else if (titleLen > 60) score -= 0.1;

    const powerWords = ['complete', 'ultimate', 'essential', 'best', 'top', 'guide', 'explained', 'simple', 'easy', 'advanced', 'beginner', '2024', '2025', '2026'];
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

  private generateHook(topic: string, _scenes: StoryboardScene[], _audience: string): string {
    return `Ever wondered how ${topic.toLowerCase()} actually works? In this video, we will break it down from the basics to the advanced concepts that are shaping the future.`;
  }

  private suggestThumbnail(scenes: StoryboardScene[], _contentType: string, _audience: string): string {
    const coreScenes = scenes.filter((s) => s.name.includes('Core') || s.name.includes('Content'));
    const focusScene = coreScenes.length > 0 ? coreScenes[0] : scenes[1] || scenes[0];
    const shot = focusScene?.shots?.[0];
    const emotion = shot?.emotion || 'curiosity';

    return `Split composition: left side shows ${shot?.camera?.shotType || 'medium shot'} of main subject with ${emotion} expression, right side has bold text overlay with title, gradient background in blue/purple tones`;
  }

  private generateRecommendations(topKeywords: string[], ctrScore: number, _contentType: string): string[] {
    const recs: string[] = [];
    if (ctrScore < 0.7) recs.push('Consider shorter, more keyword-rich title to improve CTR');
    if (topKeywords.length < 5) recs.push('Add more topic-relevant keywords to description and tags');
    recs.push(`Target keywords: ${topKeywords.slice(0, 5).join(', ')}`);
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
