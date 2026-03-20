/**
 * EffectChain — manages an ordered list of effect units.
 *
 * Signal flow: chain.input -> unit[0].input -> unit[0].output -> unit[1].input -> ... -> chain.output
 * Empty chain: chain.input -> chain.output (pass-through)
 */

import { createEffectUnit } from './effect-unit.js';

export class EffectChain {
  constructor(ctx) {
    this._ctx = ctx;
    this._units = [];
    this.input = ctx.createGain();
    this.input.gain.value = 1.0;
    this.output = ctx.createGain();
    this.output.gain.value = 1.0;

    // Start with pass-through
    this.input.connect(this.output);
  }

  /**
   * Full rebuild from preset data (array of effect descriptors).
   * Each descriptor: { id, type, mix, bypassed, ...type-specific params }
   */
  buildFromPreset(effectsArray) {
    // Dispose existing units
    this._disposeUnits();

    if (!effectsArray || effectsArray.length === 0) {
      this._reconnect();
      return;
    }

    for (const params of effectsArray) {
      if (!params.type || params.type === 'none') continue;
      const unit = createEffectUnit(this._ctx, params);
      this._units.push(unit);
    }

    this._reconnect();
  }

  /** Update params for one effect by id */
  updateEffect(id, params) {
    const unit = this._units.find(u => u.id === id);
    if (unit) unit.update(params);
  }

  /** Toggle bypass on one effect by id */
  setBypass(id, bypassed) {
    const unit = this._units.find(u => u.id === id);
    if (unit) unit.setBypass(bypassed);
  }

  /** Add effect at position (default: end) */
  addEffect(params, index) {
    if (!params.type || params.type === 'none') return null;
    const unit = createEffectUnit(this._ctx, params);
    if (index !== undefined && index >= 0 && index <= this._units.length) {
      this._units.splice(index, 0, unit);
    } else {
      this._units.push(unit);
    }
    this._reconnect();
    return unit;
  }

  /** Remove effect by id */
  removeEffect(id) {
    const idx = this._units.findIndex(u => u.id === id);
    if (idx === -1) return;
    this._units[idx].dispose();
    this._units.splice(idx, 1);
    this._reconnect();
  }

  /** Move effect from oldIndex to newIndex */
  reorder(oldIndex, newIndex) {
    if (oldIndex < 0 || oldIndex >= this._units.length) return;
    if (newIndex < 0 || newIndex >= this._units.length) return;
    const [unit] = this._units.splice(oldIndex, 1);
    this._units.splice(newIndex, 0, unit);
    this._reconnect();
  }

  /** Serialize back to array for preset storage */
  toPreset() {
    return this._units.map(u => ({ ...u.params, bypassed: u.bypassed }));
  }

  /** Get the list of units (read-only access) */
  get units() {
    return this._units;
  }

  /** Clean up everything */
  dispose() {
    this._disposeUnits();
    try { this.input.disconnect(); } catch (_) {}
    try { this.output.disconnect(); } catch (_) {}
  }

  /** Internal: disconnect everything and rewire in order */
  _reconnect() {
    // Disconnect input from whatever it was connected to
    try { this.input.disconnect(); } catch (_) {}

    // Disconnect all unit outputs (they may be connected to next unit's input or chain.output)
    for (const unit of this._units) {
      try { unit.output.disconnect(); } catch (_) {}
    }

    if (this._units.length === 0) {
      // Pass-through
      this.input.connect(this.output);
      return;
    }

    // Wire: input -> first unit
    this.input.connect(this._units[0].input);

    // Wire units in series
    for (let i = 0; i < this._units.length - 1; i++) {
      this._units[i].output.connect(this._units[i + 1].input);
    }

    // Wire: last unit -> output
    this._units[this._units.length - 1].output.connect(this.output);
  }

  /** Internal: dispose all units */
  _disposeUnits() {
    for (const unit of this._units) {
      unit.dispose();
    }
    this._units = [];
  }
}
