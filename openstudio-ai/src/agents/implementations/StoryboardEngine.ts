import { BaseAgent } from '../base/BaseAgent';
import { IAgentContext } from '../contracts/IAgentContext';
import { IAgentMessage } from '../contracts/IAgentMessage';
import { Result, JSON, ID } from '../../core/types';
import { VisualPlanOutput, ParagraphVisualAnalysis } from './VisualReasoningEngine';
import * as fs from 'fs';
import * as path from 'path';

export interface StoryboardInput {
  visualPlan: VisualPlanOutput;
  targetDuration?: number;
  shotsPerNarrationMin?: number;
  shotsPerNarrationMax?: number;
}

export interface StoryboardShot {
  shotNumber: number;
  id: ID;
  description: string;
  camera: StoryboardCamera;
  motion: string;
  lighting: StoryboardLighting;
  duration: number;
  transition: StoryboardTransition;
  purpose: string;
  emotion: string;
  retentionGoal: string;
  visualDiversityScore: number;
  repetitionWarnings: string[];
  optimizationNotes: string[];
  pacingNotes: string[];
  subtitleText?: string;
  subtitlePlacement?: 'top' | 'center' | 'bottom' | 'left' | 'right';
  subtitleAnimation?: 'typewriter' | 'fade' | 'slide-up' | 'scale-in' | 'kinetic';
  subtitleSyncPoint?: number;
  entryAnimation?: 'ease-in' | 'bounce' | 'slide' | 'fade' | 'scale' | 'morph';
  exitAnimation?: 'ease-out' | 'bounce' | 'slide' | 'fade' | 'scale' | 'morph';
  animationDuration?: number;
  easingCurve?: 'ease' | 'ease-in' | 'ease-out' | 'ease-in-out' | 'linear';
}

export interface StoryboardCamera {
  shotType: string;
  angle: string;
  movement: string;
  focalLength: string;
  framing: string;
  composition: StoryboardComposition;
}

export interface StoryboardComposition {
  foreground: string;
  midground: string;
  background: string;
  depth: string;
  leadingLines: string;
  lightSource: string;
  subject: string;
  secondarySubject: string;
}

export interface StoryboardLighting {
  setup: string;
  temperature: string;
  intensity: string;
}

export interface StoryboardTransition {
  inType: string;
  outType: string;
  duration: number;
}

export interface StoryboardScene {
  sceneNumber: number;
  name: string;
  totalDuration: number;
  shots: StoryboardShot[];
  diversityScore: number;
  repetitionAlerts: string[];
  optimizationSummary: string;
}

export interface StoryboardMetadata {
  agentId: string;
  agentVersion: string;
  generatedAt: number;
  processingTimeMs: number;
  totalScenes: number;
  totalShots: number;
  totalDuration: number;
  overallDiversityScore: number;
  overallPacingRhythm: string;
  subAgents: string[];
  inputVisualPlanId: string;
}

export interface StoryboardOutput {
  projectTitle: string;
  scenes: StoryboardScene[];
  metadata: StoryboardMetadata;
}

const CAMERA_LIBRARY = [
  'Wide', 'Macro', 'POV', 'Drone', 'Orbit', 'Tracking',
  'Handheld', 'Overhead', 'Insert', 'Reflection', 'Silhouette',
  'Extreme Close', 'Tilt', 'Crane', 'Dutch Angle',
] as const;

type CameraType = (typeof CAMERA_LIBRARY)[number];

const CAMERA_SIZE: Record<CameraType, 'wide' | 'medium' | 'close'> = {
  'Wide': 'wide',
  'Macro': 'close',
  'POV': 'medium',
  'Drone': 'wide',
  'Orbit': 'medium',
  'Tracking': 'medium',
  'Handheld': 'medium',
  'Overhead': 'wide',
  'Insert': 'close',
  'Reflection': 'close',
  'Silhouette': 'close',
  'Extreme Close': 'close',
  'Tilt': 'medium',
  'Crane': 'medium',
  'Dutch Angle': 'medium',
};

const PURPOSES = ['Introduce', 'Explain', 'Reveal', 'Evidence', 'Emotion', 'Reflection', 'Result'] as const;

const MOVEMENTS: Record<string, string> = {
  'Wide': 'gentle crane descent revealing depth layers',
  'Macro': 'micro-dolly along the surface texture',
  'POV': 'subjective sway — breathing handheld step',
  'Drone': 'sweeping arc gaining altitude then leveling',
  'Orbit': '180-degree orbit around the subject',
  'Tracking': 'lateral tracking following the line of action',
  'Handheld': 'cinematic verite — organic float with micro-adjustments',
  'Overhead': 'slow vertical descent toward the composition center',
  'Insert': 'precision slide from context to detail',
  'Reflection': 'slow zoom into the reflective surface then rack focus through it',
  'Silhouette': 'gradual reveal as light source rotates edge-on',
  'Extreme Close': 'micro-scout — creeping across the surface texture',
  'Tilt': 'slow vertical tilt from feet to face revealing scale',
  'Crane': 'ascending crane lift widening the context',
  'Dutch Angle': 'rolling drift with gradual angle increase',
};

const FOCAL_LENGTHS: Record<string, string> = {
  'Wide': '18mm', 'Macro': '105mm', 'POV': '24mm', 'Drone': '16mm',
  'Orbit': '50mm', 'Tracking': '35mm', 'Handheld': '28mm', 'Overhead': '24mm',
  'Insert': '85mm', 'Reflection': '50mm', 'Silhouette': '135mm',
  'Extreme Close': '100mm', 'Tilt': '35mm', 'Crane': '24mm', 'Dutch Angle': '28mm',
};

const FRAMING: Record<string, string> = {
  'Wide': 'expansive — subject small in vast environment',
  'Macro': 'magnified — filling the frame with minute detail',
  'POV': 'subjective — as if the viewer is present',
  'Drone': 'god\'s eye — unmoored floating perspective',
  'Orbit': 'encircling — subject held at center as world rotates',
  'Tracking': 'dynamic — moving parallel to action',
  'Handheld': 'intimate — close and slightly unstable',
  'Overhead': 'top-down — flat geometric abstraction',
  'Insert': 'focused — isolating one element from its context',
  'Reflection': 'mediated — seen through a reflective surface',
  'Silhouette': 'negative — shape defined by absence of light',
  'Extreme Close': 'invasive — filling the frame beyond comfort',
  'Tilt': 'measuring — slowly scanning vertical scale',
  'Crane': 'ascending — rising from ground to reveal scope',
  'Dutch Angle': 'unsettled — horizon tilted, tension introduced',
};

const LIGHTING_SETUPS: Record<string, { setup: string; temperature: string; intensity: string }> = {
  'Wide': { setup: 'ambient natural — sun diffused through cloud layer', temperature: '5600K', intensity: 'soft' },
  'Macro': { setup: 'ring light with dual side fill — clinical reveal', temperature: '4800K', intensity: 'clinical' },
  'POV': { setup: 'practicals in frame — motivated by diegetic sources', temperature: '3200K', intensity: 'motivated' },
  'Drone': { setup: 'top-down ambient — flat even illumination', temperature: '6500K', intensity: 'diffuse' },
  'Orbit': { setup: 'three-point rotating — key moves with camera', temperature: '4300K', intensity: 'dramatic' },
  'Tracking': { setup: 'striplight array — shadows stretch horizontally', temperature: '4000K', intensity: 'contrasty' },
  'Handheld': { setup: 'single soft key from window — no fill, natural falloff', temperature: '5500K', intensity: 'naturalistic' },
  'Overhead': { setup: 'downlight pool — circle of illumination on subject', temperature: '4200K', intensity: 'focused' },
  'Insert': { setup: 'spotlight with flag cuts — precise edge', temperature: '5000K', intensity: 'surgical' },
  'Reflection': { setup: 'bounced soft light off reflector card', temperature: '4800K', intensity: 'diffused' },
  'Silhouette': { setup: 'strong backlight only — no fill, rim defines edge', temperature: '6500K', intensity: 'extreme' },
  'Extreme Close': { setup: 'fiber optic point light grazing the surface', temperature: '4500K', intensity: 'intimate' },
  'Tilt': { setup: 'vertical strip lights — shadows stretch top to bottom', temperature: '4000K', intensity: 'sculpting' },
  'Crane': { setup: 'ambient opens as camera rises — from shadow to full light', temperature: '5200K', intensity: 'expanding' },
  'Dutch Angle': { setup: 'cross-light from both sides — split face', temperature: '3800K', intensity: 'high contrast' },
};

const COMPOSITIONS: Record<string, StoryboardComposition> = {
  'Wide': {
    foreground: 'silhouetted tree branch or architectural frame at frame edge',
    midground: 'main subject or action zone occupying the central plane',
    background: 'horizon line or skyline with atmospheric perspective receding',
    depth: 'three distinct planes separated by at least 15 feet of z-space',
    leadingLines: 'road, river, or shadow line converging toward the subject',
    lightSource: 'off-screen upper right — sun or practical casting long shadows forward',
    subject: 'the central figure or structure occupying the lower third intersection',
    secondarySubject: 'a smaller contrasting element in the opposite third — scale reference',
  },
  'Macro': {
    foreground: 'out-of-focus plane just in front of focal zone — depth cue',
    midground: 'the textured surface or organism in razor-sharp focus',
    background: 'abstract bokeh shapes at least 3 stops under',
    depth: 'compressed z-space with extreme foreground-background separation',
    leadingLines: 'vein, crack, or fibre directing eye across the surface',
    lightSource: 'ring light encircling the lens — shadowless or wrap-around',
    subject: 'the main texture or organism at 1:1 magnification',
    secondarySubject: 'a dust particle or contrasting micro-element for scale',
  },
  'POV': {
    foreground: 'the viewer\'s own hand or tool entering frame bottom edge',
    midground: 'the space immediately ahead — 3-8 feet in front',
    background: 'the environment receding toward a distant focal point',
    depth: 'parallax generated by natural head movement',
    leadingLines: 'floor pattern or wall edge directing gaze forward',
    lightSource: 'diegetic — a lamp, window, or screen within the scene',
    subject: 'the object of the viewer\'s direct gaze',
    secondarySubject: 'a peripheral element the viewer could glance toward',
  },
  'Drone': {
    foreground: 'rooftops or treetops rushing past beneath',
    midground: 'the main geographic feature or structure',
    background: 'horizon curving at the frame edge',
    depth: 'vertical distance emphasized by shadow length',
    leadingLines: 'roads, fences, or waterways creating geometric ground pattern',
    lightSource: 'high noon sun — flat overhead, minimal shadows',
    subject: 'the building, crowd, or landscape feature from above',
    secondarySubject: 'a vehicle or person revealing scale of the main subject',
  },
  'Orbit': {
    foreground: 'leading edge of the orbit path — blurring past',
    midground: 'the subject held stationary at rotational center',
    background: 'environment rotating behind the subject',
    depth: 'parallax between near and far planes as camera moves',
    leadingLines: 'imaginary circle traced by the camera motion itself',
    lightSource: 'key light fixed in world space — subject catches and loses light',
    subject: 'the central figure or object at the orbit\'s pivot point',
    secondarySubject: 'a background element that slides in and out of frame',
  },
  'Tracking': {
    foreground: 'blurred posts or objects rushing past — speed cue',
    midground: 'the subject moving parallel to camera',
    background: 'landscape sliding by at a slower rate (motion parallax)',
    depth: 'distance between track path and background buildings',
    leadingLines: 'railings, tracks, or pavement lines running parallel to movement',
    lightSource: 'side light from track direction — raking across the subject',
    subject: 'the person or vehicle being followed',
    secondarySubject: 'reflection in a passing window or puddle',
  },
  'Handheld': {
    foreground: 'out-of-focus shoulder or object near the lens',
    midground: 'the main action or conversation zone',
    background: 'room depth or street receding',
    depth: 'realistic spatial relationships from human-height camera',
    leadingLines: 'furniture edges, door frames, curb lines',
    lightSource: 'existing light — window, overhead fluorescent, streetlamp',
    subject: 'the person or action the camera is following',
    secondarySubject: 'an object the subject interacts with or gestures toward',
  },
  'Overhead': {
    foreground: 'top of subject\'s head or shoulders entering frame',
    midground: 'the desk, table, or ground plane below',
    background: 'floor patterns or ground texture receding upward in frame',
    depth: 'compressed vertical space — flat lay effect',
    leadingLines: 'edges of table, rug, or arrangement lines',
    lightSource: 'overhead softbox or window skylight directly above',
    subject: 'the scene laid out below — objects or people from above',
    secondarySubject: 'a shadow or reflection revealing an unseen angle',
  },
  'Insert': {
    foreground: 'close edge of the object — slightly out of focus',
    midground: 'the critical detail — in sharp focus',
    background: 'soft uniform surface or out-of-focus context',
    depth: 'shallow — just enough to separate detail from background',
    leadingLines: 'a scratch, seam, or contour line on the object surface',
    lightSource: 'hard spot raking across the surface from frame left',
    subject: 'the specific detail — a hand, a tool, a page, a dial',
    secondarySubject: 'a shadow or reflection revealing material quality',
  },
  'Reflection': {
    foreground: 'the reflective surface itself — glass, water, mirror edge',
    midground: 'the reflected subject within the surface',
    background: 'the environment continuing beyond the reflection',
    depth: 'false depth — mirrored space creates a second virtual dimension',
    leadingLines: 'reflection edge or surface boundary',
    lightSource: 'light bouncing off the reflective surface — double source',
    subject: 'the reflection of the main subject, slightly distorted',
    secondarySubject: 'the original subject faintly visible in the non-reflected area',
  },
  'Silhouette': {
    foreground: 'completely black shape — no detail, only outline',
    midground: 'the space between subject and light source',
    background: 'bright background or sky — overexposed compared to subject',
    depth: 'radical — only two planes: black shape and bright background',
    leadingLines: 'the edge of the silhouette itself — the contour line',
    lightSource: 'strong backlight from behind the subject — no fill',
    subject: 'the silhouette — recognizable only by its outline',
    secondarySubject: 'a second smaller silhouette establishing depth',
  },
  'Extreme Close': {
    foreground: 'micro-detail — skin pore, paper fibre, pixel grid',
    midground: 'the main textural feature at maximum magnification',
    background: 'abstract color field — completely out of focus',
    depth: 'almost none — macro flatness with micro-texture variation',
    leadingLines: 'a wrinkle, grain line, or hair crossing the frame',
    lightSource: 'fiber optic point light grazing at extreme angle',
    subject: 'a single eye, a fingerprint, a single letter, a thread',
    secondarySubject: 'a dust mote or imperfection providing contrast',
  },
  'Tilt': {
    foreground: 'the base of the subject — feet, foundation, pedestal',
    midground: 'the body or middle section rising through frame',
    background: 'sky or ceiling at the top, ground at the bottom',
    depth: 'vertical depth — height measured from bottom to top of frame',
    leadingLines: 'vertical edges of the subject — a spine, a column, a wall',
    lightSource: 'top-down or bottom-up — emphasizing height',
    subject: 'the full vertical extent of the subject from base to apex',
    secondarySubject: 'something at the top contrasting with the base',
  },
  'Crane': {
    foreground: 'ground detail receding as camera rises — grass, floor tiles',
    midground: 'the expanding middle ground — more revealed with height',
    background: 'the horizon or sky opening up as ascent completes',
    depth: 'continuously expanding — more z-planes appear with each foot of rise',
    leadingLines: 'converging lines that spread apart as perspective widens',
    lightSource: 'ambient brightens as camera clears obstacles',
    subject: 'the scene below growing smaller — context over character',
    secondarySubject: 'a previously hidden element revealed by the ascent',
  },
  'Dutch Angle': {
    foreground: 'a wedge of negative space at the low side of the tilt',
    midground: 'the subject leaning against the diagonal',
    background: 'the horizon tilted at the same angle',
    depth: 'unstable — planes feel disconnected and precarious',
    leadingLines: 'diagonal edges — walls, shadows, beams all aligning off-axis',
    lightSource: 'cross light — two sources from opposite sides, unequal intensity',
    subject: 'the main figure or object canted off the vertical',
    secondarySubject: 'a balancing element at the high side of the frame',
  },
};

const TRANSITIONS_IN: Record<string, string> = {
  'Wide': 'cross dissolve from black', 'Macro': 'rack focus into sharp',
  'POV': 'blink wipe', 'Drone': 'aerial glide in', 'Orbit': 'radial wipe',
  'Tracking': 'speed ramp from previous motion', 'Handheld': 'hard jolt cut',
  'Overhead': 'vertical drop into frame', 'Insert': 'iris in from dot',
  'Reflection': 'glass shatter to reveal', 'Silhouette': 'fade up from pure black',
  'Extreme Close': 'micro zoom in', 'Tilt': 'vertical wipe from bottom',
  'Crane': 'rise from ground level', 'Dutch Angle': 'spiral whip pan',
};

const TRANSITIONS_OUT: Record<string, string> = {
  'Wide': 'dissolve to wider', 'Macro': 'rack focus out to blur',
  'POV': 'blink wipe to black', 'Drone': 'aerial exit accelerating away',
  'Orbit': 'speed ramp as orbit accelerates', 'Tracking': 'subject exits frame — hold on empty space',
  'Handheld': 'lower to ground then black', 'Overhead': 'zoom out to abstraction',
  'Insert': 'iris out to context', 'Reflection': 'fog over surface',
  'Silhouette': 'fade to white', 'Extreme Close': 'micro zoom out',
  'Tilt': 'vertical wipe to top', 'Crane': 'lower back to ground',
  'Dutch Angle': 'spiral whip to next scene',
};

const SUBTITLE_PLACEMENTS = ['top', 'center', 'bottom', 'left', 'right'] as const;

export class StoryboardEngine extends BaseAgent {
  readonly id = 'storyboard-engine';
  readonly name = 'Storyboard Engine';
  readonly version = '3.0.0';
  readonly description = 'Film storyboard artist — 3-6 shots per narration, 16-camera library, max 3s per shot, pattern interrupts every 25s, no static compositions';
  readonly capabilities = [
    'shot_planning', 'camera_library_16', 'purpose_rotation', 'composition_design',
    'pattern_interrupt', 'maximum_3s_shots', 'depth_composition',
  ];

  private outputDir = 'output';

  public async initialize(context: IAgentContext): Promise<Result<void>> {
    const result = await super.initialize(context);
    this.outputDir = String(context.config['outputDir'] || 'output');
    return result;
  }

  public async execute(input: JSON, correlationId: string): Promise<Result<JSON>> {
    const startTime = Date.now();
    this.setStatus('busy');
    try {
      const storyboardInput = input as unknown as StoryboardInput;
      if (!storyboardInput.visualPlan) {
        return Result.fail(new Error('StoryboardEngine: visualPlan data is required'));
      }
      const storyboard = this.buildStoryboard(storyboardInput);
      storyboard.metadata.processingTimeMs = Date.now() - startTime;
      await this.saveOutput(storyboard, correlationId);
      this.setStatus('ready');
      return Result.ok(storyboard as unknown as JSON);
    } catch (error) {
      this.setStatus('error');
      return Result.fail(error instanceof Error ? error : new Error(String(error)));
    }
  }

  protected async onMessage(message: IAgentMessage): Promise<Result<JSON>> {
    return Result.ok({ received: true, type: message.type });
  }

  private buildStoryboard(input: StoryboardInput): StoryboardOutput {
    const visualPlan = input.visualPlan;
    const analyses = visualPlan.analyses || [];
    const targetDuration = input.targetDuration || 360;

    const cameraUsage = new Map<CameraType, number>();
    const sizeRun = { wide: 0, medium: 0, close: 0 };
    let cumulativeSeconds = 0;

    const scenes: StoryboardScene[] = [];
    let globalShotNumber = 0;

    // First pass: build all shots with raw 3s duration
    type RawScene = { shots: StoryboardShot[]; rawDuration: number };
    const rawScenes: RawScene[] = [];

    for (let paraIdx = 0; paraIdx < analyses.length; paraIdx++) {
      const analysis = analyses[paraIdx];
      const narrationDur = this.estimatedDuration(analysis);

      const shotCount = Math.max(3, Math.min(6, Math.ceil(narrationDur / 2.5)));

      const purposes = this.pickPurposes(shotCount, paraIdx);

      const sceneShots: StoryboardShot[] = [];

      if (this.shouldInterrupt(cumulativeSeconds)) {
        const interrupt = this.patternInterruptShot(purposes[0], analysis);
        interrupt.shotNumber = ++globalShotNumber;
        interrupt.id = `shot_${paraIdx + 1}_interrupt` as ID;
        sceneShots.push(interrupt);
      }

      for (let i = 0; i < shotCount; i++) {
        globalShotNumber++;
        const camera = this.pickCamera(cameraUsage, sizeRun);
        const purpose = purposes[i];
        const comp = { ...COMPOSITIONS[camera] };
        const emotion = this.emotionForPurpose(purpose, analysis);
        const transitionIn = sceneShots.length === 0 ? 'hard cut from black' : TRANSITIONS_IN[camera];
        const transitionOut = i === shotCount - 1 ? 'fade to black' : TRANSITIONS_OUT[camera];

        sceneShots.push({
          shotNumber: globalShotNumber,
          id: `shot_${paraIdx + 1}_${i + 1}` as ID,
          description: this.describeShot(analysis, camera, purpose, i, shotCount),
          camera: {
            shotType: camera,
            angle: camera,
            movement: MOVEMENTS[camera],
            focalLength: FOCAL_LENGTHS[camera],
            framing: FRAMING[camera],
            composition: comp,
          },
          motion: MOVEMENTS[camera],
          lighting: { ...LIGHTING_SETUPS[camera] },
          duration: 3,
          transition: {
            inType: transitionIn,
            outType: transitionOut,
            duration: i === 0 || i === shotCount - 1 ? 300 : 200,
          },
          purpose,
          emotion,
          retentionGoal: this.retentionGoalFor(purpose),
          visualDiversityScore: this.diversityScore(cameraUsage),
          repetitionWarnings: [],
          optimizationNotes: [],
          pacingNotes: [`Shot ${i + 1}/${shotCount}, 3s, ${camera}, ${purpose}`],
          subtitleText: this.subtitleForShot(analysis, purpose, i),
          subtitlePlacement: this.pickSubtitlePlacement(camera),
          subtitleAnimation: this.pickSubtitleAnimation(purpose),
          subtitleSyncPoint: i === 0 ? 0.5 : 1.0,
          entryAnimation: this.pickEntryAnimation(i),
          exitAnimation: this.pickExitAnimation(i, shotCount),
          animationDuration: 0.4,
          easingCurve: this.pickEasingCurve(purpose),
        });

        cumulativeSeconds += 3;
      }

      const sceneDur = sceneShots.reduce((s, sh) => s + sh.duration, 0);
      rawScenes.push({ shots: sceneShots, rawDuration: sceneDur });
    }

    // Calculate raw total and scale factor to reach target duration
    const rawTotal = rawScenes.reduce((s, sc) => s + sc.rawDuration, 0);
    const scaleFactor = Math.max(1.0, targetDuration / Math.max(rawTotal, 1));

    // Second pass: apply scale factor to shot durations
    let scaledTotalDuration = 0;
    let scaledTotalShots = 0;
    let scaledDiversitySum = 0;

    for (let paraIdx = 0; paraIdx < rawScenes.length; paraIdx++) {
      const { shots } = rawScenes[paraIdx];
      const scaledShots: StoryboardShot[] = [];
      let shotCumulative = 0;

      for (const shot of shots) {
        const scaledDur = Math.round(shot.duration * scaleFactor * 10) / 10;
        shot.duration = Math.max(2, Math.min(12, scaledDur));
        shot.pacingNotes = [`Shot ${shot.shotNumber}, ${shot.duration.toFixed(1)}s, ${shot.camera.shotType}, ${shot.purpose}`];
        scaledShots.push(shot);
        shotCumulative += shot.duration;
      }

      scaledTotalShots += scaledShots.length;
      scaledTotalDuration += shotCumulative;
      scaledDiversitySum += scaledShots.reduce((s, sh) => s + sh.visualDiversityScore, 0);

      scenes.push({
        sceneNumber: paraIdx + 1,
        name: `Narration ${paraIdx + 1}: ${analyses[paraIdx].step1.coreMessage.slice(0, 50)}`,
        totalDuration: shotCumulative,
        shots: scaledShots,
        diversityScore: scaledShots.length
          ? scaledShots.reduce((s, sh) => s + sh.visualDiversityScore, 0) / scaledShots.length
          : 1,
        repetitionAlerts: this.repetitionAlerts(cameraUsage),
        optimizationSummary: `${scaledShots.length} shots x ${shotCumulative}s, camera: ${scaledShots.map(s => s.camera.shotType).join('/')}`,
      });
    }

    const overallDiversity = scaledTotalShots ? scaledDiversitySum / scaledTotalShots : 1;

    return {
      projectTitle: visualPlan.projectTitle,
      scenes,
      metadata: {
        agentId: this.id,
        agentVersion: this.version,
        generatedAt: Date.now(),
        processingTimeMs: 0,
        totalScenes: scenes.length,
        totalShots: scaledTotalShots,
        totalDuration: scaledTotalDuration,
        overallDiversityScore: overallDiversity,
        overallPacingRhythm: `dynamic_${scaleFactor.toFixed(1)}x_scaled`,
        subAgents: ['camera-alternator', 'purpose-rotator', 'composition-designer', 'pattern-interrupt-engine'],
        inputVisualPlanId: visualPlan.projectTitle,
      },
    };
  }

  // ── Camera selection ───────────────────────────────────────────────────────────

  private pickCamera(
    usage: Map<CameraType, number>,
    sizeRun: { wide: number; medium: number; close: number },
  ): CameraType {
    const candidates = CAMERA_LIBRARY.filter(c => {
      const used = usage.get(c) || 0;
      if (used >= 2) return false;
      const size = CAMERA_SIZE[c];
      if (sizeRun[size] >= 2) return false;
      return true;
    });

    if (candidates.length === 0) {
      sizeRun.wide = 0; sizeRun.medium = 0; sizeRun.close = 0;
      const minUse = Math.min(...CAMERA_LIBRARY.map(c => usage.get(c) || 0));
      const pick = CAMERA_LIBRARY.filter(c => (usage.get(c) || 0) === minUse)[0];
      usage.set(pick, (usage.get(pick) || 0) + 1);
      this.incrementSizeRun(sizeRun, CAMERA_SIZE[pick]);
      return pick;
    }

    const lastSize = sizeRun.wide >= 1 ? 'wide' : sizeRun.medium >= 1 ? 'medium' : 'close';
    const preferred = candidates.filter(c => CAMERA_SIZE[c] !== lastSize);
    const pool = preferred.length > 0 ? preferred : candidates;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    usage.set(pick, (usage.get(pick) || 0) + 1);
    this.incrementSizeRun(sizeRun, CAMERA_SIZE[pick]);
    return pick;
  }

  private incrementSizeRun(sizeRun: { wide: number; medium: number; close: number }, size: 'wide' | 'medium' | 'close'): void {
    if (size === 'wide') { sizeRun.wide++; sizeRun.medium = 0; sizeRun.close = 0; }
    else if (size === 'medium') { sizeRun.medium++; sizeRun.wide = 0; sizeRun.close = 0; }
    else { sizeRun.close++; sizeRun.wide = 0; sizeRun.medium = 0; }
  }

  // ── Purpose rotation ───────────────────────────────────────────────────────────

  private pickPurposes(count: number, paraIdx: number): string[] {
    const purposes: string[] = [];
    const offset = paraIdx * 3;
    for (let i = 0; i < count; i++) {
      const idx = (offset + i) % PURPOSES.length;
      const chosen = PURPOSES[idx];
      if (purposes.includes(chosen)) {
        let found = false;
        for (let j = 1; j < PURPOSES.length; j++) {
          const alt = PURPOSES[(idx + j) % PURPOSES.length];
          if (!purposes.includes(alt)) {
            purposes.push(alt);
            found = true;
            break;
          }
        }
        if (!found) {
          // All purposes used, recycle with a suffix
          purposes.push(`${chosen}_alt_${Math.floor(i / PURPOSES.length)}`);
        }
      } else {
        purposes.push(chosen);
      }
    }
    return purposes;
  }

  // ── Pattern interrupt ──────────────────────────────────────────────────────────

  private shouldInterrupt(cumulativeSeconds: number): boolean {
    return cumulativeSeconds > 0 && cumulativeSeconds % 25 < 3;
  }

  private patternInterruptShot(_purpose: string, _analysis: ParagraphVisualAnalysis): StoryboardShot {
    const interruptPurposes = ['Stop Motion', 'Diagram', 'Typography', 'Paper Animation', 'Macro', 'Physics Animation'];
    const typeIdx = Math.floor(Math.random() * interruptPurposes.length);
    const interruptType = interruptPurposes[typeIdx];

    const cameraMap: Record<string, CameraType> = {
      'Stop Motion': 'Insert',
      'Diagram': 'Overhead',
      'Typography': 'Insert',
      'Paper Animation': 'Macro',
      'Macro': 'Macro',
      'Physics Animation': 'Tilt',
    };
    const camera = cameraMap[interruptType] || 'Insert';
    const comp = { ...COMPOSITIONS[camera] };
    const emotion = 'Surprise';
    const transitionIn = 'hard cut from black';
    const transitionOut = 'fade to white';

    return {
      shotNumber: 0,
      id: `interrupt_${Date.now()}` as ID,
      description: `Pattern Interrupt — ${interruptType}: forcing visual format change to reset attention`,
      camera: {
        shotType: interruptType,
        angle: camera,
        movement: MOVEMENTS[camera],
        focalLength: FOCAL_LENGTHS[camera],
        framing: FRAMING[camera],
        composition: comp,
      },
      motion: MOVEMENTS[camera],
      lighting: { ...LIGHTING_SETUPS[camera] },
      duration: 3,
      transition: { inType: transitionIn, outType: transitionOut, duration: 200 },
      purpose: 'Pattern Interrupt',
      emotion,
      retentionGoal: 'reset_attention_with_format_change',
      visualDiversityScore: 1.0,
      repetitionWarnings: [],
      optimizationNotes: [],
      pacingNotes: ['PATTERN INTERRUPT every 25s — visual format shifts to maintain engagement'],
      subtitleText: 'Pattern Interrupt — ' + interruptType,
      subtitlePlacement: 'center',
      subtitleAnimation: 'scale-in',
      subtitleSyncPoint: 0.5,
      entryAnimation: 'scale',
      exitAnimation: 'fade',
      animationDuration: 0.4,
      easingCurve: 'ease-in-out',
    };
  }

  // ── Duration helper ────────────────────────────────────────────────────────────

  private estimatedDuration(analysis: ParagraphVisualAnalysis): number {
    return analysis.estimatedDuration || 16;
  }

  // ── Emotion from purpose + analysis ────────────────────────────────────────────

  private emotionForPurpose(purpose: string, analysis: ParagraphVisualAnalysis): string {
    const base = analysis.step1.psychologicalTrigger || 'Curiosity';
    const map: Record<string, string> = {
      'Introduce': 'Curiosity',
      'Explain': 'Clarity',
      'Reveal': 'Wonder',
      'Evidence': 'Conviction',
      'Emotion': base,
      'Reflection': 'Contemplation',
      'Result': 'Empowerment',
    };
    return map[purpose] || 'Neutral';
  }

  // ── Retention goal ─────────────────────────────────────────────────────────────

  private retentionGoalFor(purpose: string): string {
    const map: Record<string, string> = {
      'Introduce': 'grab_attention_with_novelty',
      'Explain': 'build_mental_model',
      'Reveal': 'create_awe_and_curiosity',
      'Evidence': 'establish_credibility',
      'Emotion': 'forge_emotional_connection',
      'Reflection': 'deepen_personal_relevance',
      'Result': 'drive_actionable_takeaway',
    };
    return map[purpose] || 'maintain_engagement';
  }

  // ── Shot description ───────────────────────────────────────────────────────────

  private describeShot(analysis: ParagraphVisualAnalysis, camera: CameraType, purpose: string, i: number, total: number): string {
    const concept = analysis.step1.coreMessage.slice(0, 40);
    return `${camera} — ${purpose} (${i + 1}/${total}): ${concept}`;
  }

  // ── Diversity scoring ──────────────────────────────────────────────────────────

  private diversityScore(usage: Map<CameraType, number>): number {
    const maxUse = Math.max(...CAMERA_LIBRARY.map(c => usage.get(c) || 0));
    return Math.max(0.6, 1 - (maxUse - 2) * 0.1);
  }

  private repetitionAlerts(usage: Map<CameraType, number>): string[] {
    const alerts: string[] = [];
    for (const c of CAMERA_LIBRARY) {
      const u = usage.get(c) || 0;
      if (u > 2) alerts.push(`Camera "${c}" used ${u} times (>2 limit)`);
    }
    return alerts;
  }

  // ── Subtitle helpers ──────────────────────────────────────────────────────────

  private subtitleForShot(analysis: ParagraphVisualAnalysis, purpose: string, _i: number): string {
    const core = analysis.step1.coreMessage;
    if (purpose === 'Introduce' || purpose === 'Reveal') {
      return core.length > 80 ? core.slice(0, 77) + '...' : core;
    }
    if (purpose === 'Emotion') {
      return analysis.step1.psychologicalTrigger || core.slice(0, 60);
    }
    if (purpose === 'Result' || purpose === 'Evidence') {
      return analysis.step1.coreMessage.slice(0, 50);
    }
    return '';
  }

  private pickSubtitlePlacement(camera: CameraType): 'top' | 'center' | 'bottom' | 'left' | 'right' {
    const size = CAMERA_SIZE[camera];
    if (size === 'close') return 'bottom';
    if (size === 'wide') return 'center';
    const placements = SUBTITLE_PLACEMENTS;
    return placements[Math.floor(Math.random() * placements.length)];
  }

  private pickSubtitleAnimation(purpose: string): 'typewriter' | 'fade' | 'slide-up' | 'scale-in' | 'kinetic' {
    const map: Record<string, 'typewriter' | 'fade' | 'slide-up' | 'scale-in' | 'kinetic'> = {
      'Introduce': 'fade',
      'Explain': 'typewriter',
      'Reveal': 'scale-in',
      'Evidence': 'typewriter',
      'Emotion': 'fade',
      'Reflection': 'fade',
      'Result': 'slide-up',
    };
    return map[purpose] || 'fade';
  }

  // ── Motion design helpers ────────────────────────────────────────────────────

  private pickEntryAnimation(i: number): 'ease-in' | 'bounce' | 'slide' | 'fade' | 'scale' | 'morph' {
    if (i === 0) return 'fade';
    const picks: ('slide' | 'fade' | 'scale' | 'ease-in')[] = ['slide', 'fade', 'scale', 'ease-in'];
    return picks[Math.floor(Math.random() * picks.length)];
  }

  private pickExitAnimation(i: number, total: number): 'ease-out' | 'bounce' | 'slide' | 'fade' | 'scale' | 'morph' {
    if (i === total - 1) return 'fade';
    const picks: ('slide' | 'fade' | 'scale' | 'ease-out')[] = ['slide', 'fade', 'scale', 'ease-out'];
    return picks[Math.floor(Math.random() * picks.length)];
  }

  private pickEasingCurve(purpose: string): 'ease' | 'ease-in' | 'ease-out' | 'ease-in-out' | 'linear' {
    const map: Record<string, 'ease' | 'ease-in' | 'ease-out' | 'ease-in-out' | 'linear'> = {
      'Introduce': 'ease-out',
      'Explain': 'linear',
      'Reveal': 'ease-in-out',
      'Evidence': 'linear',
      'Emotion': 'ease',
      'Reflection': 'ease',
      'Result': 'ease-out',
    };
    return map[purpose] || 'ease';
  }

  private async saveOutput(output: StoryboardOutput, correlationId: string): Promise<void> {
    const dir = path.join(this.outputDir, correlationId);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'storyboard.json'), JSON.stringify(output, null, 2));
  }
}