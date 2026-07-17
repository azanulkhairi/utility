export interface ShotBlueprint {
  id: string;
  sceneOrder: number;
  shotNumber: number;
  shotType: string;
  cameraAngle: string;
  cameraMovement: string;
  focalLength: string;
  framing: string;
  composition: string[];
  visualFocus: string;
  emotionalTarget: string;
  duration: number;
}

export interface OptimizationResult {
  shots: ShotBlueprint[];
  changes: OptimizationChange[];
}

export interface OptimizationChange {
  shotId: string;
  type: string;
  from: string;
  to: string;
  reasoning: string;
}

export interface SceneContext {
  sceneOrder: number;
  sceneName: string;
  mood: string;
  colorFocus: string[];
  shotCount: number;
}

export class ShotOptimizer {
  public optimize(
    shots: ShotBlueprint[],
    sceneContexts: SceneContext[]
  ): OptimizationResult {
    const optimized = shots.map((s) => ({ ...s }));
    const changes: OptimizationChange[] = [];

    this.applyShotProgression(optimized, sceneContexts, changes);
    this.balanceShotDistribution(optimized, sceneContexts, changes);
    this.optimizeShotTypeSequence(optimized, changes);
    this.ensureOpeningClosingVariety(optimized, sceneContexts, changes);

    return { shots: optimized, changes };
  }

  private applyShotProgression(
    shots: ShotBlueprint[],
    sceneContexts: SceneContext[],
    changes: OptimizationChange[]
  ): void {
    for (const scene of sceneContexts) {
      const sceneShots = shots.filter((s) => s.sceneOrder === scene.sceneOrder);
      if (sceneShots.length < 2) continue;

      const shotTypes = sceneShots.map((s) => s.shotType);
      const hasProgression = this.hasProgression(shotTypes);

      if (!hasProgression && shotTypes.length >= 2) {
        for (let i = 0; i < sceneShots.length; i++) {
          const shot = sceneShots[i];
          const recommended = this.recommendShotType(i, sceneShots.length, shot.shotType);
          if (recommended !== shot.shotType) {
            const oldType = shot.shotType;
            shot.shotType = recommended;
            changes.push({
              shotId: shot.id,
              type: 'shot_progression',
              from: oldType,
              to: recommended,
              reasoning: `Scene ${scene.sceneOrder} needs shot progression. Shot ${i + 1}/${sceneShots.length} optimized from "${oldType}" to "${recommended}" for better visual flow`,
            });
          }
        }
      }
    }
  }

  private hasProgression(shotTypes: string[]): boolean {
    const wideTerms = ['wide', 'establishing', 'extreme_wide'];
    const closeTerms = ['close_up', 'medium_close', 'extreme_close_up', 'insert'];

    let sawWide = false;
    let sawClose = false;

    for (const type of shotTypes) {
      if (wideTerms.some((t) => type.toLowerCase().includes(t))) sawWide = true;
      if (closeTerms.some((t) => type.toLowerCase().includes(t))) sawClose = true;
    }

    return sawWide && sawClose;
  }

  private recommendShotType(index: number, total: number, current: string): string {
    const progression = ['wide', 'medium_wide', 'medium', 'medium_close', 'close_up', 'extreme_close_up'];
    const normalizedIndex = Math.round((index / Math.max(total - 1, 1)) * (progression.length - 1));
    const recommended = progression[normalizedIndex];

    if (current.toLowerCase().includes(recommended.split('_')[0])) return current;
    return recommended;
  }

  private balanceShotDistribution(
    shots: ShotBlueprint[],
    _sceneContexts: SceneContext[],
    changes: OptimizationChange[]
  ): void {
    const allShotTypes = shots.map((s) => s.shotType);
    const typeCounts = new Map<string, number>();

    for (const type of allShotTypes) {
      typeCounts.set(type, (typeCounts.get(type) || 0) + 1);
    }

    const maxAllowed = Math.ceil(shots.length * 0.35);
    for (const [type, count] of typeCounts) {
      if (count > maxAllowed && count > 2) {
        const overLimit = shots.filter((s) => s.shotType === type);
        const toChange = overLimit.slice(maxAllowed);

        for (const shot of toChange) {
          const alternative = this.findAlternativeShotType(shot.shotType, allShotTypes);
          if (alternative) {
            const oldType = shot.shotType;
            shot.shotType = alternative;
            changes.push({
              shotId: shot.id,
              type: 'distribution_balance',
              from: oldType,
              to: alternative,
              reasoning: `"${oldType}" overused (${count}/${shots.length}). Changed to "${alternative}" for better shot type distribution`,
            });
          }
        }
      }
    }
  }

  private findAlternativeShotType(current: string, allTypes: string[]): string | null {
    const types = ['wide', 'medium_wide', 'medium', 'medium_close', 'close_up', 'extreme_close_up'];
    const counts = new Map<string, number>();
    for (const t of allTypes) counts.set(t, (counts.get(t) || 0) + 1);

    const leastUsed = types.sort((a, b) => (counts.get(a) || 0) - (counts.get(b) || 0));
    for (const alt of leastUsed) {
      if (alt !== current) return alt;
    }
    return null;
  }

  private optimizeShotTypeSequence(
    shots: ShotBlueprint[],
    changes: OptimizationChange[]
  ): void {
    for (let i = 1; i < shots.length; i++) {
      const prev = shots[i - 1];
      const curr = shots[i];

      if (prev.shotType === curr.shotType && this.areSimilarTypes(prev.shotType, curr.shotType)) {
        const alternatives = ['wide', 'medium', 'close_up', 'extreme_close_up'];
        const alt = alternatives.find((a) => a !== curr.shotType && !this.areSimilarTypes(a, prev.shotType));
        if (alt) {
          const oldType = curr.shotType;
          curr.shotType = alt;
          changes.push({
            shotId: curr.id,
            type: 'sequence_variety',
            from: oldType,
            to: alt,
            reasoning: `Adjacent shots had similar type "${oldType}". Changed to "${alt}" for visual variety`,
          });
        }
      }
    }
  }

  private areSimilarTypes(a: string, b: string): boolean {
    const categories: string[][] = [
      ['wide', 'extreme_wide'],
      ['medium', 'medium_wide', 'american'],
      ['close_up', 'medium_close', 'extreme_close_up'],
    ];
    for (const cat of categories) {
      if (cat.includes(a) && cat.includes(b)) return true;
    }
    return false;
  }

  private ensureOpeningClosingVariety(
    shots: ShotBlueprint[],
    sceneContexts: SceneContext[],
    changes: OptimizationChange[]
  ): void {
    for (const scene of sceneContexts) {
      const sceneShots = shots.filter((s) => s.sceneOrder === scene.sceneOrder);
      if (sceneShots.length < 2) continue;

      const firstShot = sceneShots[0];
      const lastShot = sceneShots[sceneShots.length - 1];

      if (firstShot.shotType === lastShot.shotType && sceneShots.length > 2) {
        const oldType = lastShot.shotType;
        const alternatives = firstShot.shotType.toLowerCase().includes('wide') ? 'close_up' : 'wide';
        if (alternatives !== lastShot.shotType) {
          lastShot.shotType = alternatives;
          changes.push({
            shotId: lastShot.id,
            type: 'opening_closing_variety',
            from: oldType,
            to: alternatives,
            reasoning: `Scene ${scene.sceneOrder} opening and closing shots were both "${oldType}". Changed closing for visual bookend contrast`,
          });
        }
      }
    }
  }
}
