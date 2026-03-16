/**
 * Creates a compact voice -- single oscillator with ADSR envelope,
 * biquad filter, and one optional effect (delay | reverb).
 *
 * Returns: { output, trigger, release, dispose, updatePreset, preset }
 *
 * updatePreset() live-updates what it can (delay params, mix, ADSR for next notes).
 * Only recreates the voice if effect type changes.
 */
export function createCompactVoice(ctx, preset) {
  const output = ctx.createGain();
  output.gain.value = 1.0;

  // Store mutable references to effect nodes for live updates
  let _effectNode = null;
  let _feedbackGain = null;
  let _effectGain = null;
  let _convolverWetGain = null;
  let _effectType = preset.effect?.type ?? 'none';

  function _buildEffect() {
    // Disconnect old effect
    _disposeEffect();

    if (preset.effect?.type === 'delay') {
      const delaySeconds = (preset.effect.time ?? 200) / 1000;
      _effectNode = ctx.createDelay(Math.max(delaySeconds, 2.0)); // 2s max for headroom
      _effectNode.delayTime.value = delaySeconds;
      _feedbackGain = ctx.createGain();
      _feedbackGain.gain.value = preset.effect.feedback ?? 0.3;
      _effectNode.connect(_feedbackGain);
      _feedbackGain.connect(_effectNode);

      _effectGain = ctx.createGain();
      _effectGain.gain.value = preset.effect.mix ?? 0.2;
      _effectNode.connect(_effectGain);
      _effectGain.connect(output);
    } else if (preset.effect?.type === 'reverb') {
      const decay = preset.effect.decay ?? 1.5;

      const length = Math.floor(ctx.sampleRate * decay);
      const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const data = impulse.getChannelData(ch);
        for (let i = 0; i < length; i++) {
          data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 2.5);
        }
      }

      const convolver = ctx.createConvolver();
      convolver.buffer = impulse;

      _convolverWetGain = ctx.createGain();
      _convolverWetGain.gain.value = preset.effect.mix ?? 0.3;

      convolver.connect(_convolverWetGain);
      _convolverWetGain.connect(output);

      _effectNode = convolver;
    }

    _effectType = preset.effect?.type ?? 'none';
  }

  function _disposeEffect() {
    if (_effectNode) {
      try { _effectNode.disconnect(); } catch (_) {}
      _effectNode = null;
    }
    if (_feedbackGain) {
      try { _feedbackGain.disconnect(); } catch (_) {}
      _feedbackGain = null;
    }
    if (_effectGain) {
      try { _effectGain.disconnect(); } catch (_) {}
      _effectGain = null;
    }
    if (_convolverWetGain) {
      try { _convolverWetGain.disconnect(); } catch (_) {}
      _convolverWetGain = null;
    }
  }

  // Build initial effect
  _buildEffect();

  /**
   * Live-update preset params without recreating the voice.
   * ADSR/filter/oscType changes take effect on the next trigger().
   * Effect params (delay time, feedback, mix) update immediately via AudioParam.
   * Effect TYPE change requires rebuilding the effect chain.
   */
  function updatePreset(newPreset) {
    // Update the preset reference (trigger() reads from it)
    Object.assign(preset, newPreset);

    // Live-update effect params if type hasn't changed
    const newEffectType = newPreset.effect?.type ?? 'none';

    if (newEffectType !== _effectType) {
      // Effect type changed — must rebuild
      _buildEffect();
      return;
    }

    if (_effectType === 'delay') {
      // Smooth transition for delay params
      const now = ctx.currentTime;
      if (_effectNode && newPreset.effect) {
        const newTime = (newPreset.effect.time ?? 200) / 1000;
        _effectNode.delayTime.linearRampToValueAtTime(newTime, now + 0.05);
      }
      if (_feedbackGain && newPreset.effect) {
        _feedbackGain.gain.linearRampToValueAtTime(newPreset.effect.feedback ?? 0.3, now + 0.05);
      }
      if (_effectGain && newPreset.effect) {
        _effectGain.gain.linearRampToValueAtTime(newPreset.effect.mix ?? 0.2, now + 0.05);
      }
    } else if (_effectType === 'reverb') {
      // Can update mix smoothly; decay requires IR rebuild
      if (_convolverWetGain && newPreset.effect) {
        _convolverWetGain.gain.linearRampToValueAtTime(newPreset.effect.mix ?? 0.3, ctx.currentTime + 0.05);
      }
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

    // Routing: osc -> filter -> env -> output (+ effect send)
    osc.connect(filter);
    filter.connect(env);
    env.connect(output);

    if (_effectNode) {
      env.connect(_effectNode);
    }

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
    _disposeEffect();
  }

  return { output, trigger, release, dispose, updatePreset, preset };
}
