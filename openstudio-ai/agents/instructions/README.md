# Agent Enhancement Instructions

This directory contains the enhancement directives for each agent in the OpenStudio AI pipeline.

## Overview

Each file defines the **mission, quality targets, and operational rules** for one agent. The goal is to transform every agent from deterministic rule-based code into a system that generates output matching the quality of the benchmark video: [Atomic Habits in 30 Minutes](https://youtu.be/PmvhH6R-H44).

## File Index

| # | File | Agent | Key Focus |
|---|------|-------|-----------|
| 00 | executive-producer.md | ExecutiveProducer | Production planning, stage split, narration estimate |
| 01 | research-agent.md | Senior Documentary Researcher | Fact-based research with source, confidence, visual potential |
| 02 | script-agent.md | ScriptAgent | Professional YouTube script with pacing markers, emotional curve |
| 03 | narrative-engine.md | NarrativeEngine | Dynamic narrative architecture, emotional arc, pacing blueprint |
| 04 | creative-director-engine.md | CreativeDirectorEngine | Visual style, color system, music direction, typography |
| 05 | visual-reasoning-engine.md | VisualReasoningEngine | Scene progression, shot variety, visual metaphors |
| 06 | storyboard-engine.md | StoryboardEngine | Production-ready shots, composition, animation specs, diversity |
| 07 | asset-director.md | AssetDirector | Asset selection with scoring, detailed generation prompts |
| 08 | video-composer.md | VideoComposer | Dynamic timing, subtitle sophistication, audio layering |
| 09 | rendering-engine.md | RenderingEngine | Visual clip generators, emotion palettes, typography, transitions |
| 10 | quality-control-engine.md | QualityControlEngine | Multi-dimension scoring, actionable recommendations |
| 11 | publishing-engine.md | PublishingEngine | Title A/B testing, description, tags, thumbnail, chapters |

## Priority

Start with **RenderingEngine** (P0 — visual output is the most visible gap) and **ScriptAgent** (P0 — script quality drives everything downstream). Then move through P1-P3 per the priority matrix in AGENTS.md.

## How to Use

1. Read the instruction file for the agent you're enhancing
2. Compare current implementation against the target behavior
3. Implement changes that bridge the gap
4. Run pipeline test to verify quality improvement
5. Check QC score — target > 0.85 for all dimensions
