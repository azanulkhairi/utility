# OpenStudio AI — Architecture

## Overview

OpenStudio AI is built on **Clean Architecture** (Robert C. Martin) combined with **Hexagonal Architecture** (Alistair Cockburn). This ensures the system is:

- **Independent of frameworks** — Frameworks are tools, not constraints
- **Testable** — Business rules can be tested without infrastructure
- **Independent of UI** — UI can change without changing business rules
- **Independent of database** — Storage can be swapped without business impact
- **Independent of external agencies** — External services are abstracted behind ports

## Layer Diagram

```
                    ┌──────────────────────┐
                    │   Entry Points       │
                    │  (CLI, API, GUI)     │
                    └──────────┬───────────┘
                               │
                    ┌──────────▼───────────┐
                    │   Application Layer  │
                    │   (Use Cases / Ports)│
                    └──────────┬───────────┘
                               │
                    ┌──────────▼───────────┐
                    │    Domain Layer      │
                    │  (Entities / Events) │
                    └──────────┬───────────┘
                               │
              ┌────────────────┼────────────────┐
              │                │                │
    ┌─────────▼──────┐ ┌──────▼──────┐ ┌──────▼──────┐
    │ Infrastructure │ │   Agents    │ │   Plugins   │
    │ (Storage/Cache)│ │ (Workers)   │ │(Extensions) │
    └────────────────┘ └─────────────┘ └─────────────┘
```

## Core Modules

### 1. Core (`src/core/`)

Foundation services used by all layers.

| Module | Purpose |
|--------|---------|
| **Container** | Dependency Injection container (singleton/transient/scoped) |
| **EventBus** | Publish/subscribe event system |
| **Logger** | Structured logging interface |
| **Types** | Shared utilities (Result, Optional, JSON types) |

### 2. Domain (`src/domain/`)

Enterprise business rules and entities.

- **Entities**: Project, Script, Scene, Asset
- **Value Objects**: Timestamp, Duration, Resolution
- **Events**: ProjectEvents, ScriptEvents, RenderEvents
- **Repository**: Generic repository interface

### 3. Application (`src/application/`)

Application-specific business rules and use cases.

- **Ports (Input)**: Use case interfaces (IProjectUseCase, IScriptUseCase, etc.)
- **Ports (Output)**: Repository interfaces (IProjectRepository, etc.)
- **Services**: Orchestrator, application services

### 4. Infrastructure (`src/infrastructure/`)

Adapters that implement the output ports.

| Module | Implementation |
|--------|---------------|
| **Config** | YAML-based hierarchical config loader |
| **Cache** | File-based cache provider with TTL |
| **Storage** | Local filesystem storage provider |
| **Persistence** | JSON file-based persistence |

### 5. Agents (`src/agents/`)

Autonomous agents that perform specialized tasks.

- **Contracts**: IAgent, IAgentMessage, IAgentContext
- **BaseAgent**: Abstract base with lifecycle management
- **AgentRegistry**: Registry for discovering and managing agents

### 6. Workflow (`src/workflow/`)

Directed acyclic graph (DAG) workflow engine.

- **Nodes**: Task, condition, parallel, subworkflow nodes
- **Engine**: Execution engine with state management
- **Contracts**: IWorkflow, IWorkflowNode, IWorkflowContext

### 7. Renderer (`src/renderer/`)

Pipeline-based rendering system.

- **Pipeline**: Ordered stage execution
- **Stages**: Preprocessing, composition, encoding, etc.
- **Contracts**: IRenderer, IRenderStage, IRenderContext

### 8. Plugins (`src/plugins/`)

Plugin system for extending functionality.

- **Manifest**: Plugin metadata and permissions
- **Registry**: Load, activate, deactivate plugins
- **Context**: Full access to system services

## Data Flow

```
User Request
    │
    ▼
Use Case (Application Port Input)
    │
    ▼
Domain Entity / Service
    │
    ├──► Event Bus (publish)
    │       │
    │       ├──► Agent (handle)
    │       ├──► Workflow (handle)
    │       └──► Plugin (hook)
    │
    ├──► Repository (Port Output)
    │       │
    │       ▼
    │   Infrastructure (Persistence)
    │
    └──► Storage Service
            │
            ▼
        File System
```

## Dependency Rule

Dependencies point **inward**. Nothing in the Domain layer depends on anything in outer layers.

```
Presentation → Application → Domain ← Infrastructure
                                    ← Agents
                                    ← Workflow
                                    ← Plugins
```

## Event-Driven Communication

All cross-component communication flows through the EventBus:

```
Agent A ──publish──► EventBus ──subscribe──► Agent B
                         │
                     Plugin Hook
```

Components never call each other directly or access internal state.
