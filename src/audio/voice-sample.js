export function createSampleVoice(ctx, preset, sampleBuffer) {
  const output = ctx.createGain();
  output.gain.value = 1.0;

  let _buffer = sampleBuffer;
  let _activeNodes = [];

  // Effect chain — same pattern as voice-compact
  let _effectNode = null;
  let _feedbackGain = null;
  let _effectGain = null;
  let _convolverWetGain = null;
  let _effectType = preset.effect?.type ?? 'none';

  function _buildEffect() {
    _disposeEffect();
    if (preset.effect?.type === 'delay') {
      const delaySeconds = (preset.effect.time ?? 200) / 1000;
      _effectNode = ctx.createDelay(Math.max(delaySeconds, 2.0));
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
    try { _effectNode?.disconnect(); } catch (_) {}
    try { _feedbackGain?.disconnect(); } catch (_) {}
    try { _effectGain?.disconnect(); } catch (_) {}
    try { _convolverWetGain?.disconnect(); } catch (_) {}
    _effectNode = _feedbackGain = _effectGain = _convolverWetGain = null;
  }

  _buildEffect();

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
    env.connect(output);
    if (_effectNode) env.connect(_effectNode);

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
    Object.assign(preset, newPreset);
    const newEffectType = newPreset.effect?.type ?? 'none';
    if (newEffectType !== _effectType) {
      _buildEffect();
    } else if (_effectType === 'delay') {
      const now = ctx.currentTime;
      if (_effectNode && newPreset.effect) {
        _effectNode.delayTime.linearRampToValueAtTime((newPreset.effect.time ?? 200) / 1000, now + 0.05);
      }
      if (_feedbackGain && newPreset.effect) _feedbackGain.gain.linearRampToValueAtTime(newPreset.effect.feedback ?? 0.3, now + 0.05);
      if (_effectGain && newPreset.effect) _effectGain.gain.linearRampToValueAtTime(newPreset.effect.mix ?? 0.2, now + 0.05);
    } else if (_effectType === 'reverb' && _convolverWetGain && newPreset.effect) {
      _convolverWetGain.gain.linearRampToValueAtTime(newPreset.effect.mix ?? 0.3, ctx.currentTime + 0.05);
    }
  }

  function dispose() {
    for (const { source, env, filter } of _activeNodes) {
      try { source.stop(); source.disconnect(); } catch (_) {}
      try { filter.disconnect(); } catch (_) {}
      try { env.disconnect(); } catch (_) {}
    }
    _activeNodes = [];
    _disposeEffect();
  }

  return { output, trigger, release, dispose, updatePreset, setBuffer, preset };
}
