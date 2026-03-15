/**
 * Creates a compact voice -- single oscillator with ADSR envelope,
 * biquad filter, and one optional effect (delay).
 *
 * Returns: { output: AudioNode, trigger(note, velocity, time), release() }
 */
export function createCompactVoice(ctx, preset) {
  const output = ctx.createGain();
  output.gain.value = 1.0;

  // Effect chain (connected once, reused across triggers)
  let effectNode = null;

  if (preset.effect?.type === 'delay') {
    const delaySeconds = (preset.effect.time || 200) / 1000;
    effectNode = ctx.createDelay(Math.max(delaySeconds, 1.0));
    effectNode.delayTime.value = delaySeconds;
    const feedback = ctx.createGain();
    feedback.gain.value = preset.effect.feedback || 0.3;
    effectNode.connect(feedback);
    feedback.connect(effectNode);

    const effectGain = ctx.createGain();
    effectGain.gain.value = preset.effect.mix || 0.2;
    effectNode.connect(effectGain);
    effectGain.connect(output);
  }

  function trigger(note, velocity, time) {
    const t = time || ctx.currentTime;
    const freq = 440 * Math.pow(2, (note - 69) / 12);
    const amp = (velocity / 127) * 0.5;

    // Oscillator
    const osc = ctx.createOscillator();
    osc.type = preset.oscType || 'triangle';
    osc.frequency.setValueAtTime(freq, t);

    // ADSR envelope
    const env = ctx.createGain();
    const a = (preset.adsr?.a || 5) / 1000;
    const d = (preset.adsr?.d || 120) / 1000;
    const s = preset.adsr?.s ?? 0.4;
    const r = (preset.adsr?.r || 200) / 1000;

    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(amp, t + a);
    env.gain.linearRampToValueAtTime(amp * s, t + a + d);
    env.gain.setValueAtTime(amp * s, t + a + d + 0.1);
    env.gain.exponentialRampToValueAtTime(0.001, t + a + d + 0.1 + r);

    // Filter
    const filter = ctx.createBiquadFilter();
    filter.type = preset.filter?.type || 'lowpass';
    filter.frequency.setValueAtTime(preset.filter?.freq || 800, t);
    filter.Q.setValueAtTime(preset.filter?.q || 2.0, t);

    // Routing: osc -> filter -> env -> output (+ effect send)
    osc.connect(filter);
    filter.connect(env);
    env.connect(output);

    if (effectNode) {
      env.connect(effectNode);
    }

    const stopTime = t + a + d + 0.1 + r + 0.05;
    osc.start(t);
    osc.stop(stopTime);

    osc.onended = () => {
      osc.disconnect();
      filter.disconnect();
      env.disconnect();
    };
  }

  function release() {
    // Compact voice notes self-terminate via ADSR
    // This is used for scene-switch cleanup
  }

  return { output, trigger, release };
}
