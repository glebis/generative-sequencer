export function generateKick(ctx, { freq = 150, decay = 0.5, click = 0.02 } = {}) {
  const sr = ctx.sampleRate;
  const length = Math.floor(sr * decay);
  const buffer = ctx.createBuffer(1, length, sr);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    const t = i / sr;
    const f = freq * Math.pow(0.001, t / decay);
    const amp = Math.exp(-t * 8);
    data[i] = Math.sin(2 * Math.PI * f * t) * amp;
    if (t < click) data[i] += (Math.random() * 2 - 1) * (1 - t / click) * 0.5;
  }
  return buffer;
}

export function generateSnare(ctx, { toneFreq = 200, decay = 0.2, noiseDecay = 0.15 } = {}) {
  const sr = ctx.sampleRate;
  const length = Math.floor(sr * Math.max(decay, noiseDecay));
  const buffer = ctx.createBuffer(1, length, sr);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    const t = i / sr;
    const tone = Math.sin(2 * Math.PI * toneFreq * t) * Math.exp(-t * 30);
    const noise = (Math.random() * 2 - 1) * Math.exp(-t / noiseDecay);
    data[i] = tone * 0.5 + noise * 0.5;
  }
  return buffer;
}

export function generateHiHat(ctx, { decay = 0.08 } = {}) {
  const sr = ctx.sampleRate;
  const length = Math.floor(sr * decay);
  const buffer = ctx.createBuffer(1, length, sr);
  const data = buffer.getChannelData(0);
  const ratios = [2, 3, 4.16, 5.43, 6.79, 8.21];
  const baseFreq = 40;
  for (let i = 0; i < length; i++) {
    const t = i / sr;
    let sample = 0;
    for (const r of ratios) sample += Math.sign(Math.sin(2 * Math.PI * baseFreq * r * t));
    data[i] = (sample / ratios.length) * Math.exp(-t / (decay * 0.5));
  }
  return buffer;
}

export function generateClap(ctx, { decay = 0.15 } = {}) {
  const sr = ctx.sampleRate;
  const length = Math.floor(sr * decay);
  const buffer = ctx.createBuffer(1, length, sr);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    const t = i / sr;
    let sample = 0;
    for (let b = 0; b < 4; b++) {
      const bStart = b * 0.008;
      if (t >= bStart && t < bStart + 0.003) sample += (Math.random() * 2 - 1) * 0.8;
    }
    if (t >= 0.032) sample += (Math.random() * 2 - 1) * Math.exp(-(t - 0.032) / (decay * 0.5));
    data[i] = sample;
  }
  return buffer;
}

export function generateRim(ctx, { freq = 800, decay = 0.05 } = {}) {
  const sr = ctx.sampleRate;
  const length = Math.floor(sr * decay);
  const buffer = ctx.createBuffer(1, length, sr);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    const t = i / sr;
    const tone = Math.sin(2 * Math.PI * freq * t);
    const click = (t < 0.002) ? (Math.random() * 2 - 1) : 0;
    data[i] = (tone + click * 2) * Math.exp(-t / (decay * 0.3));
  }
  return buffer;
}

export function generateDrumKit(ctx) {
  return {
    'kick': generateKick(ctx),
    'snare': generateSnare(ctx),
    'hihat-closed': generateHiHat(ctx),
    'hihat-open': generateHiHat(ctx, { decay: 0.3 }),
    'clap': generateClap(ctx),
    'rim': generateRim(ctx),
  };
}
