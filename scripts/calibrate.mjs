// Calibration: how do Azure pronunciation scores differ between native speech and Japanese-accented speech?
// Native = en-US-AndrewNeural. Accented = ja-JP-KeitaNeural reading the same English text (katakana-style English).
// Each clip is scored with the pronunciation assessment REST API; one JSON line per clip goes to the log.

import { readFile } from 'node:fs/promises';

const KEY = process.env.AZURE_SPEECH_KEY;
const REGION = (process.env.AZURE_SPEECH_REGION || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const xml = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const data = JSON.parse(await readFile('sentences.json', 'utf8'));
const pick = (arr, idxs) => idxs.map(i => arr[i][0]);
const texts = [
  ...data.levels.flatMap(l => pick(l.s, [0, 7, 15, 24])),
  ...data.themes.filter(t => ['lr', 'th', 'vw', 'er'].includes(t.id)).map(t => t.s[0][0]),
];
const LANG = process.env.ASSESS_LANG || 'en-US';
const NATIVE = { 'en-US': 'en-US-AndrewNeural', 'en-AU': 'en-AU-WilliamNeural' };
const SPEAKERS = [
  { id: 'native', lang: LANG, voice: NATIVE[LANG] },
  { id: 'katakana', lang: 'ja-JP', voice: 'ja-JP-KeitaNeural' },
];

async function retry(fn) {
  for (let i = 1; i <= 6; i++) {
    const res = await fn();
    if (res.ok) return res;
    if (res.status === 429 || res.status >= 500) { await sleep(i * 15000); continue; }
    throw new Error(`${res.status} ${await res.text()}`);
  }
  throw new Error('rate limited');
}

async function tts(sp, text) {
  const res = await retry(() => fetch(`https://${REGION}.tts.speech.microsoft.com/cognitiveservices/v1`, {
    method: 'POST',
    headers: { 'Ocp-Apim-Subscription-Key': KEY, 'Content-Type': 'application/ssml+xml',
      'X-Microsoft-OutputFormat': 'riff-16khz-16bit-mono-pcm', 'User-Agent': 'pron-coach-calibrate' },
    body: `<speak version="1.0" xml:lang="${sp.lang}"><voice name="${sp.voice}">${xml(text)}</voice></speak>`,
  }));
  return Buffer.from(await res.arrayBuffer());
}

async function assess(wav, text, prosody) {
  const cfg = { ReferenceText: text, GradingSystem: 'HundredMark', Granularity: 'Phoneme', Dimension: 'Comprehensive',
    EnableMiscue: true, PhonemeAlphabet: 'IPA', ...(LANG === 'en-US' ? { NBestPhonemeCount: 3 } : {}), ...(prosody ? { EnableProsodyAssessment: true } : {}) };
  const res = await retry(() => fetch(
    `https://${REGION}.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=${LANG}&format=detailed`, {
      method: 'POST',
      headers: { 'Ocp-Apim-Subscription-Key': KEY, 'Content-Type': 'audio/wav; codecs=audio/pcm; samplerate=16000',
        'Pronunciation-Assessment': Buffer.from(JSON.stringify(cfg)).toString('base64'), Accept: 'application/json' },
      body: wav,
    }));
  return res.json();
}

let prosodyOk = LANG === 'en-US';
let rawShown = 0;
for (const text of texts) {
  for (const sp of SPEAKERS) {
    const wav = await tts(sp, text);
    await sleep(3500);
    let j;
    try { j = await assess(wav, text, prosodyOk); }
    catch (e) { if (!prosodyOk) throw e; prosodyOk = false; console.log('prosody not accepted over REST, retrying without'); j = await assess(wav, text, false); }
    await sleep(3500);
    const nb = (j.NBest || [])[0] || {};
    if (rawShown++ < 2) console.log('RAW ' + JSON.stringify((nb.Words || []).slice(0, 2)));
    const pa = nb.PronunciationAssessment || nb;
    const words = (nb.Words || []).map(w => {
      const a = w.PronunciationAssessment || w;
      return { w: w.Word, acc: a.AccuracyScore, err: a.ErrorType,
        ph: (w.Phonemes || []).map(p => { const pp = p.PronunciationAssessment || p; const nbp = (pp.NBestPhonemes || [])[0];
          return [p.Phoneme, pp.AccuracyScore, nbp && nbp.Phoneme !== p.Phoneme ? nbp.Phoneme : null]; }) };
    });
    console.log('CALIB ' + JSON.stringify({ lang: LANG, sp: sp.id, text, said: nb.Display || j.DisplayText, status: j.RecognitionStatus,
      pron: pa.PronScore, acc: pa.AccuracyScore, flu: pa.FluencyScore, comp: pa.CompletenessScore, pros: pa.ProsodyScore, words }));
  }
}
console.log('done');
