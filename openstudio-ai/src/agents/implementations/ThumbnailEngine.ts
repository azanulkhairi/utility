import { BaseAgent } from '../base/BaseAgent';
import { IAgentContext } from '../contracts/IAgentContext';
import { IAgentMessage } from '../contracts/IAgentMessage';
import { Result, JSON } from '../../core/types';
import * as fs from 'fs';
import * as path from 'path';

export interface ThumbnailElement {
  type: 'text' | 'image' | 'shape' | 'gradient';
  position: { x: number; y: number; width: number; height: number };
  zIndex: number;
  properties: Record<string, any>;
}

export interface ThumbnailLayout {
  width: number;
  height: number;
  backgroundColor: string;
  backgroundGradient: { startColor: string; endColor: string; direction: 'horizontal' | 'vertical' | 'diagonal' };
  elements: ThumbnailElement[];
  composition: string;
  colorScheme: { primary: string; secondary: string; accent: string; text: string };
  visualFocus: string;
}

export interface ThumbnailInput {
  seoAnalysis: { suggestedThumbnail: string; suggestedTitle: string };
  storyboard: any;
  assetPlan: any;
}

export class ThumbnailEngine extends BaseAgent {
  readonly id = 'thumbnail-engine';
  readonly name = 'Thumbnail Engine';
  readonly version = '1.0.0';
  readonly description = 'Generates JSON specification for thumbnail layout — no image rendering';
  readonly capabilities = ['thumbnail_layout', 'composition_design', 'color_scheme', 'text_layout'];

  private outputDir = 'output';

  public async initialize(context: IAgentContext): Promise<Result<void>> {
    const result = await super.initialize(context);
    this.outputDir = String(context.config['outputDir'] || 'output');
    return result;
  }

  public async execute(input: JSON, correlationId: string): Promise<Result<JSON>> {
    this.setStatus('busy');
    try {
      const thumbInput = input as unknown as ThumbnailInput;
      if (!thumbInput.seoAnalysis || !thumbInput.storyboard) {
        return Result.fail(new Error('ThumbnailEngine: seoAnalysis and storyboard are required'));
      }

      const layout = this.buildLayout(thumbInput);
      await this.saveOutput(layout, correlationId);
      this.setStatus('ready');
      return Result.ok(layout as unknown as JSON);
    } catch (error) {
      this.setStatus('error');
      return Result.fail(error instanceof Error ? error : new Error(String(error)));
    }
  }

  protected async onMessage(message: IAgentMessage): Promise<Result<JSON>> {
    return Result.ok({ received: true, type: message.type });
  }

  private buildLayout(input: ThumbnailInput): ThumbnailLayout {
    const seo = input.seoAnalysis;
    const storyboard = input.storyboard;
    const scenes = storyboard.scenes || [];

    const firstScene = scenes[0];
    const coreScene = scenes.find((s: any) => s.name.includes('Core') || s.name.includes('Content')) || scenes[1];
    const shot = coreScene?.shots?.[0] || firstScene?.shots?.[0];
    const emotion = shot?.emotion || 'curiosity';
    const title = seo.suggestedTitle;

    const emotionColorMap: Record<string, string> = {
      satisfaction: '#4A90D9',
      curiosity: '#7B68EE',
      excitement: '#E74C3C',
      inspiration: '#2ECC71',
      urgency: '#E67E22',
      calm: '#1ABC9C',
      surprise: '#9B59B6',
    };
    const primaryColor = emotionColorMap[emotion] || '#4A90D9';

    const elements: ThumbnailElement[] = [
      {
        type: 'gradient',
        position: { x: 0, y: 0, width: 1280, height: 720 },
        zIndex: 0,
        properties: {
          startColor: '#0F0F23',
          endColor: primaryColor,
          direction: 'diagonal',
        },
      },
      {
        type: 'shape',
        position: { x: 640, y: 0, width: 640, height: 720 },
        zIndex: 1,
        properties: {
          shapeType: 'rectangle',
          fillColor: primaryColor,
          opacity: 0.15,
          blendMode: 'overlay',
        },
      },
      {
        type: 'text',
        position: { x: 60, y: 420, width: 600, height: 200 },
        zIndex: 2,
        properties: {
          text: title.length > 60 ? title.substring(0, 57) + '...' : title,
          fontFamily: 'Inter, sans-serif',
          fontSize: 56,
          fontWeight: 'bold',
          color: '#FFFFFF',
          textAlign: 'left',
          textShadow: '0 4px 12px rgba(0,0,0,0.5)',
          lineHeight: 1.2,
          maxLines: 3,
        },
      },
      {
        type: 'text',
        position: { x: 60, y: 380, width: 400, height: 36 },
        zIndex: 3,
        properties: {
          text: emotion.toUpperCase(),
          fontFamily: 'Inter, sans-serif',
          fontSize: 18,
          fontWeight: '600',
          color: primaryColor,
          textAlign: 'left',
          letterSpacing: 3,
        },
      },
      {
        type: 'shape',
        position: { x: 60, y: 360, width: 40, height: 4 },
        zIndex: 4,
        properties: {
          shapeType: 'rectangle',
          fillColor: primaryColor,
          borderRadius: 2,
        },
      },
      {
        type: 'text',
        position: { x: 720, y: 620, width: 500, height: 50 },
        zIndex: 2,
        properties: {
          text: 'PLAY',
          fontFamily: 'Inter, sans-serif',
          fontSize: 24,
          fontWeight: 'bold',
          color: '#FFFFFF',
          textAlign: 'center',
          backgroundColor: primaryColor,
          backgroundPadding: '16px 48px',
          borderRadius: 8,
        },
      },
    ];

    if (shot) {
      elements.push({
        type: 'shape',
        position: { x: 720, y: 60, width: 480, height: 480 },
        zIndex: 1,
        properties: {
          shapeType: 'circle',
          fillColor: primaryColor,
          opacity: 0.08,
        },
      });
    }

    const dominantAssets = input.assetPlan?.metadata?.assetTypeDistribution || {};
    const topType = Object.entries(dominantAssets).sort((a: any, b: any) => b[1] - a[1])[0]?.[0] || 'educational';

    return {
      width: 1280,
      height: 720,
      backgroundColor: '#0F0F23',
      backgroundGradient: { startColor: '#0F0F23', endColor: primaryColor, direction: 'diagonal' },
      elements,
      composition: `Left-heavy text + right visual area. Emotion tag "${emotion}" + title on left, visual element area on right. ${topType} content style.`,
      colorScheme: {
        primary: primaryColor,
        secondary: '#6C5CE7',
        accent: '#00D2D3',
        text: '#FFFFFF',
      },
      visualFocus: `${emotion} expression / main subject relating to ${storyboard.projectTitle || 'topic'}`,
    };
  }

  private async saveOutput(output: ThumbnailLayout, correlationId: string): Promise<void> {
    const dir = path.join(this.outputDir, correlationId);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'thumbnail_spec.json'), JSON.stringify(output, null, 2));
  }
}
