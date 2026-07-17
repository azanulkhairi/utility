import { LogLevel } from './LogLevel';
import { JSON } from '../types';

export interface ILogger {
  debug(message: string, context?: JSON): void;
  info(message: string, context?: JSON): void;
  warn(message: string, context?: JSON): void;
  error(message: string, context?: JSON): void;
  fatal(message: string, context?: JSON): void;
  log(level: LogLevel, message: string, context?: JSON): void;
  setLevel(level: LogLevel): void;
  getLevel(): LogLevel;
  child(metadata: JSON): ILogger;
}
