'use strict';

/**
 * 华为云 FunctionGraph 云函数 #1：跨境电商关税与增值税计算 (calc-tax)
 * 运行时：Node.js 18.x / 20.x（零外部依赖，免费额度内运行）
 * 入口函数：index.handler
 *
 * 业务规则（严格对齐项目22需求文档第 3.3 / 3.8 条）：
 *   关税 = 申报价值 × 10%
 *   增值税 = (申报价值 + 关税) × 5%
 *   税费合计 = 关税 + 增值税
 *   所有金额保留两位小数（防 JS 浮点误差）
 */

function round2(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function toFixed2(value) {
  return round2(value).toFixed(2);
}

function isApigEvent(event) {
  return Boolean(
    event &&
      typeof event === 'object' &&
      ('httpMethod' in event || 'requestContext' in event || 'body' in event)
  );
}

function parseInput(event) {
  if (!event) return {};
  if (typeof event === 'string') {
    return JSON.parse(event);
  }
  if (typeof event.body === 'string') {
    const raw = event.isBase64Encoded
      ? Buffer.from(event.body, 'base64').toString('utf8')
      : event.body;
    return raw.trim() ? JSON.parse(raw) : {};
  }
  if (event.body && typeof event.body === 'object') {
    return event.body;
  }
  return event;
}

function buildResponse(apigMode, statusCode, payload) {
  if (!apigMode) {
    return payload;
  }
  return {
    isBase64Encoded: false,
    statusCode,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Cloud-Function': 'huawei-fg-calc-tax'
    },
    body: JSON.stringify(payload)
  };
}

/**
 * 核心计算逻辑（同时供华为云 FunctionGraph 与后端本地同源 mock 调用）
 */
function calculateTaxCore(declaredValue, requestId = 'fg-direct') {
  const num = Number(declaredValue);
  if (!Number.isFinite(num) || num <= 0) {
    const err = new Error('申报价值 declaredValue 必须为大于 0 的合法数字');
    err.statusCode = 400;
    err.code = 40001;
    throw err;
  }

  const normalizedDeclared = round2(num);
  const tariff = round2(normalizedDeclared * 0.10);
  const vat = round2((normalizedDeclared + tariff) * 0.05);
  const taxTotal = round2(tariff + vat);

  return {
    code: 0,
    message: 'ok',
    requestId,
    data: {
      declaredValue: normalizedDeclared,
      declaredValueText: toFixed2(normalizedDeclared),
      tariffRate: 0.10,
      vatRate: 0.05,
      tariff,
      tariffText: toFixed2(tariff),
      vat,
      vatText: toFixed2(vat),
      taxTotal,
      taxTotalText: toFixed2(taxTotal),
      source: 'huawei-fg',
      computedAt: new Date().toISOString()
    }
  };
}

exports.calculateTaxCore = calculateTaxCore;

exports.handler = async (event, context) => {
  const apigMode = isApigEvent(event);
  const fgRequestId =
    (context && typeof context.getRequestID === 'function' && context.getRequestID()) ||
    'fg-local';

  try {
    const input = parseInput(event);
    const reqId = input.requestId || fgRequestId;
    const declaredValue = input.declaredValue ?? input.declared_value;
    const result = calculateTaxCore(declaredValue, reqId);
    return buildResponse(apigMode, 200, result);
  } catch (err) {
    const statusCode = err.statusCode || 400;
    const errorPayload = {
      code: err.code || 40001,
      message: err.message || '请求参数解析失败',
      requestId: fgRequestId,
      data: null
    };
    return buildResponse(apigMode, statusCode, errorPayload);
  }
};
