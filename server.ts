import express from 'express';
import { createServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = parseInt(process.env.PORT || '3000', 10);

// Sanitize moduleId — strip path separators, allow only alphanumeric + dash + underscore
function sanitizeModuleId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || `gen-${Date.now()}`;
}
const isDev = process.env.NODE_ENV !== 'production';

// Load .env file if present (OVERRIDES inherited env, even with empty values)
try {
  const envPath = path.join(__dirname, '.env');
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf-8').split('\n')) {
      const match = line.match(/^([A-Z_]+)=(.*)/);
      if (match) process.env[match[1]] = match[2].trim();
    }
  }
} catch (_) {}

const apiKey = process.env.ANTHROPIC_API_KEY?.trim() || '';

// Lazy-init Anthropic client
let _anthropic: any = null;
async function getAnthropic() {
  if (_anthropic) return _anthropic;
  if (!apiKey) return null;
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  _anthropic = new Anthropic({ apiKey });
  return _anthropic;
}

async function main() {
  const app = express();
  app.use(express.json());

  app.use('/modules', express.static(path.join(__dirname, 'modules')));

  if (isDev) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, 'dist')));
  }

  // --- REST API ---

  app.post('/api/generate-pattern', async (req, res) => {
    try {
      const { prompt, generatorId } = req.body;
      if (!prompt) return res.status(400).json({ error: 'prompt required' });
      const result = await generatePatternConfig(prompt, generatorId);
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/generate-module', async (req, res) => {
    try {
      const { prompt, context } = req.body;
      if (!prompt) return res.status(400).json({ error: 'prompt required' });
      const result = await generateModuleCode(prompt, context);
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- HTTP + WS Server ---

  const server = createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws: WebSocket) => {
    console.log('WS client connected');

    ws.on('message', async (raw: Buffer) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg.type === 'generate') {
          await handleGenerate(ws, msg);
        }
      } catch (err: any) {
        ws.send(JSON.stringify({ type: 'error', error: err.message }));
      }
    });
  });

  server.listen(PORT, () => {
    console.log(`Generative Sequencer running at http://localhost:${PORT}`);
    if (apiKey) {
      console.log(`  API key: ${apiKey.slice(0, 12)}... (AI generation enabled)`);
    } else {
      console.log('  No API key — Cmd+K uses local pattern presets');
      console.log('  Add ANTHROPIC_API_KEY=sk-... to .env file to enable AI generation');
    }
  });
}

// --- Agent Integration ---

async function handleGenerate(ws: WebSocket, msg: { requestId: string; prompt: string; context?: any }) {
  const { requestId, prompt, context } = msg;

  try {
    const client = await getAnthropic();

    if (!client) {
      ws.send(JSON.stringify({ type: 'stream', requestId, token: '[offline mode] Generating from keywords...' }));
      const result = generateLocalPattern(prompt);
      ws.send(JSON.stringify({ type: 'complete', requestId, result }));
      return;
    }

    const isSimple = isSimpleRequest(prompt);
    const systemPrompt = isSimple ? PATTERN_SYSTEM_PROMPT : MODULE_SYSTEM_PROMPT;
    const maxTokens = isSimple ? 1024 : 4096;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);

    try {
      let fullText = '';
      const stream = client.messages.stream({
        model: 'claude-sonnet-4-6',
        max_tokens: maxTokens,
        system: systemPrompt,
        messages: [{ role: 'user', content: prompt }],
      }, { signal: controller.signal });

      stream.on('text', (text: string) => {
        fullText += text;
        try { ws.send(JSON.stringify({ type: 'stream', requestId, token: text })); } catch (_) {}
      });

      await stream.finalMessage();

      let result;
      if (isSimple) {
        result = JSON.parse(fullText);
      } else {
        // Code generation — write file
        const isVoice = /voice|synth|sound|tone|pad|lead|bass sound/i.test(prompt);
        const type = isVoice ? 'voice' : 'generator';
        const dir = type === 'voice' ? 'modules/voices' : 'modules/generators';
        const idMatch = fullText.match(/id:\s*['"]([^'"]+)['"]/);
        const moduleId = sanitizeModuleId(idMatch ? idMatch[1] : `gen-${Date.now()}`);
        const filename = `${moduleId}.js`;
        const filePath = path.join(__dirname, dir, filename);
        const resolvedPath = path.resolve(filePath);
        const modulesDir = path.resolve(path.join(__dirname, dir));
        if (!resolvedPath.startsWith(modulesDir)) {
          throw new Error('Invalid module path');
        }
        fs.mkdirSync(path.join(__dirname, dir), { recursive: true });
        fs.writeFileSync(filePath, fullText, 'utf-8');
        result = { moduleId, path: `/${dir}/${filename}`, type };
      }

      ws.send(JSON.stringify({ type: 'complete', requestId, result }));
    } finally {
      clearTimeout(timeout);
    }
  } catch (err: any) {
    const message = err.name === 'AbortError'
      ? 'Generation timed out after 30s'
      : err.message;
    ws.send(JSON.stringify({ type: 'error', requestId, error: message }));
  }
}

// --- Local fallback (no API key) ---

function generateLocalPattern(prompt: string) {
  const lower = prompt.toLowerCase();

  // Parse numbers from prompt
  const nums = prompt.match(/\d+/g)?.map(Number) || [];
  const steps = nums.find(n => n >= 4 && n <= 64) || 16;
  const pulses = nums.find(n => n >= 1 && n <= steps && n !== steps) || Math.ceil(steps * 0.3);

  // Detect instrument/character for voice preset
  let generatorId = 'euclidean';
  let oscType = 'triangle';
  let note = 60;
  let filterFreq = 800;
  let adsr = { a: 5, d: 120, s: 0.3, r: 200 };

  if (/kick|bass drum|low drum/i.test(lower)) {
    oscType = 'sine'; note = 36; filterFreq = 200;
    adsr = { a: 2, d: 200, s: 0.1, r: 100 };
  } else if (/bass|sub|low/i.test(lower)) {
    oscType = 'triangle'; note = 36; filterFreq = 400;
    adsr = { a: 5, d: 300, s: 0.5, r: 200 };
  } else if (/hat|hi-?hat|cymbal|tick|click/i.test(lower)) {
    oscType = 'square'; note = 84; filterFreq = 6000;
    adsr = { a: 1, d: 30, s: 0, r: 30 };
  } else if (/snare|clap|rim|crack/i.test(lower)) {
    oscType = 'sawtooth'; note = 72; filterFreq = 3000;
    adsr = { a: 1, d: 80, s: 0, r: 60 };
  } else if (/bell|chime|metallic|ring/i.test(lower)) {
    oscType = 'sine'; note = 72; filterFreq = 4000;
    adsr = { a: 2, d: 800, s: 0.2, r: 500 };
  } else if (/noise|pink|white|texture|hiss/i.test(lower)) {
    oscType = 'sawtooth'; note = 96; filterFreq = 8000;
    adsr = { a: 1, d: 15, s: 0, r: 10 };
    generatorId = 'probabilistic';
  } else if (/pad|ambient|drone|wash|atmo/i.test(lower)) {
    oscType = 'sawtooth'; note = 48; filterFreq = 600;
    adsr = { a: 200, d: 500, s: 0.6, r: 1000 };
  } else if (/pluck|string|pizz/i.test(lower)) {
    oscType = 'triangle'; note = 60; filterFreq = 2000;
    adsr = { a: 2, d: 150, s: 0.1, r: 100 };
  } else if (/lead|melody|synth/i.test(lower)) {
    oscType = 'sawtooth'; note = 60; filterFreq = 1500;
    adsr = { a: 5, d: 100, s: 0.5, r: 150 };
  } else if (/pulse|blip|beep/i.test(lower)) {
    oscType = 'square'; note = 72; filterFreq = 2000;
    adsr = { a: 1, d: 40, s: 0, r: 30 };
  }

  // Choose generator (noise detection above may have already set it)
  if (generatorId === 'euclidean') {
    if (/random|prob|chance|scatter|noise|texture|sparse|generative/i.test(lower)) {
      generatorId = 'probabilistic';
    } else if (/pattern|sequence|manual|step/i.test(lower)) {
      generatorId = 'step-sequencer';
    }
  }

  const baseResult: any = {
    generatorId,
    voicePreset: {
      oscType,
      adsr,
      filter: { type: 'lowpass' as const, freq: filterFreq, q: 2.0 },
      effect: { type: 'delay' as const, time: 150, feedback: 0.2, mix: 0.15 },
    },
  };

  if (generatorId === 'euclidean') {
    baseResult.params = {
      steps: { value: steps, min: 1, max: 256, step: 1, mutatable: false },
      pulses: { value: pulses, min: 0, max: 64, step: 1, mutatable: true, drift: 0.1 },
      rotation: { value: 0, min: 0, max: 255, step: 1, mutatable: true, drift: 0.3 },
      note: { value: note, min: 0, max: 127, step: 1, mutatable: true, drift: 0.05 },
      velocity: { value: 100, min: 1, max: 127, step: 1, mutatable: true, drift: 0.05 },
    };
  } else if (generatorId === 'probabilistic') {
    baseResult.params = {
      steps: { value: steps, min: 1, max: 256, step: 1, mutatable: false },
      density: { value: 0.5, min: 0, max: 1, step: 0.01, mutatable: true, drift: 0.15 },
      note: { value: note, min: 0, max: 127, step: 1, mutatable: true, drift: 0.05 },
      velocity: { value: 100, min: 1, max: 127, step: 1, mutatable: true, drift: 0.05 },
      seed: { value: Math.floor(Math.random() * 9999) + 1, min: 1, max: 9999, step: 1, mutatable: true, drift: 0.5 },
    };
  } else {
    const positions = Array.from({ length: pulses }, (_, i) => Math.floor(i * steps / pulses));
    baseResult.params = {
      steps: { value: steps, min: 1, max: 256, step: 1, mutatable: false },
      pattern: { value: positions.join(','), min: 0, max: 0, step: 1, mutatable: false },
      note: { value: note, min: 0, max: 127, step: 1, mutatable: true, drift: 0.05 },
      velocity: { value: 100, min: 1, max: 127, step: 1, mutatable: true, drift: 0.05 },
    };
  }

  return baseResult;
}

function isSimpleRequest(prompt: string): boolean {
  const simplePatterns = [
    /euclidean/i, /kick/i, /snare/i, /hi-?hat/i, /bass/i,
    /\d+\s*(steps?|over|of)\s*\d+/i,
  ];
  const forceCode = prompt.startsWith('create:');
  return !forceCode && simplePatterns.some(p => p.test(prompt));
}

const PATTERN_SYSTEM_PROMPT = `You are a music pattern generator. Given a natural language description, return a JSON object with:
- generatorId: one of "euclidean", "step-sequencer", "probabilistic"
- params: parameter values matching the generator's schema (each param is { value, min, max, step, mutatable, drift })
- voicePreset: compact voice preset

Generator schemas:
- euclidean: { steps: 1-256, pulses: 0-64, rotation: 0-255, note: 0-127, velocity: 1-127 }
- step-sequencer: { steps: 1-256, pattern: "comma-separated positions", note: 0-127, velocity: 1-127 }
- probabilistic: { steps: 1-256, density: 0.0-1.0, note: 0-127, velocity: 1-127, seed: 1-9999 }

Voice presets:
- oscType: sine | sawtooth | triangle | square
- adsr: { a: 1-5000ms, d: 1-5000ms, s: 0.0-1.0, r: 1-5000ms }
- filter: { type: lowpass|highpass|bandpass, freq: 20-20000, q: 0.1-20.0 }
- effect: { type: delay|none, time: ms, feedback: 0-1, mix: 0-1 }

Return ONLY valid JSON, no markdown fences.`;

async function generatePatternConfig(prompt: string, generatorId?: string): Promise<any> {
  const client = await getAnthropic();
  if (!client) return generateLocalPattern(prompt);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);

  try {
    const response = await client.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 1024,
      system: PATTERN_SYSTEM_PROMPT,
      messages: [{ role: 'user', content: prompt }],
    }, { signal: controller.signal });

    const text = response.content[0].type === 'text' ? response.content[0].text : '';
    return JSON.parse(text);
  } finally {
    clearTimeout(timeout);
  }
}

const MODULE_SYSTEM_PROMPT = `You are a Web Audio synthesis module generator. Generate a single ES module file.

For generators, export default an object with:
  { id: string, name: string, params: { [key]: { value, min, max, step, mutatable, drift } }, generate(params): Step[] }
  Step = { position: number, note: number, velocity: number, probability: number }

For voices, export default an object with:
  { id: string, name: string, createVoice(audioCtx): { output: AudioNode, trigger(note, velocity, time), release() }, params: {...} }

Use Web Audio API only. No external imports. The module must be self-contained.
Return ONLY the JavaScript code, no markdown fences.`;

async function generateModuleCode(prompt: string, context?: any): Promise<any> {
  const client = await getAnthropic();
  if (!client) {
    return { error: 'No ANTHROPIC_API_KEY set. Code generation requires an API key.' };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);

  let code: string;
  try {
    const response = await client.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 4096,
      system: MODULE_SYSTEM_PROMPT,
      messages: [{ role: 'user', content: prompt }],
    }, { signal: controller.signal });

    code = response.content[0].type === 'text' ? response.content[0].text : '';
  } finally {
    clearTimeout(timeout);
  }

  const isVoice = /voice|synth|sound|tone|pad|lead|bass sound/i.test(prompt);
  const type = isVoice ? 'voice' : 'generator';
  const dir = type === 'voice' ? 'modules/voices' : 'modules/generators';

  const idMatch = code.match(/id:\s*['"]([^'"]+)['"]/);
  const moduleId = sanitizeModuleId(idMatch ? idMatch[1] : `gen-${Date.now()}`);
  const filename = `${moduleId}.js`;
  const filePath = path.join(__dirname, dir, filename);
  const resolvedPath = path.resolve(filePath);
  const modulesDir = path.resolve(path.join(__dirname, dir));
  if (!resolvedPath.startsWith(modulesDir)) {
    throw new Error('Invalid module path');
  }

  fs.mkdirSync(path.join(__dirname, dir), { recursive: true });
  fs.writeFileSync(filePath, code, 'utf-8');

  return { moduleId, path: `/${dir}/${filename}`, type };
}

main().catch(console.error);
