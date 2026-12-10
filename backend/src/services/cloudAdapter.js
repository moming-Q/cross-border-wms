import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cloudError } from '../utils/errors.js';
import { round2 } from '../utils/money.js';
import { signHuaweiRequest } from './huaweiSigner.js';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const taxFnPath = path.resolve(__dirname, '../../../cloud-functions/calc-tax/index.js');
const replenishFnPath = path.resolve(__dirname, '../../../cloud-functions/generate-replenishment/index.js');

const localTaxFn = require(taxFnPath);
const localReplenishFn = require(replenishFnPath);

function hasValue(v) {
  return Boolean(v && !String(v).includes('replace_with') && !String(v).includes('example.com'));
}

function isInvokeApiConfigured() {
  return (
    hasValue(process.env.HUAWEI_AK) &&
    hasValue(process.env.HUAWEI_SK) &&
    hasValue(process.env.HUAWEI_PROJECT_ID) &&
    hasValue(process.env.HUAWEI_REGION)
  );
}

export function getCloudStatus() {
  const mode = (process.env.CLOUD_MODE || 'mock').toLowerCase() === 'huawei' ? 'huawei' : 'mock';
  const invokeApiReady =
    isInvokeApiConfigured() &&
    hasValue(process.env.HUAWEI_TAX_FN_URN) &&
    hasValue(process.env.HUAWEI_REPLENISH_FN_URN);
  const httpUrlReady = hasValue(process.env.HUAWEI_TAX_FN_URL) && hasValue(process.env.HUAWEI_REPLENISH_FN_URL);

  return {
    mode,
    invokeTransport: invokeApiReady ? 'functiongraph-aksk' : httpUrlReady ? 'apig-http' : 'local-mock',
    region: process.env.HUAWEI_REGION || 'cn-north-4',
    modeLabel:
      mode === 'huawei'
        ? `华为云 FunctionGraph 真实云端 (${process.env.HUAWEI_REGION || 'cn-north-4'})`
        : '本地同源云函数仿真 (CLOUD_MODE=mock)',
    taxConfigured: invokeApiReady || hasValue(process.env.HUAWEI_TAX_FN_URL),
    replenishConfigured: invokeApiReady || hasValue(process.env.HUAWEI_REPLENISH_FN_URL),
    timeoutMs: Number(process.env.HUAWEI_TIMEOUT_MS || 5000)
  };
}

function unwrapFunctionPayload(rawParsed, fnLabel, httpStatus) {
  // 1. 华为云 FunctionGraph InvokeFunction 返回体: { request_id, result, log, status }
  let inner = rawParsed;
  if (rawParsed && typeof rawParsed === 'object' && 'result' in rawParsed && rawParsed.result !== undefined) {
    inner = typeof rawParsed.result === 'string' ? JSON.parse(rawParsed.result) : rawParsed.result;
  }
  // 2. APIG 包装体: { statusCode, body }
  if (inner && typeof inner === 'object' && typeof inner.body === 'string') {
    inner = JSON.parse(inner.body);
  }
  if (!inner || inner.code !== 0 || !inner.data) {
    throw cloudError(
      `华为云 ${fnLabel} 函数返回异常（HTTP ${httpStatus}）：${inner?.message || rawParsed?.error_msg || '调用失败'}，已拒绝冒充 0.00 结果`
    );
  }
  return inner.data;
}

async function invokeViaFunctionGraphApi(functionUrn, payload, requestId, fnLabel) {
  const region = process.env.HUAWEI_REGION || 'cn-north-4';
  const projectId = process.env.HUAWEI_PROJECT_ID;
  const ak = process.env.HUAWEI_AK;
  const sk = process.env.HUAWEI_SK;

  if (!hasValue(functionUrn) || !isInvokeApiConfigured()) {
    throw cloudError(
      `未配置完整的华为云 AK/SK 或 ${fnLabel} 函数 URN，请先在本地 .env 中填好 HUAWEI_AK / HUAWEI_SK，或暂切 CLOUD_MODE=mock`
    );
  }

  const url = `https://functiongraph.${region}.myhuaweicloud.com/v2/${projectId}/fgs/functions/${functionUrn}/invocations`;
  const bodyStr = JSON.stringify(payload);
  const timeoutMs = Number(process.env.HUAWEI_TIMEOUT_MS || 5000);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const signedHeaders = signHuaweiRequest({
    method: 'POST',
    url,
    headers: {
      'Content-Type': 'application/json',
      'X-Cff-Log-Type': 'tail',
      'X-CFF-Request-Version': 'v1'
    },
    body: bodyStr,
    ak,
    sk
  });

  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: signedHeaders,
      body: bodyStr,
      signal: controller.signal
    });
    const text = await resp.text();
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw cloudError(`华为云 ${fnLabel} 返回非 JSON 响应（HTTP ${resp.status}），已阻断错误降级`);
    }
    if (!resp.ok) {
      throw cloudError(
        `华为云 ${fnLabel} 调用失败（HTTP ${resp.status}）：${parsed?.error_msg || parsed?.message || text.slice(0, 160)}`
      );
    }
    return unwrapFunctionPayload(parsed, fnLabel, resp.status);
  } catch (err) {
    if (err.name === 'AppError') throw err;
    if (err.name === 'AbortError') {
      throw cloudError(`华为云 ${fnLabel} 调用超时（>${timeoutMs}ms），已阻断请求，绝不以 0.00 冒充结果`);
    }
    throw cloudError(`华为云 ${fnLabel} 网络调用失败：${err.message}`);
  } finally {
    clearTimeout(timer);
  }
}

async function invokeViaDirectHttpUrl(url, payload, requestId, fnLabel) {
  if (!hasValue(url)) {
    throw cloudError(`未配置有效的华为云 ${fnLabel} URL`);
  }

  const timeoutMs = Number(process.env.HUAWEI_TIMEOUT_MS || 5000);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Request-Id': requestId
  };
  if (hasValue(process.env.HUAWEI_APIG_APPCODE)) {
    headers['X-Apig-AppCode'] = process.env.HUAWEI_APIG_APPCODE;
  }

  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal
    });
    const text = await resp.text();
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw cloudError(`华为云 ${fnLabel} 返回非 JSON 响应（HTTP ${resp.status}）`);
    }
    if (!resp.ok) {
      throw cloudError(`华为云 ${fnLabel} HTTP ${resp.status}：${parsed?.message || '调用失败'}`);
    }
    return unwrapFunctionPayload(parsed, fnLabel, resp.status);
  } catch (err) {
    if (err.name === 'AppError') throw err;
    if (err.name === 'AbortError') {
      throw cloudError(`华为云 ${fnLabel} 调用超时（>${timeoutMs}ms），已阻断请求，绝不以 0.00 冒充结果`);
    }
    throw cloudError(`华为云 ${fnLabel} 网络调用失败：${err.message}`);
  } finally {
    clearTimeout(timer);
  }
}

export async function calculateTaxViaCloud(declaredValue, requestId) {
  const { mode } = getCloudStatus();

  if (mode === 'huawei') {
    const payload = { declaredValue, requestId };
    const data = hasValue(process.env.HUAWEI_TAX_FN_URN)
      ? await invokeViaFunctionGraphApi(process.env.HUAWEI_TAX_FN_URN, payload, requestId, '税费计算 (wms-calc-tax)')
      : await invokeViaDirectHttpUrl(process.env.HUAWEI_TAX_FN_URL, payload, requestId, '税费计算 (wms-calc-tax)');

    return {
      declaredValue: round2(data.declaredValue ?? declaredValue),
      tariff: round2(data.tariff),
      vat: round2(data.vat),
      taxTotal: round2(data.taxTotal),
      source: 'huawei-fg'
    };
  }

  const res = await localTaxFn.handler({ declaredValue, requestId }, { getRequestID: () => requestId });
  if (!res || res.code !== 0 || !res.data) {
    throw cloudError(`同源税费函数校验失败：${res?.message || '未知错误'}`);
  }
  return {
    declaredValue: round2(res.data.declaredValue),
    tariff: round2(res.data.tariff),
    vat: round2(res.data.vat),
    taxTotal: round2(res.data.taxTotal),
    source: 'huawei-fg-local-mock'
  };
}

export async function runReplenishmentViaCloud({ triggerType, suggestDate, items, requestId }) {
  const { mode } = getCloudStatus();

  if (mode === 'huawei') {
    const payload = { triggerType, suggestDate, items, requestId };
    const data = hasValue(process.env.HUAWEI_REPLENISH_FN_URN)
      ? await invokeViaFunctionGraphApi(
          process.env.HUAWEI_REPLENISH_FN_URN,
          payload,
          requestId,
          '补货建议 (wms-generate-replenishment)'
        )
      : await invokeViaDirectHttpUrl(
          process.env.HUAWEI_REPLENISH_FN_URL,
          payload,
          requestId,
          '补货建议 (wms-generate-replenishment)'
        );

    return {
      ...data,
      source: 'huawei-fg'
    };
  }

  const res = await localReplenishFn.handler(
    { triggerType, suggestDate, items, requestId },
    { getRequestID: () => requestId }
  );
  if (!res || res.code !== 0 || !res.data) {
    throw cloudError(`同源补货函数执行失败：${res?.message || '未知错误'}`);
  }
  return {
    ...res.data,
    source: 'huawei-fg-local-mock'
  };
}
