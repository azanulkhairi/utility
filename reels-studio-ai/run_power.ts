import './src/loadEnv';
import { AgentPipeline, PipelineConfig } from './src/agents/pipeline/AgentPipeline';
import * as path from 'path';
import * as fs from 'fs';

const outputDir = path.join(process.cwd(), 'output');
if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true });

async function main() {
  const config: PipelineConfig = {
    topic: '48 Aturan Kekuasaan (The 48 Laws of Power) oleh Robert Greene — panduan sebelum masuk dunia kerja',
    duration: 600,
    contentType: 'educational',
    targetLanguage: 'id',
    targetAudience: 'fresh graduate dan pekerja muda yang ingin memahami dinamika kekuasaan di lingkungan kerja',
    tone: 'educational',
  };

  const pipeline = new AgentPipeline();
  pipeline.onStageComplete((stage, _result) => {
    console.log(`Stage complete: ${stage}`);
  });
  pipeline.onError((stage, error) => {
    console.error(`Stage error: ${stage}: ${error}`);
  });

  const result = await pipeline.run(config);

  if (result.errors.length === 0) {
    console.log('=== PIPELINE SUCCESS ===');
    console.log(`Correlation ID: ${result.correlationId}`);
    console.log(`Script: ${result.script?.wordCount} words, ${result.script?.paragraphs.length} paragraphs`);
    const sb = result.storyboard?.metadata;
    console.log(`Storyboard: ${sb?.totalShots} shots, ${sb?.totalDuration}s total`);

    const ps = result.script?.paragraphs || [];
    for (let i = 0; i < Math.min(8, ps.length); i++) {
      console.log(`  P${i+1}: ${ps[i].voice_text.slice(0, 120)}...`);
    }
  } else {
    console.error('=== PIPELINE FAILED ===');
    console.error(`Errors: ${result.errors.join(', ')}`);
  }
}

main().catch(console.error);
