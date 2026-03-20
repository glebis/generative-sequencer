/**
 * Factory that creates individual effect units with a uniform interface.
 * Each unit wraps a Web Audio effect graph with dry/wet mix control and bypass.
 *
 * Interface: { input, output, update(params), setBypass(bool), dispose(), id, type, params }
 *
 * Internal routing per unit:
 *   input ---+---> dryGain --------+--> output
 *            |                     |
 *            +---> [effect graph] --> wetGain --+--> output
 */

function makeDistortionCurve(amount = 50) {
  const samples = 44100;
  const curve = new Float32Array(samples);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = Math.tanh(amount * x) / Math.tanh(amount);
  }
  return curve;
}

function generateImpulse(ctx, decay) {
  const length = Math.floor(ctx.sampleRate * decay);
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 2.5);
    }
  }
  return impulse;
}

/**
 * Create an effect unit of the given type.
 * @param {AudioContext} ctx
 * @param {object} params - { id, type, ...type-specific params }
 * @returns {{ input: GainNode, output: GainNode, update(p), setBypass(b), dispose(), id, type, params }}
 */
export function createEffectUnit(ctx, params) {
  const id = params.id;
  const type = params.type;

  const input = ctx.createGain();
  input.gain.value = 1.0;
  const output = ctx.createGain();
  output.gain.value = 1.0;

  const dryGain = ctx.createGain();
  const wetGain = ctx.createGain();

  // Internal nodes for the effect graph — stored for dispose
  let _effectNodes = [];
  let _bypassed = params.bypassed || false;
  let _currentParams = { ...params };

  // Type-specific references for live updates
  let _delayNode = null;
  let _feedbackGain = null;
  let _convolver = null;
  let _distShaper = null;
  let _distPreGain = null;
  let _distPostGain = null;
  let _distToneFilter = null;

  function _computeMix() {
    const mix = (_currentParams.mix ?? 50) / 100;
    return { dry: 1 - mix, wet: mix };
  }

  function _buildGraph() {
    // Disconnect old nodes
    _disposeGraph();

    const { dry, wet } = _computeMix();

    if (_bypassed) {
      dryGain.gain.value = 1;
      wetGain.gain.value = 0;
    } else {
      dryGain.gain.value = dry;
      wetGain.gain.value = wet;
    }

    // Always wire dry path
    input.connect(dryGain);
    dryGain.connect(output);

    if (type === 'delay') {
      const delaySeconds = (_currentParams.time ?? 200) / 1000;
      _delayNode = ctx.createDelay(Math.max(delaySeconds, 2.0));
      _delayNode.delayTime.value = delaySeconds;
      _feedbackGain = ctx.createGain();
      _feedbackGain.gain.value = _currentParams.feedback ?? 0.3;

      _delayNode.connect(_feedbackGain);
      _feedbackGain.connect(_delayNode);

      input.connect(_delayNode);
      _delayNode.connect(wetGain);
      wetGain.connect(output);

      _effectNodes = [_delayNode, _feedbackGain];

    } else if (type === 'reverb') {
      const decay = _currentParams.decay ?? 1.5;
      _convolver = ctx.createConvolver();
      _convolver.buffer = generateImpulse(ctx, decay);

      input.connect(_convolver);
      _convolver.connect(wetGain);
      wetGain.connect(output);

      _effectNodes = [_convolver];

    } else if (type === 'distortion') {
      const drive = _currentParams.drive ?? 50;
      const tone = _currentParams.tone ?? 4000;

      _distPreGain = ctx.createGain();
      _distPreGain.gain.value = 1 + (drive / 100) * 3;

      _distShaper = ctx.createWaveShaper();
      _distShaper.curve = makeDistortionCurve(1 + (drive / 100) * 99);
      _distShaper.oversample = '4x';

      _distToneFilter = ctx.createBiquadFilter();
      _distToneFilter.type = 'lowpass';
      _distToneFilter.frequency.value = tone;
      _distToneFilter.Q.value = 0.7;

      _distPostGain = ctx.createGain();
      _distPostGain.gain.value = 0.7;

      input.connect(_distPreGain);
      _distPreGain.connect(_distShaper);
      _distShaper.connect(_distToneFilter);
      _distToneFilter.connect(_distPostGain);
      _distPostGain.connect(wetGain);
      wetGain.connect(output);

      _effectNodes = [_distPreGain, _distShaper, _distToneFilter, _distPostGain];
    }
  }

  function _disposeGraph() {
    try { input.disconnect(); } catch (_) {}
    try { dryGain.disconnect(); } catch (_) {}
    try { wetGain.disconnect(); } catch (_) {}
    for (const node of _effectNodes) {
      try { node.disconnect(); } catch (_) {}
    }
    _effectNodes = [];
    _delayNode = null;
    _feedbackGain = null;
    _convolver = null;
    _distShaper = null;
    _distPreGain = null;
    _distPostGain = null;
    _distToneFilter = null;
  }

  function update(newParams) {
    Object.assign(_currentParams, newParams);
    const now = ctx.currentTime;
    const rampTime = now + 0.02;

    // Update mix
    if ('mix' in newParams) {
      const { dry, wet } = _computeMix();
      if (!_bypassed) {
        dryGain.gain.linearRampToValueAtTime(dry, rampTime);
        wetGain.gain.linearRampToValueAtTime(wet, rampTime);
      }
    }

    if (type === 'delay') {
      if ('time' in newParams && _delayNode) {
        _delayNode.delayTime.linearRampToValueAtTime((_currentParams.time ?? 200) / 1000, rampTime);
      }
      if ('feedback' in newParams && _feedbackGain) {
        _feedbackGain.gain.linearRampToValueAtTime(_currentParams.feedback ?? 0.3, rampTime);
      }
    } else if (type === 'reverb') {
      if ('decay' in newParams && _convolver) {
        // Rebuild impulse response
        _convolver.buffer = generateImpulse(ctx, _currentParams.decay ?? 1.5);
      }
    } else if (type === 'distortion') {
      if ('drive' in newParams) {
        const drive = _currentParams.drive ?? 50;
        if (_distPreGain) {
          _distPreGain.gain.linearRampToValueAtTime(1 + (drive / 100) * 3, rampTime);
        }
        if (_distShaper) {
          _distShaper.curve = makeDistortionCurve(1 + (drive / 100) * 99);
        }
      }
      if ('tone' in newParams && _distToneFilter) {
        _distToneFilter.frequency.linearRampToValueAtTime(_currentParams.tone ?? 4000, rampTime);
      }
    }
  }

  function setBypass(bypassed) {
    _bypassed = bypassed;
    const now = ctx.currentTime;
    const rampTime = now + 0.02;

    if (bypassed) {
      dryGain.gain.linearRampToValueAtTime(1, rampTime);
      wetGain.gain.linearRampToValueAtTime(0, rampTime);
    } else {
      const { dry, wet } = _computeMix();
      dryGain.gain.linearRampToValueAtTime(dry, rampTime);
      wetGain.gain.linearRampToValueAtTime(wet, rampTime);
    }
  }

  function dispose() {
    _disposeGraph();
  }

  // Build the initial graph
  _buildGraph();

  return {
    input,
    output,
    update,
    setBypass,
    dispose,
    get id() { return id; },
    get type() { return type; },
    get params() { return { ..._currentParams }; },
    get bypassed() { return _bypassed; },
  };
}
