/**
 * Built-in presets inspired by minimalist and algorithmic composers.
 * Each preset is a complete scene snapshot.
 */

const p = (value, min, max, step, mutatable, drift) => ({ value, min, max, step, mutatable, drift: drift || 0 });

export const builtInPresets = [
  // --- Steve Reich-inspired ---
  {
    id: 'preset-phase-shift',
    name: 'Phase Shift',
    description: 'Two identical patterns that slowly drift apart — inspired by phasing techniques',
    tags: ['minimal', 'phasing', 'reich'],
    scene: {
      bpm: 138,
      layers: [
        {
          generatorId: 'euclidean',
          params: {
            steps: p(12, 1, 256, 1, false), pulses: p(7, 0, 64, 1, true, 0.02),
            rotation: p(0, 0, 255, 1, true, 0.01), note: p(64, 0, 127, 1, false), velocity: p(100, 1, 127, 1, false),
          },
          voice: { mode: 'compact', preset: { oscType: 'sine', adsr: { a: 3, d: 80, s: 0.3, r: 150 }, filter: { type: 'lowpass', freq: 2000, q: 1.5 }, effect: { type: 'delay', time: 200, feedback: 0.15, mix: 0.1 } } },
          color: '#4af626', stability: 0.98,
        },
        {
          generatorId: 'euclidean',
          params: {
            steps: p(12, 1, 256, 1, false), pulses: p(7, 0, 64, 1, true, 0.02),
            rotation: p(1, 0, 255, 1, true, 0.08), note: p(76, 0, 127, 1, false), velocity: p(85, 1, 127, 1, false),
          },
          voice: { mode: 'compact', preset: { oscType: 'sine', adsr: { a: 3, d: 80, s: 0.3, r: 150 }, filter: { type: 'lowpass', freq: 3000, q: 1.2 }, effect: { type: 'delay', time: 200, feedback: 0.15, mix: 0.1 } } },
          color: '#26f6c8', stability: 0.85,
        },
      ],
    },
  },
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
            steps: p(12, 1, 256, 1, false), pulses: p(8, 0, 64, 1, false),
            rotation: p(0, 0, 255, 1, false), note: p(72, 0, 127, 1, false), velocity: p(110, 1, 127, 1, false),
          },
          voice: { mode: 'compact', preset: { oscType: 'square', adsr: { a: 1, d: 20, s: 0, r: 15 }, filter: { type: 'bandpass', freq: 3000, q: 6 }, effect: { type: 'none' } } },
          color: '#f6a626', stability: 1.0,
        },
        {
          generatorId: 'euclidean',
          params: {
            steps: p(12, 1, 256, 1, false), pulses: p(8, 0, 64, 1, false),
            rotation: p(0, 0, 255, 1, true, 0.4), note: p(67, 0, 127, 1, false), velocity: p(90, 1, 127, 1, false),
          },
          voice: { mode: 'compact', preset: { oscType: 'square', adsr: { a: 1, d: 25, s: 0, r: 20 }, filter: { type: 'bandpass', freq: 2200, q: 5 }, effect: { type: 'none' } } },
          color: '#f66626', stability: 0.6,
        },
      ],
    },
  },

  // --- Philip Glass-inspired ---
  {
    id: 'preset-additive-arpeggios',
    name: 'Additive Arpeggios',
    description: 'Layered repeating figures that build in complexity — Glass-like additive process',
    tags: ['minimal', 'melodic', 'glass'],
    scene: {
      bpm: 144,
      layers: [
        {
          generatorId: 'step-sequencer',
          params: {
            steps: p(8, 1, 256, 1, false), pattern: p('0,2,4,5', 0, 0, 1, false),
            note: p(48, 0, 127, 1, false), velocity: p(100, 1, 127, 1, false),
          },
          voice: { mode: 'compact', preset: { oscType: 'triangle', adsr: { a: 5, d: 200, s: 0.5, r: 300 }, filter: { type: 'lowpass', freq: 600, q: 1.5 }, effect: { type: 'delay', time: 250, feedback: 0.2, mix: 0.15 } } },
          color: '#2680f6', stability: 1.0,
        },
        {
          generatorId: 'step-sequencer',
          params: {
            steps: p(12, 1, 256, 1, false), pattern: p('0,2,3,5,7,8', 0, 0, 1, false),
            note: p(60, 0, 127, 1, false), velocity: p(80, 1, 127, 1, false),
          },
          voice: { mode: 'compact', preset: { oscType: 'triangle', adsr: { a: 8, d: 150, s: 0.4, r: 250 }, filter: { type: 'lowpass', freq: 1200, q: 1.0 }, effect: { type: 'delay', time: 166, feedback: 0.25, mix: 0.2 } } },
          color: '#26c8f6', stability: 1.0,
        },
        {
          generatorId: 'step-sequencer',
          params: {
            steps: p(16, 1, 256, 1, false), pattern: p('0,3,4,7,8,11,12,15', 0, 0, 1, false),
            note: p(72, 0, 127, 1, false), velocity: p(65, 1, 127, 1, false),
          },
          voice: { mode: 'compact', preset: { oscType: 'sine', adsr: { a: 10, d: 100, s: 0.3, r: 200 }, filter: { type: 'lowpass', freq: 2500, q: 0.8 }, effect: { type: 'delay', time: 125, feedback: 0.3, mix: 0.25 } } },
          color: '#a626f6', stability: 1.0,
        },
      ],
    },
  },

  // --- Brian Eno-inspired ---
  {
    id: 'preset-ambient-drift',
    name: 'Ambient Drift',
    description: 'Sparse, slowly evolving tones with high probability variation — generative ambient',
    tags: ['ambient', 'generative', 'eno'],
    scene: {
      bpm: 60,
      layers: [
        {
          generatorId: 'probabilistic',
          params: {
            steps: p(32, 1, 256, 1, false), density: p(0.15, 0, 1, 0.01, true, 0.1),
            note: p(48, 0, 127, 1, true, 0.05), velocity: p(60, 1, 127, 1, true, 0.1), seed: p(42, 1, 9999, 1, true, 0.3),
          },
          voice: { mode: 'compact', preset: { oscType: 'sine', adsr: { a: 400, d: 800, s: 0.6, r: 1500 }, filter: { type: 'lowpass', freq: 500, q: 2 }, effect: { type: 'delay', time: 500, feedback: 0.45, mix: 0.35 } } },
          color: '#2662f6', stability: 0.3,
        },
        {
          generatorId: 'probabilistic',
          params: {
            steps: p(24, 1, 256, 1, false), density: p(0.1, 0, 1, 0.01, true, 0.08),
            note: p(67, 0, 127, 1, true, 0.08), velocity: p(45, 1, 127, 1, true, 0.1), seed: p(137, 1, 9999, 1, true, 0.5),
          },
          voice: { mode: 'compact', preset: { oscType: 'triangle', adsr: { a: 600, d: 1000, s: 0.5, r: 2000 }, filter: { type: 'lowpass', freq: 800, q: 1.5 }, effect: { type: 'delay', time: 700, feedback: 0.5, mix: 0.4 } } },
          color: '#6226f6', stability: 0.2,
        },
      ],
    },
  },

  // --- Terry Riley-inspired ---
  {
    id: 'preset-modal-loops',
    name: 'Modal Loops',
    description: 'Overlapping loops of different lengths in a modal framework — In C meets the sequencer',
    tags: ['minimal', 'modal', 'riley'],
    scene: {
      bpm: 108,
      layers: [
        {
          generatorId: 'euclidean',
          params: {
            steps: p(7, 1, 256, 1, false), pulses: p(4, 0, 64, 1, true, 0.05),
            rotation: p(0, 0, 255, 1, true, 0.1), note: p(60, 0, 127, 1, false), velocity: p(90, 1, 127, 1, false),
          },
          voice: { mode: 'compact', preset: { oscType: 'triangle', adsr: { a: 10, d: 200, s: 0.4, r: 400 }, filter: { type: 'lowpass', freq: 1000, q: 2 }, effect: { type: 'delay', time: 280, feedback: 0.3, mix: 0.2 } } },
          color: '#f6c826', stability: 0.8,
        },
        {
          generatorId: 'euclidean',
          params: {
            steps: p(11, 1, 256, 1, false), pulses: p(5, 0, 64, 1, true, 0.05),
            rotation: p(0, 0, 255, 1, true, 0.15), note: p(67, 0, 127, 1, false), velocity: p(75, 1, 127, 1, false),
          },
          voice: { mode: 'compact', preset: { oscType: 'sine', adsr: { a: 15, d: 300, s: 0.5, r: 500 }, filter: { type: 'lowpass', freq: 1500, q: 1.5 }, effect: { type: 'delay', time: 350, feedback: 0.25, mix: 0.2 } } },
          color: '#f68c26', stability: 0.7,
        },
        {
          generatorId: 'step-sequencer',
          params: {
            steps: p(5, 1, 256, 1, false), pattern: p('0,2,4', 0, 0, 1, false),
            note: p(48, 0, 127, 1, false), velocity: p(100, 1, 127, 1, false),
          },
          voice: { mode: 'compact', preset: { oscType: 'triangle', adsr: { a: 5, d: 400, s: 0.3, r: 600 }, filter: { type: 'lowpass', freq: 400, q: 1 }, effect: { type: 'none' } } },
          color: '#c8f626', stability: 1.0,
        },
      ],
    },
  },

  // --- Nancarrow-inspired ---
  {
    id: 'preset-polyrhythmic-study',
    name: 'Polyrhythmic Study',
    description: 'Three layers with coprime step counts creating complex interlocking rhythms',
    tags: ['polyrhythm', 'complex', 'nancarrow'],
    scene: {
      bpm: 130,
      layers: [
        {
          generatorId: 'euclidean',
          params: {
            steps: p(7, 1, 256, 1, false), pulses: p(3, 0, 64, 1, false),
            rotation: p(0, 0, 255, 1, false), note: p(60, 0, 127, 1, false), velocity: p(100, 1, 127, 1, false),
          },
          voice: { mode: 'compact', preset: { oscType: 'square', adsr: { a: 2, d: 60, s: 0.1, r: 40 }, filter: { type: 'lowpass', freq: 1800, q: 3 }, effect: { type: 'none' } } },
          color: '#f62626', stability: 1.0,
        },
        {
          generatorId: 'euclidean',
          params: {
            steps: p(11, 1, 256, 1, false), pulses: p(5, 0, 64, 1, false),
            rotation: p(0, 0, 255, 1, false), note: p(67, 0, 127, 1, false), velocity: p(85, 1, 127, 1, false),
          },
          voice: { mode: 'compact', preset: { oscType: 'triangle', adsr: { a: 2, d: 50, s: 0.1, r: 35 }, filter: { type: 'lowpass', freq: 2500, q: 2 }, effect: { type: 'none' } } },
          color: '#f66226', stability: 1.0,
        },
        {
          generatorId: 'euclidean',
          params: {
            steps: p(13, 1, 256, 1, false), pulses: p(7, 0, 64, 1, false),
            rotation: p(0, 0, 255, 1, false), note: p(72, 0, 127, 1, false), velocity: p(70, 1, 127, 1, false),
          },
          voice: { mode: 'compact', preset: { oscType: 'sine', adsr: { a: 2, d: 40, s: 0.1, r: 30 }, filter: { type: 'lowpass', freq: 4000, q: 1.5 }, effect: { type: 'delay', time: 100, feedback: 0.1, mix: 0.08 } } },
          color: '#f6a626', stability: 1.0,
        },
      ],
    },
  },

  // --- Ryoji Ikeda-inspired ---
  {
    id: 'preset-data-pulse',
    name: 'Data Pulse',
    description: 'Ultra-minimal sine clicks and micro-rhythms — data sonification aesthetic',
    tags: ['minimal', 'pulse', 'ikeda'],
    scene: {
      bpm: 140,
      layers: [
        {
          generatorId: 'euclidean',
          params: {
            steps: p(16, 1, 256, 1, false), pulses: p(4, 0, 64, 1, false),
            rotation: p(0, 0, 255, 1, false), note: p(84, 0, 127, 1, false), velocity: p(120, 1, 127, 1, false),
          },
          voice: { mode: 'compact', preset: { oscType: 'sine', adsr: { a: 0, d: 5, s: 0, r: 3 }, filter: { type: 'highpass', freq: 4000, q: 1 }, effect: { type: 'none' } } },
          color: '#ffffff', stability: 1.0,
        },
        {
          generatorId: 'probabilistic',
          params: {
            steps: p(32, 1, 256, 1, false), density: p(0.3, 0, 1, 0.01, true, 0.2),
            note: p(96, 0, 127, 1, false), velocity: p(80, 1, 127, 1, true, 0.15), seed: p(777, 1, 9999, 1, true, 0.8),
          },
          voice: { mode: 'compact', preset: { oscType: 'sine', adsr: { a: 0, d: 2, s: 0, r: 1 }, filter: { type: 'highpass', freq: 8000, q: 0.5 }, effect: { type: 'none' } } },
          color: '#888888', stability: 0.4,
        },
        {
          generatorId: 'euclidean',
          params: {
            steps: p(4, 1, 256, 1, false), pulses: p(1, 0, 64, 1, false),
            rotation: p(0, 0, 255, 1, false), note: p(36, 0, 127, 1, false), velocity: p(110, 1, 127, 1, false),
          },
          voice: { mode: 'compact', preset: { oscType: 'sine', adsr: { a: 1, d: 100, s: 0, r: 50 }, filter: { type: 'lowpass', freq: 200, q: 4 }, effect: { type: 'none' } } },
          color: '#444444', stability: 1.0,
        },
      ],
    },
  },

  // --- Alva Noto-inspired ---
  {
    id: 'preset-micro-texture',
    name: 'Micro Texture',
    description: 'Sparse sine waves with delicate probability fields — digital quietude',
    tags: ['ambient', 'micro', 'noto'],
    scene: {
      bpm: 72,
      layers: [
        {
          generatorId: 'probabilistic',
          params: {
            steps: p(16, 1, 256, 1, false), density: p(0.2, 0, 1, 0.01, true, 0.05),
            note: p(72, 0, 127, 1, true, 0.02), velocity: p(50, 1, 127, 1, true, 0.05), seed: p(333, 1, 9999, 1, true, 0.2),
          },
          voice: { mode: 'compact', preset: { oscType: 'sine', adsr: { a: 100, d: 400, s: 0.3, r: 800 }, filter: { type: 'lowpass', freq: 1200, q: 3 }, effect: { type: 'delay', time: 400, feedback: 0.4, mix: 0.3 } } },
          color: '#c0c0c0', stability: 0.5,
        },
        {
          generatorId: 'euclidean',
          params: {
            steps: p(24, 1, 256, 1, false), pulses: p(3, 0, 64, 1, true, 0.05),
            rotation: p(0, 0, 255, 1, true, 0.1), note: p(60, 0, 127, 1, false), velocity: p(35, 1, 127, 1, false),
          },
          voice: { mode: 'compact', preset: { oscType: 'sine', adsr: { a: 200, d: 600, s: 0.4, r: 1000 }, filter: { type: 'lowpass', freq: 600, q: 2 }, effect: { type: 'delay', time: 600, feedback: 0.5, mix: 0.35 } } },
          color: '#808080', stability: 0.6,
        },
      ],
    },
  },

  // --- Autechre/IDM-inspired ---
  {
    id: 'preset-algorithmic-grid',
    name: 'Algorithmic Grid',
    description: 'Evolving patterns with aggressive mutation — machine-learning rhythms',
    tags: ['idm', 'complex', 'autechre'],
    scene: {
      bpm: 118,
      layers: [
        {
          generatorId: 'euclidean',
          params: {
            steps: p(16, 1, 256, 1, false), pulses: p(5, 0, 64, 1, true, 0.2),
            rotation: p(0, 0, 255, 1, true, 0.4), note: p(48, 0, 127, 1, true, 0.1), velocity: p(110, 1, 127, 1, true, 0.1),
          },
          voice: { mode: 'compact', preset: { oscType: 'sawtooth', adsr: { a: 1, d: 80, s: 0.1, r: 40 }, filter: { type: 'lowpass', freq: 800, q: 6 }, effect: { type: 'delay', time: 175, feedback: 0.3, mix: 0.2 } } },
          color: '#f62680', stability: 0.15,
        },
        {
          generatorId: 'probabilistic',
          params: {
            steps: p(12, 1, 256, 1, false), density: p(0.6, 0, 1, 0.01, true, 0.25),
            note: p(72, 0, 127, 1, true, 0.15), velocity: p(90, 1, 127, 1, true, 0.2), seed: p(2048, 1, 9999, 1, true, 0.6),
          },
          voice: { mode: 'compact', preset: { oscType: 'square', adsr: { a: 1, d: 30, s: 0, r: 20 }, filter: { type: 'bandpass', freq: 3000, q: 8 }, effect: { type: 'none' } } },
          color: '#8026f6', stability: 0.1,
        },
        {
          generatorId: 'euclidean',
          params: {
            steps: p(9, 1, 256, 1, false), pulses: p(4, 0, 64, 1, true, 0.15),
            rotation: p(0, 0, 255, 1, true, 0.3), note: p(60, 0, 127, 1, true, 0.08), velocity: p(75, 1, 127, 1, true, 0.1),
          },
          voice: { mode: 'compact', preset: { oscType: 'triangle', adsr: { a: 2, d: 60, s: 0.2, r: 50 }, filter: { type: 'lowpass', freq: 2000, q: 3 }, effect: { type: 'delay', time: 133, feedback: 0.2, mix: 0.15 } } },
          color: '#f626f6', stability: 0.2,
        },
      ],
    },
  },
];
