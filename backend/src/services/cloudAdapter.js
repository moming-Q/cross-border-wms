import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cloudError } from '../utils/errors.js';
import { round2 } from '../utils/money.js';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const taxFnPath = path.resolve(__dirname, '../../../cloud-functions/calc-tax/index.js');
const replenishFnPath = path.resolve(__dirname, '../../../cloud-functions/generate-replenishment/index.js');

const localTaxFn = require(taxFnPath);
const localReplenishFn = require(replenishFnPath);

export function getCloudStatus() {
  const mode = (process.env.CLOUD_MODE || 'mock').toLowerCase() === 'huawei' ? 'huawei' : 'mock';
  return {
    mode,
    modeLabel: mode === 'huawei' ? '华为云 FunctionGraph 真实云端' : '本地同源云函数仿真 (CLOUD_MODE=mock)',
    taxUrlConfigured: Boolean(process.env.HUAWEI_TAX_FN_URL && !process.env.HUAWEI_TAX_FN_URL.includes('example.com')),
    replenishUrlConfigured: Boolean(
      process.env.HUAWEI_REPLENISH_FN_URL && !process.env.HUAWEI_REPLENISH_FN_URL.includes('example.com')
    ),
    timeoutMs: Number(process.env.HUAWEI_TIMEOUT_MS || 5000)
  };
}

async function invokeHuaweiHttp(url, payload, requestId, fnLabel) {
  if (!url || url.includes('example.com')) {
    throw cloudError(`未配置真实的华为云 ${fnLabel} 函数调用地址，请先在本地 .env 中配置 URL 或切换 CLOUD_MODE=mock`);
  }

  const timeoutMs = Number(process.env.HUAWEI_TIMEOUT_MS || 5000);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Request-Id': requestId
  };
  if (process.env.HUAWEI_APIG_APPCODE && !process.env.HUAWEI_APIG_APPCODE.includes('replace_with')) {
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
      throw cloudError(`华为云 ${fnLabel} 函数返回非 JSON 响应（HTTP ${resp.status}），已阻断错误降级`);
    }

    // 兼容 APIG 包装体与直返体
    const body = typeof parsed.body === 'string' ? JSON.parse(parsed.body) : parsed;
    if (!resp.ok || body.code !== 0 || !body.data) {
      throw cloudError(
        `华为云 ${fnLabel} 函数返回异常（HTTP ${resp.status}）：${body.message || '调用失败'}，已拒绝冒充 0.00 结果`
      );
    }
    return body.data;
  } catch (err) {
    if (err.name === 'AppError') throw err;
    if (err.name === 'AbortError') {
      throw cloudError(`华为云 ${fnLabel} 函数调用超时（>${timeoutMs}ms），已阻断请求，绝不以 0.00 冒充结果`);
    }
    throw cloudError(`华为云 ${fnLabel} 函数网络调用失败：${err.message}`);
  } finally {
    clearTimeout(timer);
  }
}

export async function calculateTaxViaCloud(declaredValue, requestId) {
  const { mode } = getCloudStatus();

  if (mode === 'huawei') {
    const data = await invokeHuaweiHttp(
      process.env.HUAWEI_TAX_FN_URL,
      { declaredValue, requestId },
      requestId,
      '税费计算 (calc-tax)'
    );
    return {
      declaredValue: round2(data.declaredValue ?? declaredValue),
      tariff: round2(data.tariff),
      vat: round2(data.vat),
      taxTotal: round2(data.taxTotal),
      source: 'huawei-fg'
    };
  }

  // 本地 mock 模式：直接执行 cloud-functions/calc-tax/index.js 的同源 Handler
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
    const data = await invokeHuaweiHttp(
      process.env.HUAWEI_REPLENISH_FN_URL,
      { triggerType, suggestDate, items, requestId },
      requestId,
      '补货建议 (generate-replenishment)'
    );
    return {
      ...data,
      source: 'huawei-fg'
    };
  }

  // 本地 mock 模式：直接执行 cloud-functions/generate-replenishment/index.js 的同源 Handler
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
