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
        if (!cb) return;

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

    this._ws.onclose = () => this._bus.emit('ws:disconnected', {});
    this._ws.onerror = (err) => this._bus.emit('ws:error', { error: err });
  }

  generate(prompt, context, { onStream, onComplete, onError }) {
    const requestId = crypto.randomUUID();
    this._pendingCallbacks.set(requestId, { onStream, onComplete, onError });

    this._ws.send(JSON.stringify({
      type: 'generate',
      requestId,
      prompt,
      context,
    }));

    return requestId;
  }
}
