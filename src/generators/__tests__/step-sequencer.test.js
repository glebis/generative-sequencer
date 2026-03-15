import { describe, it, expect } from 'vitest';
import stepSeq from '../step-sequencer.js';

describe('Step Sequencer Generator', () => {
  it('exports id, name, params, generate', () => {
    expect(stepSeq.id).toBe('step-sequencer');
    expect(typeof stepSeq.generate).toBe('function');
  });

  it('returns steps matching the pattern', () => {
    const steps = stepSeq.generate({
      steps: { value: 8 }, pattern: { value: '0,2,4,6' },
      note: { value: 60 }, velocity: { value: 100 },
    });
    expect(steps).toHaveLength(4);
    expect(steps.map(s => s.position)).toEqual([0, 2, 4, 6]);
  });

  it('returns empty array for empty pattern', () => {
    const steps = stepSeq.generate({
      steps: { value: 8 }, pattern: { value: '' },
      note: { value: 60 }, velocity: { value: 100 },
    });
    expect(steps).toHaveLength(0);
  });

  it('clamps positions to step count', () => {
    const steps = stepSeq.generate({
      steps: { value: 4 }, pattern: { value: '0,1,5,10' },
      note: { value: 60 }, velocity: { value: 100 },
    });
    expect(steps.map(s => s.position)).toEqual([0, 1]);
  });
});
