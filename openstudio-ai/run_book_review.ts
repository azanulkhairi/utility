import { AgentPipeline, PipelineConfig } from './src/agents/pipeline/AgentPipeline';
import * as path from 'path';
import * as fs from 'fs';

const outputDir = path.join(process.cwd(), 'output');
if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true });

const topic = process.argv[2] || 'Review Buku Atomic Habits: Cara Mudah Membangun Kebiasaan Baik';
const duration = parseInt(process.argv[3] || '480', 10);

async function main() {
  const config: PipelineConfig = {
    topic,
    duration,
    contentType: 'educational',
    targetLanguage: 'id',
    targetAudience: 'pembaca dan pencari self-improvement yang ingin membangun kebiasaan positif',
    tone: 'educational',
  };

  console.log(`\n=== GENERATING: "${topic}" ===`);
  console.log(`Duration: ${duration}s (${Math.round(duration/60)} menit)\n`);

  const pipeline = new AgentPipeline();
  pipeline.onStageComplete((stage, _result) => {
    console.log(`  [OK] ${stage}`);
  });
  pipeline.onError((stage, error) => {
    console.error(`  [FAIL] ${stage}: ${error}`);
  });

  const start = Date.now();
  const result = await pipeline.run(config);
  const elapsed = ((Date.now() - start) / 1000).toFixed(1);

  if (result.errors.length === 0) {
    console.log('\n=== PIPELINE SUCCESS ===');
    console.log(`Correlation ID: ${result.correlationId}`);
    console.log(`Waktu: ${elapsed}s`);

    if (result.script) {
      const { hook, wordCount, paragraphs, sections } = result.script;
      console.log(`\nJudul: ${result.script.title}`);
      console.log(`Hook: ${hook?.slice(0, 120)}...`);
      console.log(`Total: ${wordCount} kata, ${paragraphs.length} paragraf`);
      console.log(`Estimasi: ${result.script.estimatedDuration}s`);

      // Tampilkan full script
      console.log('\n' + '='.repeat(60));
      console.log('FULL SCRIPT');
      console.log('='.repeat(60));

      // Hook section
      if (sections && sections.length > 0) {
        for (const section of sections) {
          console.log(`\n[${section.type.toUpperCase()}] ${section.title}`);
          console.log('-'.repeat(40));
          console.log(section.content);
          if (section.estimatedDuration) {
            console.log(`  ⏱ ${section.estimatedDuration}s`);
          }
        }
      } else if (paragraphs) {
        for (let i = 0; i < paragraphs.length; i++) {
          const p = paragraphs[i];
          console.log(`\n[${p.purpose.toUpperCase()}] (${p.emotion}, hook:${p.hook_strength})`);
          console.log('-'.repeat(40));
          console.log(p.voice_text);
          console.log(`  ⏱ ${p.estimated_duration}s`);
        }
      }
    }

    const sb = result.storyboard?.metadata;
    console.log(`\nStoryboard: ${sb?.totalShots || 0} shots, ${sb?.totalDuration || 0}s`);

    console.log(`\nOutput: ${outputDir}/${result.correlationId}/`);
  } else {
    console.error('\n=== PIPELINE FAILED ===');
    console.error(`Errors: ${result.errors.join(', ')}`);
    process.exit(1);
  }
}

main().catch(console.error);
