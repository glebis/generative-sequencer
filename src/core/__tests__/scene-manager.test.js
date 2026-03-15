import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SceneManager } from '../scene-manager.js';
import { EventBus } from '../event-bus.js';

describe('SceneManager', () => {
  let bus, sm;

  beforeEach(() => {
    bus = new EventBus();
    sm = new SceneManager(bus);
  });

  it('creates a scene with default structure', () => {
    const scene = sm.createScene('Test');
    expect(scene.name).toBe('Test');
    expect(scene.bpm).toBe(120);
    expect(scene.layers).toEqual([]);
    expect(scene.id).toMatch(/^scene-/);
  });

  it('sets the first created scene as active', () => {
    const scene = sm.createScene('First');
    expect(sm.getActiveScene()).toBe(scene);
  });

  it('switches active scene and emits event', () => {
    const s1 = sm.createScene('A');
    const s2 = sm.createScene('B');
    const fn = vi.fn();
    bus.on('scene:switch', fn);
    sm.setActiveScene(s2.id);
    expect(sm.getActiveScene()).toBe(s2);
    expect(fn).toHaveBeenCalledWith({ prev: s1, next: s2 });
  });

  it('adds a layer to active scene', () => {
    sm.createScene('Test');
    const layer = sm.addLayer({
      generatorId: 'euclidean',
      params: { steps: 16, pulses: 5 },
      color: '#4af626',
    });
    expect(layer.id).toMatch(/^layer-/);
    expect(sm.getActiveScene().layers).toHaveLength(1);
  });

  it('removes a layer from active scene', () => {
    sm.createScene('Test');
    const layer = sm.addLayer({ generatorId: 'euclidean', params: {}, color: '#fff' });
    sm.removeLayer(layer.id);
    expect(sm.getActiveScene().layers).toHaveLength(0);
  });

  it('updates a layer', () => {
    sm.createScene('Test');
    const layer = sm.addLayer({ generatorId: 'euclidean', params: {}, color: '#fff' });
    sm.updateLayer(layer.id, { muted: true });
    expect(sm.getLayer(layer.id).muted).toBe(true);
  });

  it('returns all scenes', () => {
    sm.createScene('A');
    sm.createScene('B');
    expect(sm.getScenes()).toHaveLength(2);
  });

  it('serializes and deserializes to JSON', () => {
    sm.createScene('Saved');
    sm.addLayer({ generatorId: 'euclidean', params: { steps: 16 }, color: '#ff0' });
    const json = sm.serialize();
    const sm2 = new SceneManager(bus);
    sm2.deserialize(json);
    expect(sm2.getScenes()).toHaveLength(1);
    expect(sm2.getActiveScene().layers).toHaveLength(1);
  });
});
