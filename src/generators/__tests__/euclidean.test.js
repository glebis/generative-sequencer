import { describe, it, expect } from 'vitest';
import euclidean from '../euclidean.js';

describe('Euclidean Generator', () => {
  it('exports id, name, params, generate', () => {
    expect(euclidean.id).toBe('euclidean');
    expect(typeof euclidean.generate).toBe('function');
    expect(euclidean.params.steps).toBeDefined();
    expect(euclidean.params.pulses).toBeDefined();
  });

  it('generates correct number of active steps', () => {
    const steps = euclidean.generate({
      steps: { value: 8 }, pulses: { value: 3 }, rotation: { value: 0 },
      note: { value: 60 }, velocity: { value: 100 },
    });
    expect(steps).toHaveLength(3);
  });

  it('distributes pulses as evenly as possible', () => {
    const steps = euclidean.generate({
      steps: { value: 8 }, pulses: { value: 3 }, rotation: { value: 0 },
      note: { value: 60 }, velocity: { value: 100 },
    });
    const positions = steps.map(s => s.position);
    expect(positions).toEqual([1, 4, 7]);
  });

  it('applies rotation offset', () => {
    const steps = euclidean.generate({
      steps: { value: 8 }, pulses: { value: 3 }, rotation: { value: 1 },
      note: { value: 60 }, velocity: { value: 100 },
    });
    const positions = steps.map(s => s.position);
    expect(positions).toEqual([0, 2, 5]);
  });

  it('assigns note and velocity from params', () => {
    const steps = euclidean.generate({
      steps: { value: 4 }, pulses: { value: 1 }, rotation: { value: 0 },
      note: { value: 72 }, velocity: { value: 90 },
    });
    expect(steps[0].note).toBe(72);
    expect(steps[0].velocity).toBe(90);
    expect(steps[0].probability).toBe(1.0);
  });

  it('handles pulses equal to steps', () => {
    const steps = euclidean.generate({
      steps: { value: 4 }, pulses: { value: 4 }, rotation: { value: 0 },
      note: { value: 60 }, velocity: { value: 100 },
    });
    expect(steps).toHaveLength(4);
  });

  it('handles 0 pulses', () => {
    const steps = euclidean.generate({
      steps: { value: 8 }, pulses: { value: 0 }, rotation: { value: 0 },
      note: { value: 60 }, velocity: { value: 100 },
    });
    expect(steps).toHaveLength(0);
  });
});
