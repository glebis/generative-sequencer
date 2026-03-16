# Ring Controls — Interactive Parameter Visualization

## Overview

Transform the radial rings from passive displays into interactive control surfaces. When a parameter is selected, the ring morphs to show that param's values as dot positions, each dot becomes a draggable knob, and mutation is visible as "breathing" — dots shifting radially as params evolve.

## Interaction Model

### Normal Mode (default)
- Rings display as they do now — dots sized by velocity, opacified by probability
- **Mutation breathing**: after each mutation cycle, dots animate a brief radial shift showing the param change, then settle. This creates a living, breathing quality to the rings.

### Edit Mode (activated by clicking a param label in sidebar)
1. The selected ring **zooms to 1.2x scale**, other rings fade to 30% opacity
2. Dots shift to show the **selected param's value** as radial position (center = min, edge = max)
3. A **range arc** appears behind each dot showing the param's min/max bounds
4. Each dot becomes **draggable radially** — drag to change that step's value for the selected param
5. Clicking elsewhere, pressing Escape, or clicking the param label again exits edit mode

### Param Locking
- **Per-param lock**: click a lock icon next to param label → freezes ALL steps for that param (mutation skips it)
- Locked params show dots with a subtle outline ring instead of solid fill
- Lock state stored on the param schema: `param.locked = true`

## Visual Spec

### Mutation Breathing (Normal Mode)
- On `layer:mutated` event, for each visible ring:
  - Calculate the delta for each dot's note (or primary mutatable param)
  - Animate dots radially: shift outward for positive change, inward for negative
  - Shift amount: `deltaPixels = (newValue - oldValue) / (max - min) * 8px`
  - Animation: ease-out over 300ms, then settle back to normal position over 200ms
  - Total breathing cycle: 500ms
- Result: rings visibly "breathe" on each mutation — expanding and contracting subtly

### Edit Mode Visuals
- **Zoom**: selected ring scales to 1.2x via transform. Transition: 300ms ease-out-expo.
- **Fade**: other rings opacity 0.3. Transition: 200ms.
- **Dot repositioning**: each dot moves from its angular position on the ring to a radial position representing the param value. The angular position stays the same (step position), but the distance from center changes.
  - `radius = minRadius + (paramValue - paramMin) / (paramMax - paramMin) * (maxRadius - minRadius)`
  - Where minRadius/maxRadius are the inner/outer bounds of the ring's edit zone
- **Range arcs**: thin lines at the min and max radial positions, connected by a faint fill
- **Drag handle**: dot grows to 12px diameter on hover, cursor changes to grab
- **Active drag**: dot fills with accent color, value readout appears next to it

### Locked Dot Appearance
- Outline stroke instead of solid fill
- Small pin/lock icon (unicode ⚿ or simple dot-in-circle)
- Mutation breathing skips locked dots — they stay still while others breathe

## Implementation

### State
```javascript
// On RadialRenderer
this._editMode = null; // { layerId, paramKey, paramSchema } or null
this._breatheState = new Map(); // layerId → { deltas: Map<position, delta>, startTime }
```

### Key Changes

**radial-renderer.js:**
- `enterEditMode(layerId, paramKey)` — zoom ring, reposition dots, enable drag
- `exitEditMode()` — restore normal view
- `_drawRingEditMode()` — alternative render path for the edited ring
- `_animateBreathing()` — radial shift animation on mutation
- Canvas mousedown/mousemove/mouseup handlers for radial drag

**layer-sidebar.js:**
- Param labels become clickable (emit `param:edit-request` with layerId + paramKey)
- Lock icon next to each mutatable param
- Visual indicator when a param is in edit mode

**mutation-engine.js:**
- Check `param.locked` flag — skip mutation for locked params

**main.js:**
- Wire `param:edit-request` → `renderer.enterEditMode()`
- Wire lock toggle → update param schema

### Files
| File | Change |
|------|--------|
| `src/ui/radial-renderer.js` | Edit mode, breathing animation, drag interaction |
| `src/ui/layer-sidebar.js` | Clickable param labels, lock icons, edit mode indicator |
| `src/core/mutation-engine.js` | Respect `param.locked` flag |
| `src/main.js` | Wire edit/lock events |
| `src/styles.css` | Lock icon, edit-mode param highlight styles |

## MVP Scope
- Mutation breathing (normal mode) — always on
- Edit mode for generator params (click label → ring morphs)
- Radial drag to edit values
- Per-param lock toggle
- Zoom + fade on edit

## Deferred
- Edit mode for voice/melodic params (generator params first)
- Per-step locking (vs per-param)
- Range boundary editing (dragging min/max arcs)
- Undo for drag edits
