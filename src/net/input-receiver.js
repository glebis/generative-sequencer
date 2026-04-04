/**
 * External Input Receiver
 *
 * Accepts normalized (0-1) input messages from external sources
 * (WebSocket relay, BroadcastChannel, etc.) and routes them
 * through the EventBus as `input:${channel}:${param}` events.
 *
 * Protocol message format:
 * {
 *   type: 'external-input',
 *   channel: string,   // source identifier
 *   param: string,     // parameter name within channel
 *   value: number,     // normalized 0-1 float
 *   timestamp?: number // optional, ms
 * }
 */
export class InputReceiver {
  /**
   * @param {import('../core/event-bus.js').EventBus} bus
   */
  constructor(bus) {
    /** @private */
    this._bus = bus;
    /** @private @type {Set<string>} */
    this._channels = new Set();
    /** @private @type {Map<string, Map<string, number>>} channel -> (param -> value) */
    this._values = new Map();
    /** @private @type {BroadcastChannel|null} */
    this._bc = null;
  }

  /**
   * Register a channel to accept input from.
   * @param {string} channel
   */
  registerChannel(channel) {
    this._channels.add(channel);
    if (!this._values.has(channel)) {
      this._values.set(channel, new Map());
    }
  }

  /**
   * Unregister a channel and clear its stored values.
   * @param {string} channel
   */
  unregisterChannel(channel) {
    this._channels.delete(channel);
    this._values.delete(channel);
  }

  /**
   * @returns {string[]} List of registered channel names.
   */
  getChannels() {
    return [...this._channels];
  }

  /**
   * Get the last-known value for a channel/param pair.
   * @param {string} channel
   * @param {string} param
   * @returns {number|undefined}
   */
  getValue(channel, param) {
    return this._values.get(channel)?.get(param);
  }

  /**
   * Get a snapshot of all channel/param values.
   * @returns {Object<string, Object<string, number>>}
   */
  getAllValues() {
    const result = {};
    for (const [channel, params] of this._values) {
      if (params.size > 0) {
        result[channel] = Object.fromEntries(params);
      }
    }
    return result;
  }

  /**
   * Process an incoming message. Called by WS handler or BroadcastChannel.
   * @param {object|null} msg
   * @param {{ autoRegister?: boolean }} [opts]
   */
  handleMessage(msg, opts = {}) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type !== 'external-input') return;

    const { channel, param, value, timestamp } = msg;
    if (!channel || !param) return;
    if (typeof value !== 'number' || !isFinite(value)) return;

    // Auto-register channel if requested (e.g. from BroadcastChannel)
    if (opts.autoRegister && !this._channels.has(channel)) {
      this.registerChannel(channel);
    }

    // Must be a registered channel
    if (!this._channels.has(channel)) return;

    const clamped = Math.max(0, Math.min(1, value));

    // Store
    this._values.get(channel).set(param, clamped);

    // Emit
    this._bus.emit(`input:${channel}:${param}`, {
      value: clamped,
      timestamp: typeof timestamp === 'number' ? timestamp : Date.now(),
    });
  }

  /**
   * Start listening on a BroadcastChannel (same-origin multi-tab).
   * @param {string} [name='generative-sequencer-input']
   */
  startBroadcastChannel(name = 'generative-sequencer-input') {
    if (typeof BroadcastChannel === 'undefined') return;
    this._bc = new BroadcastChannel(name);
    this._bc.onmessage = (event) => {
      this.handleMessage(event.data, { autoRegister: true });
    };
  }

  /**
   * Stop listening on BroadcastChannel.
   */
  stopBroadcastChannel() {
    if (this._bc) {
      this._bc.close();
      this._bc = null;
    }
  }

  /**
   * Hook into an existing WSClient's message stream.
   * Call this to route external-input messages from WebSocket.
   * @param {object} wsMessage - parsed JSON message from WebSocket
   */
  onWSMessage(wsMessage) {
    this.handleMessage(wsMessage);
  }
}
