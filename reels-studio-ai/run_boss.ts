import './src/loadEnv';
import { AgentPipeline, PipelineConfig } from './src/agents/pipeline/AgentPipeline';
import * as path from 'path';
import * as fs from 'fs';

const outputDir = path.join(process.cwd(), 'output');
if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true });

async function main() {
  const config: PipelineConfig = {
    topic: 'The Toxic Boss: Mengapa atasan yang tidak kompeten sering kali menjadi yang paling berbahaya jika dilawan',
    duration: 480,
    contentType: 'educational',
    targetLanguage: 'id',
    targetAudience: 'karyawan dan fresh graduate yang menghadapi atasan toksik di lingkungan kerja',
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
    let prevTexts: string[] = [];
    for (let i = 0; i < Math.min(35, ps.length); i++) {
      const t = ps[i].voice_text.slice(0, 120);
      // Check duplicates
      const prev = prevTexts.filter(p => {
        const wa = new Set(t.toLowerCase().split(/\W+/).filter(w => w.length > 3));
        const wb = new Set(p.toLowerCase().split(/\W+/).filter(w => w.length > 3));
        if (wa.size === 0 || wb.size === 0) return false;
        let inter = 0;
        for (const w of wa) if (wb.has(w)) inter++;
        return inter / Math.min(wa.size, wb.size) > 0.3;
      });
      const dup = prev.length > 0 ? ' ⚠️ DUPE' : ' ✅';
      console.log(`  P${i+1}: ${t}...${dup}`);
      prevTexts.push(t);
    }
  } else {
    console.error('=== PIPELINE FAILED ===');
    console.error(`Errors: ${result.errors.join(', ')}`);
  }
}

main().catch(console.error);
