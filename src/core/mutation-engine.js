/**
 * Mutates generator params based on stability.
 * Returns a new params object (does not modify input).
 *
 * Formula per mutatable param:
 *   delta = drift * (1 - stability) * (random * 2 - 1)
 *   raw = current + delta * (max - min)
 *   new = clamp(round(raw / step) * step, min, max)
 */
export function mutateParams(params, stability) {
  const result = {};

  for (const [key, param] of Object.entries(params)) {
    if (!param.mutatable || param.locked) {
      result[key] = { ...param };
      continue;
    }

    const delta = param.drift * (1 - stability) * (Math.random() * 2 - 1);
    const range = param.max - param.min;
    const raw = param.value + delta * range;
    const snapped = Math.round(raw / param.step) * param.step;
    const clamped = Math.max(param.min, Math.min(param.max, snapped));

    result[key] = { ...param, value: clamped };
  }

  return result;
}

/**
 * Apply a massive one-time perturbation to all mutatable params.
 * intensity: 0-1, where 1 = full range random jump
 */
export function chaosPerturb(params, intensity = 0.8) {
  const result = {};
  for (const [key, param] of Object.entries(params)) {
    if (!param.mutatable || param.locked || typeof param.value === 'undefined') {
      result[key] = { ...param };
      continue;
    }
    const range = param.max - param.min;
    const delta = (Math.random() * 2 - 1) * intensity * range;
    const raw = param.value + delta;
    const snapped = Math.round(raw / param.step) * param.step;
    const clamped = Math.max(param.min, Math.min(param.max, snapped));
    result[key] = { ...param, value: clamped };
  }
  return result;
}
