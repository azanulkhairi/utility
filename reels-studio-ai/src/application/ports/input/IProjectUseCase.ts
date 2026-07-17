import { IProject, ICreateProjectInput, IUpdateProjectInput } from '../../../domain/entities/IProject';
import { Result } from '../../../core/types';
import { ID } from '../../../core/types';

export interface IProjectUseCase {
  createProject(input: ICreateProjectInput): Promise<Result<IProject>>;
  getProject(id: ID): Promise<Result<IProject>>;
  listProjects(filter?: Record<string, unknown>): Promise<Result<IProject[]>>;
  updateProject(id: ID, input: IUpdateProjectInput): Promise<Result<IProject>>;
  deleteProject(id: ID): Promise<Result<boolean>>;
  archiveProject(id: ID): Promise<Result<IProject>>;
  changeProjectStatus(id: ID, status: IProject['status']): Promise<Result<IProject>>;
}
