/**
 * Creates a compact voice -- single oscillator with ADSR envelope,
 * biquad filter, and chainable effects via EffectChain.
 *
 * Returns: { output, trigger, release, dispose, updatePreset, preset, chain }
 *
 * updatePreset() live-updates what it can (effect params, mix, ADSR for next notes).
 * Effect chain rebuilds only when the effects array structure changes.
 */

import { EffectChain } from './effect-chain.js';

/**
 * Migrate old preset.effect (singular) to preset.effects (array).
 * Mutates the preset in place for backward compatibility.
 */
function migratePresetEffects(preset) {
  if (preset.effects) return; // already migrated
  if (preset.effect && preset.effect.type && preset.effect.type !== 'none') {
    const fx = { id: 'fx_legacy_0', type: preset.effect.type, ...preset.effect };
    // Old format used mix as 0-1, new format uses 0-100
    if (typeof fx.mix === 'number' && fx.mix <= 1) {
      fx.mix = Math.round(fx.mix * 100);
    }
    // Old format used feedback as 0-1, new format keeps it 0-1
    preset.effects = [fx];
  } else {
    preset.effects = [];
  }
}

export function createCompactVoice(ctx, preset) {
  // Migrate old format
  migratePresetEffects(preset);

  const output = ctx.createGain();
  output.gain.value = 1.0;

  // Create effect chain
  const chain = new EffectChain(ctx);
  chain.output.connect(output);
  chain.buildFromPreset(preset.effects);

  /**
   * Live-update preset params without recreating the voice.
   * ADSR/filter/oscType changes take effect on the next trigger().
   * Effect params update immediately via AudioParam ramps.
   */
  function updatePreset(newPreset) {
    // Migrate incoming preset if needed
    migratePresetEffects(newPreset);

    // Also sync old .effect field for backward compat with sidebar reads
    if (newPreset.effect && !newPreset.effects) {
      migratePresetEffects(newPreset);
    }

    Object.assign(preset, newPreset);

    // If effects array changed structurally, rebuild the chain
    if (newPreset.effects !== undefined) {
      chain.buildFromPreset(preset.effects);
    }
  }

  function trigger(note, velocity, time) {
    const t = time || ctx.currentTime;
    const freq = 440 * Math.pow(2, (note - 69) / 12);
    const amp = (velocity / 127) * 0.5;

    // ADSR envelope
    const env = ctx.createGain();
    const a = (preset.adsr?.a ?? 5) / 1000;
    const d = (preset.adsr?.d ?? 120) / 1000;
    const s = preset.adsr?.s ?? 0.4;
    const r = (preset.adsr?.r ?? 200) / 1000;

    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(amp, t + a);
    env.gain.linearRampToValueAtTime(amp * s, t + a + d);
    env.gain.setValueAtTime(amp * s, t + a + d + 0.1);
    env.gain.exponentialRampToValueAtTime(0.001, t + a + d + 0.1 + r);

    // Filter
    const filter = ctx.createBiquadFilter();
    filter.type = preset.filter?.type ?? 'lowpass';
    filter.frequency.setValueAtTime(preset.filter?.freq ?? 800, t);
    filter.Q.setValueAtTime(preset.filter?.q ?? 2.0, t);

    const stopTime = t + a + d + 0.1 + r + 0.05;
    const oscType = preset.oscType || 'triangle';

    // Oscillator creation depends on type
    let osc;
    let mod = null;
    let modGain = null;

    switch (oscType) {
      case 'noise': {
        const bufLen = Math.floor(ctx.sampleRate * (a + d + 0.1 + r + 0.05));
        const noiseBuf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
        const data = noiseBuf.getChannelData(0);
        for (let i = 0; i < bufLen; i++) data[i] = Math.random() * 2 - 1;
        osc = ctx.createBufferSource();
        osc.buffer = noiseBuf;
        break;
      }
      case 'FM': {
        osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        mod = ctx.createOscillator();
        mod.type = 'sine';
        mod.frequency.setValueAtTime(freq * 2, t);
        modGain = ctx.createGain();
        modGain.gain.setValueAtTime(freq * 1.5, t);
        mod.connect(modGain);
        modGain.connect(osc.frequency);
        mod.start(t);
        mod.stop(stopTime);
        break;
      }
      default: {
        osc = ctx.createOscillator();
        osc.type = oscType;
        osc.frequency.setValueAtTime(freq, t);
        break;
      }
    }

    // Routing: osc -> filter -> env -> chain.input -> chain.output -> voice output
    osc.connect(filter);
    filter.connect(env);
    env.connect(chain.input);

    osc.start(t);
    osc.stop(stopTime);

    osc.onended = () => {
      osc.disconnect();
      filter.disconnect();
      env.disconnect();
      if (mod) { mod.disconnect(); modGain.disconnect(); }
    };
  }

  function release() {
    // Compact voice notes self-terminate via ADSR
  }

  function dispose() {
    chain.dispose();
  }

  return { output, trigger, release, dispose, updatePreset, preset, chain };
}
