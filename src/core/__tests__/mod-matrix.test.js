import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ModMatrix } from '../mod-matrix.js';
import { EventBus } from '../event-bus.js';

describe('ModMatrix', () => {
  let bus;
  let matrix;

  beforeEach(() => {
    bus = new EventBus();
    matrix = new ModMatrix(bus);
  });

  const baseMapping = {
    id: 'map-1',
    source: { channel: 'phone-accel', param: 'tilt-x' },
    target: 'layers.0.params.density',
    range: [0.1, 0.9],
    curve: 'linear',
    invert: false,
    smoothing: 0,
    active: true,
  };

  it('adds a mapping', () => {
    matrix.addMapping(baseMapping);
    expect(matrix.getMappings()).toHaveLength(1);
    expect(matrix.getMappings()[0].id).toBe('map-1');
  });

  it('removes a mapping by id', () => {
    matrix.addMapping(baseMapping);
    matrix.removeMapping('map-1');
    expect(matrix.getMappings()).toHaveLength(0);
  });

  it('toggles a mapping active state', () => {
    matrix.addMapping(baseMapping);
    matrix.toggleMapping('map-1');
    expect(matrix.getMappings()[0].active).toBe(false);
    matrix.toggleMapping('map-1');
    expect(matrix.getMappings()[0].active).toBe(true);
  });

  it('applies linear mapping with range', () => {
    matrix.addMapping(baseMapping);
    const fn = vi.fn();
    bus.on('mod:update', fn);

    // Input 0.5 -> linear map to [0.1, 0.9] -> 0.5
    bus.emit('input:phone-accel:tilt-x', { value: 0.5, timestamp: Date.now() });

    expect(fn).toHaveBeenCalledWith({
      targetPath: 'layers.0.params.density',
      value: expect.closeTo(0.5, 5),
      mappingId: 'map-1',
    });
  });

  it('maps input 0 to range min and input 1 to range max', () => {
    matrix.addMapping(baseMapping);
    const fn = vi.fn();
    bus.on('mod:update', fn);

    bus.emit('input:phone-accel:tilt-x', { value: 0, timestamp: Date.now() });
    expect(fn).toHaveBeenCalledWith({
      targetPath: 'layers.0.params.density',
      value: expect.closeTo(0.1, 5),
      mappingId: 'map-1',
    });

    bus.emit('input:phone-accel:tilt-x', { value: 1, timestamp: Date.now() });
    expect(fn).toHaveBeenCalledWith({
      targetPath: 'layers.0.params.density',
      value: expect.closeTo(0.9, 5),
      mappingId: 'map-1',
    });
  });

  it('applies exponential curve', () => {
    matrix.addMapping({ ...baseMapping, id: 'exp-1', curve: 'exponential', range: [0, 1] });
    const fn = vi.fn();
    bus.on('mod:update', fn);

    // Exponential: value^2 for input 0.5 -> 0.25
    bus.emit('input:phone-accel:tilt-x', { value: 0.5, timestamp: Date.now() });
    expect(fn).toHaveBeenCalledWith({
      targetPath: 'layers.0.params.density',
      value: expect.closeTo(0.25, 5),
      mappingId: 'exp-1',
    });
  });

  it('applies logarithmic curve', () => {
    matrix.addMapping({ ...baseMapping, id: 'log-1', curve: 'logarithmic', range: [0, 1] });
    const fn = vi.fn();
    bus.on('mod:update', fn);

    // Logarithmic: sqrt(value) for input 0.25 -> 0.5
    bus.emit('input:phone-accel:tilt-x', { value: 0.25, timestamp: Date.now() });
    expect(fn).toHaveBeenCalledWith({
      targetPath: 'layers.0.params.density',
      value: expect.closeTo(0.5, 5),
      mappingId: 'log-1',
    });
  });

  it('inverts value when invert is true', () => {
    matrix.addMapping({ ...baseMapping, id: 'inv-1', invert: true, range: [0, 1] });
    const fn = vi.fn();
    bus.on('mod:update', fn);

    bus.emit('input:phone-accel:tilt-x', { value: 0.8, timestamp: Date.now() });
    expect(fn).toHaveBeenCalledWith({
      targetPath: 'layers.0.params.density',
      value: expect.closeTo(0.2, 5),
      mappingId: 'inv-1',
    });
  });

  it('applies smoothing (value approaches target over multiple updates)', () => {
    matrix.addMapping({ ...baseMapping, id: 'smooth-1', smoothing: 0.9, range: [0, 1] });
    const fn = vi.fn();
    bus.on('mod:update', fn);

    // First input: smoothed output should be closer to 0 than to 1
    bus.emit('input:phone-accel:tilt-x', { value: 1.0, timestamp: Date.now() });
    const firstValue = fn.mock.calls[0][0].value;
    expect(firstValue).toBeLessThan(0.5); // heavily smoothed, should lag behind

    // Repeated inputs push it closer
    for (let i = 0; i < 20; i++) {
      bus.emit('input:phone-accel:tilt-x', { value: 1.0, timestamp: Date.now() });
    }
    const lastValue = fn.mock.calls[fn.mock.calls.length - 1][0].value;
    expect(lastValue).toBeGreaterThan(firstValue);
    expect(lastValue).toBeGreaterThan(0.8); // should be close to 1 after many iterations
  });

  it('does not emit for inactive mappings', () => {
    matrix.addMapping({ ...baseMapping, active: false });
    const fn = vi.fn();
    bus.on('mod:update', fn);

    bus.emit('input:phone-accel:tilt-x', { value: 0.5, timestamp: Date.now() });
    expect(fn).not.toHaveBeenCalled();
  });

  it('serializes and deserializes mappings', () => {
    matrix.addMapping(baseMapping);
    matrix.addMapping({ ...baseMapping, id: 'map-2', target: 'layers.1.params.rate' });

    const json = matrix.serialize();
    const parsed = JSON.parse(json);
    expect(parsed).toHaveLength(2);

    const matrix2 = new ModMatrix(bus);
    matrix2.deserialize(json);
    expect(matrix2.getMappings()).toHaveLength(2);
    expect(matrix2.getMappings()[0].id).toBe('map-1');
    expect(matrix2.getMappings()[1].target).toBe('layers.1.params.rate');
  });

  it('subscribes to the correct event for each mapping source', () => {
    const fn = vi.fn();
    bus.on('mod:update', fn);

    matrix.addMapping({
      ...baseMapping,
      id: 'other-src',
      source: { channel: 'midi', param: 'cc1' },
    });

    // Should NOT trigger from phone-accel
    bus.emit('input:phone-accel:tilt-x', { value: 0.5, timestamp: Date.now() });
    expect(fn).not.toHaveBeenCalled();

    // Should trigger from midi:cc1
    bus.emit('input:midi:cc1', { value: 0.5, timestamp: Date.now() });
    expect(fn).toHaveBeenCalled();
  });

  it('cleans up subscriptions when mapping is removed', () => {
    matrix.addMapping(baseMapping);
    matrix.removeMapping('map-1');

    const fn = vi.fn();
    bus.on('mod:update', fn);

    bus.emit('input:phone-accel:tilt-x', { value: 0.5, timestamp: Date.now() });
    expect(fn).not.toHaveBeenCalled();
  });
});
