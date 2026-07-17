export interface IDuration {
  readonly milliseconds: number;
  readonly seconds: number;
  readonly minutes: number;
  readonly formatted: string;
  readonly frames: number;
  readonly frameRate: number;
}
