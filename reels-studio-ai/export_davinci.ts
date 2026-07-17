import './src/loadEnv';
import * as fs from 'fs';
import * as path from 'path';
import { exportDaVinci } from './src/export/DaVinciExport';

/**
 * export_davinci.ts
 *
 * Turns an existing pipeline output into a DaVinci-ready package:
 *   output/<id>/davinci_export/scene_NN.wav  + scene_NN.srt + davinci_export.json
 *
 * Usage:
 *   npx ts-node export_davinci.ts                 # auto-pick latest output dir
 *   npx ts-node export_davinci.ts <pipelineId>    # explicit output subdir
 *   npx ts-node export_davinci.ts <outputDir> en  # explicit dir + language
 */
function findLatestOutputDir(): string | null {
  const root = path.join(process.cwd(), 'output');
  if (!fs.existsSync(root)) return null;
  const dirs = fs
    .readdirSync(root)
    .filter((d) => /^pipeline_|^exec_/.test(d))
    .map((d) => ({ d, t: fs.statSync(path.join(root, d)).mtimeMs }))
    .sort((a, b) => b.t - a.t);
  return dirs.length ? path.join(root, dirs[0].d) : null;
}

function main() {
  const arg = process.argv[2];
  const lang = process.argv[3] || 'id';

  let inputDir: string;
  let pipelineId: string | undefined;

  if (!arg) {
    const latest = findLatestOutputDir();
    if (!latest) {
      console.error('No output directory found. Run the agent pipeline first.');
      process.exit(1);
    }
    inputDir = latest;
  } else if (fs.existsSync(arg) && fs.statSync(arg).isDirectory()) {
    inputDir = path.resolve(arg);
  } else {
    inputDir = path.join(process.cwd(), 'output', arg);
    pipelineId = arg;
  }

  if (!fs.existsSync(inputDir)) {
    console.error(`Input dir not found: ${inputDir}`);
    process.exit(1);
  }

  console.log(`\n=== DaVinci Export ===`);
  console.log(`Input : ${inputDir}`);
  console.log(`Lang  : ${lang}`);

  const result = exportDaVinci({ inputDir, pipelineId, language: lang });

  console.log(`\nExport complete -> ${result.exportDir}`);
  console.log(`Voice : ${path.basename(result.voicePath)} (${result.totalDuration.toFixed(1)}s)`);
  console.log(`Scenes: ${result.scenes.length}`);
  for (const sc of result.scenes) {
    const kp = sc.keyPoints.length ? sc.keyPoints[0].slice(0, 60) + (sc.keyPoints[0].length > 60 ? '…' : '') : '(no subtitle)';
    console.log(`  Scene ${String(sc.sceneNumber).padStart(2, '0')}: ${sc.duration.toFixed(1)}s  ${sc.audioFile}  · ${kp}`);
  }
  console.log(`\nManifest : ${result.manifestPath}`);
  console.log(`CSV      : ${result.csvPath}`);
  console.log(`Full SRT : ${result.fullSrtPath}`);
}

main();
