# Musical Intelligence — Design Spec (v2)

## Overview

Add harmonic awareness to the generative sequencer: scale-constrained note selection, chord progressions, melodic contour shapes, and rule-based melody generation. Patterns become musical phrases instead of single-note rhythms.

## Architecture

```
Scene
 ├─ ScaleContext { root, scale }
 ├─ ChordProgression { chords[], mode, currentIndex }
 └─ Layer
     ├─ Generator (rhythm: positions + velocities + probabilities)
     ├─ MelodicContext (contour + rules → per-step note assignment)
     ├─ scaleOverride (optional, per-layer)
     └─ Voice (unchanged)
```

### Single Step Generation Pipeline

**Critical fix from review:** All paths that generate steps must go through the same pipeline. Create a single function `generateLayerSteps(layer, scene, registry, seed)` that:

1. Gets rhythm from `generator.generate(params)`
2. If `layer.melodicContext` exists AND `layer.voice.mode !== 'sample'`, applies melodic mapping
3. Otherwise, keeps generator's original note values

This function is called from:
- `LoopEngine._generateSteps()` — audio playback
- `LoopEngine._mutateAndRegenerate()` — after mutation
- `main.js addLayerToScene()` — initial cache
- `main.js preset:loaded` handler — preset loading
- `main.js agent:result` handler — agent generation
- Sidebar/context-action param changes — UI updates

All call the same function. No duplicate `gen.generate()` calls.

### Opt-In Per Layer

**Fix from review:** Melodic context is opt-in. Layers without `melodicContext` behave exactly as before. Sample-mode layers (`voice.mode === 'sample'`) skip melodic processing by default (drum samples shouldn't be repitched by the contour — they use their own rootNote/playbackRate system).

A layer can explicitly set `layer.melodicContext = null` to disable, or `layer.melodicContext.enabled = false`.

## Component 1: Scale System

### ScaleContext (per scene)

```javascript
scene.scaleContext = {
  root: 'C',           // note name
  scale: 'minor',      // scale type key
}
```

The `rootMidi` and interval array are derived at runtime from `root` + `scale` using `scale-utils.js`. Not stored — avoids sync issues.

### Built-in Scales

```javascript
// src/core/scale-utils.js
export const SCALES = {
  'major':           [0, 2, 4, 5, 7, 9, 11],
  'minor':           [0, 2, 3, 5, 7, 8, 10],
  'dorian':          [0, 2, 3, 5, 7, 9, 10],
  'mixolydian':      [0, 2, 4, 5, 7, 9, 10],
  'pentatonic':      [0, 2, 4, 7, 9],
  'minor-pentatonic': [0, 3, 5, 7, 10],
  'whole-tone':      [0, 2, 4, 6, 8, 10],
  'chromatic':       [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  'harmonic-minor':  [0, 2, 3, 5, 7, 8, 11],
  'phrygian':        [0, 1, 3, 5, 7, 8, 10],
};

export const NOTE_NAMES = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];

export function noteNameToMidi(name, octave = 4) {
  return NOTE_NAMES.indexOf(name) + (octave + 1) * 12;
}

// Get all MIDI notes in a scale within a range
export function getScaleNotes(rootMidi, scaleIntervals, lowMidi = 24, highMidi = 108) {
  const notes = [];
  for (let midi = lowMidi; midi <= highMidi; midi++) {
    const pc = ((midi - rootMidi) % 12 + 12) % 12;
    if (scaleIntervals.includes(pc)) notes.push(midi);
  }
  return notes;
}

export function snapToScale(midi, scaleNotes) {
  if (scaleNotes.length === 0) return midi;
  let closest = scaleNotes[0];
  let minDist = Math.abs(midi - closest);
  for (const n of scaleNotes) {
    const d = Math.abs(midi - n);
    if (d < minDist) { minDist = d; closest = n; }
  }
  return closest;
}

// Find the nearest note from a list (for chord gravity)
export function snapToNearest(midi, noteList) {
  if (noteList.length === 0) return midi;
  let closest = noteList[0];
  let minDist = Infinity;
  for (const n of noteList) {
    const d = Math.abs(midi - n);
    if (d < minDist) { minDist = d; closest = n; }
  }
  return closest;
}

// Get scale degree index for interval constraints
export function scaleDegreeDistance(midiA, midiB, scaleNotes) {
  const idxA = scaleNotes.indexOf(snapToScale(midiA, scaleNotes));
  const idxB = scaleNotes.indexOf(snapToScale(midiB, scaleNotes));
  return Math.abs(idxA - idxB);
}
```

### Per-Layer Override

```javascript
layer.scaleOverride = null;  // uses scene default
// or:
layer.scaleOverride = { root: 'G', scale: 'pentatonic' };
```

### UI

- Transport bar: root dropdown (C through B) + scale dropdown, after BPM
- Per-layer: optional scale override toggle in expanded controls

## Component 2: Chord Progressions

### ChordProgression (per scene, optional)

```javascript
scene.chordProgression = {
  enabled: false,
  chords: [
    { symbol: 'Am', rootOffset: 9, type: 'min', duration: 4 },
    { symbol: 'F',  rootOffset: 5, type: 'maj', duration: 4 },
    { symbol: 'C',  rootOffset: 0, type: 'maj', duration: 4 },
    { symbol: 'G',  rootOffset: 7, type: 'maj', duration: 4 },
  ],
  currentIndex: 0,
  cycleCounter: 0,
}
```

**Fix from review:** `rootOffset` is semitones from C (absolute chromatic), NOT relative to scene root. This avoids ambiguity. The `symbol` field is display-only, parsed from user input.

### Chord Types

```javascript
export const CHORD_TYPES = {
  'maj': [0, 4, 7],    'min': [0, 3, 7],
  'dim': [0, 3, 6],    'aug': [0, 4, 8],
  'maj7': [0, 4, 7, 11], 'min7': [0, 3, 7, 10],
  'dom7': [0, 4, 7, 10], 'sus2': [0, 2, 7],
  'sus4': [0, 5, 7],
};

// Get chord tones as MIDI notes across full range
export function getChordTones(rootOffset, type, lowMidi = 24, highMidi = 108) {
  const intervals = CHORD_TYPES[type] || CHORD_TYPES['maj'];
  const tones = [];
  for (let midi = lowMidi; midi <= highMidi; midi++) {
    const pc = ((midi - rootOffset) % 12 + 12) % 12;
    if (intervals.includes(pc)) tones.push(midi);
  }
  return tones;
}

// Parse chord symbols: "Am F C G" → array of chord objects
export function parseChordString(str) {
  return str.trim().split(/\s+/).map(symbol => {
    const match = symbol.match(/^([A-G][#b]?)(m|min|maj|dim|aug|7|maj7|min7|dom7|sus2|sus4)?$/i);
    if (!match) return null;
    const rootName = match[1].replace('b', '#'); // normalize flats
    const rootOffset = NOTE_NAMES.indexOf(rootName[0].toUpperCase() + (rootName[1] || ''));
    let type = 'maj';
    const suffix = (match[2] || '').toLowerCase();
    if (suffix === 'm' || suffix === 'min') type = 'min';
    else if (suffix === 'dim') type = 'dim';
    else if (suffix === 'aug') type = 'aug';
    else if (suffix === '7' || suffix === 'dom7') type = 'dom7';
    else if (suffix === 'maj7') type = 'maj7';
    else if (suffix === 'min7') type = 'min7';
    else if (suffix === 'sus2') type = 'sus2';
    else if (suffix === 'sus4') type = 'sus4';
    return { symbol, rootOffset, type, duration: 4 };
  }).filter(Boolean);
}
```

### Chord Advancement

**Fix from review:** Chord duration is in **bars** (one bar = 4 beats at scene BPM = one full cycle of a 16-step layer at 4 beats/cycle). The loop engine tracks a `_barCounter` separate from per-layer cycle counters. A bar completes every `4 * 60 / bpm` seconds. This is independent of polymetric layer cycles.

```javascript
// In LoopEngine
_advanceChord() {
  const prog = this._scene?.chordProgression;
  if (!prog?.enabled || !prog.chords.length) return;
  prog.cycleCounter++;
  if (prog.cycleCounter >= prog.chords[prog.currentIndex].duration) {
    prog.cycleCounter = 0;
    prog.currentIndex = (prog.currentIndex + 1) % prog.chords.length;
    this._bus.emit('chord:changed', {
      chord: prog.chords[prog.currentIndex],
      index: prog.currentIndex,
    });
  }
}
```

Called from `_schedule()` via a separate bar timer (every `4 * 60 / bpm` seconds).

### UI (MVP)

Text input in transport bar: `Am F C G` parsed via `parseChordString`. Current chord highlighted. Enable/disable toggle.

## Component 3: Melodic Contour

### MelodicContext (per layer)

```javascript
layer.melodicContext = {
  enabled: true,
  contour: 'arc',          // preset name or null
  octaveRange: 1,          // 1-3 octaves
  // Rules — stored as param-schema objects for mutation compatibility
  rules: {
    maxInterval:   { value: 4, min: 1, max: 7, step: 1, mutatable: true, drift: 0.1 },
    directionBias: { value: 0, min: -1, max: 1, step: 0.1, mutatable: true, drift: 0.15 },
    chordGravity:  { value: 0.5, min: 0, max: 1, step: 0.05, mutatable: true, drift: 0.1 },
    repeatChance:  { value: 0.1, min: 0, max: 0.5, step: 0.05, mutatable: true, drift: 0.1 },
  },
}
```

**Fix from review:** Rules are ALWAYS in param-schema format (matching mutation engine). No plain-value form.

### Contour Presets

```javascript
export const CONTOUR_PRESETS = {
  'flat':    (pos, total) => 0.5,
  'rise':    (pos, total) => pos / Math.max(total - 1, 1),
  'fall':    (pos, total) => 1 - pos / Math.max(total - 1, 1),
  'arc':     (pos, total) => Math.sin(Math.PI * pos / Math.max(total - 1, 1)),
  'valley':  (pos, total) => 1 - Math.sin(Math.PI * pos / Math.max(total - 1, 1)),
  'zigzag':  (pos, total) => (pos % 2 === 0) ? 0.8 : 0.2,
  'spiral':  (pos, total) => (Math.sin(4 * Math.PI * pos / Math.max(total - 1, 1)) + 1) / 2,
  'stairs':  (pos, total) => Math.floor(pos / Math.max(total / 4, 1)) / 3,
};
```

**Fix from review:** Contour maps by `step.position` over the FULL step count (not by array index over sparse step array). This ensures consistent melodic mapping regardless of generator sparsity.

### Note Selection Algorithm

```javascript
// src/core/melodic-context.js
import { snapToScale, snapToNearest, scaleDegreeDistance } from './scale-utils.js';

function mulberry32(seed) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function applyMelodicContext(steps, layer, scaleNotes, chordTones, seed) {
  const mc = layer.melodicContext;
  if (!mc?.enabled || scaleNotes.length === 0) return steps;

  const totalSteps = layer.params.steps?.value || 16;
  const centerNote = layer.params.note?.value ?? 60;
  const octaves = mc.octaveRange || 1;
  const lowNote = centerNote - octaves * 6;
  const highNote = centerNote + octaves * 6;
  const rangeNotes = scaleNotes.filter(n => n >= lowNote && n <= highNote);
  if (rangeNotes.length === 0) return steps;

  const contourFn = CONTOUR_PRESETS[mc.contour] || CONTOUR_PRESETS['flat'];
  const rng = mulberry32(seed);
  const rules = {
    maxInterval: mc.rules.maxInterval?.value ?? 4,
    directionBias: mc.rules.directionBias?.value ?? 0,
    chordGravity: mc.rules.chordGravity?.value ?? 0.5,
    repeatChance: mc.rules.repeatChance?.value ?? 0.1,
  };

  let prevNote = centerNote;

  return steps.map(step => {
    // Map by position over full step count, not array index
    const contourVal = contourFn(step.position, totalSteps);
    const targetIdx = Math.round(contourVal * (rangeNotes.length - 1));
    let note = rangeNotes[targetIdx];

    // Chord gravity
    if (chordTones.length > 0 && rng() < rules.chordGravity) {
      note = snapToNearest(note, chordTones);
    }

    // Max interval (in scale degrees, not semitones)
    if (scaleDegreeDistance(note, prevNote, scaleNotes) > rules.maxInterval) {
      const dir = note > prevNote ? 1 : -1;
      const prevIdx = rangeNotes.indexOf(snapToScale(prevNote, rangeNotes));
      const clampedIdx = Math.max(0, Math.min(rangeNotes.length - 1, prevIdx + dir * rules.maxInterval));
      note = rangeNotes[clampedIdx];
    }

    // Direction bias
    if (rules.directionBias !== 0 && rng() < Math.abs(rules.directionBias)) {
      const dir = Math.sign(rules.directionBias);
      const prevIdx = rangeNotes.indexOf(snapToScale(prevNote, rangeNotes));
      const biasIdx = Math.max(0, Math.min(rangeNotes.length - 1, prevIdx + dir));
      note = rangeNotes[biasIdx];
    }

    // Repeat chance
    if (rng() < rules.repeatChance) {
      note = prevNote;
    }

    prevNote = note;
    return { ...step, note };
  });
}
```

## Component 4: Integration

### generateLayerSteps — single pipeline

```javascript
// src/core/step-pipeline.js
import { applyMelodicContext } from './melodic-context.js';
import { getScaleNotes, noteNameToMidi } from './scale-utils.js';
import { getChordTones } from './chord-utils.js';
import { SCALES } from './scale-utils.js';

export function generateLayerSteps(layer, scene, registry, seed) {
  const gen = registry.getGenerator(layer.generatorId);
  if (!gen) return [];

  // 1. Generate rhythm
  let steps = gen.generate(layer.params);

  // 2. Apply melodic context (skip for sample voice and disabled layers)
  if (layer.melodicContext?.enabled && layer.voice?.mode !== 'sample') {
    const sc = layer.scaleOverride || scene.scaleContext || { root: 'C', scale: 'major' };
    const rootMidi = noteNameToMidi(sc.root, 0); // octave 0 as base
    const scaleIntervals = SCALES[sc.scale] || SCALES['major'];
    const scaleNotes = getScaleNotes(rootMidi, scaleIntervals);

    let chordTones = [];
    if (scene.chordProgression?.enabled && scene.chordProgression.chords.length > 0) {
      const chord = scene.chordProgression.chords[scene.chordProgression.currentIndex];
      if (chord) chordTones = getChordTones(chord.rootOffset, chord.type);
    }

    steps = applyMelodicContext(steps, layer, scaleNotes, chordTones, seed);
  }

  return steps;
}
```

### SceneManager Changes

Add `scaleContext` to `createScene`, `duplicateScene`, and `serialize/deserialize`:

```javascript
createScene(name, bpm = 120) {
  const scene = {
    id: ..., name, bpm,
    scaleContext: { root: 'C', scale: 'minor' },
    chordProgression: { enabled: false, chords: [], currentIndex: 0, cycleCounter: 0 },
    layers: [],
  };
}
```

Add `melodicContext` to `addLayer` (optional, defaults to null for backward compat):

```javascript
addLayer({ generatorId, params, color, voice, stability, melodicContext, scaleOverride }) {
  // ...existing...
  melodicContext: melodicContext || null,
  scaleOverride: scaleOverride || null,
}
```

### LoopEngine Changes

- `_generateSteps(layerId)` calls `generateLayerSteps(layer, this._scene, this._registry, seed)` instead of `gen.generate(layer.params)` directly
- `_mutateAndRegenerate` also mutates `layer.melodicContext.rules` via `mutateParams`
- Bar timer for chord advancement: separate `setInterval` at bar duration
- Seed derived from `layer.id + cycleCount` for deterministic melody per cycle

### Mutation Engine

No changes needed — `mutateParams` already handles any object with `{ value, min, max, step, mutatable, drift }` fields. Just pass `layer.melodicContext.rules` to it.

### Preset Changes

Add `melodicContext` and `scaleContext` to 2-3 existing presets as demonstrations. Presets without these fields continue working unchanged.

## New Files

| File | Purpose |
|------|---------|
| `src/core/scale-utils.js` | Scales, note math, snap functions |
| `src/core/chord-utils.js` | Chord types, parsing, tone generation |
| `src/core/melodic-context.js` | Contour presets, note selection algorithm |
| `src/core/step-pipeline.js` | Single authoritative step generation function |

## Modified Files

| File | Change |
|------|--------|
| `src/core/loop-engine.js` | Use step-pipeline, chord bar timer, melodic mutation |
| `src/core/scene-manager.js` | scaleContext + chordProgression on scene, melodicContext on layer |
| `src/ui/layer-sidebar.js` | Contour dropdown, octave range, rule sliders, scale override |
| `src/ui/transport.js` | Root + scale dropdowns, chord text input |
| `src/main.js` | Wire step-pipeline everywhere, chord:changed handler |
| `src/presets/built-in.js` | Add melodicContext to 2-3 presets |

## MVP Scope

**In:**
- Scale system (10 scales, scene-level + per-layer override)
- 8 contour presets with octave range
- 4 rule params (maxInterval, directionBias, chordGravity, repeatChance)
- Linear chord progression via text input
- Step-pipeline unification
- Melodic param mutation
- Sample voice bypass
- 2-3 melodic presets

**Deferred:**
- Drawable contour canvas
- Markov chord mode
- Per-step note editing
- Scale-colored radial dots
