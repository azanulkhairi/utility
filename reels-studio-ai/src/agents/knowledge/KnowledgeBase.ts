import * as fs from 'fs';
import * as path from 'path';

export class KnowledgeBase {
  private cache = new Map<string, unknown>();

  constructor(private readonly basePath: string = 'knowledge/libraries') {}

  public load<T>(libraryName: string): T {
    if (this.cache.has(libraryName)) {
      return this.cache.get(libraryName) as T;
    }

    const filePath = path.join(this.basePath, `${libraryName}.json`);
    if (!fs.existsSync(filePath)) {
      throw new Error(`Knowledge library not found: ${libraryName} at ${filePath}`);
    }

    const content = fs.readFileSync(filePath, 'utf-8');
    const data = JSON.parse(content) as T;
    this.cache.set(libraryName, data);
    return data;
  }

  public clearCache(): void {
    this.cache.clear();
  }
}
