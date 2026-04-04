import { describe, it, expect, vi, beforeEach } from 'vitest';
import { InputReceiver } from '../input-receiver.js';
import { EventBus } from '../../core/event-bus.js';

describe('InputReceiver', () => {
  let bus;
  let receiver;

  beforeEach(() => {
    bus = new EventBus();
    receiver = new InputReceiver(bus);
  });

  it('registers a channel', () => {
    receiver.registerChannel('phone-accel');
    expect(receiver.getChannels()).toContain('phone-accel');
  });

  it('unregisters a channel and clears its values', () => {
    receiver.registerChannel('phone-accel');
    receiver.handleMessage({
      type: 'external-input',
      channel: 'phone-accel',
      param: 'tilt-x',
      value: 0.5,
    });
    receiver.unregisterChannel('phone-accel');
    expect(receiver.getChannels()).not.toContain('phone-accel');
    expect(receiver.getValue('phone-accel', 'tilt-x')).toBeUndefined();
  });

  it('tracks last-known values per channel/param', () => {
    receiver.registerChannel('phone-accel');
    receiver.handleMessage({
      type: 'external-input',
      channel: 'phone-accel',
      param: 'tilt-x',
      value: 0.73,
    });
    expect(receiver.getValue('phone-accel', 'tilt-x')).toBeCloseTo(0.73);
  });

  it('clamps values below 0 to 0', () => {
    receiver.registerChannel('sensor');
    receiver.handleMessage({
      type: 'external-input',
      channel: 'sensor',
      param: 'raw',
      value: -0.5,
    });
    expect(receiver.getValue('sensor', 'raw')).toBe(0);
  });

  it('clamps values above 1 to 1', () => {
    receiver.registerChannel('sensor');
    receiver.handleMessage({
      type: 'external-input',
      channel: 'sensor',
      param: 'raw',
      value: 2.3,
    });
    expect(receiver.getValue('sensor', 'raw')).toBe(1);
  });

  it('emits correct bus events on valid message', () => {
    receiver.registerChannel('phone-accel');
    const fn = vi.fn();
    bus.on('input:phone-accel:tilt-x', fn);

    receiver.handleMessage({
      type: 'external-input',
      channel: 'phone-accel',
      param: 'tilt-x',
      value: 0.42,
    });

    expect(fn).toHaveBeenCalledWith({ value: 0.42, timestamp: expect.any(Number) });
  });

  it('ignores messages with wrong type', () => {
    receiver.registerChannel('phone-accel');
    const fn = vi.fn();
    bus.on('input:phone-accel:tilt-x', fn);

    receiver.handleMessage({
      type: 'something-else',
      channel: 'phone-accel',
      param: 'tilt-x',
      value: 0.5,
    });

    expect(fn).not.toHaveBeenCalled();
  });

  it('ignores messages for unregistered channels', () => {
    const fn = vi.fn();
    bus.on('input:unknown:val', fn);

    receiver.handleMessage({
      type: 'external-input',
      channel: 'unknown',
      param: 'val',
      value: 0.5,
    });

    expect(fn).not.toHaveBeenCalled();
  });

  it('handles malformed messages without throwing', () => {
    receiver.registerChannel('ch');
    expect(() => receiver.handleMessage(null)).not.toThrow();
    expect(() => receiver.handleMessage({})).not.toThrow();
    expect(() => receiver.handleMessage({ type: 'external-input' })).not.toThrow();
    expect(() => receiver.handleMessage({ type: 'external-input', channel: 'ch' })).not.toThrow();
    expect(() => receiver.handleMessage({ type: 'external-input', channel: 'ch', param: 'p', value: 'not-a-number' })).not.toThrow();
  });

  it('rejects non-numeric values silently', () => {
    receiver.registerChannel('ch');
    const fn = vi.fn();
    bus.on('input:ch:p', fn);

    receiver.handleMessage({
      type: 'external-input',
      channel: 'ch',
      param: 'p',
      value: 'abc',
    });

    expect(fn).not.toHaveBeenCalled();
    expect(receiver.getValue('ch', 'p')).toBeUndefined();
  });

  it('uses provided timestamp when present', () => {
    receiver.registerChannel('ch');
    const fn = vi.fn();
    bus.on('input:ch:p', fn);

    receiver.handleMessage({
      type: 'external-input',
      channel: 'ch',
      param: 'p',
      value: 0.5,
      timestamp: 9999,
    });

    expect(fn).toHaveBeenCalledWith({ value: 0.5, timestamp: 9999 });
  });

  it('auto-registers channel on BroadcastChannel message', () => {
    // Simulate BroadcastChannel by calling handleMessage with auto-register flag
    receiver.handleMessage({
      type: 'external-input',
      channel: 'broadcast-src',
      param: 'val',
      value: 0.8,
    }, { autoRegister: true });

    expect(receiver.getChannels()).toContain('broadcast-src');
    expect(receiver.getValue('broadcast-src', 'val')).toBeCloseTo(0.8);
  });

  it('getAllValues returns a snapshot of all channel/param values', () => {
    receiver.registerChannel('a');
    receiver.registerChannel('b');
    receiver.handleMessage({ type: 'external-input', channel: 'a', param: 'x', value: 0.1 });
    receiver.handleMessage({ type: 'external-input', channel: 'a', param: 'y', value: 0.2 });
    receiver.handleMessage({ type: 'external-input', channel: 'b', param: 'z', value: 0.3 });

    const all = receiver.getAllValues();
    expect(all).toEqual({
      a: { x: 0.1, y: 0.2 },
      b: { z: 0.3 },
    });
  });
});
