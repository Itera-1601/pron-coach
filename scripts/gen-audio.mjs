// Makes model audio (MP3) once for every sentence in sentences.json, for each accent.
// Runs in GitHub Actions with the AZURE_SPEECH_KEY / AZURE_SPEECH_REGION secrets.
// Files already listed in audio/index.json are skipped, so each sentence uses the free quota only once.
//
// audio/index.json maps "en-US|<sentence>" -> "<hash>.mp3" (the app looks sentences up by this key).

import { readFile, writeFile, mkdir, access, readdir, unlink } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const KEY = process.env.AZURE_SPEECH_KEY;
const REGION = (process.env.AZURE_SPEECH_REGION || '').toLowerCase().replace(/[^a-z0-9]/g, '');
if (!KEY || !REGION) { console.error('AZURE_SPEECH_KEY / AZURE_SPEECH_REGION are not set'); process.exit(1); }

// Keep in step with VOICE in index.html
const VOICE = { 'en-US': 'en-US-AndrewNeural', 'en-AU': 'en-AU-WilliamNeural' };
const GAP_MS = 3500;          // free tier allows only a few requests a minute; stay well under
const sleep = ms => new Promise(r => setTimeout(r, ms));
const xml = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
const exists = p => access(p).then(() => true, () => false);

const data = JSON.parse(await readFile('sentences.json', 'utf8'));
const texts = [...new Set([
  ...data.levels.flatMap(l => l.s.map(r => r[0])),
  ...data.themes.flatMap(t => t.s.map(r => r[0])),
  ...(data.diary || []).map(r => r[0]),
])];

await mkdir('audio', { recursive: true });
const index = (await exists('audio/index.json')) ? JSON.parse(await readFile('audio/index.json', 'utf8')) : {};

const todo = [];
for (const [lang, voice] of Object.entries(VOICE)) {
  for (const text of texts) {
    const key = `${lang}|${text}`;
    const file = createHash('sha1').update(`${voice}|${text}`).digest('hex').slice(0, 16) + '.mp3';
    if (index[key] === file && await exists(`audio/${file}`)) continue;
    todo.push({ key, file, lang, voice, text });
  }
}
console.log(`${texts.length} sentences, ${todo.length} files to make (${todo.reduce((n, t) => n + t.text.length, 0)} characters)`);

async function synth({ lang, voice, text }) {
  const ssml = `<speak version="1.0" xml:lang="${lang}"><voice name="${voice}">${xml(text)}</voice></speak>`;
  for (let attempt = 1; attempt <= 6; attempt++) {
    const res = await fetch(`https://${REGION}.tts.speech.microsoft.com/cognitiveservices/v1`, {
      method: 'POST',
      headers: {
        'Ocp-Apim-Subscription-Key': KEY,
        'Content-Type': 'application/ssml+xml',
        'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
        'User-Agent': 'pron-coach-audio',
      },
      body: ssml,
    });
    if (res.ok) return Buffer.from(await res.arrayBuffer());
    if (res.status === 429 || res.status >= 500) {
      const wait = Number(res.headers.get('retry-after')) * 1000 || attempt * 15000;
      console.log(`  ${res.status}, waiting ${wait / 1000}s`);
      await sleep(wait);
      continue;
    }
    throw new Error(`Azure TTS ${res.status}: ${await res.text()}`);
  }
  throw new Error('Azure TTS kept refusing (rate limit or quota)');
}

let made = 0;
try {
  for (const t of todo) {
    await writeFile(`audio/${t.file}`, await synth(t));
    index[t.key] = t.file;
    made++;
    if (made % 20 === 0) {
      await writeFile('audio/index.json', JSON.stringify(index, null, 0));
      console.log(`  ${made}/${todo.length}`);
    }
    await sleep(GAP_MS);
  }
} finally {
  // Save progress even if a later request failed, so the next run continues from here
  // Drop entries for sentences that were removed, and files no entry points to (e.g. an old voice)
  const wanted = new Set(Object.keys(VOICE).flatMap(l => texts.map(t => `${l}|${t}`)));
  for (const k of Object.keys(index)) if (!wanted.has(k)) delete index[k];
  const used = new Set(Object.values(index));
  for (const f of await readdir('audio')) if (f.endsWith('.mp3') && !used.has(f)) await unlink(`audio/${f}`);
  const sorted = Object.fromEntries(Object.entries(index).sort(([a], [b]) => a.localeCompare(b)));
  await writeFile('audio/index.json', JSON.stringify(sorted, null, 0) + '\n');
  console.log(`made ${made} file(s)`);
}
