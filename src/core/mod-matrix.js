/**
 * Modulation Matrix
 *
 * Maps external input sources to synth/sequencer parameters
 * with configurable curves, ranges, inversion, and smoothing.
 *
 * Mapping shape:
 * {
 *   id: string,
 *   source: { channel: string, param: string },
 *   target: string,           // dot-path to any param
 *   range: [number, number],  // output range (mapped from 0-1 input)
 *   curve: 'linear' | 'exponential' | 'logarithmic',
 *   invert: boolean,
 *   smoothing: number,        // 0-1, exponential smoothing factor
 *   active: boolean
 * }
 */
export class ModMatrix {
  /**
   * @param {import('./event-bus.js').EventBus} bus
   */
  constructor(bus) {
    /** @private */
    this._bus = bus;
    /** @private @type {Map<string, object>} id -> mapping */
    this._mappings = new Map();
    /** @private @type {Map<string, Function>} id -> unsubscribe fn */
    this._unsubs = new Map();
    /** @private @type {Map<string, number>} id -> current smoothed value */
    this._smoothedValues = new Map();
  }

  /**
   * Add a modulation mapping.
   * @param {object} mapping
   */
  addMapping(mapping) {
    this._mappings.set(mapping.id, { ...mapping });
    this._smoothedValues.set(mapping.id, 0);
    this._subscribe(mapping);
  }

  /**
   * Remove a mapping by id.
   * @param {string} id
   */
  removeMapping(id) {
    this._mappings.delete(id);
    this._smoothedValues.delete(id);
    const unsub = this._unsubs.get(id);
    if (unsub) {
      unsub();
      this._unsubs.delete(id);
    }
  }

  /**
   * Toggle a mapping's active state.
   * @param {string} id
   */
  toggleMapping(id) {
    const m = this._mappings.get(id);
    if (m) m.active = !m.active;
  }

  /**
   * Get all mappings as an array (copies).
   * @returns {object[]}
   */
  getMappings() {
    return [...this._mappings.values()].map((m) => ({ ...m }));
  }

  /**
   * Serialize all mappings to JSON string.
   * @returns {string}
   */
  serialize() {
    return JSON.stringify(this.getMappings());
  }

  /**
   * Deserialize mappings from JSON string, replacing current set.
   * @param {string} json
   */
  deserialize(json) {
    // Remove all current mappings and subscriptions
    for (const id of [...this._mappings.keys()]) {
      this.removeMapping(id);
    }
    const arr = JSON.parse(json);
    for (const m of arr) {
      this.addMapping(m);
    }
  }

  /**
   * Subscribe to the EventBus for a mapping's source.
   * @private
   * @param {object} mapping
   */
  _subscribe(mapping) {
    const eventName = `input:${mapping.source.channel}:${mapping.source.param}`;
    const unsub = this._bus.on(eventName, (data) => {
      this._processInput(mapping.id, data.value);
    });
    this._unsubs.set(mapping.id, unsub);
  }

  /**
   * Process a raw 0-1 input value through a mapping's transforms.
   * @private
   * @param {string} mappingId
   * @param {number} rawValue - 0-1 normalized input
   */
  _processInput(mappingId, rawValue) {
    const mapping = this._mappings.get(mappingId);
    if (!mapping || !mapping.active) return;

    let v = rawValue;

    // Invert
    if (mapping.invert) {
      v = 1 - v;
    }

    // Apply curve (input is 0-1)
    v = applyCurve(v, mapping.curve);

    // Map to output range
    const [lo, hi] = mapping.range;
    v = lo + v * (hi - lo);

    // Apply smoothing
    if (mapping.smoothing > 0) {
      const prev = this._smoothedValues.get(mappingId) ?? lo;
      v = prev * mapping.smoothing + v * (1 - mapping.smoothing);
    }
    this._smoothedValues.set(mappingId, v);

    // Emit
    this._bus.emit('mod:update', {
      targetPath: mapping.target,
      value: v,
      mappingId: mapping.id,
    });
  }
}

/**
 * Apply a curve transform to a 0-1 value.
 * @param {number} v - 0-1 input
 * @param {string} curve - 'linear' | 'exponential' | 'logarithmic'
 * @returns {number} 0-1 output
 */
function applyCurve(v, curve) {
  switch (curve) {
    case 'exponential':
      return v * v;
    case 'logarithmic':
      return Math.sqrt(v);
    case 'linear':
    default:
      return v;
  }
}
