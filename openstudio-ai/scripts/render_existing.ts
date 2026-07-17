import { RenderingEngine } from '../src/agents/implementations/RenderingEngine';
import { IAgentContext } from '../src/agents/contracts/IAgentContext';
import { ConsoleLogger, LogLevel } from '../src/core/logger';
import { EventBus } from '../src/core/event-bus';
import type { JSON } from '../src/core/types';
import * as path from 'path';

async function main(): Promise<void> {
  const execId = process.argv[2];
  if (!execId) {
    console.error('Usage: ts-node scripts/render_existing.ts <execDir> [colorGrade]');
    process.exit(1);
  }
  const base = path.resolve('output', execId);
  const colorGrade = process.argv[3] || undefined;

  const context: IAgentContext = {
    agentId: 'rendering-engine',
    correlationId: execId,
    eventBus: new EventBus(),
    logger: new ConsoleLogger(LogLevel.INFO),
    config: { outputDir: 'output' } as unknown as JSON,
    metadata: {},
    sendMessage: async () => {},
    getState: async () => null,
    setState: async () => {},
  };

  const engine = new RenderingEngine();
  await engine.initialize(context);

  const input = {
    timelinePath: path.join(base, 'timeline.json'),
    voicePath: path.join(base, 'voiceover.wav'),
    scriptPath: path.join(base, 'script.json'),
    assetPlanPath: path.join(base, 'asset_plan.json'),
    musicPath: undefined as string | undefined,
    assetsDir: path.join(base, 'assets'),
    outputPath: path.join(base, 'final_video.mp4'),
    colorGrade,
  };

  const result = await engine.execute(input as unknown as JSON, execId);
  if (result.isFailure) {
    console.error('Rendering FAILED:', result.error);
    process.exit(1);
  }
  const out = result.value as Record<string, unknown>;
  console.log('Rendering OK:');
  console.log('  outputPath:', out.outputPath);
  console.log('  duration:', (out.duration as number)?.toFixed(1), 's');
  console.log('  sizeMB:', ((out.fileSizeBytes as number) / 1024 / 1024).toFixed(1));
  const stages = (out.stages as Array<Record<string, unknown>>) || [];
  for (const s of stages) {
    console.log(`  [${s.status}] ${s.name}: ${s.detail}`);
  }
}

main().catch((e) => {
  console.error('Script error:', e);
  process.exit(1);
});
