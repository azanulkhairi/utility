export interface PacingShot {
  id: string;
  sceneOrder: number;
  shotNumber: number;
  shotType: string;
  duration: number;
  emotionalTarget: string;
}

export interface PacingResult {
  shots: PacingShot[];
  totalDuration: number;
  notes: PacingNote[];
  rhythm: string;
}

export interface PacingNote {
  shotId: string;
  type: string;
  description: string;
  oldDuration?: number;
  newDuration?: number;
}

export class PacingOptimizer {
  private readonly MIN_DURATION = 1;
  private readonly MAX_DURATION = 4;
  private readonly TARGET_TOTAL_MIN = 120;

  public optimize(
    shots: PacingShot[],
    sceneEmotions: Map<number, string>,
    targetDuration?: number
  ): PacingResult {
    const optimized = shots.map((s) => ({ ...s }));
    const notes: PacingNote[] = [];
    const targetTotal = targetDuration
      ? Math.max(targetDuration, shots.length * this.MIN_DURATION)
      : Math.max(shots.length * 2.5, this.TARGET_TOTAL_MIN);

    this.clampDurations(optimized, notes);
    this.applyEmotionalPacing(optimized, sceneEmotions, notes);
    this.applyRhythmicPatterning(optimized, notes);
    this.normalizeTotalDuration(optimized, targetTotal, notes);

    const totalDuration = optimized.reduce((sum, s) => sum + s.duration, 0);
    const rhythm = this.detectRhythm(optimized);

    return { shots: optimized, totalDuration, notes, rhythm };
  }

  private clampDurations(shots: PacingShot[], notes: PacingNote[]): void {
    for (const shot of shots) {
      const oldDuration = shot.duration;
      shot.duration = Math.max(this.MIN_DURATION, Math.min(this.MAX_DURATION, shot.duration));

      if (oldDuration !== shot.duration) {
        notes.push({
          shotId: shot.id,
          type: 'duration_clamp',
          description: `Duration adjusted from ${oldDuration}s to ${shot.duration}s (clamped to ${this.MIN_DURATION}-${this.MAX_DURATION}s range)`,
          oldDuration,
          newDuration: shot.duration,
        });
      }
    }
  }

  private applyEmotionalPacing(
    shots: PacingShot[],
    sceneEmotions: Map<number, string>,
    notes: PacingNote[]
  ): void {
    for (const shot of shots) {
      const emotion = sceneEmotions.get(shot.sceneOrder) || shot.emotionalTarget;
      const emotionalDuration = this.getEmotionalDuration(emotion);

      if (shot.duration !== emotionalDuration) {
        const oldDuration = shot.duration;
        const adjustment = Math.round((emotionalDuration - shot.duration) * 0.3);
        shot.duration = Math.max(this.MIN_DURATION, Math.min(this.MAX_DURATION, shot.duration + adjustment));

        if (oldDuration !== shot.duration) {
          notes.push({
            shotId: shot.id,
            type: 'emotional_pacing',
            description: `Pacing adjusted for "${emotion}" emotion from ${oldDuration}s to ${shot.duration}s`,
            oldDuration,
            newDuration: shot.duration,
          });
        }
      }
    }
  }

  private getEmotionalDuration(emotion: string): number {
    const map: Record<string, number> = {
      calm: 4,
      sadness: 4,
      nostalgia: 4,
      awe: 3,
      tension: 3,
      curiosity: 3,
      hope: 3,
      joy: 2,
      excitement: 2,
      surprise: 1,
      anger: 1,
      fear: 2,
    };
    return map[emotion] || 3;
  }

  private applyRhythmicPatterning(shots: PacingShot[], notes: PacingNote[]): void {
    const sceneGroups = new Map<number, PacingShot[]>();
    for (const shot of shots) {
      if (!sceneGroups.has(shot.sceneOrder)) {
        sceneGroups.set(shot.sceneOrder, []);
      }
      sceneGroups.get(shot.sceneOrder)!.push(shot);
    }

    for (const [, sceneShots] of sceneGroups) {
      if (sceneShots.length < 3) continue;

      const midPoint = Math.floor(sceneShots.length / 2);
      for (let i = 0; i < sceneShots.length; i++) {
        const shot = sceneShots[i];
        const oldDuration = shot.duration;

        if (i < midPoint) {
          const accelerationFactor = 1 - (i / midPoint) * 0.3;
          shot.duration = Math.max(this.MIN_DURATION, Math.round(shot.duration * accelerationFactor));
        } else {
          if (i === sceneShots.length - 1) {
            shot.duration = Math.min(this.MAX_DURATION, shot.duration + 1);
          }
        }

        if (oldDuration !== shot.duration) {
          notes.push({
            shotId: shot.id,
            type: 'rhythmic_patterning',
            description: `Rhythmic ${i < midPoint ? 'acceleration' : 'expansion'} in scene ${shot.sceneOrder}: ${oldDuration}s → ${shot.duration}s`,
            oldDuration,
            newDuration: shot.duration,
          });
        }
      }
    }
  }

  private normalizeTotalDuration(
    shots: PacingShot[],
    targetTotal: number,
    notes: PacingNote[]
  ): void {
    const currentTotal = shots.reduce((sum, s) => sum + s.duration, 0);
    const diff = targetTotal - currentTotal;

    if (Math.abs(diff) < shots.length * 0.5) return;

    const adjustment = Math.round(diff / shots.length);
    if (adjustment === 0) return;

    for (const shot of shots) {
      const oldDuration = shot.duration;
      shot.duration = Math.max(
        this.MIN_DURATION,
        Math.min(this.MAX_DURATION, shot.duration + adjustment)
      );

      if (oldDuration !== shot.duration) {
        notes.push({
          shotId: shot.id,
          type: 'duration_normalization',
          description: `Total duration adjustment: ${oldDuration}s → ${shot.duration}s (target: ~${Math.round(shot.duration)}s avg)`,
          oldDuration,
          newDuration: shot.duration,
        });
      }
    }
  }

  private detectRhythm(shots: PacingShot[]): string {
    if (shots.length < 3) return 'uniform';

    const durations = shots.map((s) => s.duration);
    const variance = this.calculateVariance(durations);
    const acceleration = this.detectAcceleration(durations);

    if (acceleration > 0.3) return 'accelerating';
    if (acceleration < -0.3) return 'decelerating';
    if (variance > 1.5) return 'dynamic_varied';
    if (variance < 0.3) return 'uniform';
    return 'balanced';
  }

  private calculateVariance(values: number[]): number {
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    const sqDiffs = values.map((v) => (v - mean) ** 2);
    return Math.sqrt(sqDiffs.reduce((a, b) => a + b, 0) / values.length);
  }

  private detectAcceleration(durations: number[]): number {
    if (durations.length < 3) return 0;
    const firstHalf = durations.slice(0, Math.floor(durations.length / 2));
    const secondHalf = durations.slice(Math.floor(durations.length / 2));
    const firstAvg = firstHalf.reduce((a, b) => a + b, 0) / firstHalf.length;
    const secondAvg = secondHalf.reduce((a, b) => a + b, 0) / secondHalf.length;
    return (secondAvg - firstAvg) / Math.max(firstAvg, 1);
  }
}
