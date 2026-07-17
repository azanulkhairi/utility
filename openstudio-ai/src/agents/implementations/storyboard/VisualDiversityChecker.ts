export interface DiversityRecommendation {
  shotId: string;
  issue: string;
  suggestion: string;
  severity: 'low' | 'medium' | 'high';
}

export interface DiversityResult {
  overallScore: number;
  shotScores: Record<string, number>;
  recommendations: DiversityRecommendation[];
}

export interface ShotForDiversity {
  id: string;
  sceneOrder: number;
  shotType: string;
  cameraAngle: string;
  cameraMovement: string;
  focalLength: string;
  framing: string;
  composition: string[];
  lightingSetup: string;
}

export class VisualDiversityChecker {
  public check(shots: ShotForDiversity[]): DiversityResult {
    const shotScores: Record<string, number> = {};
    const recommendations: DiversityRecommendation[] = [];

    const allFramings = shots.map((s) => s.framing);

    for (let i = 0; i < shots.length; i++) {
      const shot = shots[i];
      const nearbyIndices = this.getNearbyIndices(i, shots.length, 2);
      const nearbyShots = nearbyIndices.filter((idx) => idx !== i).map((idx) => shots[idx]);

      const issues: string[] = [];
      let score = 1.0;

      const typeScore = this.checkAttributeDiversity(shot.shotType, nearbyShots.map((s) => s.shotType), 'shot type');
      score *= typeScore.score;
      if (typeScore.issue) issues.push(typeScore.issue);

      const angleScore = this.checkAttributeDiversity(shot.cameraAngle, nearbyShots.map((s) => s.cameraAngle), 'camera angle');
      score *= angleScore.score;
      if (angleScore.issue) issues.push(angleScore.issue);

      const movementScore = this.checkAttributeDiversity(shot.cameraMovement, nearbyShots.map((s) => s.cameraMovement), 'camera movement');
      score *= movementScore.score;
      if (movementScore.issue) issues.push(movementScore.issue);

      const framingScore = this.checkGlobalDiversity(shot.framing, allFramings);
      score *= framingScore.score;
      if (framingScore.issue) issues.push(framingScore.issue);

      if (this.hasCompositionOverlap(shot.composition, nearbyShots)) {
        score *= 0.85;
        issues.push(`Composition "${shot.composition.join(', ')}" used in nearby shots`);
      }

      shotScores[shot.id] = Math.round(score * 100) / 100;

      if (issues.length > 0) {
        recommendations.push({
          shotId: shot.id,
          issue: issues[0],
          suggestion: this.generateSuggestion(shot, issues[0]),
          severity: score < 0.5 ? 'high' : score < 0.7 ? 'medium' : 'low',
        });
      }
    }

    const overallScore = shots.length > 0
      ? Math.round((Object.values(shotScores).reduce((a, b) => a + b, 0) / shots.length) * 100) / 100
      : 0;

    return { overallScore, shotScores, recommendations };
  }

  private getNearbyIndices(index: number, total: number, window: number): number[] {
    const indices: number[] = [];
    for (let offset = -window; offset <= window; offset++) {
      const idx = index + offset;
      if (idx >= 0 && idx < total) {
        indices.push(idx);
      }
    }
    return indices;
  }

  private checkAttributeDiversity(
    current: string,
    neighbors: string[],
    attributeName: string
  ): { score: number; issue: string | null } {
    const matches = neighbors.filter((n) => n === current).length;
    if (matches >= 2) {
      return {
        score: 0.7,
        issue: `${attributeName} "${current}" repeated ${matches + 1}x in nearby shots`,
      };
    }
    if (matches >= 1) {
      return {
        score: 0.9,
        issue: null,
      };
    }
    return { score: 1.0, issue: null };
  }

  private checkGlobalDiversity(
    current: string,
    allValues: string[]
  ): { score: number; issue: string | null } {
    const totalCount = allValues.filter((v) => v === current).length;
    const ratio = totalCount / allValues.length;
    if (ratio > 0.4) {
      return {
        score: 0.75,
        issue: `"${current}" framing used in ${Math.round(ratio * 100)}% of all shots`,
      };
    }
    return { score: 1.0, issue: null };
  }

  private hasCompositionOverlap(composition: string[], nearbyShots: ShotForDiversity[]): boolean {
    for (const shot of nearbyShots) {
      const overlap = composition.filter((c) => shot.composition.includes(c));
      if (overlap.length >= composition.length) return true;
    }
    return false;
  }

  private generateSuggestion(shot: ShotForDiversity, issue: string): string {
    if (issue.includes('shot type')) {
      return `Alternate shot types for nearby shots: medium, close_up, wide, extreme_wide`;
    }
    if (issue.includes('camera angle')) {
      return `Consider angle variation: eye_level, low_angle, high_angle, dutch`;
    }
    if (issue.includes('camera movement')) {
      return `Mix movement types: static, dolly_in, pan, handheld, steadicam`;
    }
    if (issue.includes('framing')) {
      return `Vary framing between: tight, balanced, loose, extreme`;
    }
    if (issue.includes('composition')) {
      return `Try different composition: rule_of_thirds, leading_lines, symmetry, framing`;
    }
    return `Consider changing visual approach for shot ${shot.id}`;
  }
}
