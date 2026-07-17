import { ILogger } from './ILogger';
import { LogLevel, LOG_LEVEL_NAMES } from './LogLevel';
import { JSON } from '../types';

export class ConsoleLogger implements ILogger {
  private static readonly DEFAULT_LEVEL = LogLevel.INFO;

  private readonly metadata: JSON;

  constructor(
    private level: LogLevel = ConsoleLogger.DEFAULT_LEVEL,
    metadata: JSON = {}
  ) {
    this.metadata = metadata;
  }

  public debug(message: string, context?: JSON): void {
    this.log(LogLevel.DEBUG, message, context);
  }

  public info(message: string, context?: JSON): void {
    this.log(LogLevel.INFO, message, context);
  }

  public warn(message: string, context?: JSON): void {
    this.log(LogLevel.WARN, message, context);
  }

  public error(message: string, context?: JSON): void {
    this.log(LogLevel.ERROR, message, context);
  }

  public fatal(message: string, context?: JSON): void {
    this.log(LogLevel.FATAL, message, context);
  }

  public log(level: LogLevel, message: string, context?: JSON): void {
    if (level < this.level) {
      return;
    }

    const timestamp = new Date().toISOString();
    const levelName = LOG_LEVEL_NAMES[level].padEnd(5);
    const contextStr = context ? ` ${JSON.stringify(context)}` : '';
    const metadataStr = Object.keys(this.metadata).length > 0
      ? ` [${JSON.stringify(this.metadata)}]`
      : '';

    const logLine = `[${timestamp}] [${levelName}]${metadataStr} ${message}${contextStr}`;

    switch (level) {
      case LogLevel.ERROR:
      case LogLevel.FATAL:
        console.error(logLine);
        break;
      case LogLevel.WARN:
        console.warn(logLine);
        break;
      default:
        console.log(logLine);
        break;
    }
  }

  public setLevel(level: LogLevel): void {
    this.level = level;
  }

  public getLevel(): LogLevel {
    return this.level;
  }

  public child(metadata: JSON): ILogger {
    return new ConsoleLogger(
      this.level,
      { ...this.metadata, ...metadata }
    );
  }
}
