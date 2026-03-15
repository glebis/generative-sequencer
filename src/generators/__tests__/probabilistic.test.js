import { describe, it, expect } from 'vitest';
import prob from '../probabilistic.js';

describe('Probabilistic Generator', () => {
  it('exports id, name, params, generate', () => {
    expect(prob.id).toBe('probabilistic');
    expect(typeof prob.generate).toBe('function');
  });

  it('generates steps for all positions with probability', () => {
    const steps = prob.generate({
      steps: { value: 8 }, density: { value: 0.5 },
      note: { value: 60 }, velocity: { value: 100 }, seed: { value: 42 },
    });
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
