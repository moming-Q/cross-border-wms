import crypto from 'node:crypto';

/**
 * 华为云官方 SDK-HMAC-SHA256 请求签名器（零第三方依赖）
 * 用于 100% 免费调用 FunctionGraph 同步执行接口 (InvokeFunction)，无需购买收费 APIG 专享版实例。
 */

function rfc3986Encode(str) {
  return encodeURIComponent(str).replace(
    /[!'()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

function sha256Hex(content) {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

function hmacSha256Hex(key, content) {
  return crypto.createHmac('sha256', key).update(content, 'utf8').digest('hex');
}

export function formatSdkDate(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return (
    date.getUTCFullYear() +
    pad(date.getUTCMonth() + 1) +
    pad(date.getUTCDate()) +
    'T' +
    pad(date.getUTCHours()) +
    pad(date.getUTCMinutes()) +
    pad(date.getUTCSeconds()) +
    'Z'
  );
}

function buildCanonicalUri(pathname) {
  const segments = pathname.split('/').filter((s) => s.length > 0);
  const encoded = segments.map((seg) => rfc3986Encode(decodeURIComponent(seg)));
  return encoded.length > 0 ? `/${encoded.join('/')}/` : '/';
}

function buildCanonicalQueryString(searchParams) {
  const entries = [];
  for (const [k, v] of searchParams.entries()) {
    entries.push([rfc3986Encode(k), rfc3986Encode(v)]);
  }
  entries.sort((a, b) => (a[0] === b[0] ? a[1].localeCompare(b[1]) : a[0].localeCompare(b[0])));
  return entries.map(([k, v]) => `${k}=${v}`).join('&');
}

export function signHuaweiRequest({ method = 'POST', url, headers = {}, body = '', ak, sk, now = new Date() }) {
  const parsed = new URL(url);
  const sdkDate = formatSdkDate(now);

  const normalizedHeaders = {};
  for (const [k, v] of Object.entries(headers)) {
    if (v !== undefined && v !== null) {
      normalizedHeaders[k.toLowerCase()] = String(v).trim();
    }
  }
  normalizedHeaders.host = parsed.host;
  normalizedHeaders['x-sdk-date'] = sdkDate;
  if (!normalizedHeaders['content-type']) {
    normalizedHeaders['content-type'] = 'application/json';
  }

  const sortedKeys = Object.keys(normalizedHeaders).sort();
  const canonicalHeaders = sortedKeys.map((k) => `${k}:${normalizedHeaders[k]}\n`).join('');
  const signedHeaders = sortedKeys.join(';');

  const canonicalUri = buildCanonicalUri(parsed.pathname);
  const canonicalQuery = buildCanonicalQueryString(parsed.searchParams);
  const payloadHash = sha256Hex(body);

  const canonicalRequest = [
    method.toUpperCase(),
    canonicalUri,
    canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    payloadHash
  ].join('\n');

  const stringToSign = ['SDK-HMAC-SHA256', sdkDate, sha256Hex(canonicalRequest)].join('\n');
  const signature = hmacSha256Hex(sk, stringToSign);

  const authorization = `SDK-HMAC-SHA256 Access=${ak}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  return {
    ...headers,
    'Content-Type': normalizedHeaders['content-type'],
    'X-Sdk-Date': sdkDate,
    Authorization: authorization
  };
}
