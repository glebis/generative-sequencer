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
      const raw = rng();
      const probability = Math.min(1, Math.max(0, raw * density * 2));
      result.push({ position: i, note, velocity, probability });
    }
    return result;
  },

  actions: [
    { label: 'Reseed', apply: (p) => ({ ...p, seed: { ...p.seed, value: Math.floor(Math.random() * 9999) + 1 } }) },
    { label: 'Increase density', apply: (p) => ({ ...p, density: { ...p.density, value: Math.min(1, p.density.value + 0.1) } }) },
    { label: 'Decrease density', apply: (p) => ({ ...p, density: { ...p.density, value: Math.max(0, p.density.value - 0.1) } }) },
  ],
};
