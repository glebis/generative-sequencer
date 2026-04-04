export class WSClient {
  constructor(bus) {
    this._bus = bus;
    this._ws = null;
    this._pendingCallbacks = new Map(); // requestId -> { onStream, onComplete, onError }
  }

  connect(url) {
    this._ws = new WebSocket(url);

    this._ws.onopen = () => this._bus.emit('ws:connected', {});

    this._ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        const cb = this._pendingCallbacks.get(msg.requestId);
        if (!cb) {
          // Forward unhandled messages (e.g. external-input) to the bus
          this._bus.emit('ws:message', msg);
          return;
        }

        if (msg.type === 'stream' && cb.onStream) cb.onStream(msg.token);
        if (msg.type === 'complete') {
          cb.onComplete(msg.result);
          this._pendingCallbacks.delete(msg.requestId);
        }
        if (msg.type === 'error') {
          cb.onError(msg.error);
          this._pendingCallbacks.delete(msg.requestId);
        }
      } catch (err) {
        console.error('WS parse error:', err);
      }
    };

    this._ws.onclose = () => {
      this._failPending('WebSocket closed');
      this._bus.emit('ws:disconnected', {});
    };
    this._ws.onerror = (err) => {
      this._failPending('WebSocket error');
      this._bus.emit('ws:error', { error: err });
    };
  }

  _failPending(reason) {
    for (const [id, cb] of this._pendingCallbacks) {
      try { cb.onError(reason); } catch (_) {}
    }
    this._pendingCallbacks.clear();
  }

  generate(prompt, context, { onStream, onComplete, onError }) {
    const requestId = crypto.randomUUID();
    this._pendingCallbacks.set(requestId, { onStream, onComplete, onError });

    try {
      this._ws.send(JSON.stringify({
        type: 'generate',
        requestId,
        prompt,
        context,
      }));
    } catch (err) {
      this._pendingCallbacks.delete(requestId);
      onError(err.message || 'WebSocket send failed');
    }

    return requestId;
  }
}
