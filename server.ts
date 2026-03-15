import express from 'express';
import { createServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import Anthropic from '@anthropic-ai/sdk';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = parseInt(process.env.PORT || '3000', 10);
const isDev = process.env.NODE_ENV !== 'production';

const anthropic = new Anthropic();

async function main() {
  const app = express();
  app.use(express.json());

  // Serve agent-generated modules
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
  });
}

// --- Agent Integration ---

async function handleGenerate(ws: WebSocket, msg: { requestId: string; prompt: string; context?: any }) {
  const { requestId, prompt, context } = msg;

  try {
    const isSimple = isSimpleRequest(prompt);

    if (isSimple) {
      ws.send(JSON.stringify({ type: 'stream', requestId, token: 'Generating pattern config...' }));
      const result = await generatePatternConfig(prompt);
      ws.send(JSON.stringify({ type: 'complete', requestId, result }));
    } else {
      ws.send(JSON.stringify({ type: 'stream', requestId, token: 'Generating module code...' }));
      const result = await generateModuleCode(prompt, context);
      ws.send(JSON.stringify({ type: 'complete', requestId, result }));
    }
  } catch (err: any) {
    ws.send(JSON.stringify({ type: 'error', requestId, error: err.message }));
  }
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
  const response = await anthropic.messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 1024,
    system: PATTERN_SYSTEM_PROMPT,
    messages: [{ role: 'user', content: prompt }],
  });

  const text = response.content[0].type === 'text' ? response.content[0].text : '';
  return JSON.parse(text);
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
  const response = await anthropic.messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 4096,
    system: MODULE_SYSTEM_PROMPT,
    messages: [{ role: 'user', content: prompt }],
  });

  const code = response.content[0].type === 'text' ? response.content[0].text : '';

  const isVoice = /voice|synth|sound|tone|pad|lead|bass sound/i.test(prompt);
  const type = isVoice ? 'voice' : 'generator';
  const dir = type === 'voice' ? 'modules/voices' : 'modules/generators';

  const idMatch = code.match(/id:\s*['"]([^'"]+)['"]/);
  const moduleId = idMatch ? idMatch[1] : `gen-${Date.now()}`;
  const filename = `${moduleId}.js`;
  const filePath = path.join(__dirname, dir, filename);

  fs.mkdirSync(path.join(__dirname, dir), { recursive: true });
  fs.writeFileSync(filePath, code, 'utf-8');

  return {
    moduleId,
    path: `/${dir}/${filename}`,
    type,
  };
}

main().catch(console.error);
