function bjorklund(steps, pulses) {
  if (pulses >= steps) return new Array(steps).fill(true);
  if (pulses <= 0) return new Array(steps).fill(false);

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
        result.push({ position: pos, note, velocity, probability: 1.0 });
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
