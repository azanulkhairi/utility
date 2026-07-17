# OpenStudio AI

**Autonomous AI Production Studio** — A modular, production-ready foundation for building AI-powered video generation pipelines.

## Architecture

OpenStudio AI follows **Clean Architecture** + **Hexagonal Architecture** principles with full **Dependency Injection**, **Event-Driven** communication, and a **Plugin-Based** extension system.

```
┌─────────────────────────────────────────────────────┐
│                    PRESENTATION                      │
│                  (CLI / API / GUI)                   │
├─────────────────────────────────────────────────────┤
│                    APPLICATION                       │
│           (Use Cases / Ports / Services)             │
├─────────────────────────────────────────────────────┤
│                      DOMAIN                          │
│          (Entities / Value Objects / Events)         │
├─────────────────────────────────────────────────────┤
│                   INFRASTRUCTURE                     │
│        (Config / Cache / Storage / Persistence)      │
├─────────────────────────────────────────────────────┤
│         AGENTS  │  WORKFLOW  │  RENDERER  │ PLUGINS │
└─────────────────────────────────────────────────────┘
```

## Project Structure

```
openstudio-ai/
├── src/
│   ├── core/              # DI Container, EventBus, Logger, Types
│   ├── domain/            # Entities, Value Objects, Events
│   ├── application/       # Use Cases (Ports In/Out)
│   ├── infrastructure/    # Config, Cache, Storage, Persistence
│   ├── agents/            # Agent contracts, BaseAgent, Registry
│   ├── workflow/          # Workflow engine, nodes, contracts
│   ├── renderer/          # Render pipeline, stages, contracts
│   ├── plugins/           # Plugin system, registry
│   └── index.ts           # Main entry point (OpenStudioAI)
├── config/                # YAML configuration files
├── docs/                  # Architecture & protocol documentation
├── knowledge/             # Knowledge base directory
├── output/                # Generated video output
├── cache/                 # Cache storage
├── temp/                  # Temporary files
└── tests/                 # Unit, integration, E2E tests
```

## Key Principles

- **SOLID** — Single responsibility, Open/Closed, Liskov substitution, Interface segregation, Dependency inversion
- **DDD** — Domain-driven design with bounded contexts
- **Hexagonal Architecture** — Ports & Adapters pattern
- **Event-Driven** — All communication via EventBus with JSON messages
- **Offline First** — All components work without internet connectivity
- **Cross Platform** — Node.js/TypeScript runs on Windows, macOS, Linux

## Data Contract

All agents communicate exclusively through **JSON messages** via the EventBus. No direct state access between agents.

```json
{
  "type": "task.assign",
  "source": "orchestrator",
  "target": "script-agent",
  "correlationId": "uuid",
  "payload": { "projectId": "uuid", "topic": "..." },
  "timestamp": 1704067200000
}
```

## Getting Started

### Prerequisites

- Node.js >= 18.0.0
- npm >= 9.0.0

### Installation

```bash
cd openstudio-ai
npm install
npm run build
```

### Development

```bash
npm run dev
```

### Testing

```bash
npm test
npm run test:unit
npm run test:integration
```

## Documentation

| Document | Description |
|----------|-------------|
| [Architecture](docs/ARCHITECTURE.md) | System architecture, layers, and patterns |
| [Data Contract](docs/DATA_CONTRACT.md) | JSON message schemas and protocols |
| [Agent Protocol](docs/AGENT_PROTOCOL.md) | Agent communication and lifecycle |
| [Plugin Development](docs/PLUGIN_DEV.md) | Creating plugins for OpenStudio AI |

## License

MIT
