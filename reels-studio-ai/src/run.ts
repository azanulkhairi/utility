import './loadEnv';
import { WorkflowEngine } from './workflow/engine/WorkflowEngine';
import { ProductionWorkflow, ProductionConfig } from './workflow/ProductionWorkflow';
import { ConsoleLogger, LogLevel } from './core/logger';
import { EventBus } from './core/event-bus';
import { IAgentContext } from './agents/contracts/IAgentContext';
import { ResearchAgent } from './agents/implementations/ResearchAgent';
import { ScriptAgent } from './agents/implementations/ScriptAgent';
import { resolveGenre } from './agents/genre/genreSystem';
import { NarrativeEngine } from './agents/implementations/NarrativeEngine';
import { CreativeDirectorEngine } from './agents/implementations/CreativeDirectorEngine';
import { VisualReasoningEngine } from './agents/implementations/VisualReasoningEngine';
import type { JSON } from './core/types';
import * as fs from 'fs';
import * as path from 'path';

interface CliArgs {
  topic?: string;
  keywords?: string[];
  audience?: string;
  type?: string;
  output?: string;
  structure?: string;
  tone?: string;
  duration?: number;
  agent?: string;
  input?: string;
  language?: string;
  watch?: boolean;
  export?: string;
  platform?: string;
  genre?: string;
}

function parseArgs(): CliArgs {
  const args = process.argv.slice(2);
  const parsed: Partial<CliArgs> = {};

  for (let i = 0; i < args.length; i++) {
    switch (args[i]) {
      case '--topic':
        parsed.topic = args[++i] || '';
        break;
      case '--keywords':
        parsed.keywords = (args[++i] || '').split(',').map((k: string) => k.trim());
        break;
      case '--audience':
        parsed.audience = args[++i];
        break;
      case '--type':
        parsed.type = args[++i];
        break;
      case '--output':
        parsed.output = args[++i];
        break;
      case '--structure':
        parsed.structure = args[++i];
        break;
      case '--tone':
        parsed.tone = args[++i];
        break;
      case '--duration':
        parsed.duration = parseInt(args[++i] || '0', 10) || undefined;
        break;
      case '--agent':
        parsed.agent = args[++i];
        break;
      case '--input':
        parsed.input = args[++i];
        break;
      case '--language':
        parsed.language = args[++i];
        break;
      case '--watch':
        parsed.watch = true;
        break;
      case '--export':
        parsed.export = args[++i];
        break;
      case '--platform':
        parsed.platform = args[++i];
        break;
      case '--genre':
        parsed.genre = args[++i];
        break;
    }
  }

  return parsed;
}

function printUsage(): void {
  console.log(`
Reels Studio AI - Facebook Reels Production Pipeline (DAG Engine v2)

Usage:
  npm run pipeline -- --topic "Your Topic" [options]

Options:
  --topic TEXT       Topic for video content (required)
  --keywords LIST    Comma-separated keywords
  --audience TEXT    Target audience (e.g., "beginners", "experts")
  --type TEXT        Content type: reels_motivation, reels_psychology, reels_finance, reels_facts, reels_book, reels_opinion, reels_mythbust
  --genre TEXT       Genre (overrides --type): facts, book, psychology, opinion, mythbust, finance
  --output DIR       Output directory (default: output)
  --structure TEXT   Narrative structure
  --tone TEXT        Tone: energetic, inspirational, calm
  --duration SECS    Target duration in seconds (default: 30 for reels, 300 for youtube)
  --language TEXT    Language: indonesian, english (default: indonesian)
  --platform TEXT    Platform: facebook (default), youtube
  --watch            Watch pipeline execution progress in real-time
  --export FILE      Export workflow DAG as JSON for visualization

  Run single agent:
  --agent NAME       Agent: research, script, narrative, creative, visual, storyboard, asset
  --input FILE       Input JSON file for the agent
  --output FILE      Output JSON file

Outputs:
  output/{execution_id}/
    research.json
    script.json
    story.json
    creative_direction.json
    visual_plan.json
    storyboard.json
    asset_plan.json
    pipeline_summary.json
    execution_report.json
`);
}

function printProgress(_executionId: string, workflowName: string, progress: number, step: string): void {
  const barWidth = 30;
  const filled = Math.round((progress / 100) * barWidth);
  const empty = barWidth - filled;
  const bar = '\u2588'.repeat(filled) + '\u2591'.repeat(empty);
  process.stdout.write(`\r  [${bar}] ${progress}% | ${workflowName} | ${step}`);
}

async function main(): Promise<void> {
  const args = parseArgs();

  if (args.export) {
    await exportWorkflow(args.export);
    return;
  }

  if (args.agent && args.input) {
    const outputFile = args.output || `output/${args.agent}_output.json`;
    await runDirectAgent(args.agent, args.input, outputFile);
    return;
  }

  if (!args.topic) {
    printUsage();
    process.exit(1);
  }

  const logger = new ConsoleLogger(LogLevel.INFO);
  const eventBus = new EventBus();

  const isFacebook = args.platform === 'facebook' || args.platform === 'reels';
  const config: ProductionConfig = {
    topic: args.topic,
    keywords: args.keywords,
    targetAudience: args.audience || (isFacebook ? 'facebook_users' : 'general'),
    contentType: args.type || (isFacebook ? 'reels_motivation' : 'educational'),
    outputDir: args.output,
    structureType: args.structure || (isFacebook ? 'reels_hook_body_cta' : 'three_act'),
    tone: args.tone || (isFacebook ? 'energetic' : 'informative'),
    duration: args.duration || (isFacebook ? 30 : 300),
    targetLanguage: args.language || 'id',
    platform: args.platform || 'youtube',
    genre: resolveGenre({ explicitGenre: args.genre, topic: args.topic, contentType: args.type }),
    videoStyle: isFacebook ? 'facebook_reels' : undefined,
  };

  const workflow = new ProductionWorkflow(config);
  const engine = new WorkflowEngine(eventBus, logger);

  const registerResult = await engine.registerWorkflow(workflow);
  if (registerResult.isFailure) {
    console.error(`Failed to register workflow: ${registerResult.error}`);
    process.exit(1);
  }

  console.log('\n' + '\u2550'.repeat(50));
  console.log(`  Reels Studio AI - ${isFacebook ? 'Facebook Reels' : 'YouTube'} Pipeline`);
  console.log('\u2550'.repeat(50) + '\n');
  console.log(`  Topic:      ${config.topic}`);
  console.log(`  Platform:   ${config.platform || 'youtube'}`);
  console.log(`  Keywords:   ${config.keywords?.join(', ') || 'none'}`);
  console.log(`  Audience:   ${config.targetAudience || 'general'}`);
  console.log(`  Type:       ${config.contentType || 'auto'}`);
  console.log(`  Duration:   ${config.duration || 'auto'}s`);
  console.log(`  Nodes:      ${workflow.nodes.length} agents in DAG`);
  console.log(`  Edges:      ${workflow.edges.length} dependencies`);
  console.log('\u2500'.repeat(50) + '\n');

  if (args.watch) {
    eventBus.subscribe('agent.execution.started', {
      handle: (event) => {
        const m = event.metadata as Record<string, unknown>;
        logger.info(`\u25B6 ${m.agentName} (${m.agentId}) started`);
      },
    });
    eventBus.subscribe('agent.execution.completed', {
      handle: (event) => {
        const m = event.metadata as Record<string, unknown>;
        const crit = (m.critiqueResults as Array<Record<string, unknown>>) || [];
        const score = crit.length > 0
          ? (crit.reduce((s, c) => s + Number(c.score || 0), 0) / crit.length * 100).toFixed(0)
          : 'N/A';
        logger.info(
          `\u2713 ${m.agentName} complete (${m.durationMs}ms, self-critique: ${score}%)`
        );
      },
    });
    eventBus.subscribe('agent.execution.failed', {
      handle: (event) => {
        const m = event.metadata as Record<string, unknown>;
        logger.error(`\u2717 ${m.agentName} failed: ${(m.errors as string[] || []).join(', ')}`);
      },
    });
  }

  const projectId = `proj_${Date.now()}`;
  const startTime = Date.now();

  const execResult = await engine.startExecution(
    workflow.id,
    projectId,
    { config, cliArgs: args } as unknown as JSON
  );

  if (execResult.isFailure) {
    console.error(`Failed to start execution: ${execResult.error}`);
    process.exit(1);
  }

  const executionId = execResult.value;

  const pollingInterval = setInterval(async () => {
    const statusResult = await engine.getExecutionStatus(executionId);
    if (statusResult.isSuccess) {
      const status = statusResult.value;
      const execFull = await engine.getExecution(executionId);
      const progress = execFull.isSuccess ? execFull.value.progress : 0;
      if (status === 'running') {
        const currentNode = execFull.isSuccess ? execFull.value.currentNodeId || '' : '';
        printProgress(executionId, workflow.name, progress, `${currentNode}`);
      }
    }
  }, 500);

  const maxWaitMs = 1800000;
  const pollStart = Date.now();

  while (true) {
    await sleep(1000);
    const statusResult = await engine.getExecutionStatus(executionId);
    if (statusResult.isFailure) {
      console.error(`\nExecution error: ${statusResult.error}`);
      break;
    }

    const status = statusResult.value;
    if (status === 'completed' || status === 'failed' || status === 'cancelled') {
      clearInterval(pollingInterval);
      process.stdout.write('\n\n');
      const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
      const execFull = await engine.getExecution(executionId);

      if (status === 'completed') {
        console.log('\u2550'.repeat(50));
        console.log('  PIPELINE COMPLETED SUCCESSFULLY');
        console.log('\u2550'.repeat(50));
        console.log(`  Execution ID: ${executionId}`);
        console.log(`  Duration:     ${elapsed}s`);

        if (execFull.isSuccess) {
          const nodeResults = execFull.value.nodeResults;
          console.log(`  Nodes:        ${nodeResults.size}/${workflow.nodes.length} completed`);
          for (const [nodeId, output] of nodeResults) {
            const out = output as Record<string, unknown>;
            const summary = out.wordCount
              ? `${out.wordCount} words`
              : out.scenes
                ? `${(out.scenes as Array<unknown>).length} scenes`
                : out.keyPoints
                  ? `${(out.keyPoints as Array<unknown>).length} key points`
                  : '\u2713';
            console.log(`    \u2713 ${nodeId}: ${summary}`);
          }
        }
      } else {
        console.log('\u2550'.repeat(50));
        console.log(`  PIPELINE ${status.toUpperCase()}`);
        console.log('\u2550'.repeat(50));
        console.log(`  Execution ID: ${executionId}`);
        console.log(`  Duration:     ${elapsed}s`);
        if (execFull.isSuccess && execFull.value.error) {
          console.log(`  Error:        ${execFull.value.error}`);
        }
      }
      console.log('\u2550'.repeat(50) + '\n');
      break;
    }

    if (Date.now() - pollStart > maxWaitMs) {
      clearInterval(pollingInterval);
      await engine.cancelExecution(executionId);
      console.error('\nPipeline timed out after 30 minutes');
      break;
    }
  }
}

async function runDirectAgent(agentName: string, inputFile: string, outputFile: string): Promise<void> {
  const agentMap: Record<string, string> = {
    'research': 'ResearchAgent',
    'script': 'ScriptAgent',
    'narrative': 'NarrativeEngine',
    'creative': 'CreativeDirectorEngine',
    'visual': 'VisualReasoningEngine',
  };

  if (!agentMap[agentName]) {
    console.error(`Unknown agent: ${agentName}. Available: ${Object.keys(agentMap).join(', ')}`);
    process.exit(1);
  }

  if (!fs.existsSync(inputFile)) {
    console.error(`Input file not found: ${inputFile}`);
    process.exit(1);
  }

  const input = JSON.parse(fs.readFileSync(inputFile, 'utf-8'));
  const logger = new ConsoleLogger(LogLevel.DEBUG);
  const eventBus = new EventBus();

  const context: IAgentContext = {
    agentId: agentName,
    correlationId: `direct_${Date.now()}`,
    eventBus,
    logger,
    config: { outputDir: path.dirname(outputFile) } as unknown as JSON,
    metadata: {},
    sendMessage: async () => {},
    getState: async () => null,
    setState: async () => {},
  };

  let agent;
  switch (agentName) {
    case 'research': agent = new ResearchAgent(); break;
    case 'script': agent = new ScriptAgent(); break;
    case 'narrative': agent = new NarrativeEngine(); break;
    case 'creative': agent = new CreativeDirectorEngine(); break;
    case 'visual': agent = new VisualReasoningEngine(); break;
    default: throw new Error(`Unknown agent: ${agentName}`);
  }

  await agent.initialize(context);
  const result = await agent.execute(input as unknown as JSON, context.correlationId);

  if (result.isFailure) {
    console.error(`Agent ${agentName} failed:`, result.error);
    process.exit(1);
  }

  const dir = path.dirname(outputFile);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(outputFile, JSON.stringify(result.value, null, 2));
  console.log(`Agent ${agentName} output written to ${outputFile}`);
}

async function exportWorkflow(outputPath: string): Promise<void> {
  const sampleConfig: ProductionConfig = {
    topic: 'Sample Topic',
    duration: 300,
  };
  const workflow = new ProductionWorkflow(sampleConfig);

  const dag = {
    id: workflow.id,
    name: workflow.name,
    version: workflow.version,
    description: workflow.description,
    nodes: workflow.nodes.map(n => ({
      id: n.id,
      name: n.name,
      type: n.type,
      timeout: n.timeout,
      retryCount: n.retryCount,
    })),
    edges: workflow.edges.map(e => ({
      from: e.sourceNodeId,
      to: e.targetNodeId,
      condition: e.condition || null,
    })),
  };

  const dir = path.dirname(outputPath);
  if (dir) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(outputPath, JSON.stringify(dag, null, 2));
  console.log(`Workflow DAG exported to ${outputPath}`);
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

if (require.main === module) {
  main().catch((error) => {
    console.error('Pipeline failed:', error);
    process.exit(1);
  });
}
