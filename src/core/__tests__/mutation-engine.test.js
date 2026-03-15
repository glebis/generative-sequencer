import { describe, it, expect } from 'vitest';
import { mutateParams } from '../mutation-engine.js';

describe('Mutation Engine', () => {
  const baseParams = {
    pulses:   { value: 5, min: 1, max: 16, step: 1, mutatable: true, drift: 0.1 },
    rotation: { value: 0, min: 0, max: 15, step: 1, mutatable: true, drift: 0.3 },
    steps:    { value: 16, min: 1, max: 256, step: 1, mutatable: false },
  };

  it('returns unchanged params at stability=1', () => {
    const result = mutateParams(baseParams, 1.0);
    expect(result.pulses.value).toBe(5);
    expect(result.rotation.value).toBe(0);
    expect(result.steps.value).toBe(16);
  });

  it('does not mutate params with mutatable=false', () => {
    const result = mutateParams(baseParams, 0.0);
    expect(result.steps.value).toBe(16);
  });

  it('mutates params at stability=0', () => {
    let anyChanged = false;
    for (let i = 0; i < 50; i++) {
      const result = mutateParams(baseParams, 0.0);
      if (result.pulses.value !== 5 || result.rotation.value !== 0) {
        anyChanged = true;
        break;
      }
    }
    expect(anyChanged).toBe(true);
  });

  it('clamps values to min/max', () => {
    const edgeParams = {
      val: { value: 16, min: 1, max: 16, step: 1, mutatable: true, drift: 1.0 },
    };
    for (let i = 0; i < 100; i++) {
      const result = mutateParams(edgeParams, 0.0);
      expect(result.val.value).toBeGreaterThanOrEqual(1);
      expect(result.val.value).toBeLessThanOrEqual(16);
    }
  });

  it('snaps to step increments', () => {
    const intParams = {
      val: { value: 8, min: 0, max: 100, step: 5, mutatable: true, drift: 0.5 },
    };
    for (let i = 0; i < 50; i++) {
      const result = mutateParams(intParams, 0.0);
      expect(result.val.value % 5).toBe(0);
    }
  });
});
