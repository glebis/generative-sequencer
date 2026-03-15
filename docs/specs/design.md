# Generative Radial Sequencer — Design Spec

## Overview

A loop-based generative music sequencer with a radial (concentric ring) interface, powered by the Claude Agent SDK. The agent generates MIDI pattern generators, synthesis voices, and complete scenes via natural language. Patterns evolve over time through configurable mutation rules.

This is a new standalone project built from scratch, borrowing the synthesis module system from `modular-web-synth` and the Web Audio patterns from `breathing-pacer`.

## Core Concepts

### Radial Interface
- Each **layer** is a concentric ring around a shared center
- A **playhead** line rotates clockwise like a clock hand, anchored at the center and extending outward past all rings. It completes one full rotation per master loop cycle (the LCM of all layer step counts, or a configurable measure length). As it sweeps past each ring's dots, those steps trigger.
- Active steps appear as dots on the ring, sized by velocity (larger = louder), opacified by probability (dimmer = less likely to fire)
- Different ring circumferences naturally show different loop lengths — a 32-step ring has smaller, denser dots than an 8-step ring
- Layers are color-coded; colors shown in a sidebar of layer dots

### Scenes & Layers
- A **scene** is a named collection of layers that play together
- Scene tabs in the transport bar allow switching between scenes
- Each **layer** is an independent pipeline: Generator → Mutation Engine → Synth Voice → Effects → Master Bus
- Layers have independent step counts (1–256), creating polyrhythmic relationships
- Layers within a scene share a BPM but loop at their own rates
- Scene schema:
  ```javascript
  {
    id: 'scene-1',           // unique ID
    name: 'Opening',         // user-editable display name
    bpm: 120,                // beats per minute for this scene
    layers: [
      {
        id: 'layer-1',
        generatorId: 'euclidean',     // module ID (built-in or agent-generated)
        params: { steps: 16, pulses: 5, rotation: 0 },
        voice: {
          mode: 'compact',              // 'compact' | 'module'
          // If mode === 'compact': inline preset
          preset: {
            oscType: 'triangle',
            adsr: { a: 5, d: 120, s: 0.4, r: 200 },  // ms / ratio / ms
            filter: { type: 'lowpass', freq: 800, q: 2.0 },
            effect: { type: 'delay', time: 200, feedback: 0.3, mix: 0.2 },
          },
          // If mode === 'module': reference to agent-generated voice
          moduleId: null,               // e.g. 'metallic-hat' → loaded from modules/voices/
        },
        stability: 0.7,              // 0 (wild) to 1 (locked)
        muted: false,
        color: '#4af626',
      },
      // ... more layers
    ]
  }
  ```
- Scenes are stored in `localStorage` under key `radial-seq:scenes` as a JSON array. Active scene ID stored under `radial-seq:active-scene`.

### Generators
- A generator is a function that takes params and returns an array of steps
- Step schema:
  ```javascript
  {
    position: 0,        // 0-based step index within the loop
    note: 60,           // MIDI note number (0-127; 60 = middle C)
    velocity: 100,      // 0-127 (maps to gain; 0 = silent, 127 = max)
    probability: 1.0,   // 0.0-1.0 (chance of firing each cycle; 1.0 = always)
  }
  ```
- Built-in generators: Euclidean, Step Sequencer, Probabilistic
- The Agent SDK generates new generators as JS modules via `dynamic import()`
- Generator params are declarative with a schema that the mutation engine uses:
  ```javascript
  params: {
    steps:    { value: 16, min: 1, max: 256, step: 1, mutatable: false },
    pulses:   { value: 5,  min: 1, max: 64,  step: 1, mutatable: true, drift: 0.1 },
    rotation: { value: 0,  min: 0, max: 255, step: 1, mutatable: true, drift: 0.3 },
  }
  ```
  `mutatable`: whether the mutation engine can touch this param. `drift`: how much the param moves per cycle at stability=0 (scaled by stability). `step`: increment granularity. This schema also drives automatic UI binding (labels, ranges, knobs).

### Evolutionary Mutation
- Each layer has a **stability** slider: 0 (wild) to 1 (locked)
- A mutation engine runs after each loop cycle
- Mutations operate on generator **params** (not steps directly) — e.g., shift rotation, adjust density, drift pitch range
- Mutation formula per param per cycle:
  ```
  delta = param.drift * (1 - stability) * (Math.random() * 2 - 1)
  raw = currentValue + delta * (param.max - param.min)
  newValue = clamp(round(raw / param.step) * param.step, param.min, param.max)
  ```
  The `round(.../ param.step) * param.step` snapping ensures integer params (like `pulses`, `rotation`) stay on valid increments. For continuous params, set `step` to a small value (e.g. 0.01).
  Only params with `mutatable: true` are affected. At stability=1, delta is always 0. At stability=0, the param can drift up to `drift * range` per cycle in either direction.
- Each generator can optionally export a `mutate(params, stability, cycle)` function for custom mutation logic beyond simple drift (e.g., Euclidean generators might rotate instead of drift). If absent, the default formula above applies.
- At stability=1, the pattern repeats exactly; at stability=0, it drifts freely

### Synth Voices (Hybrid)
- **Compact mode** (default): 8 parameters total:
  1. `oscType`: sine / saw / triangle / square / noise / FM
  2. `attack`: 1-5000ms
  3. `decay`: 1-5000ms
  4. `sustain`: 0.0-1.0
  5. `release`: 1-5000ms
  6. `filterType`: lowpass / highpass / bandpass
  7. `filterFreq`: 20-20000 Hz
  8. `filterQ`: 0.1-20.0
  Plus one effect slot: `{ type: 'delay' | 'reverb' | 'none', ...effectParams }`.
  UI auto-generates knobs from this fixed param set.
- **Expanded mode** (post-MVP): full modular chain borrowed from `modular-web-synth` — multiple oscillators, filters, effects, LFO modulators. Activated per-layer via "Expand" action.
- Each layer can use a different voice. Voice presets (param snapshots) are reusable across layers, but each layer instantiates its own AudioNode graph — no shared instances. Changing one layer's voice does not affect others using the same preset.
- **Voice module contract**: agent-generated voice modules (in `modules/voices/`) must export:
  ```javascript
  export default {
    id: 'metallic-hat',
    name: 'Metallic Hi-Hat',
    createVoice(audioCtx) {
      // Returns: { input: AudioNode, output: AudioNode, trigger(note, velocity), release() }
    },
    params: { /* same schema as generator params — for UI binding */ }
  }
  ```
  The Module Registry loads voice modules the same way as generators. When a layer has `voice.mode === 'module'`, the Synth Core calls `createVoice()` to instantiate the AudioNode graph. If the referenced module is missing or invalid, the layer falls back to compact mode with a default preset and emits a `module:error` event.

### Agent Integration
- **Command palette** (Cmd+K): open-ended natural language input — "add a euclidean hi-hat, 5 over 16", "create a dark pad voice", "generate a scene: minimal techno, 125 bpm"
- **Contextual actions**: right-click a ring for 1-click actions specific to that layer's generator (double density, randomize, shift octave, add variation). Actions are configurable — users can pin favorites.
- **"Ask Agent..."** action in context menu opens a focused prompt scoped to that layer
- Agent generation modes:
  - **Config (fast, ~1-2s)**: simple requests (matching known generator types like "add a kick", "euclidean hi-hat") return JSON config mapped to built-in primitives. The server classifies the request via keyword matching before invoking the agent — if it maps to a known generator + voice combo, the config path is used. UI shows a brief "generating..." spinner.
  - **Code (streaming, 5-15s)**: complex or novel requests ("create a granular spectral freeze", "metallic FM percussion with ring mod") trigger full JS module generation via Agent SDK. Streamed via WebSocket — UI shows a progress indicator with streaming text. On timeout (30s), the request is cancelled with an error message.
  - **Routing**: the server decides which path to use. A request that contains only known generator names and simple param values → config. Anything else → code. The user can force code generation by prefixing with "create:" in the command palette.

## Architecture

### Stack
- **Frontend**: Vanilla JavaScript (no framework), ES modules
- **Build**: Vite (HMR, ES module bundling, dev server)
- **Rendering**: Canvas 2D for radial visualization
- **Audio**: Web Audio API (AudioContext, oscillators, filters, effects)
- **State**: EventBus (lightweight pub/sub, no framework)
- **Server**: Express + Vite middleware (dev) or static serving (prod)
- **Server language**: TypeScript (server only; frontend remains vanilla JS)
- **Agent**: `@anthropic-ai/claude-agent-sdk` with `claude-sonnet-4-6` model
- **Realtime**: WebSocket for bidirectional agent streaming

### Client Subsystems

**Loop Engine**
- Lookahead scheduler pattern: `setInterval` (~25ms) wakes the scheduler, which uses `AudioContext.currentTime` to schedule notes ahead by a lookahead window (~100ms). This avoids main-thread timing drift while maintaining sample-accurate playback.
- Per-layer step scheduling based on individual step counts
- Scene switching: on switch, all active voices in the outgoing scene receive a short release (50ms) and their AudioNodes are disconnected. The incoming scene initializes fresh voice nodes. The clock continues — no reset — so the playhead angle is preserved across scene transitions. BPM is per-scene; on switch, the new scene's BPM takes effect on the next scheduler tick. Each layer's step position is recalculated from the current playhead angle (`stepIndex = floor(angle / (2*PI) * layer.steps) % layer.steps`), so layers with different step counts stay phase-aligned to the rotating playhead rather than to an absolute beat counter.
- Mutation engine invocation at cycle boundaries (per-layer, since layers have different cycle lengths)
- EventBus events: `step:trigger`, `cycle:complete`, `scene:switch`

**Module Registry**
- Loads and validates generators, voices, effects
- Built-in modules + agent-generated modules coexist
- Hot-loading via `dynamic import()` with cache-busting query string
- Built-in modules live in `src/generators/`; agent-generated modules are written to `modules/` (outside `src/`). Vite dev server is configured to serve `modules/` as a static alias so `dynamic import('/modules/generators/foo.js?t=...')` resolves correctly.
- **Production**: in prod, the Express server serves `modules/` as a static directory alongside the Vite build output. Agent-generated files are written to the same `modules/` path on the server filesystem and served directly — no rebuild needed.
- Validation runs immediately after import: generators must export `generate(params)` and a `params` descriptor matching the schema. Invalid modules are rejected with an `module:error` event. Note: this is a trusted dev environment — no sandboxing of agent-generated code in MVP.
- EventBus events: `module:loaded`, `module:error`

**Synth Core** (borrowed from modular-web-synth)
- AudioContext initialization with master gain chain
- Per-layer voice instantiation (compact or expanded)
- Effect chain routing (series or parallel)
- ADSR envelope implementation
- Insertion points: pre-gain, post-oscillator, post-filter, pre-master

**Radial Renderer**
- Canvas 2D with `requestAnimationFrame`
- Concentric rings drawn per layer, radius proportional to layer order
- Playhead as rotating line from center to outer ring
- Step dots: size = velocity, opacity = probability, color = layer color
- Active step highlight when playhead crosses
- Subtle glow/pulse animation on triggered steps
- Responsive: rings scale to viewport

**Command Palette**
- Cmd+K opens overlay input
- Text sent to server via WebSocket
- Streaming response displayed inline
- Dismisses on Escape or completion

**Context Actions**
- Right-click (or long-press) on a ring shows action menu
- Actions sourced from: generator's `actions` array + global actions + user-pinned actions
- 1-click execution: action function receives current params, returns modified params
- Pin/unpin via star icon; pinned actions shown as floating buttons near the ring

### Server

**Express + Vite**
- Dev: Vite middleware serves frontend with HMR
- Prod: Express serves static build

**API Endpoints**

`POST /api/generate-module`
```
Request:  { prompt: string, context?: { generatorId, params, voicePreset } }
Response: { moduleId: string, path: string, type: 'generator' | 'voice' }
```
Agent generates a JS module file, written to `modules/`. Response returns after file is written and validated.

`POST /api/generate-pattern`
```
Request:  { prompt: string, generatorId?: string }
Response: { generatorId: string, params: object, voicePreset?: object }
```
Returns JSON config for a built-in generator. No file creation.

`POST /api/suggest-actions` (deferred to post-MVP if time-constrained)
```
Request:  { generatorId: string, params: object, patternShape: number[] }
Response: { actions: [{ label: string, paramChanges: object }] }
```
Called on layer creation or when context menu has no pinned actions.

All endpoints return `{ error: string }` with appropriate HTTP status on failure.

**WebSocket `/ws`**

JSON messages with `type` field. Each request includes a `requestId` (client-generated UUID) for correlation.

Client→Server:
```
{ type: 'generate', requestId: string, prompt: string, context?: object }
```

Server→Client:
```
{ type: 'stream', requestId: string, token: string }          // streaming text chunk
{ type: 'complete', requestId: string, result: object }       // final result (moduleId, params, etc.)
{ type: 'error', requestId: string, error: string }           // generation failed or timed out
```

**Agent SDK Usage**
- Same pattern as modular-web-synth: intercept `Write` tool calls to capture generated files
- Model: `claude-sonnet-4-6` for speed (generators are focused, scoped tasks)
- Tools: `Read` (reference existing modules), `Write` (generate new modules)
- Max turns: 5 (generators are single-file)

### File Structure

```
generative-sequencer/
├── index.html
├── vite.config.js
├── package.json
├── server.ts
├── src/
│   ├── main.js                  # Entry: init, keyboard bindings
│   ├── core/
│   │   ├── loop-engine.js       # Clock, scheduling, per-layer loops
│   │   ├── mutation-engine.js   # Evolutionary param mutation
│   │   ├── scene-manager.js     # Scene CRUD, switching
│   │   └── event-bus.js         # Pub/sub
│   ├── audio/
│   │   ├── synth-core.js        # AudioContext, master chain
│   │   ├── voice-compact.js     # Simple voice (osc+ADSR+filter+fx)
│   │   ├── voice-modular.js     # Expanded modular chain
│   │   └── effects/             # Borrowed from modular-web-synth
│   │       ├── delay.js
│   │       ├── reverb.js
│   │       ├── chorus.js
│   │       └── ...
│   ├── generators/
│   │   ├── euclidean.js         # Built-in: Euclidean rhythm
│   │   ├── step-sequencer.js    # Built-in: manual step grid
│   │   └── probabilistic.js     # Built-in: weighted random
│   ├── ui/
│   │   ├── radial-renderer.js   # Canvas ring drawing
│   │   ├── command-palette.js   # Cmd+K overlay
│   │   ├── context-actions.js   # Right-click menu + pinning
│   │   ├── transport.js         # Play/stop/BPM/scene tabs
│   │   └── layer-sidebar.js     # Layer dot sidebar
│   └── net/
│       ├── ws-client.js         # WebSocket client
│       └── api.js               # HTTP API helpers
└── modules/                     # Agent-generated modules (runtime write target)
    ├── generators/              # Agent-generated generators
    ├── voices/                  # Agent-generated voice modules
    └── .gitkeep
```

## MVP Scope (Vertical Slice)

The first build delivers one complete interaction loop:

1. **Play**: start a scene with 2-3 pre-built layers (euclidean + step seq + probabilistic), hear them play, see rings animate
2. **Tweak**: click a ring, use context actions (double density, randomize, shift), hear immediate changes
3. **Generate**: Cmd+K → "add a FM bell pattern, 12 steps" → agent generates module → new ring appears with sound
4. **Evolve**: adjust stability slider, watch pattern drift over cycles
5. **Scene**: save current layers as scene, create new scene, switch between them

### What's in MVP
- Loop engine with polyrhythmic per-layer scheduling
- Radial renderer with up to 4 rings in MVP (architecture supports more; renderer caps at 4 to keep rings legible)
- 3 built-in generators (euclidean, step sequencer, probabilistic)
- Compact voice (osc + ADSR + filter + 1 effect)
- Command palette with agent generation (both config and code paths)
- 3-4 contextual actions per generator
- Stability slider + basic mutation (drift, density)
- Scene save/load/switch
- Transport (play/stop/BPM)
- WebSocket streaming for agent responses

### What's deferred
- Expanded modular voice chain (post-MVP)
- Effect modules beyond delay/reverb (post-MVP)
- MIDI input/output
- Audio export/recording
- Collaborative/sharing features
- Mobile touch optimization
- Visual themes/customization
