'use strict';

/**
 * 华为云 FunctionGraph 云函数 #2：分仓安全库存补货建议生成 (generate-replenishment)
 * 运行时：Node.js 18.x / 20.x（零外部依赖，免费额度内运行）
 * 入口函数：index.handler
 *
 * 业务规则（严格对齐项目22需求文档第 3.8 / 4.1 / 4.3 条）：
 *   1. 配置每日一次定时触发器（Timer），并支持演示时通过 APIG 手工触发同一函数；
 *   2. 按 CN、US 分仓独立计算，严禁将两仓补货量合并为一个数值；
 *   3. 当当前库存 < 安全库存时，建议补货量 = 安全库存 - 当前库存；否则建议为 0；
 *   4. 同一商品同一仓库同一天仅保留一条补货建议（由 dedupKey 与数据库联合唯一键双重保障幂等）。
 */

const VALID_WAREHOUSES = new Set(['CN', 'US']);

// 供华为云每日定时触发器在未配置公网回调时使用的标准自检基线库存快照（与 seed.js 保持一致）
const DEFAULT_TIMER_SNAPSHOT = [
  { productId: 1, sku: 'SKU-US-LOW-001', productName: '智能蓝牙降噪耳机', warehouseCode: 'US', currentStock: 5, safetyStock: 20 },
  { productId: 1, sku: 'SKU-US-LOW-001', productName: '智能蓝牙降噪耳机', warehouseCode: 'CN', currentStock: 50, safetyStock: 20 },
  { productId: 2, sku: 'SKU-STD-002', productName: '便携投影仪', warehouseCode: 'US', currentStock: 30, safetyStock: 15 },
  { productId: 2, sku: 'SKU-STD-002', productName: '便携投影仪', warehouseCode: 'CN', currentStock: 40, safetyStock: 15 },
  { productId: 3, sku: 'SKU-FALLBACK-003', productName: '户外露营灯', warehouseCode: 'US', currentStock: 2, safetyStock: 10 },
  { productId: 3, sku: 'SKU-FALLBACK-003', productName: '户外露营灯', warehouseCode: 'CN', currentStock: 25, safetyStock: 10 },
  { productId: 4, sku: 'SKU-OUT-004', productName: '限量机械键盘', warehouseCode: 'US', currentStock: 1, safetyStock: 10 },
  { productId: 4, sku: 'SKU-OUT-004', productName: '限量机械键盘', warehouseCode: 'CN', currentStock: 1, safetyStock: 10 },
  { productId: 5, sku: 'SKU-VOL-005', productName: '轻质记忆棉抱枕', warehouseCode: 'US', currentStock: 8, safetyStock: 12 },
  { productId: 5, sku: 'SKU-VOL-005', productName: '轻质记忆棉抱枕', warehouseCode: 'CN', currentStock: 10, safetyStock: 12 }
];

function formatDateYMD(dateInput) {
  if (typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateInput)) {
    return dateInput;
  }
  const now = new Date();
  // 东八区日期（避免 UTC 跨午夜导致演示日期偏差）
  const cnTime = new Date(now.getTime() + 8 * 60 * 60 * 1000);
  return cnTime.toISOString().slice(0, 10);
}

function isApigEvent(event) {
  return Boolean(
    event &&
      typeof event === 'object' &&
      ('httpMethod' in event || 'requestContext' in event || 'body' in event)
  );
}

function isTimerEvent(event) {
  return Boolean(
    event &&
      typeof event === 'object' &&
      (event.trigger_type === 'TIMER' || event.triggerType === 'CRON' || 'trigger_name' in event)
  );
}

function parseInput(event) {
  if (!event) return {};
  if (typeof event === 'string') return JSON.parse(event);
  if (typeof event.body === 'string') {
    const raw = event.isBase64Encoded
      ? Buffer.from(event.body, 'base64').toString('utf8')
      : event.body;
    return raw.trim() ? JSON.parse(raw) : {};
  }
  if (event.body && typeof event.body === 'object') return event.body;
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
      'X-Cloud-Function': 'huawei-fg-generate-replenishment'
    },
    body: JSON.stringify(payload)
  };
}

/**
 * 核心分仓补货算法（与定时触发/手工触发完全同源，按商品+仓库+日期幂等去重）
 */
function computeReplenishmentCore(params = {}) {
  const triggerType = params.triggerType === 'CRON' ? 'CRON' : 'MANUAL';
  const suggestDate = formatDateYMD(params.suggestDate);
  const requestId = params.requestId || 'fg-replenish-direct';
  const items = Array.isArray(params.items) ? params.items : [];

  const dedupMap = new Map();

  for (const item of items) {
    const productId = Number(item.productId ?? item.product_id);
    const warehouseCode = String(item.warehouseCode ?? item.warehouse_code ?? '').toUpperCase();
    const currentStock = Number(item.currentStock ?? item.current_stock);
    const safetyStock = Number(item.safetyStock ?? item.safety_stock);

    if (!Number.isInteger(productId) || productId <= 0) {
      continue;
    }
    if (!VALID_WAREHOUSES.has(warehouseCode)) {
      continue;
    }
    if (!Number.isFinite(currentStock) || !Number.isFinite(safetyStock) || currentStock < 0 || safetyStock < 0) {
      continue;
    }

    const dedupKey = `${productId}:${warehouseCode}:${suggestDate}`;
    // 同商品同仓同天仅保留第一条，保障函数内幂等
    if (dedupMap.has(dedupKey)) {
      continue;
    }

    const suggestedQty = currentStock < safetyStock ? Math.ceil(safetyStock - currentStock) : 0;

    dedupMap.set(dedupKey, {
      dedupKey,
      productId,
      sku: item.sku || `SKU-${productId}`,
      productName: item.productName || item.product_name || '',
      warehouseCode,
      suggestDate,
      currentStock,
      safetyStock,
      suggestedQty,
      needsReplenishment: suggestedQty > 0,
      triggerType
    });
  }

  const suggestions = Array.from(dedupMap.values());
  const lowStockCount = suggestions.filter((s) => s.suggestedQty > 0).length;

  return {
    code: 0,
    message: 'ok',
    requestId,
    data: {
      suggestDate,
      triggerType,
      totalEvaluated: suggestions.length,
      lowStockCount,
      suggestions,
      source: 'huawei-fg',
      computedAt: new Date().toISOString()
    }
  };
}

exports.computeReplenishmentCore = computeReplenishmentCore;

exports.handler = async (event, context) => {
  const apigMode = isApigEvent(event);
  const timerMode = isTimerEvent(event);
  const fgRequestId =
    (context && typeof context.getRequestID === 'function' && context.getRequestID()) ||
    'fg-local';

  try {
    const input = parseInput(event);
    const triggerType = timerMode ? 'CRON' : (input.triggerType || 'MANUAL');
    const items =
      Array.isArray(input.items) && input.items.length > 0
        ? input.items
        : DEFAULT_TIMER_SNAPSHOT;

    const result = computeReplenishmentCore({
      triggerType,
      suggestDate: input.suggestDate,
      items,
      requestId: input.requestId || fgRequestId
    });

    // 定时触发时打印结构化执行日志，便于在华为云 FunctionGraph 控制台展示定时运行结果
    if (timerMode) {
      console.log(JSON.stringify({ event: 'TIMER_REPLENISHMENT_DONE', ...result.data }));
    }

    return buildResponse(apigMode, 200, result);
  } catch (err) {
    const errorPayload = {
      code: err.code || 40001,
      message: err.message || '补货建议云函数参数解析失败',
      requestId: fgRequestId,
      data: null
    };
    return buildResponse(apigMode, err.statusCode || 400, errorPayload);
  }
};
