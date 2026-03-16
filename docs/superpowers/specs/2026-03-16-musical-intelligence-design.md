# Musical Intelligence — Design Spec

## Overview

Add harmonic awareness to the generative sequencer: scale-constrained note selection, chord progressions, melodic contour shapes, and rule-based melody generation. Patterns become musical phrases instead of single-note rhythms.

## Architecture

Three new layers inserted into the step generation pipeline:

```
Scene
 └─ ScaleContext (root + scale + chord progression)
     └─ Layer
         ├─ Generator (rhythm: WHEN notes play — unchanged)
         ├─ MelodicContext (contour + rules → WHAT note per step)
         └─ Voice (HOW it sounds — unchanged)
```

**Key principle:** Generators still only decide rhythm (step positions, velocities, probabilities). A new post-processing step maps each step's note from the melodic context. The existing mutation engine evolves melodic parameters alongside rhythm parameters.

## Component 1: Scale System

### ScaleContext (per scene)

```javascript
scene.scaleContext = {
  root: 'D',                          // note name
  rootMidi: 62,                        // MIDI number at octave 4
  scale: 'dorian',                     // scale type key
  notes: [0, 2, 3, 5, 7, 9, 10],      // semitone offsets from root
}
```

### Built-in Scales

| Key | Intervals | Character |
|-----|-----------|-----------|
| `major` | 0,2,4,5,7,9,11 | Bright, resolved |
| `minor` | 0,2,3,5,7,8,10 | Dark, emotional |
| `dorian` | 0,2,3,5,7,9,10 | Jazz, versatile |
| `mixolydian` | 0,2,4,5,7,9,10 | Bluesy major |
| `pentatonic` | 0,2,4,7,9 | Always safe |
| `minor-pentatonic` | 0,3,5,7,10 | Blues, rock |
| `whole-tone` | 0,2,4,6,8,10 | Floating, rootless |
| `chromatic` | 0..11 | Atonal, all notes |
| `harmonic-minor` | 0,2,3,5,7,8,11 | Eastern, dramatic |
| `phrygian` | 0,1,3,5,7,8,10 | Spanish, dark |

### Per-Layer Override

Each layer can optionally override the scene scale:

```javascript
layer.scaleOverride = null;  // uses scene default
// or:
layer.scaleOverride = { root: 'G', scale: 'pentatonic' };
```

### Scale Helper

```javascript
// src/core/scale-utils.js
export const SCALES = { major: [0,2,4,5,7,9,11], minor: [0,2,3,5,7,8,10], ... };
export const NOTE_NAMES = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];

export function noteNameToMidi(name, octave = 4) {
  return NOTE_NAMES.indexOf(name) + (octave + 1) * 12;
}

export function getScaleNotes(rootMidi, scaleIntervals, lowMidi = 36, highMidi = 96) {
  const notes = [];
  for (let octave = -2; octave <= 8; octave++) {
    for (const interval of scaleIntervals) {
      const note = rootMidi + octave * 12 + interval;
      if (note >= lowMidi && note <= highMidi) notes.push(note);
    }
  }
  return notes.sort((a, b) => a - b);
}

// Snap any MIDI note to nearest scale note
export function snapToScale(midi, scaleNotes) {
  let closest = scaleNotes[0];
  let minDist = Math.abs(midi - closest);
  for (const n of scaleNotes) {
    const d = Math.abs(midi - n);
    if (d < minDist) { minDist = d; closest = n; }
  }
  return closest;
}

// Get scale degree (0-based) of a note within a scale
export function getScaleDegree(midi, rootMidi, scaleIntervals) {
  const pc = ((midi - rootMidi) % 12 + 12) % 12;
  return scaleIntervals.indexOf(pc);
}
```

### UI

- **Transport bar:** Root note dropdown (C through B) + scale type dropdown, placed after BPM input
- **Per-layer:** Optional "Scale Override" toggle in expanded layer controls, showing root + scale dropdowns when enabled

## Component 2: Chord Progressions

### ChordProgression (per scene, optional)

```javascript
scene.chordProgression = {
  enabled: false,                   // opt-in
  mode: 'linear',                   // 'linear' | 'markov'
  chords: [
    { root: 0, type: 'min7', duration: 4 },   // Am7, 4 cycles
    { root: 5, type: 'maj', duration: 4 },     // F, 4 cycles
    { root: 0, type: 'maj', duration: 4 },     // C, 4 cycles
    { root: 7, type: 'maj', duration: 4 },     // G, 4 cycles
  ],
  currentIndex: 0,                  // runtime: which chord is active
  cycleCounter: 0,                  // runtime: cycles elapsed on current chord
  markovWeights: null,              // auto-derived from linear sequence, or user-set
}
```

### Chord Types

```javascript
export const CHORD_TYPES = {
  'maj':   [0, 4, 7],
  'min':   [0, 3, 7],
  'dim':   [0, 3, 6],
  'aug':   [0, 4, 8],
  'maj7':  [0, 4, 7, 11],
  'min7':  [0, 3, 7, 10],
  'dom7':  [0, 4, 7, 10],
  'sus2':  [0, 2, 7],
  'sus4':  [0, 5, 7],
};
```

### Chord Advancement

The loop engine advances the chord at cycle boundaries (reusing the existing `cycle:complete` event). When ANY layer completes a cycle, increment the global cycle counter. When the counter reaches the current chord's duration, advance to the next chord and emit `chord:changed`.

For **Markov mode**, instead of advancing to `currentIndex + 1`, select the next chord based on transition weights. Default weights are derived from the linear sequence: each chord's successor gets weight 0.7, all other chords in the sequence get 0.3 / (N-1). Users can edit the weight matrix for full control.

### UI

- **Scene-level panel:** "Harmony" section in transport bar or a dedicated overlay (Cmd+H). Shows the chord list as colored blocks on a timeline. Click to add/remove/edit chords. Toggle between linear and Markov.
- **Simplified version for MVP:** Just a text input for chord symbols (like `Am F C G`) parsed into the data structure. Advanced Markov editor deferred.

## Component 3: Melodic Contour

### Contour System (per layer)

Each layer has a `melodicContext` that determines how notes are distributed across steps:

```javascript
layer.melodicContext = {
  mode: 'preset',              // 'preset' | 'draw' | 'rules'

  // Preset mode
  preset: 'arc',               // contour shape name
  octaveRange: 1,              // how many octaves the contour spans (1-3)
  centerNote: 62,              // MIDI note at the center of the range

  // Draw mode (overrides preset)
  curve: null,                 // Float32Array normalized 0-1, length = step count
                               // null = use preset

  // Rules mode (modifies the result of preset or draw)
  rules: {
    maxInterval: 4,            // max scale degrees between consecutive notes (1-7)
    directionBias: 0.0,        // -1 (descending) to +1 (ascending), 0 = neutral
    chordGravity: 0.5,         // 0 (ignore chords) to 1 (strongly prefer chord tones)
    repeatChance: 0.1,         // probability of repeating the previous note
  },
}
```

### Contour Presets

```javascript
export const CONTOUR_PRESETS = {
  'flat':     (i, n) => 0.5,
  'rise':     (i, n) => i / (n - 1),
  'fall':     (i, n) => 1 - i / (n - 1),
  'arc':      (i, n) => Math.sin(Math.PI * i / (n - 1)),
  'valley':   (i, n) => 1 - Math.sin(Math.PI * i / (n - 1)),
  'zigzag':   (i, n) => (i % 2 === 0) ? 0.8 : 0.2,
  'random-walk': null,  // special: generated via seeded random walk
  'spiral':   (i, n) => (Math.sin(2 * Math.PI * i / (n - 1) * 2) + 1) / 2,
  'stairs':   (i, n) => Math.floor(i / (n / 4)) / 3,
};
```

Each preset is a function mapping `(stepIndex, totalSteps) → value [0-1]`, where 0 = lowest note in range, 1 = highest.

### Note Selection Algorithm

When a generator produces a rhythm pattern, the melodic context post-processes it:

```javascript
function applyMelodicContext(steps, melodicContext, scaleNotes, chordTones, seed) {
  const rng = mulberry32(seed);
  const contour = getContourValues(melodicContext, steps.length, rng);
  const lowNote = melodicContext.centerNote - melodicContext.octaveRange * 6;
  const highNote = melodicContext.centerNote + melodicContext.octaveRange * 6;
  const rangeNotes = scaleNotes.filter(n => n >= lowNote && n <= highNote);

  let prevNote = melodicContext.centerNote;

  return steps.map((step, i) => {
    // 1. Get target from contour (0-1 → index in rangeNotes)
    const targetIdx = Math.round(contour[i] * (rangeNotes.length - 1));
    let targetNote = rangeNotes[targetIdx] || melodicContext.centerNote;

    // 2. Apply chord gravity
    if (chordTones.length > 0 && rng() < melodicContext.rules.chordGravity) {
      targetNote = snapToNearest(targetNote, chordTones);
    }

    // 3. Apply max interval constraint
    const maxSemitones = melodicContext.rules.maxInterval * 2; // rough: 2 semitones per scale degree
    if (Math.abs(targetNote - prevNote) > maxSemitones) {
      targetNote = prevNote + Math.sign(targetNote - prevNote) * maxSemitones;
      targetNote = snapToScale(targetNote, scaleNotes);
    }

    // 4. Apply direction bias
    if (melodicContext.rules.directionBias !== 0 && rng() < Math.abs(melodicContext.rules.directionBias)) {
      const dir = Math.sign(melodicContext.rules.directionBias);
      const biasedNote = prevNote + dir * 2;
      targetNote = snapToScale(biasedNote, scaleNotes);
    }

    // 5. Apply repeat chance
    if (rng() < melodicContext.rules.repeatChance) {
      targetNote = prevNote;
    }

    prevNote = targetNote;
    return { ...step, note: targetNote };
  });
}
```

### Drawable Contour

A small canvas (200x60px) in the expanded layer controls. User draws with mouse; the Y values are sampled into a Float32Array normalized 0-1. When `curve` is set, it overrides the preset.

Implementation: HTML canvas with mousedown/mousemove handlers, resampled to `stepCount` points.

### UI (Progressive Disclosure)

**Collapsed layer:** No melodic controls visible (just stability slider as before).

**Expanded layer — simple mode:** Contour preset dropdown (flat, rise, fall, arc, etc.) + octave range slider (1-3).

**Expanded layer — advanced (toggle):** Draw canvas for custom contour + rule sliders (maxInterval, directionBias, chordGravity, repeatChance).

## Component 4: Integration with Existing Systems

### Generator Changes

Generators are NOT modified. They still produce `{ position, note, velocity, probability }` steps. The `note` field from the generator becomes the `centerNote` for the melodic context (backward compatible — if no melodic context is set, the generator's note is used as-is).

### Mutation Engine Changes

The melodic context params (`octaveRange`, `centerNote`, `rules.*`) are added to the mutatable param schema:

```javascript
melodicContext.rules = {
  maxInterval:    { value: 4, min: 1, max: 7, step: 1, mutatable: true, drift: 0.1 },
  directionBias:  { value: 0, min: -1, max: 1, step: 0.1, mutatable: true, drift: 0.15 },
  chordGravity:   { value: 0.5, min: 0, max: 1, step: 0.05, mutatable: true, drift: 0.1 },
  repeatChance:   { value: 0.1, min: 0, max: 0.5, step: 0.05, mutatable: true, drift: 0.1 },
}
```

The mutation engine's `mutateParams` function works on these the same way it works on generator params — drift scaled by `(1 - stability)`.

### Loop Engine Changes

In `_mutateAndRegenerate`:

1. Mutate generator params (existing)
2. Mutate melodic context rules (new)
3. Generate rhythm steps via `generator.generate(params)` (existing)
4. Apply melodic context to steps (new): `steps = applyMelodicContext(steps, layer.melodicContext, scaleNotes, chordTones, seed)`
5. Cache steps on layer (existing)

### Chord Advancement

Add to `_schedule()`: after checking for cycle completion, check if the global cycle counter should advance the chord. Emit `chord:changed` event.

### Preset Compatibility

Existing presets continue to work unchanged. When `layer.melodicContext` is undefined or null, the system falls back to the generator's flat `note` param. New presets can include `melodicContext` in their layer data.

## Component 5: New Files

| File | Purpose |
|------|---------|
| `src/core/scale-utils.js` | Scale definitions, note math, snap-to-scale |
| `src/core/chord-utils.js` | Chord types, progression logic, Markov transitions |
| `src/core/melodic-context.js` | Contour presets, note selection algorithm, drawable curve |
| `src/ui/scale-selector.js` | Root + scale dropdowns for transport bar |
| `src/ui/chord-editor.js` | Chord progression timeline/input |
| `src/ui/contour-canvas.js` | Drawable contour mini-canvas |

### Modified Files

| File | Change |
|------|--------|
| `src/core/loop-engine.js` | Melodic post-processing in `_mutateAndRegenerate`, chord advancement |
| `src/core/scene-manager.js` | `scaleContext` and `chordProgression` on scene schema |
| `src/core/mutation-engine.js` | Support for melodic context rule params |
| `src/ui/layer-sidebar.js` | Contour controls, scale override, melodic rule sliders |
| `src/ui/transport.js` | Scale selector, chord editor trigger |
| `src/main.js` | Wire new components, handle chord:changed event |
| `src/presets/built-in.js` | Add melodicContext to select presets as examples |

## MVP Scope

**In:**
- Scale system (scene + per-layer override) with 10 scales
- Contour presets (8 shapes) with octave range
- Rule-based melody (4 params: maxInterval, directionBias, chordGravity, repeatChance)
- Linear chord progression (text input: `Am F C G`)
- Mutation of melodic params
- 2-3 updated presets demonstrating melodic features

**Deferred:**
- Drawable contour canvas
- Markov chord mode
- Chord weight editor
- Per-step note editing (clicking dots to change pitch)
- Scale-colored radial dots (dot hue = scale degree)
