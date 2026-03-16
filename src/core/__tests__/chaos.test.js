import { describe, it, expect } from 'vitest';
import { chaosPerturb } from '../mutation-engine.js';

describe('Chaos Perturb', () => {
  it('perturbs all mutatable params', () => {
    const params = {
      pulses: { value: 5, min: 1, max: 16, step: 1, mutatable: true, drift: 0.1 },
      steps:  { value: 16, min: 1, max: 256, step: 1, mutatable: false },
    };
    let anyChanged = false;
    for (let i = 0; i < 20; i++) {
      const result = chaosPerturb(params, 1.0);
      if (result.pulses.value !== 5) anyChanged = true;
      expect(result.steps.value).toBe(16); // non-mutatable unchanged
    }
    expect(anyChanged).toBe(true);
  });

  it('respects min/max bounds even at full intensity', () => {
    const params = {
      val: { value: 8, min: 1, max: 16, step: 1, mutatable: true, drift: 0.5 },
    };
    for (let i = 0; i < 100; i++) {
      const result = chaosPerturb(params, 1.0);
      expect(result.val.value).toBeGreaterThanOrEqual(1);
      expect(result.val.value).toBeLessThanOrEqual(16);
    }
  });

  it('intensity 0 produces no change', () => {
    const params = {
      val: { value: 8, min: 1, max: 16, step: 1, mutatable: true, drift: 0.5 },
    };
    const result = chaosPerturb(params, 0);
    expect(result.val.value).toBe(8);
  });
});
