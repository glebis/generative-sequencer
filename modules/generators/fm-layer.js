const FMLayer = {
  id: "fm-layer",
  name: "FM Layer",

  params: {
    steps: {
      value: 16,
      min: 1,
      max: 64,
      step: 1,
      mutatable: false,
      drift: 0,
    },
    note: {
      value: 14,
      min: 0,
      max: 127,
      step: 1,
      mutatable: true,
      drift: 0,
    },
    velocity: {
      value: 100,
      min: 1,
      max: 127,
      step: 1,
      mutatable: true,
      drift: 5,
    },
    density: {
      value: 0.75,
      min: 0,
      max: 1,
      step: 0.01,
      mutatable: true,
      drift: 0.05,
    },
    probability: {
      value: 1.0,
      min: 0,
      max: 1,
      step: 0.01,
      mutatable: true,
      drift: 0.05,
    },
    modulationDepth: {
      value: 3.0,
      min: 0,
      max: 20,
      step: 0.1,
      mutatable: true,
      drift: 0.5,
    },
    modulationRatio: {
      value: 2.0,
      min: 0.25,
      max: 16,
      step: 0.25,
      mutatable: true,
      drift: 0.25,
    },
    euclideanPulses: {
      value: 8,
      min: 0,
      max: 64,
      step: 1,
      mutatable: true,
      drift: 1,
    },
    euclideanOffset: {
      value: 0,
      min: 0,
      max: 63,
      step: 1,
      mutatable: true,
      drift: 1,
    },
  },

  generate(params) {
    const steps = Math.round(params.steps.value);
    const note = Math.round(params.note.value);
    const velocity = Math.round(params.velocity.value);
    const density = params.density.value;
    const probability = params.probability.value;
    const modulationDepth = params.modulationDepth.value;
    const modulationRatio = params.modulationRatio.value;
    const pulses = Math.min(Math.round(params.euclideanPulses.value), steps);
    const offset = Math.round(params.euclideanOffset.value) % steps;

    // Bjorklund / Euclidean rhythm generator
    function euclidean(pulses, steps, offset) {
      if (pulses <= 0) return new Array(steps).fill(false);
      if (pulses >= steps) return new Array(steps).fill(true);

      let pattern = [];
      let counts = [];
      let remainders = [];

      let divisor = steps - pulses;
      remainders.push(pulses);
      let level = 0;

      while (true) {
        counts.push(Math.floor(divisor / remainders[level]));
        remainders.push(divisor % remainders[level]);
        divisor = remainders[level];
        level++;
        if (remainders[level] <= 1) break;
      }
      counts.push(divisor);

      function build(level) {
        if (level === -1) {
          pattern.push(false);
        } else if (level === -2) {
          pattern.push(true);
        } else {
          for (let i = 0; i < counts[level]; i++) build(level - 1);
          if (remainders[level] !== 0) build(level - 2);
        }
      }

      build(level);

      // rotate by offset
      const rotated = [
        ...pattern.slice(offset % pattern.length),
        ...pattern.slice(0, offset % pattern.length),
      ];
      return rotated;
    }

    const euclidPattern = euclidean(pulses, steps, offset);

    // FM-inspired velocity shaping using modulation parameters
    // LFO-style modulation over step index: simulates timbral accent rhythm
    function fmVelocityShape(stepIndex, totalSteps, depth, ratio) {
      const phase = (stepIndex / totalSteps) * 2 * Math.PI * ratio;
      const mod = Math.sin(phase) * depth;
      return mod;
    }

    const result = [];

    for (let i = 0; i < steps; i++) {
      const inPattern = euclidPattern[i];

      // density gate: skip some steps even if in euclidean pattern
      if (inPattern && Math.random() < density) {
        const velMod = fmVelocityShape(i, steps, modulationDepth, modulationRatio);
        const rawVel = velocity + velMod * 4;
        const clampedVel = Math.max(1, Math.min(127, Math.round(rawVel)));

        result.push({
          position: i / steps,
          note,
          velocity: clampedVel,
          probability,
        });
      }
    }

    return result;
  },
};

export default FMLayer;