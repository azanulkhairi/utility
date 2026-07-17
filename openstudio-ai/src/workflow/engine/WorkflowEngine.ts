import { IWorkflowEngine } from '../contracts/IWorkflowEngine';
import { IWorkflow, IWorkflowExecution } from '../contracts/IWorkflow';
import { IWorkflowContext } from '../contracts/IWorkflowContext';
import { IWorkflowNode } from '../contracts/IWorkflowNode';
import { Result, ID, JSON } from '../../core/types';
import { IEventBus } from '../../core/event-bus';
import { ILogger } from '../../core/logger';

interface WorkflowEntry {
  workflow: IWorkflow;
  executions: Map<ID, IWorkflowExecution>;
}

export class WorkflowEngine implements IWorkflowEngine {
  private readonly workflows = new Map<ID, WorkflowEntry>();

  constructor(
    private readonly eventBus: IEventBus,
    private readonly logger: ILogger
  ) {}

  public async registerWorkflow(workflow: IWorkflow): Promise<Result<void>> {
    if (this.workflows.has(workflow.id)) {
      return Result.fail(new Error(`Workflow ${workflow.id} is already registered`));
    }

    for (const node of workflow.nodes) {
      const valid = await node.validate();
      if (!valid) {
        return Result.fail(new Error(`Node ${node.id} (${node.name}) validation failed`));
      }
    }

    this.workflows.set(workflow.id, { workflow, executions: new Map() });
    return Result.ok<void>();
  }

  public async unregisterWorkflow(workflowId: ID): Promise<Result<void>> {
    if (!this.workflows.has(workflowId)) {
      return Result.fail(new Error(`Workflow ${workflowId} not found`));
    }

    this.workflows.delete(workflowId);
    return Result.ok<void>();
  }

  public async getWorkflow(workflowId: ID): Promise<Result<IWorkflow>> {
    const entry = this.workflows.get(workflowId);
    if (!entry) {
      return Result.fail(new Error(`Workflow ${workflowId} not found`));
    }
    return Result.ok(entry.workflow);
  }

  public async startExecution(
    workflowId: ID,
    projectId: ID,
    input?: JSON
  ): Promise<Result<ID>> {
    const entry = this.workflows.get(workflowId);
    if (!entry) {
      return Result.fail(new Error(`Workflow ${workflowId} not found`));
    }

    const executionId = this.generateExecutionId();
    const execution: IWorkflowExecution = {
      id: executionId,
      workflowId,
      projectId,
      status: 'pending',
      progress: 0,
      startedAt: Date.now(),
      nodeResults: new Map(),
      metadata: input || {},
    };

    entry.executions.set(executionId, execution);

    this.executeWorkflow(entry.workflow, execution).catch((error) => {
      this.logger.error(`Workflow execution ${executionId} failed`, { error: String(error) });
    });

    return Result.ok(executionId);
  }

  public async pauseExecution(executionId: ID): Promise<Result<void>> {
    const execution = this.findExecution(executionId);
    if (!execution) {
      return Result.fail(new Error(`Execution ${executionId} not found`));
    }

    execution.status = 'paused';
    return Result.ok<void>();
  }

  public async resumeExecution(executionId: ID): Promise<Result<void>> {
    const execution = this.findExecution(executionId);
    if (!execution) {
      return Result.fail(new Error(`Execution ${executionId} not found`));
    }

    if (execution.status !== 'paused') {
      return Result.fail(new Error(`Execution ${executionId} is not paused`));
    }

    execution.status = 'running';
    return Result.ok<void>();
  }

  public async cancelExecution(executionId: ID): Promise<Result<void>> {
    const execution = this.findExecution(executionId);
    if (!execution) {
      return Result.fail(new Error(`Execution ${executionId} not found`));
    }

    execution.status = 'cancelled';
    execution.completedAt = Date.now();
    return Result.ok<void>();
  }

  public async getExecution(executionId: ID): Promise<Result<IWorkflowExecution>> {
    const execution = this.findExecution(executionId);
    if (!execution) {
      return Result.fail(new Error(`Execution ${executionId} not found`));
    }
    return Result.ok(execution);
  }

  public async getExecutionStatus(executionId: ID): Promise<Result<IWorkflowExecution['status']>> {
    const execution = this.findExecution(executionId);
    if (!execution) {
      return Result.fail(new Error(`Execution ${executionId} not found`));
    }
    return Result.ok(execution.status);
  }

  public async listWorkflows(): Promise<Result<IWorkflow[]>> {
    return Result.ok(Array.from(this.workflows.values()).map((e) => e.workflow));
  }

  public async listExecutions(workflowId?: ID): Promise<Result<IWorkflowExecution[]>> {
    if (workflowId) {
      const entry = this.workflows.get(workflowId);
      if (!entry) {
        return Result.ok([]);
      }
      return Result.ok(Array.from(entry.executions.values()));
    }

    const allExecutions: IWorkflowExecution[] = [];
    for (const entry of this.workflows.values()) {
      allExecutions.push(...Array.from(entry.executions.values()));
    }
    return Result.ok(allExecutions);
  }

  private async executeWorkflow(workflow: IWorkflow, execution: IWorkflowExecution): Promise<void> {
    execution.status = 'running';
    const context = await this.createContext(workflow, execution);

    try {
      const startNodes = this.findStartNodes(workflow);
      for (const node of startNodes) {
        await this.executeNode(node, workflow, execution, context);
      }
      execution.status = 'completed';
    } catch (error) {
      execution.status = 'failed';
      execution.error = String(error);
      this.logger.error(`Workflow execution failed`, {
        workflowId: workflow.id,
        executionId: execution.id,
        error: String(error),
      });
    }

    execution.completedAt = Date.now();
    execution.progress = 100;
  }

  private async executeNode(
    node: IWorkflowNode,
    workflow: IWorkflow,
    execution: IWorkflowExecution,
    context: IWorkflowContext
  ): Promise<void> {
    if (execution.status === 'cancelled' || execution.status === 'paused') {
      return;
    }

    execution.currentNodeId = node.id;

    const result = await node.execute(context);
    execution.nodeResults.set(node.id, result.output);

    this.updateProgress(workflow, execution);

    if (!result.success) {
      throw new Error(`Node ${node.id} (${node.name}) failed: ${result.error}`);
    }

    const nextNodes = this.findNextNodes(workflow, node.id, result.output);
    for (const nextNode of nextNodes) {
      await this.executeNode(nextNode, workflow, execution, context);
    }
  }

  private async createContext(workflow: IWorkflow, execution: IWorkflowExecution): Promise<IWorkflowContext> {
    const store = new Map<string, JSON>();

    return {
      workflowId: workflow.id,
      executionId: execution.id,
      projectId: execution.projectId,
      logger: this.logger.child({ workflowId: workflow.id, executionId: execution.id }),
      eventBus: this.eventBus,
      config: workflow.metadata,
      getData: async (key: string) => store.get(key) ?? null,
      setData: async (key: string, value: JSON) => { store.set(key, value); },
      getGlobal: async (key: string) => execution.metadata[key] as JSON ?? null,
      setGlobal: async (key: string, value: JSON) => { execution.metadata[key] = value; },
      abort: async (reason: string) => { execution.status = 'failed'; execution.error = reason; },
    };
  }

  private findStartNodes(workflow: IWorkflow): IWorkflowNode[] {
    const nodesWithIncoming = new Set(workflow.edges.map((e) => e.targetNodeId));
    return workflow.nodes.filter((n) => !nodesWithIncoming.has(n.id));
  }

  private findNextNodes(workflow: IWorkflow, nodeId: ID, _output: JSON): IWorkflowNode[] {
    const outgoingEdges = workflow.edges.filter((e) => e.sourceNodeId === nodeId);
    return outgoingEdges
      .map((edge) => workflow.nodes.find((n) => n.id === edge.targetNodeId))
      .filter((n): n is IWorkflowNode => n !== undefined);
  }

  private updateProgress(workflow: IWorkflow, execution: IWorkflowExecution): void {
    const completedCount = execution.nodeResults.size;
    execution.progress = Math.round((completedCount / workflow.nodes.length) * 100);
  }

  private findExecution(executionId: ID): IWorkflowExecution | undefined {
    for (const entry of this.workflows.values()) {
      const execution = entry.executions.get(executionId);
      if (execution) return execution;
    }
    return undefined;
  }

  private generateExecutionId(): ID {
    return `exec_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
  }
}
