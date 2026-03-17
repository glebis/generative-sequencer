export class RadialRenderer {
  constructor(canvas, bus, loopEngine) {
    this._canvas = canvas;
    this._ctx = canvas.getContext('2d');
    this._bus = bus;
    this._loop = loopEngine;
    this._scene = null;
    this._animId = null;
    this._triggeredSteps = new Map(); // `${layerId}-${stepIndex}` -> timestamp
    this._selectedLayerId = null;
    this._stepHistory = new Map(); // layerId → Array of step arrays (newest first)
    this._breatheState = new Map(); // layerId → { deltas: Map<stepPosition, delta>, startTime }
    this._breatheOldSteps = new Map(); // layerId → snapshot of steps before mutation
    this._editMode = null; // { layerId, paramKey, paramMin, paramMax, paramStep } or null
    this._hoveredEditDot = null; // step index or null
    this._draggingEditDot = null; // step index or null

    this._bus.on('cycle:complete', ({ layerId }) => {
      if (!this._scene) return;
      const layer = this._scene.layers.find(l => l.id === layerId);
      if (!layer?._cachedSteps) return;

      if (!this._stepHistory.has(layerId)) this._stepHistory.set(layerId, []);
      const history = this._stepHistory.get(layerId);
      history.unshift([...layer._cachedSteps]); // deep-ish copy (step objects are small)
      if (history.length > 5) history.pop(); // keep max 5 cycles

      // Snapshot steps for breathing animation (before next mutation)
      this._breatheOldSteps.set(layerId, layer._cachedSteps ? [...layer._cachedSteps] : []);
    });

    this._bus.on('layer:mutated', ({ layerId, params, layer }) => {
      if (!layer?._cachedSteps || !this._scene) return;
      const oldSteps = this._breatheOldSteps?.get(layerId);
      if (!oldSteps) return;

      const deltas = new Map();
      const newSteps = layer._cachedSteps;
      for (const newStep of newSteps) {
        const oldStep = oldSteps.find(s => s.position === newStep.position);
        if (oldStep && oldStep.note !== newStep.note) {
          deltas.set(newStep.position, (newStep.note - oldStep.note) / 24); // normalize to -1..1 ish
        }
      }
      if (deltas.size > 0) {
        this._breatheState.set(layerId, { deltas, startTime: performance.now() });
      }
    });

    this._bus.on('step:trigger', ({ layerId, stepIndex }) => {
      this._triggeredSteps.set(`${layerId}-${stepIndex}`, performance.now());
    });

    // Click on canvas to select a layer ring
    this._canvas.addEventListener('click', (e) => {
      if (this._editMode) return; // don't change selection in edit mode
      const rect = this._canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const layer = this.hitTest(x, y);
      if (layer) {
        this._selectedLayerId = layer.id;
        this._bus.emit('layer:select', { layerId: layer.id });
      }
    });

    // Escape key exits edit mode
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this._editMode) {
        this.exitEditMode();
        this._bus.emit('param:edit-end', {});
      }
    });

    // Mouse handlers for edit mode drag
    this._canvas.addEventListener('mousemove', (e) => {
      if (!this._editMode) return;
      const rect = this._canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;

      if (this._draggingEditDot !== null) {
        this._handleEditDrag(mx, my);
        return;
      }

      // Hit test for edit mode dots
      this._hoveredEditDot = this._hitTestEditDot(mx, my);
      this._canvas.style.cursor = this._hoveredEditDot !== null ? 'grab' : 'default';
    });

    this._canvas.addEventListener('mousedown', (e) => {
      if (!this._editMode || this._hoveredEditDot === null) return;
      this._draggingEditDot = this._hoveredEditDot;
      this._canvas.style.cursor = 'grabbing';
      e.preventDefault();
    });

    document.addEventListener('mouseup', () => {
      if (this._draggingEditDot !== null) {
        this._draggingEditDot = null;
        this._canvas.style.cursor = this._hoveredEditDot !== null ? 'grab' : 'default';
      }
    });

    this._shockwave = null; // { startTime, intensity }
    this._bus.on('extinction:triggered', ({ intensity }) => {
      this._shockwave = { startTime: performance.now(), intensity };
    });

    this._resize();
    window.addEventListener('resize', () => this._resize());
  }

  enterEditMode(layerId, paramKey, paramMin, paramMax, paramStep) {
    this._editMode = { layerId, paramKey, paramMin, paramMax, paramStep };
  }

  exitEditMode() {
    this._editMode = null;
    this._hoveredEditDot = null;
    this._draggingEditDot = null;
    this._canvas.style.cursor = 'default';
  }

  setSelectedLayer(layerId) {
    this._selectedLayerId = layerId;
  }

  setScene(scene) {
    this._scene = scene;
    this._stepHistory.clear();
  }

  start() {
    if (this._animId) return;
    const tick = () => {
      this._draw();
      this._animId = requestAnimationFrame(tick);
    };
    tick();
  }

  stop() {
    if (this._animId) {
      cancelAnimationFrame(this._animId);
      this._animId = null;
    }
    this._draw();
  }

  _resize() {
    const dpr = window.devicePixelRatio || 1;
    const rect = this._canvas.getBoundingClientRect();
    this._canvas.width = rect.width * dpr;
    this._canvas.height = rect.height * dpr;
    this._ctx.setTransform(1, 0, 0, 1, 0, 0);
    this._ctx.scale(dpr, dpr);
    this._width = rect.width;
    this._height = rect.height;
  }

  _draw() {
    const ctx = this._ctx;
    const cx = this._width / 2;
    const cy = this._height / 2;

    ctx.clearRect(0, 0, this._width, this._height);

    if (!this._scene || this._scene.layers.length === 0) {
      this._drawEmptyState(ctx, cx, cy);
      return;
    }

    const layers = this._scene.layers;
    const maxRings = 4;
    const visibleLayers = layers.slice(0, maxRings);
    const maxRadius = Math.min(cx, cy) * 0.85;
    const minRadius = maxRadius * 0.25;
    const ringSpacing = visibleLayers.length > 1
      ? (maxRadius - minRadius) / (visibleLayers.length - 1)
      : 0;

    // Playhead (drawn BEFORE rings so dots render on top)
    const angle = this._loop.getPlayheadAngle() * Math.PI * 2 - Math.PI / 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(
      cx + Math.cos(angle) * (maxRadius + 20),
      cy + Math.sin(angle) * (maxRadius + 20)
    );
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Center dot
    ctx.beginPath();
    ctx.arc(cx, cy, 3, 0, Math.PI * 2);
    ctx.fillStyle = '#444';
    ctx.fill();

    // Draw rings (on top of playhead)
    for (let i = 0; i < visibleLayers.length; i++) {
      const layer = visibleLayers[i];
      const radius = visibleLayers.length === 1
        ? (minRadius + maxRadius) / 2
        : minRadius + i * ringSpacing;

      if (this._editMode && this._editMode.layerId === layer.id) {
        this._drawRingEditMode(ctx, cx, cy, radius, layer);
      } else {
        const prevAlpha = ctx.globalAlpha;
        if (this._editMode) ctx.globalAlpha = 0.3;
        this._drawRing(ctx, cx, cy, radius, layer);
        ctx.globalAlpha = prevAlpha;
      }
    }

    // Shockwave effect
    if (this._shockwave) {
      const elapsed = (performance.now() - this._shockwave.startTime) / 1000;
      if (elapsed < 1.5) {
        const maxRadius = Math.max(cx, cy) * 1.2;
        const waveRadius = elapsed * maxRadius;
        const alpha = Math.max(0, 0.4 * (1 - elapsed / 1.5));
        ctx.beginPath();
        ctx.arc(cx, cy, waveRadius, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255, 100, 100, ${alpha})`;
        ctx.lineWidth = 3 * (1 - elapsed / 1.5);
        ctx.stroke();

        // Center flash
        if (elapsed < 0.3) {
          const flashAlpha = 0.3 * (1 - elapsed / 0.3);
          ctx.beginPath();
          ctx.arc(cx, cy, 30 * (1 - elapsed / 0.3), 0, Math.PI * 2);
          ctx.fillStyle = `rgba(255, 150, 100, ${flashAlpha})`;
          ctx.fill();
        }
      } else {
        this._shockwave = null;
      }
    }

    // Cleanup old triggered steps (>300ms)
    const now = performance.now();
    for (const [key, t] of this._triggeredSteps) {
      if (now - t > 300) this._triggeredSteps.delete(key);
    }
  }

  _drawRingEditMode(ctx, cx, cy, baseRadius, layer) {
    const edit = this._editMode;
    const steps = layer.params.steps?.value || 16;
    const color = layer.color || '#ffffff';
    const radius = baseRadius * 1.2; // zoom
    const editRange = radius * 0.3; // dots can move ±30% of radius

    // Draw range arcs (min and max bounds)
    ctx.beginPath();
    ctx.arc(cx, cy, radius - editRange, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, radius + editRange, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Center ring line
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.strokeStyle = this._colorWithAlpha(color, 0.2);
    ctx.lineWidth = 1;
    ctx.stroke();

    // Draw dots at radial positions based on param value
    const generatedSteps = layer._cachedSteps || [];
    const stepMap = new Map();
    for (const s of generatedSteps) stepMap.set(s.position, s);

    for (let i = 0; i < steps; i++) {
      const angle = (i / steps) * Math.PI * 2 - Math.PI / 2;
      const step = stepMap.get(i);

      // Get the param value for this step
      let paramValue;
      if (edit.paramKey === 'note' && step) {
        paramValue = step.note;
      } else if (edit.paramKey === 'velocity' && step) {
        paramValue = step.velocity;
      } else if (edit.paramKey === 'probability' && step) {
        paramValue = step.probability;
      } else {
        // For generator-level params (same value for all steps)
        paramValue = layer.params[edit.paramKey]?.value;
      }

      if (paramValue === undefined) {
        // Inactive step
        const x = cx + Math.cos(angle) * radius;
        const y = cy + Math.sin(angle) * radius;
        ctx.beginPath();
        ctx.arc(x, y, 1.5, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,0.05)';
        ctx.fill();
        continue;
      }

      // Map param value to radial offset
      const normalized = (paramValue - edit.paramMin) / Math.max(edit.paramMax - edit.paramMin, 1);
      const dotRadius = radius - editRange + normalized * editRange * 2;

      const x = cx + Math.cos(angle) * dotRadius;
      const y = cy + Math.sin(angle) * dotRadius;

      // Draw dot (larger in edit mode)
      const isHovered = this._hoveredEditDot === i;
      const dotSize = isHovered ? 10 : 7;

      ctx.beginPath();
      ctx.arc(x, y, dotSize, 0, Math.PI * 2);
      ctx.fillStyle = isHovered
        ? this._colorWithAlpha(color, 0.9)
        : this._colorWithAlpha(color, 0.6);
      ctx.fill();

      // Value label on hover
      if (isHovered) {
        ctx.fillStyle = 'rgba(255,255,255,0.8)';
        ctx.font = '10px SF Mono, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(Math.round(paramValue), x, y - 14);
      }
    }
  }

  _drawRing(ctx, cx, cy, radius, layer) {
    const steps = layer.params.steps?.value || 16;
    const color = layer.color || '#ffffff';

    // Ring circle (highlight if selected)
    const isSelected = layer.id === this._selectedLayerId;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    if (isSelected) {
      ctx.strokeStyle = layer.muted ? 'rgba(255,255,255,0.15)' : this._colorWithAlpha(color, 0.5);
      ctx.lineWidth = 2.5;
    } else {
      ctx.strokeStyle = layer.muted ? 'rgba(255,255,255,0.05)' : this._colorWithAlpha(color, 0.2);
      ctx.lineWidth = 1.5;
    }
    ctx.stroke();

    // Decay trails: ghost dots from previous cycles
    const history = this._stepHistory.get(layer.id) || [];
    for (let h = history.length - 1; h >= 0; h--) {
      const pastSteps = history[h];
      const ghostAlpha = 0.03 + (0.07 * (history.length - h) / history.length); // 0.03 to 0.10
      const pastStepMap = new Map();
      for (const s of pastSteps) pastStepMap.set(s.position, s);

      for (let i = 0; i < steps; i++) {
        const pastStep = pastStepMap.get(i);
        if (!pastStep) continue;
        const angle = (i / steps) * Math.PI * 2 - Math.PI / 2;
        const x = cx + Math.cos(angle) * radius;
        const y = cy + Math.sin(angle) * radius;
        const size = 2 + (pastStep.velocity / 127) * 3; // slightly smaller than active
        ctx.beginPath();
        ctx.arc(x, y, size, 0, Math.PI * 2);
        ctx.fillStyle = this._colorWithAlpha(color, ghostAlpha);
        ctx.fill();
      }
    }

    const generatedSteps = layer._cachedSteps || [];
    const stepMap = new Map();
    for (const s of generatedSteps) {
      stepMap.set(s.position, s);
    }

    for (let i = 0; i < steps; i++) {
      const angle = (i / steps) * Math.PI * 2 - Math.PI / 2;
      const x = cx + Math.cos(angle) * radius;
      const y = cy + Math.sin(angle) * radius;

      const step = stepMap.get(i);
      const muted = layer.muted;

      if (!step) {
        ctx.beginPath();
        ctx.arc(x, y, 1.5, 0, Math.PI * 2);
        ctx.fillStyle = muted ? 'rgba(255,255,255,0.03)' : 'rgba(255,255,255,0.08)';
        ctx.fill();
        continue;
      }

      // Breathing offset for mutation animation
      const breathe = this._breatheState.get(layer.id);
      let breatheOffset = 0;
      if (breathe) {
        const elapsed = performance.now() - breathe.startTime;
        const totalDuration = 500; // ms
        if (elapsed < totalDuration) {
          const delta = breathe.deltas.get(i) || 0;
          const t = elapsed / totalDuration;
          const ease = 1 - t * t; // quadratic ease-out
          breatheOffset = delta * 8 * ease; // max 8px shift
        } else {
          this._breatheState.delete(layer.id);
        }
      }

      const breatheR = radius + breatheOffset;
      const bx = cx + Math.cos(angle) * breatheR;
      const by = cy + Math.sin(angle) * breatheR;

      const baseSize = 4 + (step.velocity / 127) * 6;
      const alpha = muted
        ? 0.15  // dimmed but visible
        : 0.5 + step.probability * 0.5;

      // Glow for recently triggered (skip if muted)
      let glowScale = 1;
      if (!muted) {
        const trigKey = `${layer.id}-${i}`;
        const trigTime = this._triggeredSteps.get(trigKey);
        if (trigTime) {
          const elapsed = performance.now() - trigTime;
          glowScale = 1 + Math.max(0, 1 - elapsed / 300) * 1.2;

          const glowAlpha = 0.35 * (1 - elapsed / 300);
          if (glowAlpha > 0) {
            ctx.beginPath();
            ctx.arc(bx, by, baseSize * glowScale * 1.5, 0, Math.PI * 2);
            ctx.fillStyle = this._colorWithAlpha(color, glowAlpha);
            ctx.fill();
          }
        }
      }

      ctx.beginPath();
      ctx.arc(bx, by, baseSize * glowScale, 0, Math.PI * 2);
      ctx.fillStyle = this._colorWithAlpha(color, alpha);
      ctx.fill();
    }
  }

  _drawEmptyState(ctx, cx, cy) {
    ctx.fillStyle = '#333';
    ctx.font = '14px SF Mono, Fira Code, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('Cmd+K to add a layer', cx, cy);
  }

  _colorWithAlpha(hex, alpha) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r},${g},${b},${alpha})`;
  }

  _hitTestEditDot(mx, my) {
    if (!this._editMode || !this._scene) return null;
    const layer = this._scene.layers.find(l => l.id === this._editMode.layerId);
    if (!layer) return null;

    const cx = this._width / 2;
    const cy = this._height / 2;
    const steps = layer.params.steps?.value || 16;

    // Get the ring's base radius (same calculation as in _draw)
    const layers = this._scene.layers.slice(0, 4);
    const maxRadius = Math.min(cx, cy) * 0.85;
    const minRadius = maxRadius * 0.25;
    const ringSpacing = layers.length > 1 ? (maxRadius - minRadius) / (layers.length - 1) : 0;
    const layerIdx = layers.findIndex(l => l.id === layer.id);
    const baseRadius = layers.length === 1 ? (minRadius + maxRadius) / 2 : minRadius + layerIdx * ringSpacing;
    const radius = baseRadius * 1.2;

    for (let i = 0; i < steps; i++) {
      const angle = (i / steps) * Math.PI * 2 - Math.PI / 2;
      // Simplified — check proximity to the ring at this angle
      const x = cx + Math.cos(angle) * radius;
      const y = cy + Math.sin(angle) * radius;
      const dist = Math.sqrt((mx - x) ** 2 + (my - y) ** 2);
      if (dist < 15) return i;
    }
    return null;
  }

  _handleEditDrag(mx, my) {
    if (!this._editMode || this._draggingEditDot === null || !this._scene) return;

    const layer = this._scene.layers.find(l => l.id === this._editMode.layerId);
    if (!layer) return;

    const cx = this._width / 2;
    const cy = this._height / 2;
    const edit = this._editMode;

    // Calculate distance from center
    const dist = Math.sqrt((mx - cx) ** 2 + (my - cy) ** 2);

    // Get ring radius
    const layers = this._scene.layers.slice(0, 4);
    const maxRadius = Math.min(cx, cy) * 0.85;
    const minRadius = maxRadius * 0.25;
    const ringSpacing = layers.length > 1 ? (maxRadius - minRadius) / (layers.length - 1) : 0;
    const layerIdx = layers.findIndex(l => l.id === layer.id);
    const baseRadius = layers.length === 1 ? (minRadius + maxRadius) / 2 : minRadius + layerIdx * ringSpacing;
    const radius = baseRadius * 1.2;
    const editRange = radius * 0.3;

    // Map distance to param value
    const normalized = Math.max(0, Math.min(1, (dist - (radius - editRange)) / (editRange * 2)));
    const value = edit.paramMin + normalized * (edit.paramMax - edit.paramMin);
    const snapped = Math.round(value / edit.paramStep) * edit.paramStep;
    const clamped = Math.max(edit.paramMin, Math.min(edit.paramMax, snapped));

    // Apply the value
    if (layer.params[edit.paramKey]) {
      layer.params[edit.paramKey] = { ...layer.params[edit.paramKey], value: clamped };
      this._bus.emit('param:edited', { layerId: layer.id, paramKey: edit.paramKey, value: clamped });
    }
  }

  /** Returns the layer under the given canvas coordinates, or null */
  hitTest(canvasX, canvasY) {
    if (!this._scene) return null;
    const cx = this._width / 2;
    const cy = this._height / 2;
    const dist = Math.sqrt((canvasX - cx) ** 2 + (canvasY - cy) ** 2);

    const layers = this._scene.layers.slice(0, 4);
    const maxRadius = Math.min(cx, cy) * 0.85;
    const minRadius = maxRadius * 0.25;
    const ringSpacing = layers.length > 1
      ? (maxRadius - minRadius) / (layers.length - 1)
      : 0;
    const hitMargin = 15;

    for (let i = 0; i < layers.length; i++) {
      const radius = layers.length === 1
        ? (minRadius + maxRadius) / 2
        : minRadius + i * ringSpacing;
      if (Math.abs(dist - radius) < hitMargin) {
        return layers[i];
      }
    }
    return null;
  }
}
