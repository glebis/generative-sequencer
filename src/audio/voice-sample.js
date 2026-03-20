/**
 * Creates a sample-based voice with ADSR envelope, biquad filter,
 * and chainable effects via EffectChain.
 *
 * Returns: { output, trigger, release, dispose, updatePreset, setBuffer, preset, chain }
 */

import { EffectChain } from './effect-chain.js';

/**
 * Migrate old preset.effect (singular) to preset.effects (array).
 */
function migratePresetEffects(preset) {
  if (preset.effects) return;
  if (preset.effect && preset.effect.type && preset.effect.type !== 'none') {
    const fx = { id: 'fx_legacy_0', type: preset.effect.type, ...preset.effect };
    // Old format used mix as 0-1, new format uses 0-100
    if (typeof fx.mix === 'number' && fx.mix <= 1) {
      fx.mix = Math.round(fx.mix * 100);
    }
    preset.effects = [fx];
  } else {
    preset.effects = [];
  }
}

export function createSampleVoice(ctx, preset, sampleBuffer) {
  migratePresetEffects(preset);

  const output = ctx.createGain();
  output.gain.value = 1.0;

  let _buffer = sampleBuffer;
  let _activeNodes = [];

  // Create effect chain
  const chain = new EffectChain(ctx);
  chain.output.connect(output);
  chain.buildFromPreset(preset.effects);

  function trigger(note, velocity, time) {
    if (!_buffer) return;
    const t = time || ctx.currentTime;
    const amp = (velocity / 127) * 0.5;
    const rootNote = preset.rootNote ?? 60;
    const playbackRate = Math.pow(2, (note - rootNote) / 12);

    const source = ctx.createBufferSource();
    source.buffer = _buffer;
    source.playbackRate.value = playbackRate;

    if (preset.loopMode === 'loop') {
      source.loop = true;
      source.loopStart = preset.loopStart ?? 0;
      source.loopEnd = (preset.loopEnd && preset.loopEnd > 0) ? preset.loopEnd : _buffer.duration;
    }

    const env = ctx.createGain();
    const a = (preset.adsr?.a ?? 0) / 1000;
    const d = (preset.adsr?.d ?? 50) / 1000;
    const s = preset.adsr?.s ?? 1.0;
    const r = (preset.adsr?.r ?? 50) / 1000;

    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(amp, t + a);
    env.gain.linearRampToValueAtTime(amp * s, t + a + d);

    const filter = ctx.createBiquadFilter();
    filter.type = preset.filter?.type ?? 'lowpass';
    filter.frequency.setValueAtTime(preset.filter?.freq ?? 20000, t);
    filter.Q.setValueAtTime(preset.filter?.q ?? 1.0, t);

    source.connect(filter);
    filter.connect(env);

    // Route through effect chain
    env.connect(chain.input);

    source.start(t, preset.startOffset ?? 0);

    if (preset.loopMode !== 'loop') {
      const stopTime = t + a + d + 0.1 + r + 0.05;
      env.gain.setValueAtTime(amp * s, t + a + d + 0.1);
      env.gain.exponentialRampToValueAtTime(0.001, t + a + d + 0.1 + r);
      source.stop(stopTime);
    }

    const nodeSet = { source, env, filter };
    _activeNodes.push(nodeSet);

    source.onended = () => {
      source.disconnect(); filter.disconnect(); env.disconnect();
      _activeNodes = _activeNodes.filter(n => n !== nodeSet);
    };
  }

  function release() {
    const now = ctx.currentTime;
    const r = (preset.adsr?.r ?? 50) / 1000;
    for (const { source, env } of _activeNodes) {
      env.gain.cancelScheduledValues(now);
      env.gain.setValueAtTime(env.gain.value, now);
      env.gain.exponentialRampToValueAtTime(0.001, now + r);
      try { source.stop(now + r + 0.01); } catch (_) {}
    }
  }

  function setBuffer(newBuffer) { _buffer = newBuffer; }

  function updatePreset(newPreset) {
    migratePresetEffects(newPreset);

    if (newPreset.effect && !newPreset.effects) {
      migratePresetEffects(newPreset);
    }

    Object.assign(preset, newPreset);

    if (newPreset.effects !== undefined) {
      chain.buildFromPreset(preset.effects);
    }
  }

  function dispose() {
    for (const { source, env, filter } of _activeNodes) {
      try { source.stop(); source.disconnect(); } catch (_) {}
      try { filter.disconnect(); } catch (_) {}
      try { env.disconnect(); } catch (_) {}
    }
    _activeNodes = [];
    chain.dispose();
  }

  return { output, trigger, release, dispose, updatePreset, setBuffer, preset, chain };
}
