import { describe, it, expect } from 'vitest';
import { mutateParams, chaosPerturb } from '../mutation-engine.js';

describe('Param Locking', () => {
  it('mutateParams skips locked params', () => {
    const params = {
      pulses: { value: 5, min: 1, max: 16, step: 1, mutatable: true, drift: 1.0, locked: true },
      rotation: { value: 3, min: 0, max: 15, step: 1, mutatable: true, drift: 1.0 },
    };
    for (let i = 0; i < 50; i++) {
      const result = mutateParams(params, 0);
      expect(result.pulses.value).toBe(5); // locked — never changes
    }
  });

  it('chaosPerturb skips locked params', () => {
    const params = {
      val: { value: 8, min: 1, max: 16, step: 1, mutatable: true, drift: 0.5, locked: true },
    };
    const result = chaosPerturb(params, 1.0);
    expect(result.val.value).toBe(8);
  });

  it('unlocked params still mutate normally', () => {
    const params = {
      val: { value: 8, min: 1, max: 16, step: 1, mutatable: true, drift: 1.0, locked: false },
    };
    let changed = false;
    for (let i = 0; i < 50; i++) {
      if (mutateParams(params, 0).val.value !== 8) { changed = true; break; }
    }
    expect(changed).toBe(true);
  });
});
