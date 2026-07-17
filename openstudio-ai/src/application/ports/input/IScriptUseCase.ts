import { IScript, ICreateScriptInput, IUpdateScriptInput } from '../../../domain/entities/IScript';
import { Result } from '../../../core/types';
import { ID } from '../../../core/types';

export interface IScriptUseCase {
  createScript(input: ICreateScriptInput): Promise<Result<IScript>>;
  getScript(id: ID): Promise<Result<IScript>>;
  listScriptsByProject(projectId: ID): Promise<Result<IScript[]>>;
  updateScript(id: ID, input: IUpdateScriptInput): Promise<Result<IScript>>;
  deleteScript(id: ID): Promise<Result<boolean>>;
  approveScript(id: ID): Promise<Result<IScript>>;
  rejectScript(id: ID, reason: string): Promise<Result<IScript>>;
}
