# Generative Radial Sequencer — MVP Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a loop-based generative music sequencer with radial UI, 3 built-in generators, compact synth voices, evolutionary mutation, and Claude Agent SDK integration for generating new patterns/voices via natural language.

**Architecture:** Vanilla JS frontend with Canvas 2D radial visualization, Web Audio API for synthesis, EventBus pub/sub for state. Vite dev server with Express + TypeScript backend. WebSocket for streaming agent responses. Lookahead scheduler for sample-accurate timing.

**Tech Stack:** Vanilla JS (ES modules), Vite, Canvas 2D, Web Audio API, Express, TypeScript (server), `@anthropic-ai/claude-agent-sdk`, WebSocket (`ws`)

**Spec:** `docs/specs/design.md`

---

## Chunk 1: Project Scaffold & Core Infrastructure

### Task 1: Project Setup

**Files:**
- Create: `package.json`
- Create: `vite.config.js`
- Create: `tsconfig.json`
- Create: `index.html`
- Create: `modules/generators/.gitkeep`
- Create: `modules/voices/.gitkeep`

- [ ] **Step 1: Create package.json**

```json
{
  "name": "generative-sequencer",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "tsx server.ts",
    "build": "vite build",
    "preview": "vite preview"
  },
  "dependencies": {
    "@anthropic-ai/claude-agent-sdk": "^0.1.0",
    "express": "^4.21.0",
    "ws": "^8.18.0"
  },
  "devDependencies": {
    "@types/express": "^5.0.0",
    "@types/ws": "^8.5.0",
    "tsx": "^4.19.0",
    "typescript": "^5.7.0",
    "vite": "^6.0.0",
    "vitest": "^3.0.0"
  }
}
```

- [ ] **Step 2: Create vite.config.js**

```javascript
import { defineConfig } from 'vite';
import path from 'path';

export default defineConfig({
  root: '.',
  publicDir: 'public',
  server: {
    // In dev, Express handles this via Vite middleware
    strictPort: true,
  },
  // Note: /modules is served by Express static middleware (server.ts),
  // not by Vite's resolve.alias (which only affects build-time imports).
  build: {
    outDir: 'dist',
    sourcemap: true,
  },
});
```

- [ ] **Step 3: Create tsconfig.json**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "esModuleInterop": true,
    "outDir": "dist-server",
    "rootDir": ".",
    "include": ["server.ts"]
  }
}
```

- [ ] **Step 4: Create index.html**

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Generative Sequencer</title>
  <link rel="stylesheet" href="/src/styles.css">
</head>
<body>
  <div id="app">
    <canvas id="radial-canvas"></canvas>
    <div id="transport"></div>
    <div id="layer-sidebar"></div>
    <div id="command-palette" class="hidden"></div>
  </div>
  <script type="module" src="/src/main.js"></script>
</body>
</html>
```

- [ ] **Step 5: Create styles.css**

Create `src/styles.css`:

```css
* { margin: 0; padding: 0; box-sizing: border-box; }

body {
  background: #0a0a0a;
  color: #e0e0e0;
  font-family: 'SF Mono', 'Fira Code', monospace;
  overflow: hidden;
  height: 100vh;
  width: 100vw;
}

#app {
  display: grid;
  grid-template-columns: 1fr 200px;
  grid-template-rows: 1fr 60px;
  height: 100vh;
  width: 100vw;
}

#radial-canvas {
  grid-column: 1;
  grid-row: 1;
  width: 100%;
  height: 100%;
  display: block;
}

#layer-sidebar {
  grid-column: 2;
  grid-row: 1;
  background: #111;
  border-left: 1px solid #222;
  padding: 12px;
  overflow-y: auto;
}

#transport {
  grid-column: 1 / -1;
  grid-row: 2;
  background: #111;
  border-top: 1px solid #222;
  display: flex;
  align-items: center;
  padding: 0 16px;
  gap: 12px;
}

#command-palette {
  position: fixed;
  top: 20%;
  left: 50%;
  transform: translateX(-50%);
  width: 560px;
  background: #1a1a1a;
  border: 1px solid #333;
  border-radius: 8px;
  padding: 16px;
  z-index: 100;
  box-shadow: 0 20px 60px rgba(0,0,0,0.8);
}

#command-palette.hidden { display: none; }

#command-palette input {
  width: 100%;
  background: transparent;
  border: none;
  color: #e0e0e0;
  font-size: 16px;
  font-family: inherit;
  outline: none;
}

#command-palette .response {
  margin-top: 12px;
  font-size: 13px;
  color: #888;
  max-height: 200px;
  overflow-y: auto;
}

/* Transport controls */
.transport-btn {
  background: #222;
  border: 1px solid #333;
  color: #e0e0e0;
  padding: 8px 16px;
  border-radius: 4px;
  cursor: pointer;
  font-family: inherit;
  font-size: 13px;
}
.transport-btn:hover { background: #2a2a2a; }
.transport-btn.active { background: #1a3a1a; border-color: #4af626; }

.bpm-input {
  width: 60px;
  background: #222;
  border: 1px solid #333;
  color: #e0e0e0;
  padding: 8px;
  border-radius: 4px;
  font-family: inherit;
  font-size: 13px;
  text-align: center;
}

.scene-tab {
  background: #1a1a1a;
  border: 1px solid #333;
  color: #888;
  padding: 6px 12px;
  border-radius: 4px;
  cursor: pointer;
  font-family: inherit;
  font-size: 12px;
}
.scene-tab.active { color: #e0e0e0; border-color: #555; }

/* Layer sidebar */
.layer-dot {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px;
  border-radius: 4px;
  cursor: pointer;
  margin-bottom: 4px;
}
.layer-dot:hover { background: #1a1a1a; }
.layer-dot .color-swatch {
  width: 12px;
  height: 12px;
  border-radius: 50%;
}
.layer-dot .name {
  font-size: 12px;
  flex: 1;
}
.layer-dot .mute-btn {
  font-size: 10px;
  opacity: 0.5;
  cursor: pointer;
}
.layer-dot .mute-btn:hover { opacity: 1; }

/* Stability slider */
.stability-slider {
  -webkit-appearance: none;
  width: 100%;
  height: 4px;
  background: #333;
  border-radius: 2px;
  outline: none;
}
.stability-slider::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: 12px;
  height: 12px;
  background: #e0e0e0;
  border-radius: 50%;
  cursor: pointer;
}

/* Context menu */
.context-menu {
  position: fixed;
  background: #1a1a1a;
  border: 1px solid #333;
  border-radius: 6px;
  padding: 4px 0;
  z-index: 90;
  min-width: 180px;
  box-shadow: 0 8px 30px rgba(0,0,0,0.6);
}
.context-menu-item {
  padding: 8px 16px;
  font-size: 13px;
  cursor: pointer;
  display: flex;
  justify-content: space-between;
}
.context-menu-item:hover { background: #222; }
```

- [ ] **Step 6: Create module directories**

```bash
mkdir -p modules/generators modules/voices
touch modules/generators/.gitkeep modules/voices/.gitkeep
```

- [ ] **Step 7: Install dependencies**

Run: `npm install`

- [ ] **Step 8: Commit**

```bash
git add package.json vite.config.js tsconfig.json index.html src/styles.css modules/
git commit -m "feat: project scaffold with Vite, Express, and base layout"
```

---

### Task 2: EventBus

**Files:**
- Create: `src/core/event-bus.js`
- Create: `src/core/__tests__/event-bus.test.js`

- [ ] **Step 1: Write tests for EventBus**

```javascript
// src/core/__tests__/event-bus.test.js
import { describe, it, expect, vi } from 'vitest';
import { EventBus } from '../event-bus.js';

describe('EventBus', () => {
  it('calls subscriber when event is emitted', () => {
    const bus = new EventBus();
    const fn = vi.fn();
    bus.on('test', fn);
    bus.emit('test', { value: 42 });
    expect(fn).toHaveBeenCalledWith({ value: 42 });
  });

  it('supports multiple subscribers', () => {
    const bus = new EventBus();
    const fn1 = vi.fn();
    const fn2 = vi.fn();
    bus.on('test', fn1);
    bus.on('test', fn2);
    bus.emit('test', 'data');
    expect(fn1).toHaveBeenCalledWith('data');
    expect(fn2).toHaveBeenCalledWith('data');
  });

  it('unsubscribes via returned function', () => {
    const bus = new EventBus();
    const fn = vi.fn();
    const off = bus.on('test', fn);
    off();
    bus.emit('test', 'data');
    expect(fn).not.toHaveBeenCalled();
  });

  it('does not throw when emitting without subscribers', () => {
    const bus = new EventBus();
    expect(() => bus.emit('nothing', {})).not.toThrow();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/core/__tests__/event-bus.test.js`
Expected: FAIL — module not found

- [ ] **Step 3: Implement EventBus**

```javascript
// src/core/event-bus.js
export class EventBus {
  constructor() {
    this._listeners = new Map();
  }

  on(event, fn) {
    if (!this._listeners.has(event)) {
      this._listeners.set(event, new Set());
    }
    this._listeners.get(event).add(fn);
    return () => this._listeners.get(event)?.delete(fn);
  }

  emit(event, data) {
    const fns = this._listeners.get(event);
    if (fns) {
      for (const fn of fns) fn(data);
    }
  }
}

// Singleton for app-wide use
export const bus = new EventBus();
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/core/__tests__/event-bus.test.js`
Expected: 4 passing

- [ ] **Step 5: Commit**

```bash
git add src/core/event-bus.js src/core/__tests__/event-bus.test.js
git commit -m "feat: EventBus pub/sub with subscribe/unsubscribe"
```

---

### Task 3: Scene Manager

**Files:**
- Create: `src/core/scene-manager.js`
- Create: `src/core/__tests__/scene-manager.test.js`

- [ ] **Step 1: Write tests for SceneManager**

```javascript
// src/core/__tests__/scene-manager.test.js
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SceneManager } from '../scene-manager.js';
import { EventBus } from '../event-bus.js';

describe('SceneManager', () => {
  let bus, sm;

  beforeEach(() => {
    bus = new EventBus();
    sm = new SceneManager(bus);
  });

  it('creates a scene with default structure', () => {
    const scene = sm.createScene('Test');
    expect(scene.name).toBe('Test');
    expect(scene.bpm).toBe(120);
    expect(scene.layers).toEqual([]);
    expect(scene.id).toMatch(/^scene-/);
  });

  it('sets the first created scene as active', () => {
    const scene = sm.createScene('First');
    expect(sm.getActiveScene()).toBe(scene);
  });

  it('switches active scene and emits event', () => {
    const s1 = sm.createScene('A');
    const s2 = sm.createScene('B');
    const fn = vi.fn();
    bus.on('scene:switch', fn);
    sm.setActiveScene(s2.id);
    expect(sm.getActiveScene()).toBe(s2);
    expect(fn).toHaveBeenCalledWith({ prev: s1, next: s2 });
  });

  it('adds a layer to active scene', () => {
    sm.createScene('Test');
    const layer = sm.addLayer({
      generatorId: 'euclidean',
      params: { steps: 16, pulses: 5 },
      color: '#4af626',
    });
    expect(layer.id).toMatch(/^layer-/);
    expect(sm.getActiveScene().layers).toHaveLength(1);
  });

  it('removes a layer from active scene', () => {
    sm.createScene('Test');
    const layer = sm.addLayer({ generatorId: 'euclidean', params: {}, color: '#fff' });
    sm.removeLayer(layer.id);
    expect(sm.getActiveScene().layers).toHaveLength(0);
  });

  it('updates a layer', () => {
    sm.createScene('Test');
    const layer = sm.addLayer({ generatorId: 'euclidean', params: {}, color: '#fff' });
    sm.updateLayer(layer.id, { muted: true });
    expect(sm.getLayer(layer.id).muted).toBe(true);
  });

  it('returns all scenes', () => {
    sm.createScene('A');
    sm.createScene('B');
    expect(sm.getScenes()).toHaveLength(2);
  });

  it('serializes and deserializes to JSON', () => {
    sm.createScene('Saved');
    sm.addLayer({ generatorId: 'euclidean', params: { steps: 16 }, color: '#ff0' });
    const json = sm.serialize();
    const sm2 = new SceneManager(bus);
    sm2.deserialize(json);
    expect(sm2.getScenes()).toHaveLength(1);
    expect(sm2.getActiveScene().layers).toHaveLength(1);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/core/__tests__/scene-manager.test.js`
Expected: FAIL

- [ ] **Step 3: Implement SceneManager**

```javascript
// src/core/scene-manager.js
export class SceneManager {
  constructor(bus) {
    this._bus = bus;
    this._scenes = [];
    this._activeId = null;
  }

  createScene(name, bpm = 120) {
    const scene = {
      id: `scene-${crypto.randomUUID().slice(0, 8)}`,
      name,
      bpm,
      layers: [],
    };
    this._scenes.push(scene);
    if (!this._activeId) this._activeId = scene.id;
    return scene;
  }

  getScenes() {
    return this._scenes;
  }

  getActiveScene() {
    return this._scenes.find(s => s.id === this._activeId) || null;
  }

  setActiveScene(id) {
    const prev = this.getActiveScene();
    const next = this._scenes.find(s => s.id === id);
    if (!next || next === prev) return;
    this._activeId = id;
    this._bus.emit('scene:switch', { prev, next });
  }

  addLayer({ generatorId, params, color, voice, stability }) {
    const scene = this.getActiveScene();
    if (!scene) return null;
    const layer = {
      id: `layer-${crypto.randomUUID().slice(0, 8)}`,
      generatorId,
      params: params || {},
      voice: voice || {
        mode: 'compact',
        preset: {
          oscType: 'triangle',
          adsr: { a: 5, d: 120, s: 0.4, r: 200 },
          filter: { type: 'lowpass', freq: 800, q: 2.0 },
          effect: { type: 'none' },
        },
      },
      stability: stability ?? 0.7,
      muted: false,
      color: color || '#ffffff',
    };
    scene.layers.push(layer);
    this._bus.emit('layer:added', { layer, scene });
    return layer;
  }

  removeLayer(layerId) {
    const scene = this.getActiveScene();
    if (!scene) return;
    const idx = scene.layers.findIndex(l => l.id === layerId);
    if (idx === -1) return;
    const [removed] = scene.layers.splice(idx, 1);
    this._bus.emit('layer:removed', { layer: removed, scene });
  }

  updateLayer(layerId, updates) {
    const layer = this.getLayer(layerId);
    if (!layer) return;
    Object.assign(layer, updates);
    this._bus.emit('layer:updated', { layer });
    return layer;
  }

  getLayer(layerId) {
    for (const scene of this._scenes) {
      const layer = scene.layers.find(l => l.id === layerId);
      if (layer) return layer;
    }
    return null;
  }

  serialize() {
    return JSON.stringify({
      scenes: this._scenes,
      activeId: this._activeId,
    });
  }

  deserialize(json) {
    const data = JSON.parse(json);
    this._scenes = data.scenes;
    this._activeId = data.activeId;
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/core/__tests__/scene-manager.test.js`
Expected: 8 passing

- [ ] **Step 5: Commit**

```bash
git add src/core/scene-manager.js src/core/__tests__/scene-manager.test.js
git commit -m "feat: SceneManager with CRUD, switching, serialization"
```

---

## Chunk 2: Generators

### Task 4: Euclidean Generator

**Files:**
- Create: `src/generators/euclidean.js`
- Create: `src/generators/__tests__/euclidean.test.js`

- [ ] **Step 1: Write tests**

```javascript
// src/generators/__tests__/euclidean.test.js
import { describe, it, expect } from 'vitest';
import euclidean from '../euclidean.js';

describe('Euclidean Generator', () => {
  it('exports id, name, params, generate', () => {
    expect(euclidean.id).toBe('euclidean');
    expect(typeof euclidean.generate).toBe('function');
    expect(euclidean.params.steps).toBeDefined();
    expect(euclidean.params.pulses).toBeDefined();
  });

  it('generates correct number of active steps', () => {
    const steps = euclidean.generate({
      steps: { value: 8 },
      pulses: { value: 3 },
      rotation: { value: 0 },
      note: { value: 60 },
      velocity: { value: 100 },
    });
    expect(steps).toHaveLength(3);
  });

  it('distributes pulses as evenly as possible', () => {
    const steps = euclidean.generate({
      steps: { value: 8 },
      pulses: { value: 3 },
      rotation: { value: 0 },
      note: { value: 60 },
      velocity: { value: 100 },
    });
    const positions = steps.map(s => s.position);
    // Euclidean(8,3) = [1,0,0,1,0,0,1,0] → positions 0,3,5
    expect(positions).toEqual([0, 3, 5]);
  });

  it('applies rotation offset', () => {
    const steps = euclidean.generate({
      steps: { value: 8 },
      pulses: { value: 3 },
      rotation: { value: 1 },
      note: { value: 60 },
      velocity: { value: 100 },
    });
    const positions = steps.map(s => s.position);
    // Rotated by 1: positions shift right
    expect(positions).toEqual([1, 4, 6]);
  });

  it('assigns note and velocity from params', () => {
    const steps = euclidean.generate({
      steps: { value: 4 },
      pulses: { value: 1 },
      rotation: { value: 0 },
      note: { value: 72 },
      velocity: { value: 90 },
    });
    expect(steps[0].note).toBe(72);
    expect(steps[0].velocity).toBe(90);
    expect(steps[0].probability).toBe(1.0);
  });

  it('handles pulses equal to steps', () => {
    const steps = euclidean.generate({
      steps: { value: 4 },
      pulses: { value: 4 },
      rotation: { value: 0 },
      note: { value: 60 },
      velocity: { value: 100 },
    });
    expect(steps).toHaveLength(4);
  });

  it('handles 0 pulses', () => {
    const steps = euclidean.generate({
      steps: { value: 8 },
      pulses: { value: 0 },
      rotation: { value: 0 },
      note: { value: 60 },
      velocity: { value: 100 },
    });
    expect(steps).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/generators/__tests__/euclidean.test.js`
Expected: FAIL

- [ ] **Step 3: Implement Euclidean generator**

```javascript
// src/generators/euclidean.js

/**
 * Bjorklund's algorithm — distributes pulses as evenly as possible across steps.
 * Returns a boolean array where true = active beat.
 */
function bjorklund(steps, pulses) {
  if (pulses >= steps) return new Array(steps).fill(true);
  if (pulses <= 0) return new Array(steps).fill(false);

  let pattern = [];
  for (let i = 0; i < steps; i++) {
    pattern.push(i < pulses ? [true] : [false]);
  }

  let level = 0;
  let counts = [];
  let remainders = [];
  let divisor = steps - pulses;
  remainders.push(pulses);

  while (true) {
    counts.push(Math.floor(divisor / remainders[level]));
    const newRemainder = divisor % remainders[level];
    remainders.push(newRemainder);
    divisor = remainders[level];
    level++;
    if (remainders[level] <= 1) break;
  }
  counts.push(divisor);

  function build(level) {
    if (level === -1) return [false];
    if (level === -2) return [true];
    const result = [];
    for (let i = 0; i < counts[level]; i++) {
      result.push(...build(level - 1));
    }
    if (remainders[level] !== 0) {
      result.push(...build(level - 2));
    }
    return result;
  }

  return build(level);
}

export default {
  id: 'euclidean',
  name: 'Euclidean',
  params: {
    steps:    { value: 16, min: 1,  max: 256, step: 1, mutatable: false },
    pulses:   { value: 5,  min: 0,  max: 64,  step: 1, mutatable: true, drift: 0.1 },
    rotation: { value: 0,  min: 0,  max: 255, step: 1, mutatable: true, drift: 0.3 },
    note:     { value: 60, min: 0,  max: 127, step: 1, mutatable: true, drift: 0.05 },
    velocity: { value: 100, min: 1, max: 127, step: 1, mutatable: true, drift: 0.05 },
  },

  generate(params) {
    const steps = params.steps.value;
    const pulses = Math.min(params.pulses.value, steps);
    const rotation = params.rotation.value % steps;
    const note = params.note.value;
    const velocity = params.velocity.value;

    const pattern = bjorklund(steps, pulses);
    const result = [];

    for (let i = 0; i < steps; i++) {
      const pos = (i + rotation) % steps;
      if (pattern[i]) {
        result.push({
          position: pos,
          note,
          velocity,
          probability: 1.0,
        });
      }
    }

    result.sort((a, b) => a.position - b.position);
    return result;
  },

  actions: [
    { label: 'Double density', apply: (p) => ({ ...p, pulses: { ...p.pulses, value: Math.min(p.pulses.value * 2, p.steps.value) } }) },
    { label: 'Halve density', apply: (p) => ({ ...p, pulses: { ...p.pulses, value: Math.max(1, Math.floor(p.pulses.value / 2)) } }) },
    { label: 'Rotate +1', apply: (p) => ({ ...p, rotation: { ...p.rotation, value: (p.rotation.value + 1) % p.steps.value } }) },
    { label: 'Randomize pulses', apply: (p) => ({ ...p, pulses: { ...p.pulses, value: Math.floor(Math.random() * p.steps.value) + 1 } }) },
  ],
};
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/generators/__tests__/euclidean.test.js`
Expected: 7 passing

- [ ] **Step 5: Commit**

```bash
git add src/generators/euclidean.js src/generators/__tests__/euclidean.test.js
git commit -m "feat: Euclidean rhythm generator with Bjorklund's algorithm"
```

---

### Task 5: Step Sequencer Generator

**Files:**
- Create: `src/generators/step-sequencer.js`
- Create: `src/generators/__tests__/step-sequencer.test.js`

- [ ] **Step 1: Write tests**

```javascript
// src/generators/__tests__/step-sequencer.test.js
import { describe, it, expect } from 'vitest';
import stepSeq from '../step-sequencer.js';

describe('Step Sequencer Generator', () => {
  it('exports id, name, params, generate', () => {
    expect(stepSeq.id).toBe('step-sequencer');
    expect(typeof stepSeq.generate).toBe('function');
  });

  it('returns steps matching the pattern bitmask', () => {
    // pattern param is a comma-separated string of active positions
    const steps = stepSeq.generate({
      steps: { value: 8 },
      pattern: { value: '0,2,4,6' },
      note: { value: 60 },
      velocity: { value: 100 },
    });
    expect(steps).toHaveLength(4);
    expect(steps.map(s => s.position)).toEqual([0, 2, 4, 6]);
  });

  it('returns empty array for empty pattern', () => {
    const steps = stepSeq.generate({
      steps: { value: 8 },
      pattern: { value: '' },
      note: { value: 60 },
      velocity: { value: 100 },
    });
    expect(steps).toHaveLength(0);
  });

  it('clamps positions to step count', () => {
    const steps = stepSeq.generate({
      steps: { value: 4 },
      pattern: { value: '0,1,5,10' },
      note: { value: 60 },
      velocity: { value: 100 },
    });
    // positions 5 and 10 are >= steps(4), should be excluded
    expect(steps.map(s => s.position)).toEqual([0, 1]);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/generators/__tests__/step-sequencer.test.js`
Expected: FAIL

- [ ] **Step 3: Implement Step Sequencer**

```javascript
// src/generators/step-sequencer.js
export default {
  id: 'step-sequencer',
  name: 'Step Sequencer',
  params: {
    steps:    { value: 16, min: 1, max: 256, step: 1, mutatable: false },
    pattern:  { value: '0,4,8,12', min: 0, max: 0, step: 1, mutatable: false },
    note:     { value: 60, min: 0, max: 127, step: 1, mutatable: true, drift: 0.05 },
    velocity: { value: 100, min: 1, max: 127, step: 1, mutatable: true, drift: 0.05 },
  },

  generate(params) {
    const stepCount = params.steps.value;
    const note = params.note.value;
    const velocity = params.velocity.value;
    const patternStr = params.pattern.value;

    if (!patternStr || patternStr.trim() === '') return [];

    const positions = patternStr.split(',')
      .map(s => parseInt(s.trim(), 10))
      .filter(n => !isNaN(n) && n >= 0 && n < stepCount);

    return positions.map(position => ({
      position,
      note,
      velocity,
      probability: 1.0,
    }));
  },

  actions: [
    { label: 'Fill every beat', apply: (p) => {
      const positions = Array.from({ length: p.steps.value }, (_, i) => i);
      return { ...p, pattern: { ...p.pattern, value: positions.join(',') } };
    }},
    { label: 'Clear', apply: (p) => ({ ...p, pattern: { ...p.pattern, value: '' } }) },
    { label: 'Invert', apply: (p) => {
      const active = new Set(p.pattern.value.split(',').map(Number));
      const inverted = [];
      for (let i = 0; i < p.steps.value; i++) {
        if (!active.has(i)) inverted.push(i);
      }
      return { ...p, pattern: { ...p.pattern, value: inverted.join(',') } };
    }},
  ],
};
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/generators/__tests__/step-sequencer.test.js`
Expected: 4 passing

- [ ] **Step 5: Commit**

```bash
git add src/generators/step-sequencer.js src/generators/__tests__/step-sequencer.test.js
git commit -m "feat: Step Sequencer generator with pattern string"
```

---

### Task 6: Probabilistic Generator

**Files:**
- Create: `src/generators/probabilistic.js`
- Create: `src/generators/__tests__/probabilistic.test.js`

- [ ] **Step 1: Write tests**

```javascript
// src/generators/__tests__/probabilistic.test.js
import { describe, it, expect } from 'vitest';
import prob from '../probabilistic.js';

describe('Probabilistic Generator', () => {
  it('exports id, name, params, generate', () => {
    expect(prob.id).toBe('probabilistic');
    expect(typeof prob.generate).toBe('function');
  });

  it('generates steps for all positions with probability', () => {
    const steps = prob.generate({
      steps: { value: 8 },
      density: { value: 0.5 },
      note: { value: 60 },
      velocity: { value: 100 },
      seed: { value: 42 },
    });
    // All 8 positions should have steps, each with varying probability
    expect(steps).toHaveLength(8);
    steps.forEach(s => {
      expect(s.probability).toBeGreaterThanOrEqual(0);
      expect(s.probability).toBeLessThanOrEqual(1);
    });
  });

  it('higher density produces higher average probability', () => {
    const low = prob.generate({
      steps: { value: 16 }, density: { value: 0.2 },
      note: { value: 60 }, velocity: { value: 100 }, seed: { value: 1 },
    });
    const high = prob.generate({
      steps: { value: 16 }, density: { value: 0.8 },
      note: { value: 60 }, velocity: { value: 100 }, seed: { value: 1 },
    });
    const avgLow = low.reduce((s, st) => s + st.probability, 0) / low.length;
    const avgHigh = high.reduce((s, st) => s + st.probability, 0) / high.length;
    expect(avgHigh).toBeGreaterThan(avgLow);
  });

  it('same seed produces same output', () => {
    const a = prob.generate({
      steps: { value: 8 }, density: { value: 0.5 },
      note: { value: 60 }, velocity: { value: 100 }, seed: { value: 99 },
    });
    const b = prob.generate({
      steps: { value: 8 }, density: { value: 0.5 },
      note: { value: 60 }, velocity: { value: 100 }, seed: { value: 99 },
    });
    expect(a).toEqual(b);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/generators/__tests__/probabilistic.test.js`
Expected: FAIL

- [ ] **Step 3: Implement Probabilistic generator**

```javascript
// src/generators/probabilistic.js

// Simple seeded PRNG (mulberry32)
function mulberry32(seed) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export default {
  id: 'probabilistic',
  name: 'Probabilistic',
  params: {
    steps:    { value: 16, min: 1, max: 256, step: 1, mutatable: false },
    density:  { value: 0.5, min: 0.0, max: 1.0, step: 0.01, mutatable: true, drift: 0.15 },
    note:     { value: 60, min: 0, max: 127, step: 1, mutatable: true, drift: 0.05 },
    velocity: { value: 100, min: 1, max: 127, step: 1, mutatable: true, drift: 0.05 },
    seed:     { value: 1, min: 1, max: 9999, step: 1, mutatable: true, drift: 0.5 },
  },

  generate(params) {
    const stepCount = params.steps.value;
    const density = params.density.value;
    const note = params.note.value;
    const velocity = params.velocity.value;
    const rng = mulberry32(params.seed.value);

    const result = [];
    for (let i = 0; i < stepCount; i++) {
      // Probability is shaped by density: at density=1, all steps are prob=1
      // At density=0, probabilities cluster near 0
      const raw = rng();
      const probability = Math.min(1, Math.max(0, raw * density * 2));
      result.push({
        position: i,
        note,
        velocity,
        probability,
      });
    }
    return result;
  },

  actions: [
    { label: 'Reseed', apply: (p) => ({ ...p, seed: { ...p.seed, value: Math.floor(Math.random() * 9999) + 1 } }) },
    { label: 'Increase density', apply: (p) => ({ ...p, density: { ...p.density, value: Math.min(1, p.density.value + 0.1) } }) },
    { label: 'Decrease density', apply: (p) => ({ ...p, density: { ...p.density, value: Math.max(0, p.density.value - 0.1) } }) },
  ],
};
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/generators/__tests__/probabilistic.test.js`
Expected: 4 passing

- [ ] **Step 5: Commit**

```bash
git add src/generators/probabilistic.js src/generators/__tests__/probabilistic.test.js
git commit -m "feat: Probabilistic generator with seeded PRNG"
```

---

## Chunk 3: Audio Engine

### Task 7: Synth Core (AudioContext + Master Chain)

**Files:**
- Create: `src/audio/synth-core.js`

- [ ] **Step 1: Implement SynthCore**

Note: Web Audio API is not available in Node/vitest. This module is tested via integration in the browser. Structure it as a thin wrapper with clear interfaces.

```javascript
// src/audio/synth-core.js
export class SynthCore {
  constructor() {
    this._ctx = null;
    this._masterGain = null;
    this._voices = new Map(); // layerId → voice instance
  }

  get ctx() {
    return this._ctx;
  }

  /** Must be called after user gesture (click/keypress) */
  async init() {
    if (this._ctx) return;
    this._ctx = new (window.AudioContext || window.webkitAudioContext)();
    this._masterGain = this._ctx.createGain();
    this._masterGain.gain.value = 0.8;
    this._masterGain.connect(this._ctx.destination);

    if (this._ctx.state === 'suspended') {
      await this._ctx.resume();
    }
  }

  get masterGain() {
    return this._masterGain;
  }

  get currentTime() {
    return this._ctx?.currentTime ?? 0;
  }

  setVoice(layerId, voice) {
    this.removeVoice(layerId);
    voice.output.connect(this._masterGain);
    this._voices.set(layerId, voice);
  }

  removeVoice(layerId) {
    const existing = this._voices.get(layerId);
    if (existing) {
      try { existing.output.disconnect(); } catch (_) {}
      this._voices.delete(layerId);
    }
  }

  getVoice(layerId) {
    return this._voices.get(layerId) || null;
  }

  triggerVoice(layerId, note, velocity, time) {
    const voice = this._voices.get(layerId);
    if (voice) voice.trigger(note, velocity, time);
  }

  releaseAllVoices() {
    for (const [id, voice] of this._voices) {
      try {
        if (voice.release) voice.release();
        voice.output.disconnect();
      } catch (_) {}
    }
    this._voices.clear();
  }
}
```

- [ ] **Step 2: Commit**

```bash
git add src/audio/synth-core.js
git commit -m "feat: SynthCore with AudioContext init and voice management"
```

---

### Task 8: Compact Voice

**Files:**
- Create: `src/audio/voice-compact.js`

- [ ] **Step 1: Implement compact voice factory**

```javascript
// src/audio/voice-compact.js

/**
 * Creates a compact voice — a single oscillator with ADSR envelope,
 * a biquad filter, and one optional effect (delay or reverb).
 *
 * Returns: { output: AudioNode, trigger(note, velocity, time), release() }
 */
export function createCompactVoice(ctx, preset) {
  const output = ctx.createGain();
  output.gain.value = 1.0;

  // Effect chain (connected once, reused across triggers)
  let effectNode = null;
  let effectGain = null;

  if (preset.effect?.type === 'delay') {
    effectNode = ctx.createDelay(1.0);
    effectNode.delayTime.value = (preset.effect.time || 200) / 1000;
    const feedback = ctx.createGain();
    feedback.gain.value = preset.effect.feedback || 0.3;
    effectNode.connect(feedback);
    feedback.connect(effectNode);

    effectGain = ctx.createGain();
    effectGain.gain.value = preset.effect.mix || 0.2;
    effectNode.connect(effectGain);
    effectGain.connect(output);
  }

  function trigger(note, velocity, time) {
    const t = time || ctx.currentTime;
    const freq = 440 * Math.pow(2, (note - 69) / 12);
    const amp = (velocity / 127) * 0.5;

    // Oscillator
    const osc = ctx.createOscillator();
    osc.type = preset.oscType || 'triangle';
    osc.frequency.setValueAtTime(freq, t);

    // ADSR envelope
    const env = ctx.createGain();
    const a = (preset.adsr?.a || 5) / 1000;
    const d = (preset.adsr?.d || 120) / 1000;
    const s = preset.adsr?.s ?? 0.4;
    const r = (preset.adsr?.r || 200) / 1000;

    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(amp, t + a);
    env.gain.linearRampToValueAtTime(amp * s, t + a + d);
    // Hold at sustain, then release
    env.gain.setValueAtTime(amp * s, t + a + d + 0.1);
    env.gain.exponentialRampToValueAtTime(0.001, t + a + d + 0.1 + r);

    // Filter
    const filter = ctx.createBiquadFilter();
    filter.type = preset.filter?.type || 'lowpass';
    filter.frequency.setValueAtTime(preset.filter?.freq || 800, t);
    filter.Q.setValueAtTime(preset.filter?.q || 2.0, t);

    // Routing: osc → filter → env → output (+ effect send)
    osc.connect(filter);
    filter.connect(env);
    env.connect(output);

    if (effectNode) {
      env.connect(effectNode);
    }

    const stopTime = t + a + d + 0.1 + r + 0.05;
    osc.start(t);
    osc.stop(stopTime);

    // Cleanup
    osc.onended = () => {
      osc.disconnect();
      filter.disconnect();
      env.disconnect();
    };
  }

  function release() {
    // For compact voice, notes self-terminate via ADSR
    // This is used for scene-switch cleanup
  }

  return { output, trigger, release };
}
```

- [ ] **Step 2: Commit**

```bash
git add src/audio/voice-compact.js
git commit -m "feat: compact voice with oscillator, ADSR, filter, delay effect"
```

---

### Task 9: Mutation Engine

**Files:**
- Create: `src/core/mutation-engine.js`
- Create: `src/core/__tests__/mutation-engine.test.js`

- [ ] **Step 1: Write tests**

```javascript
// src/core/__tests__/mutation-engine.test.js
import { describe, it, expect } from 'vitest';
import { mutateParams } from '../mutation-engine.js';

describe('Mutation Engine', () => {
  const baseParams = {
    pulses:   { value: 5, min: 1, max: 16, step: 1, mutatable: true, drift: 0.1 },
    rotation: { value: 0, min: 0, max: 15, step: 1, mutatable: true, drift: 0.3 },
    steps:    { value: 16, min: 1, max: 256, step: 1, mutatable: false },
  };

  it('returns unchanged params at stability=1', () => {
    const result = mutateParams(baseParams, 1.0);
    expect(result.pulses.value).toBe(5);
    expect(result.rotation.value).toBe(0);
    expect(result.steps.value).toBe(16);
  });

  it('does not mutate params with mutatable=false', () => {
    const result = mutateParams(baseParams, 0.0);
    expect(result.steps.value).toBe(16);
  });

  it('mutates params at stability=0', () => {
    // Run multiple times; at least one should differ
    let anyChanged = false;
    for (let i = 0; i < 50; i++) {
      const result = mutateParams(baseParams, 0.0);
      if (result.pulses.value !== 5 || result.rotation.value !== 0) {
        anyChanged = true;
        break;
      }
    }
    expect(anyChanged).toBe(true);
  });

  it('clamps values to min/max', () => {
    const edgeParams = {
      val: { value: 16, min: 1, max: 16, step: 1, mutatable: true, drift: 1.0 },
    };
    for (let i = 0; i < 100; i++) {
      const result = mutateParams(edgeParams, 0.0);
      expect(result.val.value).toBeGreaterThanOrEqual(1);
      expect(result.val.value).toBeLessThanOrEqual(16);
    }
  });

  it('snaps to step increments', () => {
    const intParams = {
      val: { value: 8, min: 0, max: 100, step: 5, mutatable: true, drift: 0.5 },
    };
    for (let i = 0; i < 50; i++) {
      const result = mutateParams(intParams, 0.0);
      expect(result.val.value % 5).toBe(0);
    }
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/core/__tests__/mutation-engine.test.js`
Expected: FAIL

- [ ] **Step 3: Implement mutation engine**

```javascript
// src/core/mutation-engine.js

/**
 * Mutates generator params based on stability.
 * Returns a new params object (does not modify input).
 *
 * Formula per mutatable param:
 *   delta = drift * (1 - stability) * (random * 2 - 1)
 *   raw = current + delta * (max - min)
 *   new = clamp(round(raw / step) * step, min, max)
 */
export function mutateParams(params, stability) {
  const result = {};

  for (const [key, param] of Object.entries(params)) {
    if (!param.mutatable) {
      result[key] = { ...param };
      continue;
    }

    const delta = param.drift * (1 - stability) * (Math.random() * 2 - 1);
    const range = param.max - param.min;
    const raw = param.value + delta * range;
    const snapped = Math.round(raw / param.step) * param.step;
    const clamped = Math.max(param.min, Math.min(param.max, snapped));

    result[key] = { ...param, value: clamped };
  }

  return result;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/core/__tests__/mutation-engine.test.js`
Expected: 5 passing

- [ ] **Step 5: Commit**

```bash
git add src/core/mutation-engine.js src/core/__tests__/mutation-engine.test.js
git commit -m "feat: mutation engine with drift, stability, clamping, step snapping"
```

---

### Task 10: Loop Engine

**Files:**
- Create: `src/core/loop-engine.js`

- [ ] **Step 1: Implement Loop Engine**

The loop engine uses the lookahead scheduler pattern: a `setInterval` (~25ms) wakes the scheduler, which uses `AudioContext.currentTime` to schedule notes within a lookahead window (~100ms). This avoids main-thread timing jitter.

```javascript
// src/core/loop-engine.js
import { mutateParams } from './mutation-engine.js';

const LOOKAHEAD_MS = 25;    // How often the scheduler wakes (ms)
const SCHEDULE_AHEAD = 0.1; // How far ahead to schedule (seconds)

export class LoopEngine {
  constructor(bus, synthCore, registry) {
    this._bus = bus;
    this._synth = synthCore;
    this._registry = registry;
    this._playing = false;
    this._timerId = null;
    this._bpm = 120;
    this._scene = null;

    // Per-layer state: { stepIndex, nextStepTime, cycleCount, currentSteps }
    this._layerState = new Map();
  }

  get playing() { return this._playing; }
  get bpm() { return this._bpm; }

  setBpm(bpm) {
    this._bpm = Math.max(20, Math.min(300, bpm));
  }

  setScene(scene) {
    this._scene = scene;
    if (scene) this._bpm = scene.bpm;
    this._initLayerStates();
  }

  _initLayerStates() {
    this._layerState.clear();
    if (!this._scene) return;
    for (const layer of this._scene.layers) {
      this._layerState.set(layer.id, {
        stepIndex: 0,
        nextStepTime: 0,
        cycleCount: 0,
        currentSteps: null, // generated on first cycle
      });
    }
  }

  /** Seconds per step for a given layer step count */
  _stepDuration(stepCount) {
    // One "beat" = 1 quarter note at current BPM
    // One full cycle = stepCount steps
    // Map stepCount to 1 bar (4 beats) by default
    const beatsPerCycle = 4;
    const secondsPerBeat = 60 / this._bpm;
    return (beatsPerCycle * secondsPerBeat) / stepCount;
  }

  start() {
    if (this._playing) return;
    this._playing = true;

    const now = this._synth.currentTime;
    // Initialize all layer timings
    for (const [layerId, state] of this._layerState) {
      state.stepIndex = 0;
      state.nextStepTime = now;
      state.currentSteps = this._generateSteps(layerId);
    }

    this._timerId = setInterval(() => this._schedule(), LOOKAHEAD_MS);
    this._bus.emit('transport:start', {});
  }

  stop() {
    if (!this._playing) return;
    this._playing = false;
    clearInterval(this._timerId);
    this._timerId = null;
    this._synth.releaseAllVoices();
    this._bus.emit('transport:stop', {});
  }

  _schedule() {
    if (!this._scene) return;
    const deadline = this._synth.currentTime + SCHEDULE_AHEAD;

    for (const layer of this._scene.layers) {
      const state = this._layerState.get(layer.id);
      if (!state || !state.currentSteps) continue;

      const stepCount = layer.params.steps?.value || 16;
      const dur = this._stepDuration(stepCount);

      while (state.nextStepTime < deadline) {
        this._scheduleStep(layer, state, state.nextStepTime);
        state.stepIndex++;

        if (state.stepIndex >= stepCount) {
          // Cycle complete — mutate params and regenerate
          state.stepIndex = 0;
          state.cycleCount++;
          this._bus.emit('cycle:complete', { layerId: layer.id, cycle: state.cycleCount });
          this._mutateAndRegenerate(layer, state);
        }

        state.nextStepTime += dur;
      }
    }
  }

  _scheduleStep(layer, state, time) {
    if (layer.muted) return;

    // Find steps at current position
    const stepsAtPos = state.currentSteps.filter(
      s => s.position === state.stepIndex
    );

    for (const step of stepsAtPos) {
      // Probability check
      if (Math.random() > step.probability) continue;

      this._synth.triggerVoice(layer.id, step.note, step.velocity, time);

      this._bus.emit('step:trigger', {
        layerId: layer.id,
        step,
        time,
        stepIndex: state.stepIndex,
      });
    }
  }

  _generateSteps(layerId) {
    const layer = this._scene?.layers.find(l => l.id === layerId);
    if (!layer) return [];
    const gen = this._registry.getGenerator(layer.generatorId);
    if (!gen) return [];
    return gen.generate(layer.params);
  }

  _mutateAndRegenerate(layer, state) {
    if (layer.stability < 1) {
      layer.params = mutateParams(layer.params, layer.stability);
      this._bus.emit('layer:mutated', { layerId: layer.id, params: layer.params });
    }
    state.currentSteps = this._generateSteps(layer.id);
  }

  /** Called when a new layer is added while playing */
  addLayerState(layerId) {
    const now = this._synth.currentTime;
    this._layerState.set(layerId, {
      stepIndex: 0,
      nextStepTime: now,
      cycleCount: 0,
      currentSteps: this._generateSteps(layerId),
    });
  }

  removeLayerState(layerId) {
    this._layerState.delete(layerId);
  }

  /** Returns normalized playhead angle (0-1) for the current time */
  getPlayheadAngle() {
    if (!this._playing || !this._scene) return 0;
    // Use the longest layer as reference for the visual rotation
    let maxSteps = 16;
    for (const layer of this._scene.layers) {
      const s = layer.params.steps?.value || 16;
      if (s > maxSteps) maxSteps = s;
    }
    const cycleDuration = this._stepDuration(maxSteps) * maxSteps;
    const elapsed = this._synth.currentTime % cycleDuration;
    return elapsed / cycleDuration;
  }
}
```

- [ ] **Step 2: Commit**

```bash
git add src/core/loop-engine.js
git commit -m "feat: LoopEngine with lookahead scheduler, per-layer polyrhythmic loops, mutation"
```

---

## Chunk 4: UI — Radial Renderer & Transport

### Task 11: Module Registry

**Files:**
- Create: `src/core/module-registry.js`

- [ ] **Step 1: Implement Module Registry**

```javascript
// src/core/module-registry.js
import euclidean from '../generators/euclidean.js';
import stepSequencer from '../generators/step-sequencer.js';
import probabilistic from '../generators/probabilistic.js';

export class ModuleRegistry {
  constructor(bus) {
    this._bus = bus;
    this._generators = new Map();
    this._voices = new Map();

    // Register built-in generators
    this.registerGenerator(euclidean);
    this.registerGenerator(stepSequencer);
    this.registerGenerator(probabilistic);
  }

  registerGenerator(mod) {
    this._generators.set(mod.id, mod);
  }

  getGenerator(id) {
    return this._generators.get(id) || null;
  }

  getAllGenerators() {
    return [...this._generators.values()];
  }

  registerVoice(mod) {
    this._voices.set(mod.id, mod);
  }

  getVoice(id) {
    return this._voices.get(id) || null;
  }

  /** Hot-load an agent-generated module from URL */
  async loadModule(url, type) {
    try {
      const cacheBust = `${url}?t=${Date.now()}`;
      const mod = (await import(/* @vite-ignore */ cacheBust)).default;

      if (type === 'generator') {
        if (typeof mod.generate !== 'function' || !mod.params || !mod.id) {
          throw new Error(`Invalid generator module: missing generate/params/id`);
        }
        this.registerGenerator(mod);
      } else if (type === 'voice') {
        if (typeof mod.createVoice !== 'function' || !mod.id) {
          throw new Error(`Invalid voice module: missing createVoice/id`);
        }
        this.registerVoice(mod);
      }

      this._bus.emit('module:loaded', { id: mod.id, type });
      return mod;
    } catch (err) {
      this._bus.emit('module:error', { url, type, error: err.message });
      throw err;
    }
  }
}
```

- [ ] **Step 2: Commit**

```bash
git add src/core/module-registry.js
git commit -m "feat: ModuleRegistry with built-in generators and dynamic import"
```

---

### Task 12: Radial Renderer

**Files:**
- Create: `src/ui/radial-renderer.js`

- [ ] **Step 1: Implement Radial Renderer**

```javascript
// src/ui/radial-renderer.js

export class RadialRenderer {
  constructor(canvas, bus, loopEngine) {
    this._canvas = canvas;
    this._ctx = canvas.getContext('2d');
    this._bus = bus;
    this._loop = loopEngine;
    this._scene = null;
    this._animId = null;
    this._triggeredSteps = new Map(); // `${layerId}-${stepIndex}` → timestamp

    // Track triggered steps for glow effect
    this._bus.on('step:trigger', ({ layerId, stepIndex }) => {
      this._triggeredSteps.set(`${layerId}-${stepIndex}`, performance.now());
    });

    this._resize();
    window.addEventListener('resize', () => this._resize());
  }

  setScene(scene) {
    this._scene = scene;
  }

  start() {
    if (this._animId) return;
    const tick = () => {
      this._draw();
      this._animId = requestAnimationFrame(tick);
    };
    tick();
  }

  stop() {
    if (this._animId) {
      cancelAnimationFrame(this._animId);
      this._animId = null;
    }
    this._draw(); // One final frame
  }

  _resize() {
    const dpr = window.devicePixelRatio || 1;
    const rect = this._canvas.getBoundingClientRect();
    this._canvas.width = rect.width * dpr;
    this._canvas.height = rect.height * dpr;
    this._ctx.scale(dpr, dpr);
    this._width = rect.width;
    this._height = rect.height;
  }

  _draw() {
    const ctx = this._ctx;
    const cx = this._width / 2;
    const cy = this._height / 2;

    // Clear
    ctx.clearRect(0, 0, this._width, this._height);

    if (!this._scene || this._scene.layers.length === 0) {
      this._drawEmptyState(ctx, cx, cy);
      return;
    }

    const layers = this._scene.layers;
    const maxRings = 4; // MVP cap
    const visibleLayers = layers.slice(0, maxRings);
    const maxRadius = Math.min(cx, cy) * 0.85;
    const minRadius = maxRadius * 0.25;
    const ringSpacing = visibleLayers.length > 1
      ? (maxRadius - minRadius) / (visibleLayers.length - 1)
      : 0;

    // Draw rings
    for (let i = 0; i < visibleLayers.length; i++) {
      const layer = visibleLayers[i];
      const radius = visibleLayers.length === 1
        ? (minRadius + maxRadius) / 2
        : minRadius + i * ringSpacing;
      this._drawRing(ctx, cx, cy, radius, layer);
    }

    // Draw playhead
    const angle = this._loop.getPlayheadAngle() * Math.PI * 2 - Math.PI / 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(
      cx + Math.cos(angle) * (maxRadius + 20),
      cy + Math.sin(angle) * (maxRadius + 20)
    );
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Center dot
    ctx.beginPath();
    ctx.arc(cx, cy, 3, 0, Math.PI * 2);
    ctx.fillStyle = '#555';
    ctx.fill();

    // Cleanup old triggered steps (>300ms)
    const now = performance.now();
    for (const [key, t] of this._triggeredSteps) {
      if (now - t > 300) this._triggeredSteps.delete(key);
    }
  }

  _drawRing(ctx, cx, cy, radius, layer) {
    const steps = layer.params.steps?.value || 16;
    const color = layer.color || '#ffffff';

    // Ring circle (subtle)
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.strokeStyle = layer.muted ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.1)';
    ctx.lineWidth = 1;
    ctx.stroke();

    if (layer.muted) return;

    // Get generated steps — cached on layer by loop engine
    const generatedSteps = layer._cachedSteps || [];
    const stepMap = new Map();
    for (const s of generatedSteps) {
      stepMap.set(s.position, s);
    }

    // Draw dots for each step position
    for (let i = 0; i < steps; i++) {
      const angle = (i / steps) * Math.PI * 2 - Math.PI / 2;
      const x = cx + Math.cos(angle) * radius;
      const y = cy + Math.sin(angle) * radius;

      const step = stepMap.get(i);
      if (!step) {
        // Inactive step — tiny dim dot
        ctx.beginPath();
        ctx.arc(x, y, 1.5, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,0.08)';
        ctx.fill();
        continue;
      }

      // Active step
      const baseSize = 3 + (step.velocity / 127) * 5;
      const alpha = 0.3 + step.probability * 0.7;

      // Glow effect for recently triggered
      const trigKey = `${layer.id}-${i}`;
      const trigTime = this._triggeredSteps.get(trigKey);
      let glowScale = 1;
      if (trigTime) {
        const elapsed = performance.now() - trigTime;
        glowScale = 1 + Math.max(0, 1 - elapsed / 300) * 0.8;

        // Glow halo
        ctx.beginPath();
        ctx.arc(x, y, baseSize * glowScale * 1.5, 0, Math.PI * 2);
        ctx.fillStyle = color.replace(')', `,${0.2 * (1 - elapsed / 300)})`).replace('rgb', 'rgba');
        ctx.fill();
      }

      // Dot
      ctx.beginPath();
      ctx.arc(x, y, baseSize * glowScale, 0, Math.PI * 2);
      ctx.fillStyle = this._colorWithAlpha(color, alpha);
      ctx.fill();
    }
  }

  _drawEmptyState(ctx, cx, cy) {
    ctx.fillStyle = '#333';
    ctx.font = '14px SF Mono, Fira Code, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('Cmd+K to add a layer', cx, cy);
  }

  _colorWithAlpha(hex, alpha) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r},${g},${b},${alpha})`;
  }

  /** Returns the layer under the given canvas coordinates, or null */
  hitTest(canvasX, canvasY) {
    if (!this._scene) return null;
    const cx = this._width / 2;
    const cy = this._height / 2;
    const dist = Math.sqrt((canvasX - cx) ** 2 + (canvasY - cy) ** 2);

    const layers = this._scene.layers.slice(0, 4);
    const maxRadius = Math.min(cx, cy) * 0.85;
    const minRadius = maxRadius * 0.25;
    const ringSpacing = layers.length > 1
      ? (maxRadius - minRadius) / (layers.length - 1)
      : 0;
    const hitMargin = 15;

    for (let i = 0; i < layers.length; i++) {
      const radius = layers.length === 1
        ? (minRadius + maxRadius) / 2
        : minRadius + i * ringSpacing;
      if (Math.abs(dist - radius) < hitMargin) {
        return layers[i];
      }
    }
    return null;
  }
}
```

- [ ] **Step 2: Commit**

```bash
git add src/ui/radial-renderer.js
git commit -m "feat: RadialRenderer with concentric rings, playhead, step dots, glow effects"
```

---

### Task 13: Transport UI

**Files:**
- Create: `src/ui/transport.js`

- [ ] **Step 1: Implement Transport**

```javascript
// src/ui/transport.js

export class Transport {
  constructor(container, bus, loopEngine, sceneManager) {
    this._container = container;
    this._bus = bus;
    this._loop = loopEngine;
    this._scenes = sceneManager;
    this._render();
    this._bind();
  }

  _render() {
    this._container.innerHTML = `
      <button class="transport-btn" data-action="play">Play</button>
      <button class="transport-btn" data-action="stop">Stop</button>
      <label style="color:#888;font-size:12px">BPM</label>
      <input class="bpm-input" type="number" value="120" min="20" max="300">
      <div class="scene-tabs" style="display:flex;gap:4px;margin-left:auto;"></div>
      <button class="transport-btn" data-action="add-scene" style="font-size:11px">+ Scene</button>
    `;
    this._updateSceneTabs();
  }

  _bind() {
    this._container.addEventListener('click', (e) => {
      const action = e.target.dataset.action;
      if (action === 'play') this._bus.emit('transport:play', {});
      if (action === 'stop') this._bus.emit('transport:stop-request', {});
      if (action === 'add-scene') this._bus.emit('scene:create-request', {});
      if (action === 'select-scene') {
        this._scenes.setActiveScene(e.target.dataset.sceneId);
        this._updateSceneTabs();
      }
    });

    const bpmInput = this._container.querySelector('.bpm-input');
    bpmInput.addEventListener('change', (e) => {
      const bpm = parseInt(e.target.value, 10);
      if (!isNaN(bpm)) {
        this._loop.setBpm(bpm);
        const scene = this._scenes.getActiveScene();
        if (scene) scene.bpm = bpm;
      }
    });

    this._bus.on('transport:start', () => {
      this._container.querySelector('[data-action="play"]').classList.add('active');
    });
    this._bus.on('transport:stop', () => {
      this._container.querySelector('[data-action="play"]').classList.remove('active');
    });
    this._bus.on('scene:switch', () => {
      this._updateSceneTabs();
      const scene = this._scenes.getActiveScene();
      if (scene) bpmInput.value = scene.bpm;
    });
  }

  _updateSceneTabs() {
    const tabsEl = this._container.querySelector('.scene-tabs');
    const active = this._scenes.getActiveScene();
    tabsEl.innerHTML = this._scenes.getScenes().map(s => `
      <button class="scene-tab ${s.id === active?.id ? 'active' : ''}"
              data-action="select-scene" data-scene-id="${s.id}">
        ${s.name}
      </button>
    `).join('');
  }
}
```

- [ ] **Step 2: Commit**

```bash
git add src/ui/transport.js
git commit -m "feat: Transport UI with play/stop, BPM, scene tabs"
```

---

### Task 14: Layer Sidebar

**Files:**
- Create: `src/ui/layer-sidebar.js`

- [ ] **Step 1: Implement Layer Sidebar**

```javascript
// src/ui/layer-sidebar.js

export class LayerSidebar {
  constructor(container, bus, sceneManager) {
    this._container = container;
    this._bus = bus;
    this._scenes = sceneManager;
    this._render();

    bus.on('layer:added', () => this._render());
    bus.on('layer:removed', () => this._render());
    bus.on('layer:updated', () => this._render());
    bus.on('scene:switch', () => this._render());
  }

  _render() {
    const scene = this._scenes.getActiveScene();
    if (!scene) {
      this._container.innerHTML = '<p style="color:#555;font-size:12px">No scene</p>';
      return;
    }

    this._container.innerHTML = `
      <div style="font-size:11px;color:#555;margin-bottom:8px;text-transform:uppercase;letter-spacing:1px">Layers</div>
      ${scene.layers.map(layer => `
        <div class="layer-dot" data-layer-id="${layer.id}">
          <div class="color-swatch" style="background:${layer.color}"></div>
          <span class="name">${layer.generatorId}</span>
          <span class="mute-btn" data-action="mute" data-layer-id="${layer.id}">
            ${layer.muted ? 'M' : ''}
          </span>
        </div>
        <div style="padding:0 8px 8px">
          <label style="font-size:10px;color:#555">stability</label>
          <input type="range" class="stability-slider" min="0" max="100" value="${layer.stability * 100}"
                 data-layer-id="${layer.id}" data-action="stability">
        </div>
      `).join('')}
      <button class="transport-btn" style="width:100%;margin-top:8px;font-size:11px" data-action="add-layer">
        + Layer
      </button>
    `;

    this._bind();
  }

  _bind() {
    this._container.addEventListener('click', (e) => {
      const action = e.target.dataset.action;
      const layerId = e.target.dataset.layerId;

      if (action === 'mute' && layerId) {
        const layer = this._scenes.getLayer(layerId);
        if (layer) this._scenes.updateLayer(layerId, { muted: !layer.muted });
      }
      if (action === 'add-layer') {
        this._bus.emit('layer:add-request', {});
      }
    });

    this._container.addEventListener('input', (e) => {
      if (e.target.dataset.action === 'stability') {
        const layerId = e.target.dataset.layerId;
        this._scenes.updateLayer(layerId, { stability: parseInt(e.target.value) / 100 });
      }
    });
  }
}
```

- [ ] **Step 2: Commit**

```bash
git add src/ui/layer-sidebar.js
git commit -m "feat: LayerSidebar with mute, stability slider, layer list"
```

---

## Chunk 5: Network & Server

### Task 15: WebSocket Client

**Files:**
- Create: `src/net/ws-client.js`

- [ ] **Step 1: Implement WS client**

```javascript
// src/net/ws-client.js

export class WSClient {
  constructor(bus) {
    this._bus = bus;
    this._ws = null;
    this._pendingCallbacks = new Map(); // requestId → { onStream, onComplete, onError }
  }

  connect(url) {
    this._ws = new WebSocket(url);

    this._ws.onopen = () => this._bus.emit('ws:connected', {});

    this._ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        const cb = this._pendingCallbacks.get(msg.requestId);
        if (!cb) return;

        if (msg.type === 'stream' && cb.onStream) cb.onStream(msg.token);
        if (msg.type === 'complete') {
          cb.onComplete(msg.result);
          this._pendingCallbacks.delete(msg.requestId);
        }
        if (msg.type === 'error') {
          cb.onError(msg.error);
          this._pendingCallbacks.delete(msg.requestId);
        }
      } catch (err) {
        console.error('WS parse error:', err);
      }
    };

    this._ws.onclose = () => this._bus.emit('ws:disconnected', {});
    this._ws.onerror = (err) => this._bus.emit('ws:error', { error: err });
  }

  generate(prompt, context, { onStream, onComplete, onError }) {
    const requestId = crypto.randomUUID();
    this._pendingCallbacks.set(requestId, { onStream, onComplete, onError });

    this._ws.send(JSON.stringify({
      type: 'generate',
      requestId,
      prompt,
      context,
    }));

    return requestId;
  }
}
```

- [ ] **Step 2: Commit**

```bash
git add src/net/ws-client.js
git commit -m "feat: WebSocket client with streaming callback support"
```

---

### Task 16: HTTP API Client

**Files:**
- Create: `src/net/api.js`

- [ ] **Step 1: Implement API helpers**

```javascript
// src/net/api.js

const BASE = '';

export async function generatePattern(prompt, generatorId) {
  const res = await fetch(`${BASE}/api/generate-pattern`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt, generatorId }),
  });
  if (!res.ok) throw new Error((await res.json()).error || res.statusText);
  return res.json();
}

export async function generateModule(prompt, context) {
  const res = await fetch(`${BASE}/api/generate-module`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt, context }),
  });
  if (!res.ok) throw new Error((await res.json()).error || res.statusText);
  return res.json();
}
```

- [ ] **Step 2: Commit**

```bash
git add src/net/api.js
git commit -m "feat: HTTP API client helpers"
```

---

### Task 17: Command Palette UI

**Files:**
- Create: `src/ui/command-palette.js`

- [ ] **Step 1: Implement Command Palette**

```javascript
// src/ui/command-palette.js

export class CommandPalette {
  constructor(container, bus, wsClient) {
    this._container = container;
    this._bus = bus;
    this._ws = wsClient;
    this._visible = false;

    this._container.innerHTML = `
      <input type="text" placeholder="Describe a pattern or voice..." autofocus>
      <div class="response"></div>
    `;

    this._input = this._container.querySelector('input');
    this._response = this._container.querySelector('.response');

    this._bind();
  }

  _bind() {
    // Cmd+K toggle
    document.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        this.toggle();
      }
      if (e.key === 'Escape' && this._visible) {
        this.hide();
      }
    });

    // Submit on Enter
    this._input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && this._input.value.trim()) {
        e.preventDefault();
        this._submit(this._input.value.trim());
      }
    });
  }

  toggle() {
    this._visible ? this.hide() : this.show();
  }

  show() {
    this._visible = true;
    this._container.classList.remove('hidden');
    this._input.value = '';
    this._response.textContent = '';
    this._input.focus();
  }

  hide() {
    this._visible = false;
    this._container.classList.add('hidden');
  }

  _submit(prompt) {
    this._response.textContent = 'Generating...';
    this._input.disabled = true;

    this._ws.generate(prompt, {}, {
      onStream: (token) => {
        if (this._response.textContent === 'Generating...') {
          this._response.textContent = '';
        }
        this._response.textContent += token;
      },
      onComplete: (result) => {
        this._input.disabled = false;
        this._bus.emit('agent:result', { prompt, result });
        setTimeout(() => this.hide(), 800);
      },
      onError: (error) => {
        this._response.textContent = `Error: ${error}`;
        this._input.disabled = false;
      },
    });
  }
}
```

- [ ] **Step 2: Commit**

```bash
git add src/ui/command-palette.js
git commit -m "feat: Command palette with Cmd+K, streaming responses"
```

---

### Task 18: Context Actions

**Files:**
- Create: `src/ui/context-actions.js`

- [ ] **Step 1: Implement Context Actions menu**

```javascript
// src/ui/context-actions.js

export class ContextActions {
  constructor(bus, sceneManager, registry, renderer) {
    this._bus = bus;
    this._scenes = sceneManager;
    this._registry = registry;
    this._renderer = renderer;
    this._menuEl = null;

    this._renderer._canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      this._handleRightClick(e);
    });

    document.addEventListener('click', () => this._hideMenu());
  }

  _handleRightClick(e) {
    const rect = this._renderer._canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const layer = this._renderer.hitTest(x, y);
    if (!layer) return;

    const gen = this._registry.getGenerator(layer.generatorId);
    const actions = gen?.actions || [];
    const globalActions = [
      { label: 'Remove layer', apply: null, action: () => this._scenes.removeLayer(layer.id) },
    ];

    this._showMenu(e.clientX, e.clientY, layer, [...actions, ...globalActions]);
  }

  _showMenu(x, y, layer, actions) {
    this._hideMenu();
    const menu = document.createElement('div');
    menu.className = 'context-menu';
    menu.style.left = `${x}px`;
    menu.style.top = `${y}px`;

    for (const action of actions) {
      const item = document.createElement('div');
      item.className = 'context-menu-item';
      item.textContent = action.label;
      item.addEventListener('click', () => {
        if (action.apply) {
          const newParams = action.apply(layer.params);
          this._scenes.updateLayer(layer.id, { params: newParams });
        }
        if (action.action) {
          action.action();
        }
        this._hideMenu();
      });
      menu.appendChild(item);
    }

    document.body.appendChild(menu);
    this._menuEl = menu;
  }

  _hideMenu() {
    if (this._menuEl) {
      this._menuEl.remove();
      this._menuEl = null;
    }
  }
}
```

- [ ] **Step 2: Commit**

```bash
git add src/ui/context-actions.js
git commit -m "feat: Context actions menu with right-click on rings"
```

---

### Task 19: Express Server with Vite + WebSocket

**Files:**
- Create: `server.ts`

- [ ] **Step 1: Implement server**

```typescript
// server.ts
import express from 'express';
import { createServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = parseInt(process.env.PORT || '3000', 10);
const isDev = process.env.NODE_ENV !== 'production';

async function main() {
  const app = express();
  app.use(express.json());

  // Serve agent-generated modules
  app.use('/modules', express.static(path.join(__dirname, 'modules')));

  if (isDev) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, 'dist')));
  }

  // --- REST API ---

  app.post('/api/generate-pattern', async (req, res) => {
    try {
      const { prompt, generatorId } = req.body;
      if (!prompt) return res.status(400).json({ error: 'prompt required' });

      const result = await generatePatternConfig(prompt, generatorId);
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/generate-module', async (req, res) => {
    try {
      const { prompt, context } = req.body;
      if (!prompt) return res.status(400).json({ error: 'prompt required' });

      const result = await generateModuleCode(prompt, context);
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- HTTP + WS Server ---

  const server = createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws: WebSocket) => {
    console.log('WS client connected');

    ws.on('message', async (raw: Buffer) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg.type === 'generate') {
          await handleGenerate(ws, msg);
        }
      } catch (err: any) {
        ws.send(JSON.stringify({ type: 'error', error: err.message }));
      }
    });
  });

  server.listen(PORT, () => {
    console.log(`Generative Sequencer running at http://localhost:${PORT}`);
  });
}

// --- Agent Integration ---

async function handleGenerate(ws: WebSocket, msg: { requestId: string; prompt: string; context?: any }) {
  const { requestId, prompt, context } = msg;

  try {
    // Decide: config path vs code path
    const isSimple = isSimpleRequest(prompt);

    if (isSimple) {
      const result = await generatePatternConfig(prompt);
      ws.send(JSON.stringify({ type: 'complete', requestId, result }));
    } else {
      const result = await generateModuleCode(prompt, context);
      ws.send(JSON.stringify({ type: 'complete', requestId, result }));
    }
  } catch (err: any) {
    ws.send(JSON.stringify({ type: 'error', requestId, error: err.message }));
  }
}

function isSimpleRequest(prompt: string): boolean {
  const simplePatterns = [
    /euclidean/i, /kick/i, /snare/i, /hi-?hat/i, /bass/i,
    /\d+\s*(steps?|over|of)\s*\d+/i,
  ];
  const forceCode = prompt.startsWith('create:');
  return !forceCode && simplePatterns.some(p => p.test(prompt));
}

async function generatePatternConfig(prompt: string, generatorId?: string): Promise<any> {
  // TODO: Agent SDK integration — for now return a default euclidean pattern
  // This will be replaced with actual Agent SDK call
  return {
    generatorId: generatorId || 'euclidean',
    params: {
      steps: { value: 16, min: 1, max: 256, step: 1, mutatable: false },
      pulses: { value: 5, min: 0, max: 64, step: 1, mutatable: true, drift: 0.1 },
      rotation: { value: 0, min: 0, max: 255, step: 1, mutatable: true, drift: 0.3 },
      note: { value: 60, min: 0, max: 127, step: 1, mutatable: true, drift: 0.05 },
      velocity: { value: 100, min: 1, max: 127, step: 1, mutatable: true, drift: 0.05 },
    },
    voicePreset: {
      oscType: 'triangle',
      adsr: { a: 5, d: 120, s: 0.4, r: 200 },
      filter: { type: 'lowpass', freq: 800, q: 2.0 },
      effect: { type: 'none' },
    },
  };
}

async function generateModuleCode(prompt: string, context?: any): Promise<any> {
  // TODO: Agent SDK integration — placeholder
  // Will use @anthropic-ai/claude-agent-sdk to generate JS module files
  // and write them to modules/generators/ or modules/voices/
  return {
    error: 'Code generation not yet implemented. Use simple patterns for now.',
  };
}

main().catch(console.error);
```

- [ ] **Step 2: Commit**

```bash
git add server.ts
git commit -m "feat: Express server with Vite middleware, WebSocket, REST API stubs"
```

---

## Chunk 6: Main Entry Point & Integration

### Task 20: Main.js — Wire Everything Together

**Files:**
- Create: `src/main.js`

- [ ] **Step 1: Implement main.js**

```javascript
// src/main.js
import { bus } from './core/event-bus.js';
import { SceneManager } from './core/scene-manager.js';
import { LoopEngine } from './core/loop-engine.js';
import { ModuleRegistry } from './core/module-registry.js';
import { SynthCore } from './audio/synth-core.js';
import { createCompactVoice } from './audio/voice-compact.js';
import { RadialRenderer } from './ui/radial-renderer.js';
import { Transport } from './ui/transport.js';
import { LayerSidebar } from './ui/layer-sidebar.js';
import { CommandPalette } from './ui/command-palette.js';
import { ContextActions } from './ui/context-actions.js';
import { WSClient } from './net/ws-client.js';

// --- Init ---
const sceneManager = new SceneManager(bus);
const registry = new ModuleRegistry(bus);
const synthCore = new SynthCore();
const loopEngine = new LoopEngine(bus, synthCore, registry);

const canvas = document.getElementById('radial-canvas');
const renderer = new RadialRenderer(canvas, bus, loopEngine);

const transport = new Transport(
  document.getElementById('transport'), bus, loopEngine, sceneManager
);
const sidebar = new LayerSidebar(
  document.getElementById('layer-sidebar'), bus, sceneManager
);

// WebSocket
const wsProtocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
const wsClient = new WSClient(bus);
const palette = new CommandPalette(
  document.getElementById('command-palette'), bus, wsClient
);
const contextActions = new ContextActions(bus, sceneManager, registry, renderer);

// --- Default Scene ---
const DEFAULT_COLORS = ['#4af626', '#26c8f6', '#f6a626', '#f626c8'];

function createDefaultScene() {
  const scene = sceneManager.createScene('Scene 1', 120);
  addLayerToScene('euclidean', { steps: 16, pulses: 5, rotation: 0, note: 60, velocity: 100 }, 0);
  addLayerToScene('euclidean', { steps: 12, pulses: 3, rotation: 0, note: 72, velocity: 80 }, 1);
  addLayerToScene('probabilistic', { steps: 16, density: 0.4, note: 48, velocity: 110, seed: 42 }, 2);
  return scene;
}

function addLayerToScene(generatorId, rawParams, colorIndex) {
  const gen = registry.getGenerator(generatorId);
  if (!gen) return null;

  // Merge raw param values into generator's param schema
  const params = {};
  for (const [key, schema] of Object.entries(gen.params)) {
    params[key] = { ...schema, value: rawParams[key] ?? schema.value };
  }

  const layer = sceneManager.addLayer({
    generatorId,
    params,
    color: DEFAULT_COLORS[colorIndex % DEFAULT_COLORS.length],
    voice: {
      mode: 'compact',
      preset: {
        oscType: colorIndex === 2 ? 'sine' : colorIndex === 1 ? 'square' : 'triangle',
        adsr: { a: 5, d: 120, s: 0.3, r: 200 },
        filter: { type: 'lowpass', freq: 1200, q: 2.0 },
        effect: { type: 'delay', time: 150, feedback: 0.2, mix: 0.15 },
      },
    },
  });

  // Cache generated steps for renderer (loop engine uses registry directly)
  if (layer) {
    layer._cachedSteps = gen.generate(layer.params);
  }
  return layer;
}

// --- Event Wiring ---

// Audio init on first interaction
let audioInited = false;
async function ensureAudio() {
  if (audioInited) return;
  audioInited = true;
  await synthCore.init();

  // Create voices for all layers
  const scene = sceneManager.getActiveScene();
  if (scene) {
    for (const layer of scene.layers) {
      const voice = createCompactVoice(synthCore.ctx, layer.voice.preset);
      synthCore.setVoice(layer.id, voice);
    }
  }
}

bus.on('transport:play', async () => {
  await ensureAudio();
  const scene = sceneManager.getActiveScene();
  if (!scene) return;
  loopEngine.setScene(scene);
  loopEngine.start();
  renderer.setScene(scene);
  renderer.start();
});

bus.on('transport:stop-request', () => {
  loopEngine.stop();
  renderer.stop();
});

bus.on('layer:added', async ({ layer }) => {
  if (audioInited) {
    const voice = createCompactVoice(synthCore.ctx, layer.voice.preset);
    synthCore.setVoice(layer.id, voice);
  }
  if (loopEngine.playing) {
    loopEngine.addLayerState(layer.id);
  }
  // Sync renderer
  renderer.setScene(sceneManager.getActiveScene());
});

bus.on('layer:removed', ({ layer }) => {
  synthCore.removeVoice(layer.id);
  loopEngine.removeLayerState(layer.id);
  renderer.setScene(sceneManager.getActiveScene());
});

bus.on('scene:switch', ({ next }) => {
  const wasPlaying = loopEngine.playing;
  loopEngine.stop();
  synthCore.releaseAllVoices();

  // Re-create voices for new scene
  if (audioInited) {
    for (const layer of next.layers) {
      const voice = createCompactVoice(synthCore.ctx, layer.voice.preset);
      synthCore.setVoice(layer.id, voice);
    }
  }

  loopEngine.setScene(next);
  renderer.setScene(next);
  if (wasPlaying) {
    loopEngine.start();
    renderer.start();
  }
});

bus.on('scene:create-request', () => {
  const count = sceneManager.getScenes().length;
  sceneManager.createScene(`Scene ${count + 1}`);
});

bus.on('layer:add-request', () => {
  const scene = sceneManager.getActiveScene();
  if (!scene) return;
  const colorIdx = scene.layers.length;
  addLayerToScene('euclidean', { steps: 8, pulses: 3, note: 60, velocity: 100 }, colorIdx);
});

bus.on('agent:result', async ({ result }) => {
  if (result.error) {
    console.error('Agent error:', result.error);
    return;
  }

  if (result.moduleId && result.path) {
    // Code generation — load the new module
    try {
      const mod = await registry.loadModule(result.path, result.type || 'generator');
      const scene = sceneManager.getActiveScene();
      if (scene) {
        addLayerToScene(mod.id, {}, scene.layers.length);
      }
    } catch (err) {
      console.error('Failed to load generated module:', err);
    }
  } else if (result.generatorId) {
    // Config generation — add layer with returned config
    const scene = sceneManager.getActiveScene();
    if (scene) {
      const rawParams = {};
      if (result.params) {
        for (const [k, v] of Object.entries(result.params)) {
          rawParams[k] = typeof v === 'object' ? v.value : v;
        }
      }
      const layer = addLayerToScene(
        result.generatorId,
        rawParams,
        scene.layers.length
      );
      if (layer && result.voicePreset) {
        sceneManager.updateLayer(layer.id, {
          voice: { mode: 'compact', preset: result.voicePreset }
        });
      }
    }
  }
});

// --- Mutation sync: update renderer's step cache ---
bus.on('layer:mutated', ({ layerId, params }) => {
  const scene = sceneManager.getActiveScene();
  if (!scene) return;
  const layer = scene.layers.find(l => l.id === layerId);
  if (!layer) return;
  const gen = registry.getGenerator(layer.generatorId);
  if (gen) layer._cachedSteps = gen.generate(params);
});

// --- Persistence ---
const STORAGE_KEY = 'radial-seq:scenes';
const ACTIVE_KEY = 'radial-seq:active-scene';

function saveState() {
  localStorage.setItem(STORAGE_KEY, sceneManager.serialize());
}

function loadState() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    sceneManager.deserialize(saved);
    // Re-cache steps for all layers
    for (const scene of sceneManager.getScenes()) {
      for (const layer of scene.layers) {
        const gen = registry.getGenerator(layer.generatorId);
        if (gen) layer._cachedSteps = gen.generate(layer.params);
      }
    }
    return true;
  }
  return false;
}

// Auto-save on changes
bus.on('layer:added', saveState);
bus.on('layer:removed', saveState);
bus.on('layer:updated', saveState);
bus.on('scene:switch', saveState);

window.addEventListener('beforeunload', saveState);

// --- Boot ---
if (!loadState()) {
  createDefaultScene();
}
renderer.setScene(sceneManager.getActiveScene());
renderer.start();

// Connect WebSocket after DOM is ready
wsClient.connect(`${wsProtocol}//${location.host}/ws`);

console.log('Generative Sequencer initialized. Press Cmd+K to generate patterns.');
```

- [ ] **Step 2: Commit**

```bash
git add src/main.js
git commit -m "feat: main.js wiring — scene, audio, renderer, transport, WS, agent integration"
```

---

### Task 21: Smoke Test — Run Dev Server

- [ ] **Step 1: Start dev server**

Run: `npm run dev`
Expected: Server starts, Vite HMR active, no errors

- [ ] **Step 2: Open browser at http://localhost:3000**

Expected:
- Dark canvas with 3 concentric rings (default scene)
- Transport bar at bottom (Play, Stop, BPM, Scene tabs)
- Layer sidebar on right (3 layers with stability sliders)
- Playhead not moving (stopped)

- [ ] **Step 3: Click Play**

Expected:
- Audio starts (3 layered patterns)
- Playhead rotates clockwise
- Dots glow when triggered
- Rings show different densities (16-step, 12-step, 16-step)

- [ ] **Step 4: Test Cmd+K palette**

Expected:
- Cmd+K opens overlay
- Type "add a kick" → submits to server → (stub returns euclidean config) → 4th ring appears
- Escape dismisses palette

- [ ] **Step 5: Test right-click context actions**

Expected:
- Right-click on a ring → context menu with "Double density", "Rotate +1", etc.
- Click action → ring updates with new pattern

- [ ] **Step 6: Commit if any fixes were needed**

```bash
git add -A
git commit -m "fix: integration fixes from smoke testing"
```

---

## Chunk 7: Agent SDK Integration (Post-Scaffold)

### Task 22: Agent SDK — Pattern Config Generation

**Files:**
- Modify: `server.ts` — replace `generatePatternConfig` stub

- [ ] **Step 1: Implement Agent SDK pattern generation**

Replace the `generatePatternConfig` function in `server.ts`:

```typescript
import Anthropic from '@anthropic-ai/sdk';

const anthropic = new Anthropic();

async function generatePatternConfig(prompt: string, generatorId?: string): Promise<any> {
  const systemPrompt = `You are a music pattern generator. Given a natural language description, return a JSON object with:
- generatorId: one of "euclidean", "step-sequencer", "probabilistic"
- params: parameter values matching the generator's schema
- voicePreset: compact voice preset (oscType, adsr, filter, effect)

Generator schemas:
- euclidean: { steps: 1-256, pulses: 0-64, rotation: 0-255, note: 0-127, velocity: 1-127 }
- step-sequencer: { steps: 1-256, pattern: "comma-separated positions", note: 0-127, velocity: 1-127 }
- probabilistic: { steps: 1-256, density: 0.0-1.0, note: 0-127, velocity: 1-127, seed: 1-9999 }

Voice presets:
- oscType: sine | saw | triangle | square
- adsr: { a: 1-5000ms, d: 1-5000ms, s: 0.0-1.0, r: 1-5000ms }
- filter: { type: lowpass|highpass|bandpass, freq: 20-20000, q: 0.1-20.0 }
- effect: { type: delay|none, time: ms, feedback: 0-1, mix: 0-1 }

Return ONLY valid JSON, no markdown fences.`;

  const response = await anthropic.messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 1024,
    system: systemPrompt,
    messages: [{ role: 'user', content: prompt }],
  });

  const text = response.content[0].type === 'text' ? response.content[0].text : '';
  return JSON.parse(text);
}
```

- [ ] **Step 2: Update package.json dependency**

Replace `@anthropic-ai/claude-agent-sdk` with `@anthropic-ai/sdk`:

```json
"@anthropic-ai/sdk": "^0.39.0"
```

Run: `npm install`

- [ ] **Step 3: Test with a real prompt**

Start server, open Cmd+K, type "add a euclidean hi-hat, 5 over 16, high pitch".
Expected: Agent returns JSON config, new layer appears with appropriate sound.

- [ ] **Step 4: Commit**

```bash
git add server.ts package.json package-lock.json
git commit -m "feat: Agent SDK integration for pattern config generation"
```

---

### Task 23: Agent SDK — Module Code Generation

**Files:**
- Modify: `server.ts` — replace `generateModuleCode` stub

- [ ] **Step 1: Implement code generation with Agent SDK**

Replace `generateModuleCode` in `server.ts`:

```typescript
async function generateModuleCode(prompt: string, context?: any): Promise<any> {
  const systemPrompt = `You are a Web Audio synthesis module generator. Generate a single ES module file.

For generators, export default an object with:
  { id: string, name: string, params: { [key]: { value, min, max, step, mutatable, drift } }, generate(params): Step[] }
  Step = { position: number, note: number, velocity: number, probability: number }

For voices, export default an object with:
  { id: string, name: string, createVoice(audioCtx): { output: AudioNode, trigger(note, velocity, time), release() }, params: {...} }

Use Web Audio API only. No external imports. The module must be self-contained.
Return ONLY the JavaScript code, no markdown fences.`;

  const response = await anthropic.messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 4096,
    system: systemPrompt,
    messages: [{ role: 'user', content: prompt }],
  });

  const code = response.content[0].type === 'text' ? response.content[0].text : '';

  // Determine type from prompt
  const isVoice = /voice|synth|sound|tone|pad|lead|bass sound/i.test(prompt);
  const type = isVoice ? 'voice' : 'generator';
  const dir = type === 'voice' ? 'modules/voices' : 'modules/generators';

  // Extract module ID from code or generate one
  const idMatch = code.match(/id:\s*['"]([^'"]+)['"]/);
  const moduleId = idMatch ? idMatch[1] : `gen-${Date.now()}`;
  const filename = `${moduleId}.js`;
  const filePath = path.join(__dirname, dir, filename);

  fs.mkdirSync(path.join(__dirname, dir), { recursive: true });
  fs.writeFileSync(filePath, code, 'utf-8');

  return {
    moduleId,
    path: `/${dir}/${filename}`,
    type,
  };
}
```

- [ ] **Step 2: Test code generation**

Start server, Cmd+K, type "create: a metallic FM percussion voice with ring modulation".
Expected: Agent generates JS file in `modules/voices/`, module loads, new ring appears.

- [ ] **Step 3: Commit**

```bash
git add server.ts
git commit -m "feat: Agent SDK code generation — writes JS modules to modules/ directory"
```

---

## Summary

| Chunk | Tasks | What it delivers |
|-------|-------|-----------------|
| 1 | 1-3 | Project scaffold, EventBus, SceneManager |
| 2 | 4-6 | Three built-in generators (Euclidean, Step Seq, Probabilistic) |
| 3 | 7-10 | Audio engine (SynthCore, compact voice, mutation, loop engine) |
| 4 | 11-14 | Radial renderer, transport, layer sidebar, module registry |
| 5 | 15-18 | WebSocket client, HTTP API, command palette, context actions |
| 6 | 19-21 | Server, main.js integration, smoke test |
| 7 | 22-23 | Agent SDK integration (pattern config + code generation) |

Total: 23 tasks, ~80 steps. Each chunk produces testable, committable progress.
