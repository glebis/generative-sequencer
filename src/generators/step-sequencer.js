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
      position, note, velocity, probability: 1.0,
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
