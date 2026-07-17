import './src/loadEnv';
import * as fs from 'fs';
import * as path from 'path';
import { QualityControlEngine } from './src/agents/implementations/QualityControlEngine';
import { PublishingEngine } from './src/agents/implementations/PublishingEngine';
import { ConsoleLogger, LogLevel } from './src/core/logger';
import { EventBus } from './src/core/event-bus';
import { IAgentContext } from './src/agents/contracts/IAgentContext';

const PID = 'pipeline_1783564340715_oeni3';
const IN = path.join('output', PID);
const OUT = path.join(IN, 'publish');
const VIDEO = path.join(OUT, 'test_render.mp4');

async function run() {
  if (!fs.existsSync(VIDEO)) {
    console.error('Video not found:', VIDEO);
    process.exit(1);
  }
  const vstat = fs.statSync(VIDEO);
  console.log(`Video: ${VIDEO} (${(vstat.size / 1024 / 1024).toFixed(1)} MB)`);

  const ctx: Partial<IAgentContext> = {
    agentId: 'finalize', correlationId: PID,
    eventBus: new EventBus(), logger: new ConsoleLogger(LogLevel.DEBUG),
    config: { outputDir: IN } as any, metadata: {},
    sendMessage: async () => {}, getState: async () => null, setState: async () => {},
  };

  // QC
  console.log('\n--- QC Engine ---');
  const qc = new QualityControlEngine();
  await qc.initialize(ctx as IAgentContext);
  const qr = await qc.execute({
    timelinePath: path.join(IN, PID, 'timeline.json'),
    storyboardPath: path.join(IN, 'storyboard.json'),
    assetPlanPath: path.join(IN, 'asset_plan.json'),
    videoPath: VIDEO,
  } as any, PID);
  if (qr.isFailure) {
    console.error('QC failed:', qr.error);
  } else {
    console.log('QC result:', JSON.stringify((qr.value as any).qualityScore ?? qr.value, null, 2));
  }

  // Publishing
  console.log('\n--- Publishing Engine ---');
  const pub = new PublishingEngine();
  await pub.initialize(ctx as IAgentContext);
  const pr = await pub.execute({
    videoPath: VIDEO,
    timelinePath: path.join(IN, PID, 'timeline.json'),
    storyboardPath: path.join(IN, 'storyboard.json'),
    assetPlanPath: path.join(IN, 'asset_plan.json'),
    topic: 'kenapa matematika itu sulit bagi kebanyakan orang',
    contentType: 'educational',
    targetAudience: 'pelajar dan mahasiswa',
    outputDir: OUT,
    correlationId: PID,
  } as any, PID);
  if (pr.isFailure) {
    console.error('Publisher failed:', pr.error);
  } else {
    console.log('Publishing OK:', JSON.stringify((pr.value as any).metadata?.title ?? 'OK').slice(0, 80));
  }

  console.log('\n=== COMPLETE ===');
  console.log(`Video: ${VIDEO}`);
  console.log(`Size: ${(vstat.size / 1024 / 1024).toFixed(1)} MB`);
}

run().catch(console.error);
