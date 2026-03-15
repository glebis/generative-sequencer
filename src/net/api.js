const BASE = '';

export async function generatePattern(prompt, generatorId) {
  const res = await fetch(`${BASE}/api/generate-pattern`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt, generatorId }),
  });
  if (!res.ok) throw new Error((await res.json()).error || res.statusText);
  return res.json();
}

export async function generateModule(prompt, context) {
  const res = await fetch(`${BASE}/api/generate-module`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt, context }),
  });
  if (!res.ok) throw new Error((await res.json()).error || res.statusText);
  return res.json();
}
