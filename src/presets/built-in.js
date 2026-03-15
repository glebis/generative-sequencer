/**
 * Built-in presets inspired by minimalist and algorithmic composers.
 * Each preset is a complete scene snapshot with metadata.
 *
 * Design principles:
 * - Stability controls evolution: 1.0 = static anchor, 0.3 = rapid mutation
 * - Coprime step counts (7, 11, 13) create polymetric complexity without mutation
 * - ADSR scaling maps to genre: 0-5ms attack for percussion, 100-400ms for ambient
 * - Filter Q as character: Q<2 = warm, Q=3-6 = resonant, Q>8 = metallic/acid
 * - Delay time as rhythmic element: beat-subdivisions for groove, irrational ratios for wash
 * - Note choices stay within diatonic clusters to avoid dissonance with simple oscillators
 */

const p = (value, min, max, step, mutatable = false, drift = 0) =>
  ({ value, min, max, step, mutatable, drift });

const voice = (oscType, adsr, filter, effect = { type: 'none' }) =>
  ({ mode: 'compact', preset: { oscType, adsr, filter, effect } });

export const builtInPresets = [

  // === Steve Reich — Phasing ===
  {
    id: 'preset-phase-drift',
    name: 'Phase Drift',
    description: 'Two identical patterns gradually phase apart through micro-mutation',
    tags: ['minimal', 'phasing', 'reich'],
    scene: {
      bpm: 132,
      layers: [
        {
          generatorId: 'step-sequencer',
          params: {
            steps: p(12, 1, 256, 1), pattern: p('0,1,3,4,6,7,9,10', 0, 0, 1),
            note: p(64, 0, 127, 1), velocity: p(100, 1, 127, 1),
          },
          voice: voice('triangle', { a: 2, d: 80, s: 0.3, r: 150 }, { type: 'lowpass', freq: 2000, q: 1.0 }),
          color: '#4af626', stability: 1.0,
        },
        {
          generatorId: 'step-sequencer',
          params: {
            steps: p(12, 1, 256, 1), pattern: p('0,1,3,4,6,7,9,10', 0, 0, 1),
            note: p(64, 0, 127, 1, true, 0.02), velocity: p(90, 1, 127, 1, true, 0.05),
          },
          voice: voice('triangle', { a: 2, d: 80, s: 0.3, r: 150 }, { type: 'lowpass', freq: 1800, q: 1.0 },
            { type: 'delay', time: 250, feedback: 0.15, mix: 0.1 }),
          color: '#26c8f6', stability: 0.92,
        },
        {
          generatorId: 'euclidean',
          params: {
            steps: p(12, 1, 256, 1), pulses: p(3, 0, 64, 1),
            rotation: p(0, 0, 255, 1, true, 0.3), note: p(40, 0, 127, 1), velocity: p(110, 1, 127, 1),
          },
          voice: voice('sine', { a: 10, d: 200, s: 0.5, r: 400 }, { type: 'lowpass', freq: 400, q: 1.0 }),
          color: '#f6a626', stability: 0.85,
        },
      ],
    },
  },

  // === Steve Reich — Clapping Music ===
  {
    id: 'preset-clapping-music',
    name: 'Clapping Music',
    description: 'Interlocking Euclidean patterns that rotate against each other',
    tags: ['minimal', 'percussive', 'reich'],
    scene: {
      bpm: 160,
      layers: [
        {
          generatorId: 'euclidean',
          params: {
            steps: p(12, 1, 256, 1), pulses: p(8, 0, 64, 1),
            rotation: p(0, 0, 255, 1), note: p(72, 0, 127, 1), velocity: p(110, 1, 127, 1),
          },
          voice: voice('square', { a: 1, d: 20, s: 0, r: 15 }, { type: 'bandpass', freq: 3000, q: 6 }),
          color: '#f6a626', stability: 1.0,
        },
        {
          generatorId: 'euclidean',
          params: {
            steps: p(12, 1, 256, 1), pulses: p(8, 0, 64, 1),
            rotation: p(0, 0, 255, 1, true, 0.4), note: p(67, 0, 127, 1), velocity: p(90, 1, 127, 1),
          },
          voice: voice('square', { a: 1, d: 25, s: 0, r: 20 }, { type: 'bandpass', freq: 2200, q: 5 }),
          color: '#f66626', stability: 0.6,
        },
      ],
    },
  },

  // === Philip Glass — Additive Rhythm ===
  {
    id: 'preset-additive-arcs',
    name: 'Additive Arcs',
    description: 'Interlocking arpeggiated patterns building through additive rhythmic cycles',
    tags: ['minimal', 'melodic', 'glass'],
    scene: {
      bpm: 144,
      layers: [
        {
          generatorId: 'step-sequencer',
          params: {
            steps: p(8, 1, 256, 1), pattern: p('0,2,4,5,7', 0, 0, 1),
            note: p(60, 0, 127, 1), velocity: p(105, 1, 127, 1),
          },
          voice: voice('triangle', { a: 3, d: 60, s: 0.2, r: 100 }, { type: 'lowpass', freq: 2500, q: 1.5 }),
          color: '#f6a626', stability: 1.0,
        },
        {
          generatorId: 'step-sequencer',
          params: {
            steps: p(12, 1, 256, 1), pattern: p('0,3,4,7,8,11', 0, 0, 1),
            note: p(67, 0, 127, 1), velocity: p(90, 1, 127, 1),
          },
          voice: voice('triangle', { a: 3, d: 60, s: 0.2, r: 100 }, { type: 'lowpass', freq: 3000, q: 1.2 },
            { type: 'delay', time: 166, feedback: 0.25, mix: 0.15 }),
          color: '#26c8f6', stability: 1.0,
        },
        {
          generatorId: 'euclidean',
          params: {
            steps: p(16, 1, 256, 1), pulses: p(7, 0, 64, 1, true, 0.08),
            rotation: p(0, 0, 255, 1, true, 0.2), note: p(72, 0, 127, 1), velocity: p(80, 1, 127, 1),
          },
          voice: voice('square', { a: 2, d: 40, s: 0.15, r: 80 }, { type: 'lowpass', freq: 1200, q: 3.0 }),
          color: '#4af626', stability: 0.9,
        },
        {
          generatorId: 'step-sequencer',
          params: {
            steps: p(16, 1, 256, 1), pattern: p('0,4,8,12', 0, 0, 1),
            note: p(48, 0, 127, 1), velocity: p(115, 1, 127, 1),
          },
          voice: voice('sine', { a: 8, d: 150, s: 0.6, r: 300 }, { type: 'lowpass', freq: 600, q: 1.0 }),
          color: '#f626c8', stability: 1.0,
        },
      ],
    },
  },

  // === Terry Riley — Modal Loops ===
  {
    id: 'preset-modal-canopy',
    name: 'Modal Canopy',
    description: 'Overlapping modal loops at coprime lengths creating shifting harmonic canopies',
    tags: ['modal', 'drone', 'riley'],
    scene: {
      bpm: 108,
      layers: [
        {
          generatorId: 'euclidean',
          params: {
            steps: p(7, 1, 256, 1), pulses: p(4, 0, 64, 1),
            rotation: p(0, 0, 255, 1, true, 0.15), note: p(62, 0, 127, 1), velocity: p(95, 1, 127, 1),
          },
          voice: voice('sawtooth', { a: 30, d: 200, s: 0.4, r: 500 }, { type: 'lowpass', freq: 900, q: 2.5 },
            { type: 'delay', time: 333, feedback: 0.35, mix: 0.25 }),
          color: '#f6a626', stability: 0.85,
        },
        {
          generatorId: 'euclidean',
          params: {
            steps: p(11, 1, 256, 1), pulses: p(5, 0, 64, 1),
            rotation: p(3, 0, 255, 1, true, 0.2), note: p(69, 0, 127, 1), velocity: p(80, 1, 127, 1),
          },
          voice: voice('triangle', { a: 50, d: 300, s: 0.5, r: 600 }, { type: 'lowpass', freq: 1400, q: 1.5 },
            { type: 'delay', time: 500, feedback: 0.4, mix: 0.3 }),
          color: '#26c8f6', stability: 0.8,
        },
        {
          generatorId: 'probabilistic',
          params: {
            steps: p(16, 1, 256, 1), density: p(0.2, 0, 1, 0.01, true, 0.1),
            note: p(50, 0, 127, 1, true, 0.03), velocity: p(70, 1, 127, 1, true, 0.05),
            seed: p(137, 1, 9999, 1, true, 0.5),
          },
          voice: voice('sine', { a: 80, d: 400, s: 0.6, r: 800 }, { type: 'lowpass', freq: 500, q: 1.0 },
            { type: 'delay', time: 666, feedback: 0.45, mix: 0.35 }),
          color: '#4af626', stability: 0.7,
        },
      ],
    },
  },

  // === Brian Eno — Ambient Generative ===
  {
    id: 'preset-thursday-afternoon',
    name: 'Thursday Afternoon',
    description: 'Sparse, slowly evolving ambient tones with long decays and high uncertainty',
    tags: ['ambient', 'generative', 'eno'],
    scene: {
      bpm: 60,
      layers: [
        {
          generatorId: 'probabilistic',
          params: {
            steps: p(32, 1, 256, 1), density: p(0.12, 0, 1, 0.01, true, 0.15),
            note: p(72, 0, 127, 1, true, 0.08), velocity: p(60, 1, 127, 1, true, 0.1),
            seed: p(2718, 1, 9999, 1, true, 0.5),
          },
          voice: voice('sine', { a: 200, d: 800, s: 0.6, r: 2000 }, { type: 'lowpass', freq: 1200, q: 0.7 },
            { type: 'delay', time: 800, feedback: 0.5, mix: 0.4 }),
          color: '#26c8f6', stability: 0.55,
        },
        {
          generatorId: 'probabilistic',
          params: {
            steps: p(24, 1, 256, 1), density: p(0.08, 0, 1, 0.01, true, 0.12),
            note: p(67, 0, 127, 1, true, 0.06), velocity: p(50, 1, 127, 1, true, 0.08),
            seed: p(3141, 1, 9999, 1, true, 0.5),
          },
          voice: voice('triangle', { a: 300, d: 600, s: 0.5, r: 1500 }, { type: 'lowpass', freq: 800, q: 0.5 },
            { type: 'delay', time: 950, feedback: 0.55, mix: 0.45 }),
          color: '#4af626', stability: 0.5,
        },
        {
          generatorId: 'probabilistic',
          params: {
            steps: p(48, 1, 256, 1), density: p(0.05, 0, 1, 0.01, true, 0.1),
            note: p(55, 0, 127, 1, true, 0.04), velocity: p(45, 1, 127, 1, true, 0.06),
            seed: p(1618, 1, 9999, 1, true, 0.5),
          },
          voice: voice('sine', { a: 400, d: 1000, s: 0.7, r: 2000 }, { type: 'lowpass', freq: 500, q: 0.5 },
            { type: 'delay', time: 750, feedback: 0.6, mix: 0.5 }),
          color: '#f6a626', stability: 0.45,
        },
      ],
    },
  },

  // === Conlon Nancarrow — Polyrhythmic Study ===
  {
    id: 'preset-study-no-37',
    name: 'Study No. 37',
    description: 'Polyrhythmic collision of coprime step counts — mechanical player piano ratios',
    tags: ['polyrhythm', 'complex', 'nancarrow'],
    scene: {
      bpm: 140,
      layers: [
        {
          generatorId: 'euclidean',
          params: {
            steps: p(7, 1, 256, 1), pulses: p(4, 0, 64, 1),
            rotation: p(0, 0, 255, 1), note: p(60, 0, 127, 1), velocity: p(110, 1, 127, 1),
          },
          voice: voice('square', { a: 1, d: 30, s: 0.1, r: 40 }, { type: 'lowpass', freq: 1500, q: 3.0 }),
          color: '#f6a626', stability: 1.0,
        },
        {
          generatorId: 'euclidean',
          params: {
            steps: p(11, 1, 256, 1), pulses: p(5, 0, 64, 1),
            rotation: p(0, 0, 255, 1), note: p(67, 0, 127, 1), velocity: p(100, 1, 127, 1),
          },
          voice: voice('square', { a: 1, d: 30, s: 0.1, r: 40 }, { type: 'lowpass', freq: 1800, q: 2.5 }),
          color: '#26c8f6', stability: 1.0,
        },
        {
          generatorId: 'euclidean',
          params: {
            steps: p(13, 1, 256, 1), pulses: p(7, 0, 64, 1),
            rotation: p(0, 0, 255, 1), note: p(72, 0, 127, 1), velocity: p(90, 1, 127, 1),
          },
          voice: voice('triangle', { a: 1, d: 25, s: 0.1, r: 35 }, { type: 'lowpass', freq: 2200, q: 2.0 }),
          color: '#4af626', stability: 1.0,
        },
        {
          generatorId: 'step-sequencer',
          params: {
            steps: p(16, 1, 256, 1), pattern: p('0,4,8,12', 0, 0, 1),
            note: p(36, 0, 127, 1), velocity: p(120, 1, 127, 1),
          },
          voice: voice('sine', { a: 5, d: 100, s: 0.4, r: 150 }, { type: 'lowpass', freq: 300, q: 1.0 }),
          color: '#f626c8', stability: 1.0,
        },
      ],
    },
  },

  // === Autechre / IDM — Algorithmic Collapse ===
  {
    id: 'preset-collapse-pattern',
    name: 'Collapse Pattern',
    description: 'Unstable algorithmic patterns that continuously disintegrate and reform',
    tags: ['idm', 'complex', 'autechre'],
    scene: {
      bpm: 138,
      layers: [
        {
          generatorId: 'euclidean',
          params: {
            steps: p(16, 1, 256, 1), pulses: p(9, 0, 64, 1, true, 0.25),
            rotation: p(3, 0, 255, 1, true, 0.4), note: p(48, 0, 127, 1, true, 0.1),
            velocity: p(110, 1, 127, 1, true, 0.15),
          },
          voice: voice('square', { a: 1, d: 20, s: 0.05, r: 30 }, { type: 'bandpass', freq: 1000, q: 8.0 },
            { type: 'delay', time: 115, feedback: 0.4, mix: 0.2 }),
          color: '#f626c8', stability: 0.4,
        },
        {
          generatorId: 'probabilistic',
          params: {
            steps: p(32, 1, 256, 1), density: p(0.35, 0, 1, 0.01, true, 0.3),
            note: p(60, 0, 127, 1, true, 0.15), velocity: p(100, 1, 127, 1, true, 0.2),
            seed: p(666, 1, 9999, 1, true, 0.5),
          },
          voice: voice('sawtooth', { a: 1, d: 15, s: 0.0, r: 20 }, { type: 'highpass', freq: 2000, q: 5.0 }),
          color: '#26c8f6', stability: 0.3,
        },
        {
          generatorId: 'euclidean',
          params: {
            steps: p(5, 1, 256, 1), pulses: p(2, 0, 64, 1, true, 0.2),
            rotation: p(0, 0, 255, 1, true, 0.3), note: p(36, 0, 127, 1),
            velocity: p(120, 1, 127, 1, true, 0.1),
          },
          voice: voice('sine', { a: 2, d: 60, s: 0.3, r: 100 }, { type: 'lowpass', freq: 400, q: 2.0 }),
          color: '#f6a626', stability: 0.5,
        },
      ],
    },
  },

  // === Ryoji Ikeda — Data Pulse ===
  {
    id: 'preset-dataplex',
    name: 'Dataplex',
    description: 'Rapid sine pulses and high-frequency clicks in precise machine-grid patterns',
    tags: ['minimal', 'pulse', 'ikeda'],
    scene: {
      bpm: 150,
      layers: [
        {
          generatorId: 'euclidean',
          params: {
            steps: p(32, 1, 256, 1), pulses: p(16, 0, 64, 1),
            rotation: p(0, 0, 255, 1), note: p(84, 0, 127, 1), velocity: p(70, 1, 127, 1),
          },
          voice: voice('sine', { a: 0, d: 5, s: 0, r: 5 }, { type: 'highpass', freq: 4000, q: 1.0 }),
          color: '#ffffff', stability: 1.0,
        },
        {
          generatorId: 'probabilistic',
          params: {
            steps: p(64, 1, 256, 1), density: p(0.15, 0, 1, 0.01, true, 0.2),
            note: p(96, 0, 127, 1), velocity: p(50, 1, 127, 1, true, 0.1),
            seed: p(1001, 1, 9999, 1, true, 0.5),
          },
          voice: voice('sine', { a: 0, d: 2, s: 0, r: 2 }, { type: 'highpass', freq: 6000, q: 0.5 }),
          color: '#26c8f6', stability: 0.6,
        },
        {
          generatorId: 'step-sequencer',
          params: {
            steps: p(16, 1, 256, 1), pattern: p('0,4,8,12', 0, 0, 1),
            note: p(36, 0, 127, 1), velocity: p(120, 1, 127, 1),
          },
          voice: voice('sine', { a: 1, d: 80, s: 0.3, r: 100 }, { type: 'lowpass', freq: 200, q: 2.0 }),
          color: '#4af626', stability: 1.0,
        },
      ],
    },
  },

  // === Alva Noto — Sine Minimalism ===
  {
    id: 'preset-xerrox',
    name: 'Xerrox',
    description: 'Pure sine tones with micro-rhythmic interference patterns and crystalline delay',
    tags: ['ambient', 'micro', 'noto'],
    scene: {
      bpm: 118,
      layers: [
        {
          generatorId: 'euclidean',
          params: {
            steps: p(16, 1, 256, 1), pulses: p(3, 0, 64, 1),
            rotation: p(0, 0, 255, 1), note: p(72, 0, 127, 1), velocity: p(80, 1, 127, 1),
          },
          voice: voice('sine', { a: 5, d: 300, s: 0.3, r: 500 }, { type: 'lowpass', freq: 3000, q: 0.7 },
            { type: 'delay', time: 508, feedback: 0.5, mix: 0.35 }),
          color: '#c0c0c0', stability: 1.0,
        },
        {
          generatorId: 'euclidean',
          params: {
            steps: p(24, 1, 256, 1), pulses: p(5, 0, 64, 1, true, 0.08),
            rotation: p(2, 0, 255, 1, true, 0.15), note: p(79, 0, 127, 1), velocity: p(60, 1, 127, 1),
          },
          voice: voice('sine', { a: 3, d: 200, s: 0.2, r: 400 }, { type: 'lowpass', freq: 2500, q: 0.5 },
            { type: 'delay', time: 381, feedback: 0.45, mix: 0.3 }),
          color: '#808080', stability: 0.9,
        },
        {
          generatorId: 'probabilistic',
          params: {
            steps: p(48, 1, 256, 1), density: p(0.06, 0, 1, 0.01, true, 0.08),
            note: p(60, 0, 127, 1, true, 0.03), velocity: p(40, 1, 127, 1, true, 0.05),
            seed: p(4096, 1, 9999, 1, true, 0.5),
          },
          voice: voice('sine', { a: 100, d: 500, s: 0.5, r: 1000 }, { type: 'lowpass', freq: 600, q: 0.7 },
            { type: 'delay', time: 750, feedback: 0.55, mix: 0.4 }),
          color: '#555555', stability: 0.75,
        },
      ],
    },
  },

  // === Aphex Twin — Playful IDM ===
  {
    id: 'preset-windowlicker',
    name: 'Windowlicker',
    description: 'Skittering probability hits over mutating grooves with acid filter squelch',
    tags: ['idm', 'acid', 'aphex'],
    scene: {
      bpm: 128,
      layers: [
        {
          generatorId: 'euclidean',
          params: {
            steps: p(16, 1, 256, 1), pulses: p(5, 0, 64, 1, true, 0.15),
            rotation: p(0, 0, 255, 1, true, 0.2), note: p(36, 0, 127, 1), velocity: p(120, 1, 127, 1),
          },
          voice: voice('sine', { a: 2, d: 80, s: 0.2, r: 100 }, { type: 'lowpass', freq: 350, q: 3.0 }),
          color: '#f626c8', stability: 0.75,
        },
        {
          generatorId: 'euclidean',
          params: {
            steps: p(16, 1, 256, 1), pulses: p(7, 0, 64, 1, true, 0.12),
            rotation: p(2, 0, 255, 1, true, 0.25), note: p(48, 0, 127, 1, true, 0.08),
            velocity: p(100, 1, 127, 1, true, 0.1),
          },
          voice: voice('sawtooth', { a: 1, d: 40, s: 0.1, r: 60 }, { type: 'lowpass', freq: 800, q: 12.0 },
            { type: 'delay', time: 187, feedback: 0.3, mix: 0.15 }),
          color: '#f6a626', stability: 0.6,
        },
        {
          generatorId: 'probabilistic',
          params: {
            steps: p(32, 1, 256, 1), density: p(0.25, 0, 1, 0.01, true, 0.25),
            note: p(72, 0, 127, 1, true, 0.12), velocity: p(80, 1, 127, 1, true, 0.15),
            seed: p(303, 1, 9999, 1, true, 0.5),
          },
          voice: voice('square', { a: 1, d: 15, s: 0, r: 20 }, { type: 'bandpass', freq: 2000, q: 6.0 },
            { type: 'delay', time: 93, feedback: 0.35, mix: 0.2 }),
          color: '#4af626', stability: 0.4,
        },
      ],
    },
  },

  // === Reich — Gradual Process ===
  {
    id: 'preset-gradual-process',
    name: 'Gradual Process',
    description: 'Sparse patterns that slowly fill in through probabilistic density increase',
    tags: ['minimal', 'process', 'reich'],
    scene: {
      bpm: 126,
      layers: [
        {
          generatorId: 'step-sequencer',
          params: {
            steps: p(16, 1, 256, 1), pattern: p('0,4,8,12', 0, 0, 1),
            note: p(60, 0, 127, 1), velocity: p(100, 1, 127, 1),
          },
          voice: voice('triangle', { a: 3, d: 100, s: 0.3, r: 150 }, { type: 'lowpass', freq: 1600, q: 1.5 }),
          color: '#4af626', stability: 1.0,
        },
        {
          generatorId: 'probabilistic',
          params: {
            steps: p(16, 1, 256, 1), density: p(0.15, 0, 1, 0.01, true, 0.05),
            note: p(64, 0, 127, 1, true, 0.03), velocity: p(85, 1, 127, 1, true, 0.05),
            seed: p(100, 1, 9999, 1, true, 0.5),
          },
          voice: voice('triangle', { a: 5, d: 80, s: 0.25, r: 120 }, { type: 'lowpass', freq: 1800, q: 1.0 },
            { type: 'delay', time: 238, feedback: 0.2, mix: 0.15 }),
          color: '#26c8f6', stability: 0.65,
        },
        {
          generatorId: 'probabilistic',
          params: {
            steps: p(16, 1, 256, 1), density: p(0.1, 0, 1, 0.01, true, 0.04),
            note: p(67, 0, 127, 1, true, 0.03), velocity: p(75, 1, 127, 1, true, 0.05),
            seed: p(200, 1, 9999, 1, true, 0.5),
          },
          voice: voice('sine', { a: 8, d: 120, s: 0.3, r: 200 }, { type: 'lowpass', freq: 2200, q: 1.0 },
            { type: 'delay', time: 476, feedback: 0.25, mix: 0.2 }),
          color: '#f6a626', stability: 0.6,
        },
      ],
    },
  },

  // === Pointillist — Timbral Constellations ===
  {
    id: 'preset-klangfarben',
    name: 'Klangfarben',
    description: 'Pointillist timbral constellations — each layer a different oscillator color',
    tags: ['ambient', 'generative', 'spectral'],
    scene: {
      bpm: 72,
      layers: [
        {
          generatorId: 'probabilistic',
          params: {
            steps: p(24, 1, 256, 1), density: p(0.18, 0, 1, 0.01, true, 0.12),
            note: p(84, 0, 127, 1, true, 0.1), velocity: p(60, 1, 127, 1, true, 0.15),
            seed: p(512, 1, 9999, 1, true, 0.5),
          },
          voice: voice('sine', { a: 10, d: 150, s: 0.2, r: 300 }, { type: 'lowpass', freq: 4000, q: 0.5 },
            { type: 'delay', time: 420, feedback: 0.3, mix: 0.25 }),
          color: '#26c8f6', stability: 0.5,
        },
        {
          generatorId: 'probabilistic',
          params: {
            steps: p(18, 1, 256, 1), density: p(0.15, 0, 1, 0.01, true, 0.1),
            note: p(55, 0, 127, 1, true, 0.08), velocity: p(70, 1, 127, 1, true, 0.12),
            seed: p(768, 1, 9999, 1, true, 0.5),
          },
          voice: voice('triangle', { a: 15, d: 200, s: 0.3, r: 400 }, { type: 'lowpass', freq: 1500, q: 1.5 },
            { type: 'delay', time: 580, feedback: 0.35, mix: 0.3 }),
          color: '#f6a626', stability: 0.5,
        },
        {
          generatorId: 'probabilistic',
          params: {
            steps: p(32, 1, 256, 1), density: p(0.1, 0, 1, 0.01, true, 0.08),
            note: p(43, 0, 127, 1, true, 0.05), velocity: p(80, 1, 127, 1, true, 0.1),
            seed: p(1024, 1, 9999, 1, true, 0.5),
          },
          voice: voice('square', { a: 5, d: 100, s: 0.15, r: 200 }, { type: 'lowpass', freq: 700, q: 4.0 },
            { type: 'delay', time: 333, feedback: 0.25, mix: 0.2 }),
          color: '#f626c8', stability: 0.45,
        },
      ],
    },
  },

  // === Meditative — Pendulum Music ===
  {
    id: 'preset-pendulum-music',
    name: 'Pendulum Music',
    description: 'Three Euclidean pendulums at 8/12/16 steps slowly rotating against each other',
    tags: ['minimal', 'meditative', 'phasing'],
    scene: {
      bpm: 96,
      layers: [
        {
          generatorId: 'euclidean',
          params: {
            steps: p(8, 1, 256, 1), pulses: p(3, 0, 64, 1),
            rotation: p(0, 0, 255, 1, true, 0.1), note: p(60, 0, 127, 1), velocity: p(90, 1, 127, 1),
          },
          voice: voice('triangle', { a: 10, d: 200, s: 0.4, r: 400 }, { type: 'lowpass', freq: 1200, q: 1.0 },
            { type: 'delay', time: 625, feedback: 0.4, mix: 0.3 }),
          color: '#4af626', stability: 0.88,
        },
        {
          generatorId: 'euclidean',
          params: {
            steps: p(12, 1, 256, 1), pulses: p(5, 0, 64, 1),
            rotation: p(0, 0, 255, 1, true, 0.12), note: p(67, 0, 127, 1), velocity: p(80, 1, 127, 1),
          },
          voice: voice('sine', { a: 15, d: 250, s: 0.45, r: 500 }, { type: 'lowpass', freq: 1600, q: 0.7 },
            { type: 'delay', time: 500, feedback: 0.35, mix: 0.25 }),
          color: '#26c8f6', stability: 0.85,
        },
        {
          generatorId: 'euclidean',
          params: {
            steps: p(16, 1, 256, 1), pulses: p(7, 0, 64, 1),
            rotation: p(0, 0, 255, 1, true, 0.15), note: p(72, 0, 127, 1), velocity: p(70, 1, 127, 1),
          },
          voice: voice('sine', { a: 20, d: 300, s: 0.5, r: 600 }, { type: 'lowpass', freq: 2000, q: 0.5 },
            { type: 'delay', time: 375, feedback: 0.3, mix: 0.2 }),
          color: '#f6a626', stability: 0.82,
        },
      ],
    },
  },
];
