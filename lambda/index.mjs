// AWS Lambda (Node.js 20+, Function URL) that turns your Azure Speech key
// into a 10-minute token, so the key never reaches the browser.
//
// Environment variables:
//   AZURE_SPEECH_KEY     Azure Speech resource key
//   AZURE_SPEECH_REGION  e.g. australiaeast
//   APP_PASSCODE         any long random string; the app sends it in x-app-passcode
//   ALLOWED_ORIGIN       e.g. https://yourname.github.io  (no trailing slash)
//
// Function URL settings: Auth type NONE. Configure CORS on the Function URL
// (Allow origin = ALLOWED_ORIGIN, Allow methods = POST, Allow headers = x-app-passcode,content-type).

import { timingSafeEqual } from 'node:crypto';

const json = (statusCode, body) => ({
  statusCode,
  headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  body: JSON.stringify(body),
});

const same = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
};

export const handler = async (event) => {
  const { AZURE_SPEECH_KEY, AZURE_SPEECH_REGION, APP_PASSCODE, ALLOWED_ORIGIN } = process.env;
  const headers = Object.fromEntries(Object.entries(event.headers || {}).map(([k, v]) => [k.toLowerCase(), v]));

  if (ALLOWED_ORIGIN && headers.origin !== ALLOWED_ORIGIN) return json(403, { error: 'origin' });
  if (!APP_PASSCODE || !same(headers['x-app-passcode'] || '', APP_PASSCODE)) return json(401, { error: 'passcode' });

  const res = await fetch(`https://${AZURE_SPEECH_REGION}.api.cognitive.microsoft.com/sts/v1.0/issueToken`, {
    method: 'POST',
    headers: { 'Ocp-Apim-Subscription-Key': AZURE_SPEECH_KEY, 'content-length': '0' },
  });
  if (!res.ok) return json(502, { error: `azure ${res.status}` });

  return json(200, { token: await res.text(), region: AZURE_SPEECH_REGION });
};
