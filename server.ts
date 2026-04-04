import express from 'express';
import { createServer } from 'http';
import { createServer as createHttpsServer } from 'https';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import { query } from '@anthropic-ai/claude-agent-sdk';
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

// Agent SDK query helper — works with subscription (no key) or BYOK (key present)
async function agentQuery(systemPrompt: string, userPrompt: string): Promise<string> {
  // Combine system instructions into the prompt since Agent SDK's systemPrompt
  // may be overridden by the SDK's own system prompt
  const fullPrompt = `${systemPrompt}\n\n---\n\nUser request: ${userPrompt}`;
  let resultText = '';
  const TIMEOUT_MS = 120_000;
  const t0 = Date.now();
  const elapsed = () => `${((Date.now() - t0) / 1000).toFixed(1)}s`;
  const abortController = new AbortController();
  const timeout = setTimeout(() => abortController.abort(), TIMEOUT_MS);

  try {
    for await (const message of query({
      prompt: fullPrompt,
      options: {
        model: 'claude-sonnet-4-6',
        maxTurns: 1,
        allowedTools: [],
        permissionMode: 'dontAsk',
        ...(apiKey ? { env: { ANTHROPIC_API_KEY: apiKey } } : {}),
      },
    })) {
      if (abortController.signal.aborted) throw new Error(`Generation timed out after ${TIMEOUT_MS / 1000}s`);
      if ('result' in message) {
        resultText = message.result;
        process.stdout.write(`\r\x1b[K[${elapsed()}] result received (${resultText.length} chars)\n`);
      } else {
        const label = message.type + ('subtype' in message ? `:${(message as any).subtype}` : '');
        process.stdout.write(`\r\x1b[K[${elapsed()}] ${label}`);
      }
    }
    process.stdout.write(`\r\x1b[K[${elapsed()}] done\n`);
  } finally {
    clearTimeout(timeout);
  }
  return resultText;
}

// Strip markdown fences from response, preserving full content inside
function stripFences(text: string): string {
  // Extract content from fenced block (greedy — captures everything between first and last fence)
  const fenceMatch = text.match(/```(?:json|javascript|js)?\s*\n([\s\S]+)\n```/i);
  if (fenceMatch) return fenceMatch[1].trim();
  return text.trim();
}

// Extract JSON from response that may contain surrounding text
function extractJson(text: string): string {
  const stripped = stripFences(text);
  // Find the outermost JSON object or array
  const jsonMatch = stripped.match(/(\{[\s\S]*\}|\[[\s\S]*\])/);
  if (jsonMatch) return jsonMatch[1].trim();
  return stripped;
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

  // Generate self-signed cert for HTTPS (needed for wss:// from phone controller)
  const { execSync } = await import('child_process');
  const certDir = path.join(__dirname, '.certs');
  if (!fs.existsSync(certDir)) fs.mkdirSync(certDir);
  const keyPath = path.join(certDir, 'key.pem');
  const certPath = path.join(certDir, 'cert.pem');
  if (!fs.existsSync(keyPath)) {
    execSync(`openssl req -x509 -newkey rsa:2048 -keyout ${keyPath} -out ${certPath} -days 365 -nodes -subj "/CN=localhost"`, { stdio: 'ignore' });
  }

  const server = createHttpsServer({
    key: fs.readFileSync(keyPath),
    cert: fs.readFileSync(certPath),
  }, app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws: WebSocket) => {
    console.log('WS client connected');

    ws.on('message', async (raw: Buffer) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg.type === 'generate') {
          await handleGenerate(ws, msg);
        } else if (msg.type === 'external-input') {
          // Broadcast to all other connected clients
          const data = raw.toString();
          for (const client of wss.clients) {
            if (client !== ws && client.readyState === WebSocket.OPEN) {
              client.send(data);
            }
          }
        }
      } catch (err: any) {
        ws.send(JSON.stringify({ type: 'error', error: err.message }));
      }
    });
  });

  server.listen(PORT, () => {
    console.log(`Generative Sequencer running at https://localhost:${PORT}`);
    if (apiKey) {
      console.log('  Mode: BYOK (pay per token)');
    } else {
      console.log('  Mode: subscription (Claude Agent SDK)');
    }
  });
}

// --- Agent Integration (Claude Agent SDK) ---

async function handleGenerate(ws: WebSocket, msg: { requestId: string; prompt: string; context?: any }) {
  const { requestId, prompt } = msg;

  try {
    const isSimple = isSimpleRequest(prompt);
    const systemPrompt = isSimple ? PATTERN_SYSTEM_PROMPT : MODULE_SYSTEM_PROMPT;

    ws.send(JSON.stringify({ type: 'stream', requestId, token: 'Generating...' }));

    const rawText = await agentQuery(systemPrompt, prompt);

    let result;
    if (isSimple) {
      result = JSON.parse(extractJson(rawText));
    } else {
      // Code generation — write file
      const isVoice = /voice|synth|sound|tone|pad|lead|bass sound/i.test(prompt);
      const type = isVoice ? 'voice' : 'generator';
      const dir = type === 'voice' ? 'modules/voices' : 'modules/generators';
      const code = stripFences(rawText);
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
      result = { moduleId, path: `/${dir}/${filename}`, type };
    }

    ws.send(JSON.stringify({ type: 'complete', requestId, result }));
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

async function generatePatternConfig(prompt: string, _generatorId?: string): Promise<any> {
  const raw = await agentQuery(PATTERN_SYSTEM_PROMPT, prompt);
  return JSON.parse(extractJson(raw));
}

const MODULE_SYSTEM_PROMPT = `You are a Web Audio synthesis module generator. Generate a single ES module file.

For generators, export default an object with:
  { id: string, name: string, params: { [key]: { value, min, max, step, mutatable, drift } }, generate(params): Step[] }
  Step = { position: number, note: number, velocity: number, probability: number }

For voices, export default an object with:
  { id: string, name: string, createVoice(audioCtx): { output: AudioNode, trigger(note, velocity, time), release() }, params: {...} }

Use Web Audio API only. No external imports. The module must be self-contained.
Return ONLY the JavaScript code, no markdown fences.`;

async function generateModuleCode(prompt: string, _context?: any): Promise<any> {
  const raw = await agentQuery(MODULE_SYSTEM_PROMPT, prompt);
  const code = stripFences(raw);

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
