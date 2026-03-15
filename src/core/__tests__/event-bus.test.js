import { describe, it, expect, vi } from 'vitest';
import { EventBus } from '../event-bus.js';

describe('EventBus', () => {
  it('calls subscriber when event is emitted', () => {
    const bus = new EventBus();
    const fn = vi.fn();
    bus.on('test', fn);
    bus.emit('test', { value: 42 });
    expect(fn).toHaveBeenCalledWith({ value: 42 });
  });

  it('supports multiple subscribers', () => {
    const bus = new EventBus();
    const fn1 = vi.fn();
    const fn2 = vi.fn();
    bus.on('test', fn1);
    bus.on('test', fn2);
    bus.emit('test', 'data');
    expect(fn1).toHaveBeenCalledWith('data');
    expect(fn2).toHaveBeenCalledWith('data');
  });

  it('unsubscribes via returned function', () => {
    const bus = new EventBus();
    const fn = vi.fn();
    const off = bus.on('test', fn);
    off();
    bus.emit('test', 'data');
    expect(fn).not.toHaveBeenCalled();
  });

  it('does not throw when emitting without subscribers', () => {
    const bus = new EventBus();
    expect(() => bus.emit('nothing', {})).not.toThrow();
  });
});
