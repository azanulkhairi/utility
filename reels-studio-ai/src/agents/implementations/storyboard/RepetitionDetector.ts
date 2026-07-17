export interface RepetitionAlert {
  type: string;
  description: string;
  shotIds: string[];
  suggestion: string;
  severity: 'low' | 'medium' | 'high';
}

export interface RepetitionResult {
  alerts: RepetitionAlert[];
  hasIssues: boolean;
  alertCount: number;
}

export interface ShotForRepetition {
  id: string;
  sceneOrder: number;
  shotNumber: number;
  shotType: string;
  cameraAngle: string;
  cameraMovement: string;
  framing: string;
  transition: string;
  lightingSetup: string;
}

export class RepetitionDetector {
  private readonly MAX_CONSECUTIVE_SAME = 1;
  private readonly MAX_GLOBAL_PERCENT = 0.30;

  public detect(shots: ShotForRepetition[]): RepetitionResult {
    const alerts: RepetitionAlert[] = [];

    this.detectConsecutiveRepetition(shots, 'shotType', 'Shot type', alerts);
    this.detectConsecutiveRepetition(shots, 'cameraAngle', 'Camera angle', alerts);
    this.detectConsecutiveRepetition(shots, 'cameraMovement', 'Camera movement', alerts);
    this.detectConsecutiveRepetition(shots, 'framing', 'Framing', alerts);
    this.detectGlobalOveruse(shots, 'shotType', 'Shot type', alerts);
    this.detectGlobalOveruse(shots, 'cameraAngle', 'Camera angle', alerts);
    this.detectTransitionPattern(shots, alerts);
    this.detectSceneUniformity(shots, alerts);

    return {
      alerts,
      hasIssues: alerts.length > 0,
      alertCount: alerts.length,
    };
  }

  private detectConsecutiveRepetition(
    shots: ShotForRepetition[],
    field: keyof ShotForRepetition,
    label: string,
    alerts: RepetitionAlert[]
  ): void {
    let streak = 1;
    let streakStart = 0;

    for (let i = 1; i < shots.length; i++) {
      if (shots[i][field] === shots[i - 1][field]) {
        streak++;
      } else {
        if (streak > this.MAX_CONSECUTIVE_SAME) {
          const shotIds = shots.slice(streakStart, i).map((s) => s.id);
          alerts.push({
            type: `consecutive_${field}`,
            description: `${label} "${shots[streakStart][field]}" repeated ${streak}x consecutively`,
            shotIds,
            suggestion: `Alternate ${label.toLowerCase()} between consecutive shots. Try: ${this.getAlternative(shots[streakStart], field)}`,
            severity: streak > 3 ? 'high' : 'medium',
          });
        }
        streak = 1;
        streakStart = i;
      }
    }

    if (streak > this.MAX_CONSECUTIVE_SAME) {
      const shotIds = shots.slice(streakStart).map((s) => s.id);
      alerts.push({
        type: `consecutive_${field}`,
        description: `${label} "${shots[streakStart][field]}" repeated ${streak}x consecutively at end`,
        shotIds,
        suggestion: `Break repetition by introducing ${label.toLowerCase()} variation`,
        severity: streak > 3 ? 'high' : 'medium',
      });
    }
  }

  private detectGlobalOveruse(
    shots: ShotForRepetition[],
    field: keyof ShotForRepetition,
    label: string,
    alerts: RepetitionAlert[]
  ): void {
    const counts = new Map<string, { count: number; ids: string[] }>();

    for (const shot of shots) {
      const value = String(shot[field]);
      if (!counts.has(value)) {
        counts.set(value, { count: 0, ids: [] });
      }
      const entry = counts.get(value)!;
      entry.count++;
      entry.ids.push(shot.id);
    }

    const threshold = Math.ceil(shots.length * this.MAX_GLOBAL_PERCENT);
    for (const [value, data] of counts) {
      if (data.count > threshold && data.count > 2) {
        alerts.push({
          type: `global_overuse_${field}`,
          description: `${label} "${value}" used in ${data.count}/${shots.length} shots (${Math.round((data.count / shots.length) * 100)}%)`,
          shotIds: data.ids,
          suggestion: `Reduce ${label.toLowerCase()} usage. Target: at most ${threshold} of ${shots.length} shots`,
          severity: data.count > threshold * 2 ? 'high' : 'medium',
        });
      }
    }
  }

  private detectTransitionPattern(shots: ShotForRepetition[], alerts: RepetitionAlert[]): void {
    const transitionCounts = new Map<string, number>();
    for (const shot of shots) {
      const t = shot.transition;
      transitionCounts.set(t, (transitionCounts.get(t) || 0) + 1);
    }

    for (const [transition, count] of transitionCounts) {
      if (count > shots.length * 0.5 && count > 3) {
        alerts.push({
          type: 'transition_monotony',
          description: `"${transition}" used in ${count}/${shots.length} shots — visuals may feel monotonous`,
          shotIds: shots.filter((s) => s.transition === transition).map((s) => s.id),
          suggestion: `Introduce variety: hard_cut, dissolve, fade_to_black, wipe, match_cut`,
          severity: 'medium',
        });
      }
    }
  }

  private detectSceneUniformity(shots: ShotForRepetition[], alerts: RepetitionAlert[]): void {
    const sceneGroups = new Map<number, ShotForRepetition[]>();
    for (const shot of shots) {
      if (!sceneGroups.has(shot.sceneOrder)) {
        sceneGroups.set(shot.sceneOrder, []);
      }
      sceneGroups.get(shot.sceneOrder)!.push(shot);
    }

    for (const [sceneOrder, sceneShots] of sceneGroups) {
      if (sceneShots.length < 2) continue;

      const types = new Set(sceneShots.map((s) => s.shotType));
      const angles = new Set(sceneShots.map((s) => s.cameraAngle));

      if (types.size === 1) {
        alerts.push({
          type: 'scene_uniformity',
          description: `Scene ${sceneOrder} has only one shot type "${sceneShots[0].shotType}" across ${sceneShots.length} shots`,
          shotIds: sceneShots.map((s) => s.id),
          suggestion: `Add shot variety: ${this.suggestVariety(sceneShots[0].shotType, ['wide', 'medium', 'close_up', 'extreme_close_up'])}`,
          severity: 'medium',
        });
      }

      if (angles.size === 1) {
        alerts.push({
          type: 'scene_uniformity',
          description: `Scene ${sceneOrder} has only one camera angle "${sceneShots[0].cameraAngle}" across ${sceneShots.length} shots`,
          shotIds: sceneShots.map((s) => s.id),
          suggestion: `Add angle variety: eye_level, low_angle, high_angle`,
          severity: 'low',
        });
      }
    }
  }

  private getAlternative(shot: ShotForRepetition, field: keyof ShotForRepetition): string {
    const alternatives: Record<string, string[]> = {
      shotType: ['medium', 'close_up', 'wide', 'extreme_wide'],
      cameraAngle: ['eye_level', 'low_angle', 'high_angle'],
      cameraMovement: ['static', 'dolly_in', 'pan', 'handheld'],
      framing: ['tight', 'balanced', 'loose'],
    };
    const current = String(shot[field]);
    const options = alternatives[field] || ['alternative'];
    const filtered = options.filter((o) => o !== current);
    return filtered.slice(0, 2).join(', ');
  }

  private suggestVariety(current: string, options: string[]): string {
    return options.filter((o) => o !== current).slice(0, 3).join(', ');
  }
}
