import { BaseAgent } from '../base/BaseAgent';
import { IAgentContext } from '../contracts/IAgentContext';
import { IAgentMessage } from '../contracts/IAgentMessage';
import { Result, JSON } from '../../core/types';
import { getCategory } from '../categories/types';
import { SEOEngine, SEOInput, SEOOutput } from './SEOEngine';
import { ThumbnailEngine, ThumbnailInput, ThumbnailLayout } from './ThumbnailEngine';
import * as fs from 'fs';
import * as path from 'path';
import { execSync } from 'child_process';

export interface PublishingInput {
  videoPath?: string;
  timelinePath?: string;
  storyboardPath?: string;
  assetPlanPath?: string;
  scriptPath?: string;
  topic: string;
  contentType?: string;
  /** Kategori konten terdeteksi/eksplisit. */
  contentCategory?: string;
  targetAudience?: string;
  language?: string;
}

function resolvePublishLang(explicit?: string): 'id' | 'en' {
  const norm = (explicit || '').toLowerCase();
  if (norm.startsWith('en')) return 'en';
  return 'id';
}

export interface YouTubeMetadata {
  title: string;
  description: string;
  tags: string[];
  chapters: { startTime: number; title: string }[];
  category: string;
  language: string;
  privacyStatus: string;
  madeForKids: boolean;
}

export interface TitleVariation {
  title: string;
  pattern: string;
  length: number;
  keywordIncluded: boolean;
  powerWordUsed: string;
  ctrPrediction: number;
  rationale: string;
}

export interface ThumbnailSpec {
  version: string;
  composition: string;
  backgroundColor: string;
  textOverlay: string;
  textPosition: string;
  visualElement: string;
  faceElement: boolean;
  contrastLevel: string;
  estimatedCTR: string;
}

export interface PublishingOutput {
  topic: string;
  outputDir: string;
  files: string[];
  youtubeMetadata: YouTubeMetadata;
  titleVariations: TitleVariation[];
  seoAnalysis: SEOOutput;
  thumbnailSpec: ThumbnailLayout;
  thumbnailVariations: ThumbnailSpec[];
  packagePath: string;
  processingTimeMs: number;
}

export class PublishingEngine extends BaseAgent {
  readonly id = 'publishing-engine';
  readonly name = 'Publishing Engine';
  readonly version = '1.0.0';
  readonly description = 'Generates YouTube-ready package: thumbnail, title, description, tags, chapters, SEO report, zip';
  readonly capabilities = [
    'seo_optimization', 'thumbnail_spec', 'metadata_generation',
    'chapter_creation', 'package_bundling', 'youtube_export',
  ];

  private outputDir = 'output';
  private thumbnailRendererPath = '';

  public async initialize(context: IAgentContext): Promise<Result<void>> {
    const result = await super.initialize(context);
    this.outputDir = String(context.config['outputDir'] || 'output');
    this.thumbnailRendererPath = path.resolve(__dirname, '../../../python/thumbnail_renderer.py');
    return result;
  }

  public async execute(input: JSON, correlationId: string): Promise<Result<JSON>> {
    const startTime = Date.now();
    this.setStatus('busy');

    try {
      const pubInput = input as unknown as PublishingInput;

      const pubDir = path.join(this.outputDir, correlationId);
      fs.mkdirSync(pubDir, { recursive: true });

      const storyboard = pubInput.storyboardPath && fs.existsSync(pubInput.storyboardPath)
        ? JSON.parse(fs.readFileSync(pubInput.storyboardPath, 'utf-8'))
        : { scenes: [], projectTitle: pubInput.topic };

      const timeline = pubInput.timelinePath && fs.existsSync(pubInput.timelinePath)
        ? JSON.parse(fs.readFileSync(pubInput.timelinePath, 'utf-8'))
        : { duration: 300, scenes: [] };

      const assetPlan = pubInput.assetPlanPath && fs.existsSync(pubInput.assetPlanPath)
        ? JSON.parse(fs.readFileSync(pubInput.assetPlanPath, 'utf-8'))
        : { scenes: [], metadata: { totalShots: 0 } };

      // Step 1: Run SEO Engine
      const seoResult = await this.runSEO(pubInput, storyboard, pubDir);
      if (seoResult.isFailure) return Result.fail(new Error(String(seoResult.error)));

      // Step 2: Run Thumbnail Engine
      const thumbResult = await this.runThumbnail(pubInput, storyboard, assetPlan, seoResult.value, pubDir);
      if (thumbResult.isFailure) return Result.fail(new Error(String(thumbResult.error)));

      // Step 3: Generate title variations
      const titleVariations = this.generateTitleVariations(pubInput, seoResult.value);

      // Step 4: Generate metadata files
      const meta = this.generateMetadata(pubInput, timeline, seoResult.value);
      this.writeTextFile(path.join(pubDir, 'title.txt'), meta.title);
      this.writeTextFile(path.join(pubDir, 'description.txt'), meta.description);
      this.writeTextFile(path.join(pubDir, 'tags.txt'), meta.tags.join(', '));
      this.writeTextFile(path.join(pubDir, 'chapters.txt'),
        meta.chapters.map((ch) => this.formatTimestamp(ch.startTime) + ' ' + ch.title).join('\n'));

      // Step 5: Generate thumbnail A/B test variations
      const thumbnailVariations = this.generateThumbnailVariations(pubInput, seoResult.value);

      // Step 6: Generate YouTube report
      const youtubeReport = {
        topic: pubInput.topic,
        outputDir: pubDir,
        title: meta.title,
        titleVariations,
        description: meta.description,
        tags: meta.tags,
        chapters: meta.chapters,
        seo: {
          ctrScore: seoResult.value.ctrScore,
          topKeywords: seoResult.value.topKeywords,
          keywordDensity: seoResult.value.keywordDensity,
          titleOptions: seoResult.value.titleOptions,
        },
        thumbnail: thumbResult.value,
        thumbnailVariations,
        videoSource: pubInput.videoPath,
        category: meta.category,
        language: meta.language,
        privacyStatus: meta.privacyStatus,
        madeForKids: meta.madeForKids,
        generatedAt: new Date().toISOString(),
      };
      fs.writeFileSync(path.join(pubDir, 'youtube_report.json'), JSON.stringify(youtubeReport, null, 2));

      // Step 7: Render thumbnail PNG from spec
      await this.renderThumbnail(thumbResult.value, pubDir, correlationId);

      // Step 8: Copy video (if available)
      const videoDest = path.join(pubDir, 'final_video.mp4');
      if (pubInput.videoPath && fs.existsSync(pubInput.videoPath)) {
        fs.copyFileSync(pubInput.videoPath, videoDest);
      }

      // Step 9: Create zip package
      const packagePath = path.join(pubDir, 'youtube_upload_package.zip');
      await this.createZip(pubDir, packagePath);

      const files = [
        'thumbnail.png', 'thumbnail_spec.json', 'title.txt', 'description.txt',
        'tags.txt', 'chapters.txt', 'youtube_report.json', 'final_video.mp4',
        'seo_analysis.json', 'youtube_upload_package.zip',
      ];

      this.setStatus('ready');
      return Result.ok({
        topic: pubInput.topic,
        outputDir: pubDir,
        files,
        youtubeMetadata: meta,
        titleVariations,
        seoAnalysis: seoResult.value,
        thumbnailSpec: thumbResult.value,
        thumbnailVariations,
        packagePath,
        processingTimeMs: Date.now() - startTime,
      } as unknown as JSON);
    } catch (error) {
      this.setStatus('error');
      return Result.fail(error instanceof Error ? error : new Error(String(error)));
    }
  }

  protected async onMessage(message: IAgentMessage): Promise<Result<JSON>> {
    return Result.ok({ received: true, type: message.type });
  }

  private async runSEO(input: PublishingInput, storyboard: any, _pubDir: string): Promise<Result<SEOOutput>> {
    const seo = new SEOEngine();
    const ctx: IAgentContext = this.createChildContext('seo-engine');
    await seo.initialize(ctx);
    const seoInput: SEOInput = {
      storyboard,
      scriptPath: input.scriptPath,
      topic: input.topic,
      contentType: input.contentType,
      contentCategory: input.contentCategory,
      targetAudience: input.targetAudience,
      language: input.language,
    };
    return (await seo.execute(seoInput as unknown as JSON, ctx.correlationId)) as unknown as Result<SEOOutput>;
  }

  private async runThumbnail(
    _input: PublishingInput,
    storyboard: any,
    assetPlan: any,
    seoOutput: SEOOutput,
    _pubDir: string
  ): Promise<Result<ThumbnailLayout>> {
    const thumb = new ThumbnailEngine();
    const ctx: IAgentContext = this.createChildContext('thumbnail-engine');
    await thumb.initialize(ctx);
    const thumbInput: ThumbnailInput = {
      seoAnalysis: seoOutput,
      storyboard,
      assetPlan,
    };
    return (await thumb.execute(thumbInput as unknown as JSON, ctx.correlationId)) as unknown as Result<ThumbnailLayout>;
  }

  private generateMetadata(
    input: PublishingInput,
    timeline: any,
    seo: SEOOutput
  ): YouTubeMetadata {
    const keyword = input.topic;
    const chapters = timeline.scenes?.map((s: any) => ({
      startTime: Math.round(s.startTime),
      title: s.name,
    })) || [];

    const lang = resolvePublishLang(input.language);
    const description = this.buildDescription(keyword, seo, chapters, lang);

    const tags = this.buildTags(keyword, seo, input.contentType, lang);
    const youTubeCategory = getCategory(input.contentCategory).seo.youtubeCategory;

    return {
      title: seo.suggestedTitle,
      description,
      tags,
      chapters,
      category: youTubeCategory,
      language: resolvePublishLang(input.language),
      privacyStatus: 'public',
      madeForKids: false,
    };
  }

  private generateTitleVariations(input: PublishingInput, _seo: SEOOutput): TitleVariation[] {
    const keyword = input.topic.replace(/[?？]+\s*$/, '').trim();
    const lang = resolvePublishLang(input.language);
    const pick = (arr: string[]) => arr[Math.floor(Math.random() * arr.length)];

    const powerWords = lang === 'id'
      ? ['Mengubah', 'Penting', 'Rahasia', 'Ampuh', 'Terbaik', 'Sederhana', 'Mudah', 'Lengkap', 'Terbukti', 'Powerful', 'Krusial', 'Mengejutkan', 'Langka']
      : ['Change', 'Essential', 'Secret', 'Ultimate', 'Best', 'Top', 'Simple', 'Easy', 'Complete', 'Proven', 'Powerful', 'Critical', 'Shocking', 'Rare'];

    const patterns: { construct: (pw: string) => string; pattern: string; ctrBase: number; rationale: string }[] = lang === 'id'
      ? [
          {
            construct: (pw) => `Rahasia ${keyword} yang ${pw} Hidupmu`,
            pattern: 'bold_claim',
            ctrBase: 0.12,
            rationale: 'Klaim berani memicu rasa penasaran — penonton ingin tahu apa yang mereka lewatkan',
          },
          {
            construct: (pw) => `Cara Menguasai ${keyword} (Panduan ${pw} Langkah demi Langkah)`,
            pattern: 'how_to',
            ctrBase: 0.10,
            rationale: 'Konten cara/tutorial mudah dicari dan menjanjikan nilai yang jelas',
          },
          {
            construct: (_pw: string) => `Strategi ${keyword} yang ${pick(powerWords)} dan Benar-Benar Berhasil`,
            pattern: 'number_list',
            ctrBase: 0.09,
            rationale: 'Daftar bernomor menandakan konten terstruktur dengan taktik terbukti',
          },
          {
            construct: (pw) => `Kenapa Yang Kamu Tahu Soal ${keyword} Itu ${pw}`,
            pattern: 'question',
            ctrBase: 0.11,
            rationale: 'Menantang keyakinan umum menciptakan curiosity gap yang harus ditutup penonton',
          },
          {
            construct: (pw) => `Aku Coba ${keyword} Selama ${Math.floor(Math.random() * 30 + 7)} Hari — Ini yang ${pw} Aku`,
            pattern: 'story',
            ctrBase: 0.08,
            rationale: 'Format cerita personal membangun kepercayaan dan terasa autentik',
          },
        ]
      : [
          {
            construct: (pw) => `The ${keyword} ${pw} That Will Transform Your Life`,
            pattern: 'bold_claim',
            ctrBase: 0.12,
            rationale: 'Bold claims trigger curiosity — viewers want to know what they are missing',
          },
          {
            construct: (pw) => `How to Master ${keyword} (${pw} Step-by-Step Guide)`,
            pattern: 'how_to',
            ctrBase: 0.10,
            rationale: 'How-to content is highly searchable and promises clear value',
          },
          {
            construct: (_pw: string) => `${pick(powerWords)} ${keyword} Strategies That Actually Work`,
            pattern: 'number_list',
            ctrBase: 0.09,
            rationale: 'Numbered lists signal structured, scannable content with proven tactics',
          },
          {
            construct: (pw) => `Why Everything You Know About ${keyword} Is ${pw}`,
            pattern: 'question',
            ctrBase: 0.11,
            rationale: 'Challenging common beliefs creates a curiosity gap viewers must close',
          },
          {
            construct: (pw) => `I Tried ${keyword} for ${Math.floor(Math.random() * 30 + 7)} Days — Here's What ${pw} Me`,
            pattern: 'story',
            ctrBase: 0.08,
            rationale: 'Personal story formats build trust and feel authentic to viewers',
          },
        ];

    const titles: TitleVariation[] = [];
    const used = new Set<string>();
    const usedPws = new Set<string>();

    for (const p of patterns) {
      let pw = pick(powerWords);
      let attempts = 0;
      while (usedPws.has(pw) && attempts < 10) { pw = pick(powerWords); attempts++; }
      usedPws.add(pw);

      let title = p.construct(pw);
      if (title.length > 60) title = title.substring(0, 57) + '...';
      if (used.has(title)) continue;
      used.add(title);

      const kwIncluded = title.toLowerCase().includes(keyword.toLowerCase());
      titles.push({
        title,
        pattern: p.pattern,
        length: title.length,
        keywordIncluded: kwIncluded,
        powerWordUsed: pw,
        ctrPrediction: Math.round(p.ctrBase * (kwIncluded ? 1.0 : 0.85) * 100) / 100,
        rationale: pw ? p.rationale.replace('${pw}', pw.toLowerCase()) : p.rationale,
      });
    }

    return titles;
  }

  private buildDescription(keyword: string, seo: SEOOutput, chapters: { startTime: number; title: string }[], lang: 'id' | 'en'): string {
    const lines: string[] = [];
    const hashtags = `#OpenStudioAI #${keyword.replace(/\s+/g, '')} #${seo.topKeywords.slice(0, 3).map((k) => k.replace(/\s+/g, '')).join(' #')}`;

    if (lang === 'id') {
      lines.push(`🔥 ${keyword} — dibahas tuntas dari nol sampai paham. ${seo.suggestedHook || ''}`);
      lines.push('');
      lines.push(`Di video ini kita bedah ${keyword} jadi langkah-langkah praktis yang bisa langsung kamu terapkan. Cocok buat pemula maupun yang mau naik level.`);
      lines.push('');
      lines.push('⏱️ TIMESTAMP:');
      for (const ch of chapters) {
        lines.push(`${this.formatTimestamp(ch.startTime)} — ${ch.title}`);
      }
      lines.push('');
      if (chapters.length >= 3) {
        lines.push('📚 POIN PENTING:');
        for (const t of chapters.slice(0, 5)) {
          lines.push(`• ${t.title} (${this.formatTimestamp(t.startTime)})`);
        }
        lines.push('');
      }
      lines.push('🔗 SUMBER & TAUTAN:');
      lines.push('[Placeholder — tambahkan tautan relevan]');
      lines.push('');
      lines.push('👍 Kalau video ini bermanfaat:');
      lines.push('  • Subscribe untuk konten serupa');
      lines.push('  • Tulis insight terbesarmu di kolom komentar');
      lines.push(`  • Tonton berikutnya: [video ${keyword} terkait]`);
      lines.push('');
      lines.push('---');
      lines.push('Diproduksi oleh OpenStudio AI — Autonomous AI Production Studio');
      lines.push('');
      lines.push(hashtags);
      return lines.join('\n');
    }

    lines.push(`🔥 ${keyword} explained — from zero to mastery. ${seo.suggestedHook || ''}`);
    lines.push('');
    lines.push(`In this video, we break down ${keyword} into actionable steps you can apply today. Whether you are a beginner or looking to level up, this guide covers everything you need.`);
    lines.push('');
    lines.push('⏱️ TIMESTAMPS:');
    for (const ch of chapters) {
      lines.push(`${this.formatTimestamp(ch.startTime)} — ${ch.title}`);
    }
    lines.push('');

    if (chapters.length >= 3) {
      lines.push('📚 KEY TAKEAWAYS:');
      const takeaways = chapters.slice(0, 5);
      for (const t of takeaways) {
        lines.push(`• ${t.title} (${this.formatTimestamp(t.startTime)})`);
      }
      lines.push('');
    }

    lines.push('🔗 RESOURCES:');
    lines.push('[Placeholder — add relevant links]');
    lines.push('');

    lines.push('👍 If you found this valuable:');
    lines.push('  • Subscribe for more content like this');
    lines.push('  • Comment your biggest takeaway below');
    lines.push(`  • Watch next: [related ${keyword} video]`);
    lines.push('');
    lines.push('---');
    lines.push('Produced by OpenStudio AI — Autonomous AI Production Studio');
    lines.push('');
    lines.push(hashtags);

    return lines.join('\n');
  }

  private buildTags(keyword: string, seo: SEOOutput, contentType?: string, lang: 'id' | 'en' = 'id'): string[] {
    const tags: string[] = [];
    const kl = keyword.toLowerCase();

    const broad = lang === 'id'
      ? [keyword, 'pengembangan diri', 'motivasi', 'edukasi']
      : [keyword, 'self-improvement', 'personal development'];
    broad.forEach(t => { if (!tags.includes(t)) tags.push(t); });

    const niche = seo.topKeywords.slice(0, 4);
    niche.forEach(t => { if (!tags.includes(t)) tags.push(t); });

    const compound = lang === 'id'
      ? [`${kl} penjelasan`, `${kl} indonesia`, `cara ${kl}`, `belajar ${kl}`]
      : [`${keyword} explained`, `${keyword} tutorial`, `${keyword} guide`, `${keyword} strategies`];
    compound.forEach(t => { if (!tags.includes(t)) tags.push(t); });

    const emotion = lang === 'id'
      ? ['ubah hidupmu', 'kebiasaan baik', 'raih tujuanmu']
      : ['build better habits', 'change your life', 'achieve your goals'];
    emotion.forEach(t => { if (!tags.includes(t)) tags.push(t); });

    const longTail = lang === 'id'
      ? [`cara ${kl}`, `${kl} untuk pemula`, `${kl} adalah`]
      : [`how to ${kl}`, `${kl} for beginners`, `${kl} science`];
    longTail.forEach(t => { if (!tags.includes(t)) tags.push(t); });

    const misspellings = [
      keyword + 's',
      keyword.replace(/\s+/g, ''),
      keyword.replace(/[aeiou]/g, (_m: string) => 'aeiou'[Math.floor(Math.random() * 5)]),
    ];
    misspellings.forEach(t => { if (!tags.includes(t) && t !== keyword) tags.push(t); });

    const finalTags = [...new Set(tags)].slice(0, 20);
    if (contentType && !finalTags.includes(contentType)) {
      finalTags[finalTags.length - 1] = contentType;
    }
    return finalTags;
  }

  private generateThumbnailVariations(input: PublishingInput, _seo: SEOOutput): ThumbnailSpec[] {
    const keyword = input.topic;
    const words = keyword.split(' ');
    const shortText = words.length > 3 ? words.slice(0, 3).join(' ') : keyword;

    return [
      {
        version: 'A',
        composition: 'Bold text left, visual metaphor right',
        backgroundColor: '#FF6B35',
        textOverlay: shortText,
        textPosition: 'left_third',
        visualElement: 'Arrow pointing up with compound growth curve',
        faceElement: false,
        contrastLevel: 'high',
        estimatedCTR: 'high',
      },
      {
        version: 'B',
        composition: 'Text centered over dramatic background image',
        backgroundColor: '#1A1A2E',
        textOverlay: shortText,
        textPosition: 'center',
        visualElement: 'Split-screen before/after comparison',
        faceElement: true,
        contrastLevel: 'high',
        estimatedCTR: 'medium',
      },
      {
        version: 'C',
        composition: 'Minimal — text bottom, large visual top',
        backgroundColor: '#0F3460',
        textOverlay: shortText,
        textPosition: 'bottom_third',
        visualElement: '3D render of the core concept',
        faceElement: false,
        contrastLevel: 'medium',
        estimatedCTR: 'medium',
      },
    ];
  }

  private formatTimestamp(seconds: number): string {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  private async renderThumbnail(spec: ThumbnailLayout, pubDir: string, _correlationId: string): Promise<void> {
    const specPath = path.join(pubDir, 'thumbnail_spec.json');
    const outputPath = path.join(pubDir, 'thumbnail.png');

    // Save spec first
    fs.writeFileSync(specPath, JSON.stringify(spec, null, 2));

    // Render via Python
    try {
      execSync(
        `python "${this.thumbnailRendererPath}" "${specPath}" "${outputPath}"`,
        { timeout: 30000, stdio: 'pipe', encoding: 'utf-8' }
      );
    } catch (err) {
      // Fallback: create a simple colored placeholder PNG
      this.createFallbackThumbnail(outputPath, spec);
    }
  }

  private createFallbackThumbnail(outputPath: string, spec: ThumbnailLayout): void {
    const { createCanvas } = (() => {
      try { return require('canvas'); } catch { return null; }
    })() || {};

    if (createCanvas) {
      const canvas = createCanvas(spec.width, spec.height);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = spec.colorScheme.primary;
      ctx.fillRect(0, 0, spec.width, spec.height);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 48px Arial';
      ctx.textAlign = 'center';
      ctx.fillText(spec.elements.find((e) => e.type === 'text')?.properties?.text || spec.visualFocus, spec.width / 2, spec.height / 2);
      const buffer = canvas.toBuffer('image/png');
      fs.writeFileSync(outputPath, buffer);
    } else {
      // Create minimal 1x1 pixel PNG as last resort
      const minimalPNG = Buffer.from([
        0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A,
        0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52,
        0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
        0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53,
        0xDE, 0x00, 0x00, 0x00, 0x0C, 0x49, 0x44, 0x41,
        0x54, 0x08, 0xD7, 0x63, 0x60, 0x60, 0x60, 0x00,
        0x00, 0x00, 0x04, 0x00, 0x01, 0x27, 0x34, 0x27,
        0xAA, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4E,
        0x44, 0xAE, 0x42, 0x60, 0x82,
      ]);
      fs.writeFileSync(outputPath, minimalPNG);
    }
  }

  private async createZip(sourceDir: string, outputPath: string): Promise<void> {
    try {
      execSync(
        `powershell -Command "Compress-Archive -Path '${sourceDir}\\*' -DestinationPath '${outputPath}' -Force"`,
        { timeout: 30000, stdio: 'pipe' }
      );
    } catch {
      try {
        const archiver = require('archiver');
        const output = require('fs').createWriteStream(outputPath);
        const archive = archiver('zip', { zlib: { level: 9 } });
        archive.pipe(output);
        archive.directory(sourceDir, false);
        await archive.finalize();
      } catch {
        // Fallback: just note that zip wasn't created
        fs.writeFileSync(outputPath.replace('.zip', '_nofile.txt'), 'ZIP creation unavailable');
      }
    }
  }

  private writeTextFile(filePath: string, content: string): void {
    fs.writeFileSync(filePath, content, 'utf-8');
  }

  private createChildContext(agentId: string): IAgentContext {
    return {
      agentId,
      correlationId: `${agentId}_${Date.now()}`,
      eventBus: this.context!.eventBus,
      logger: this.context!.logger,
      config: { outputDir: this.outputDir } as unknown as JSON,
      metadata: {},
      sendMessage: async () => {},
      getState: async () => null,
      setState: async () => {},
    };
  }
}
