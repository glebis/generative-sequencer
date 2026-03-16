/**
 * Creates a compact voice -- single oscillator with ADSR envelope,
 * biquad filter, and one optional effect (delay | reverb).
 *
 * Returns: { output: AudioNode, trigger(note, velocity, time), release() }
 */
export function createCompactVoice(ctx, preset) {
  const output = ctx.createGain();
  output.gain.value = 1.0;

  // Effect chain (connected once, reused across triggers)
  let effectNode = null;

  if (preset.effect?.type === 'delay') {
    const delaySeconds = (preset.effect.time ?? 200) / 1000;
    effectNode = ctx.createDelay(Math.max(delaySeconds, 1.0));
    effectNode.delayTime.value = delaySeconds;
    const feedback = ctx.createGain();
    feedback.gain.value = preset.effect.feedback ?? 0.3;
    effectNode.connect(feedback);
    feedback.connect(effectNode);

    const effectGain = ctx.createGain();
    effectGain.gain.value = preset.effect.mix ?? 0.2;
    effectNode.connect(effectGain);
    effectGain.connect(output);
  } else if (preset.effect?.type === 'reverb') {
    const decay = preset.effect.decay ?? 1.5;
    const mix = preset.effect.mix ?? 0.3;

    // Procedurally generated impulse response: stereo noise with exponential decay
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

    const wetGain = ctx.createGain();
    wetGain.gain.value = mix;

    convolver.connect(wetGain);
    wetGain.connect(output);

    effectNode = convolver;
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
        // Create a buffer of random samples
        const bufLen = Math.floor(ctx.sampleRate * (a + d + 0.1 + r + 0.05));
        const noiseBuf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
        const data = noiseBuf.getChannelData(0);
        for (let i = 0; i < bufLen; i++) data[i] = Math.random() * 2 - 1;
        osc = ctx.createBufferSource();
        osc.buffer = noiseBuf;
        // Don't set frequency — noise doesn't have pitch
        break;
      }
      case 'FM': {
        // Carrier oscillator
        osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        // Modulator oscillator
        mod = ctx.createOscillator();
        mod.type = 'sine';
        mod.frequency.setValueAtTime(freq * 2, t); // 1:2 ratio for metallic character
        // Modulation depth (index)
        modGain = ctx.createGain();
        modGain.gain.setValueAtTime(freq * 1.5, t); // mod index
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

    if (effectNode) {
      env.connect(effectNode);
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
    // This is used for scene-switch cleanup
  }

  function dispose() {
    if (effectNode) {
      try { effectNode.disconnect(); } catch (_) {}
      effectNode = null;
    }
  }

  return { output, trigger, release, dispose };
}
