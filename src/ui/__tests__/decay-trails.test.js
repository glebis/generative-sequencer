import { describe, it, expect } from 'vitest';

describe('Decay Trails', () => {
  it('history buffer caps at 5 entries', () => {
    const history = [];
    for (let i = 0; i < 8; i++) {
      history.unshift([{ position: i, note: 60, velocity: 100, probability: 1 }]);
      if (history.length > 5) history.pop();
    }
    expect(history).toHaveLength(5);
    expect(history[0][0].position).toBe(7); // newest
    expect(history[4][0].position).toBe(3); // oldest
  });

  it('ghost alpha increases for more recent cycles', () => {
    const historyLength = 5;
    const alphas = [];
    for (let h = historyLength - 1; h >= 0; h--) {
      const ghostAlpha = 0.03 + (0.07 * (historyLength - h) / historyLength);
      alphas.push(ghostAlpha);
    }
    // Oldest should be dimmest, newest should be brightest
    expect(alphas[0]).toBeLessThan(alphas[alphas.length - 1]);
    expect(alphas[0]).toBeCloseTo(0.044, 2);
    expect(alphas[alphas.length - 1]).toBeCloseTo(0.1, 2);
  });
});
