import crypto from 'node:crypto';
import {
  LOGISTICS_LABELS,
  RISK_DISTINCT_BUYER_THRESHOLD,
  RISK_STATUS,
  RISK_STATUS_LABELS,
  RISK_WINDOW_HOURS
} from '../utils/constants.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/errors.js';
import {
  centsToYuan,
  formatSqlTimeCN,
  normalizeAddress,
  round2,
  toFixed2,
  todayYmdCN
} from '../utils/money.js';
import { toPlain, toPlainList, withTransaction } from '../db/database.js';
import { calculateFreight } from './freightService.js';
import { calculateTaxViaCloud } from './cloudAdapter.js';

const SELLER_FORBIDDEN_FIELDS = [
  'tariffRate',
  'tariff_rate',
  'vatRate',
  'vat_rate',
  'taxRate',
  'tax_rate',
  'tariffFee',
  'tariff_fee',
  'vatFee',
  'vat_fee',
  'taxTotal',
  'tax_total',
  'stockOverride',
  'inventory',
  'warehouseStock',
  'warehouseCode',
  'warehouse_code',
  'shippingFee',
  'shipping_fee',
  'isRisk',
  'is_risk',
  'logisticsStatus',
  'logistics_status',
  'riskHandleStatus',
  'risk_handle_status',
  'customsAbnormal',
  'customs_abnormal'
];

export function isUsDestination(destCountry) {
  const norm = String(destCountry ?? '').trim().toUpperCase();
  return norm === 'US' || norm === 'USA' || norm === 'UNITED STATES' || norm === '美国';
}

/**
 * 智能分仓决策（REQ-F-002 / REQ-F-003）：
 *   目的国为美国且 US 库存 >= 购买数量 -> 推荐 US
 *   否则若 CN 库存 >= 购买数量 -> 推荐 CN（含 US 不足兜底 CN）
 *   两仓库存均不足 -> 抛出 40901 拒绝下单
 */
export function selectWarehouse(destCountry, quantity, usStock, cnStock) {
  if (isUsDestination(destCountry) && usStock >= quantity) {
    return { warehouseCode: 'US', reason: '目的国为美国且美国仓(US)库存充足' };
  }
  if (cnStock >= quantity) {
    const reason = isUsDestination(destCountry)
      ? '美国仓(US)库存不足，自动兜底分配中国仓(CN)'
      : '目的国非美国，按规则分配中国仓(CN)';
    return { warehouseCode: 'CN', reason };
  }
  throw conflict(
    `两仓库存均不足，拒绝下单（需求数量 ${quantity}，US 现有 ${usStock}，CN 现有 ${cnStock}）；两仓库存均未变化`
  );
}

function getStockMapForProduct(db, productId) {
  const rows = toPlainList(
    db.prepare('SELECT warehouse_code, quantity FROM inventory WHERE product_id = ?').all(productId)
  );
  const map = { CN: 0, US: 0 };
  for (const r of rows) {
    map[r.warehouse_code] = Number(r.quantity);
  }
  return map;
}

function enrichOrderRow(db, row, todayReplenishMap, inventoryByProduct) {
  const inv = inventoryByProduct.get(row.product_id) || { CN: 0, US: 0 };
  const safety = Number(row.safety_stock ?? 0);

  const cnSaved = todayReplenishMap.get(`${row.product_id}:CN`);
  const usSaved = todayReplenishMap.get(`${row.product_id}:US`);

  const cnSuggestedReplenishment =
    cnSaved !== undefined ? cnSaved : inv.CN < safety ? safety - inv.CN : 0;
  const usSuggestedReplenishment =
    usSaved !== undefined ? usSaved : inv.US < safety ? safety - inv.US : 0;

  // 统计截至该订单创建时间前 24h 窗口内同收货地址不同买家数（大小写不敏感，且不随演示时间推移失真）
  const distinctRow = toPlain(
    db
      .prepare(
        `SELECT COUNT(DISTINCT LOWER(TRIM(buyer_account))) AS cnt
         FROM orders
         WHERE normalized_address = ?
           AND created_at >= datetime(?, '-' || ? || ' hours')
           AND created_at <= ?`
      )
      .get(row.normalized_address, row.created_at, RISK_WINDOW_HOURS, row.created_at)
  );

  return {
    ...row,
    declared_value_text: toFixed2(row.declared_value),
    shipping_fee_text: toFixed2(row.shipping_fee),
    tariff_fee_text: toFixed2(row.tariff_fee),
    vat_fee_text: toFixed2(row.vat_fee),
    tax_total_text: toFixed2(row.tax_total),
    logistics_status_label: LOGISTICS_LABELS[row.logistics_status] || row.logistics_status,
    risk_handle_status_label: RISK_STATUS_LABELS[row.risk_handle_status] || row.risk_handle_status,
    customs_abnormal: Boolean(row.customs_abnormal),
    is_risk: Boolean(row.is_risk),
    address_distinct_buyers_24h: Number(distinctRow?.cnt || 1),
    // 严格按仓库分列，绝不合并
    cn_suggested_replenishment: cnSuggestedReplenishment,
    us_suggested_replenishment: usSuggestedReplenishment
  };
}

function buildReplenishmentAndInventoryMaps(db) {
  const today = todayYmdCN();
  const repRows = toPlainList(
    db
      .prepare(
        'SELECT product_id, warehouse_code, suggested_qty FROM replenishment_suggestions WHERE suggest_date = ?'
      )
      .all(today)
  );
  const todayReplenishMap = new Map();
  for (const r of repRows) {
    todayReplenishMap.set(`${r.product_id}:${r.warehouse_code}`, Number(r.suggested_qty));
  }

  const invRows = toPlainList(db.prepare('SELECT product_id, warehouse_code, quantity FROM inventory').all());
  const inventoryByProduct = new Map();
  for (const r of invRows) {
    if (!inventoryByProduct.has(r.product_id)) {
      inventoryByProduct.set(r.product_id, { CN: 0, US: 0 });
    }
    inventoryByProduct.get(r.product_id)[r.warehouse_code] = Number(r.quantity);
  }

  return { todayReplenishMap, inventoryByProduct };
}

export function previewOrderRouting(db, { productId, quantity, destCountry, actualWeight, lengthCm, widthCm, heightCm }) {
  const pid = Number(productId);
  const qty = Number(quantity);
  if (!Number.isInteger(pid) || pid <= 0) throw badRequest('请选择有效商品');
  if (!Number.isInteger(qty) || qty <= 0) throw badRequest('购买数量须为正整数');

  const product = toPlain(db.prepare('SELECT * FROM products WHERE id = ?').get(pid));
  if (!product) throw notFound('商品不存在');

  const stock = getStockMapForProduct(db, pid);
  const freight = calculateFreight({
    actualWeight: actualWeight ?? product.default_weight_kg,
    lengthCm: lengthCm ?? product.default_length_cm,
    widthCm: widthCm ?? product.default_width_cm,
    heightCm: heightCm ?? product.default_height_cm
  });

  let routing;
  let canOrder = true;
  let rejectReason = '';
  try {
    routing = selectWarehouse(destCountry, qty, stock.US, stock.CN);
  } catch (err) {
    canOrder = false;
    rejectReason = err.message;
    routing = { warehouseCode: null, reason: err.message };
  }

  return {
    productId: pid,
    sku: product.sku,
    productName: product.name,
    usStock: stock.US,
    cnStock: stock.CN,
    canOrder,
    rejectReason,
    recommendedWarehouse: routing.warehouseCode,
    routingReason: routing.reason,
    freight
  };
}

export async function createOrder(db, user, payload, requestId) {
  // 红线防守：卖家绝不允许篡改税率或库存
  for (const key of SELLER_FORBIDDEN_FIELDS) {
    if (key in payload && payload[key] !== undefined) {
      throw forbidden(`越权操作被拦截：卖家不得修改税率或库存（禁止字段：${key}）`);
    }
  }

  const productId = Number(payload.productId ?? payload.product_id);
  const quantity = Number(payload.quantity);
  const buyerAccount = String(payload.buyerAccount ?? payload.buyer_account ?? '').trim();
  const shippingAddress = String(payload.shippingAddress ?? payload.shipping_address ?? '').trim();
  const destCountry = String(payload.destCountry ?? payload.dest_country ?? '').trim();

  if (!Number.isInteger(productId) || productId <= 0) throw badRequest('商品 ID 无效');
  if (!Number.isInteger(quantity) || quantity <= 0) throw badRequest('购买数量必须为大于 0 的整数');
  if (quantity > 100000) throw badRequest('单笔购买数量不得超过 100000');
  if (!buyerAccount) throw badRequest('买家账号不能为空');
  if (buyerAccount.length > 64) throw badRequest('买家账号长度不得超过 64 个字符');
  if (!shippingAddress) throw badRequest('收货地址不能为空');
  if (shippingAddress.length > 255) throw badRequest('收货地址长度不得超过 255 个字符');
  if (!destCountry) throw badRequest('目的国不能为空');
  if (destCountry.length > 64) throw badRequest('目的国长度不得超过 64 个字符');

  const product = toPlain(db.prepare('SELECT * FROM products WHERE id = ?').get(productId));
  if (!product) throw notFound('指定商品不存在');

  const declaredValueRaw =
    payload.declaredValue ?? payload.declared_value ?? round2(centsToYuan(product.declared_value_cents) * quantity);
  const declaredValue = round2(declaredValueRaw);
  if (!Number.isFinite(declaredValue) || declaredValue <= 0 || declaredValue > 10000000) {
    throw badRequest('申报价值必须为大于 0 且不超过 10000000 元的合法数字');
  }

  const freight = calculateFreight({
    actualWeight: payload.actualWeight ?? payload.actual_weight ?? product.default_weight_kg,
    lengthCm: payload.lengthCm ?? payload.length_cm ?? product.default_length_cm,
    widthCm: payload.widthCm ?? payload.width_cm ?? product.default_width_cm,
    heightCm: payload.heightCm ?? payload.height_cm ?? product.default_height_cm
  });

  // 事务外快速预检查库存（避免库存明显不足时浪费云函数免费额度）
  const preStock = getStockMapForProduct(db, productId);
  selectWarehouse(destCountry, quantity, preStock.US, preStock.CN);

  // 事务外调用华为云（或同源 mock）计算关税与增值税，避免网络 IO 阻塞 SQLite 写锁
  const tax = await calculateTaxViaCloud(declaredValue, requestId);

  const nowStr = formatSqlTimeCN();
  const normAddr = normalizeAddress(shippingAddress);
  const ymd = todayYmdCN().replace(/-/g, '');
  const orderNo = `ORD-${ymd}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  const orderId = withTransaction(db, () => {
    // 事务内重新读取最新双仓库存并决策，确保并发安全与原子性
    const liveStock = getStockMapForProduct(db, productId);
    const { warehouseCode, reason } = selectWarehouse(destCountry, quantity, liveStock.US, liveStock.CN);

    const deductRes = db
      .prepare(
        `UPDATE inventory
         SET quantity = quantity - ?, updated_at = ?
         WHERE product_id = ? AND warehouse_code = ? AND quantity >= ?`
      )
      .run(quantity, nowStr, productId, warehouseCode, quantity);

    if (deductRes.changes !== 1) {
      throw conflict('并发扣减库存失败，事务已回滚，两仓库存均保持不变');
    }

    // 24 小时风险地址判定：同收货地址 24h 内出现第 3 个不同买家起标风险（第 2 个不标），大小写不敏感且不自动取消
    const cutoff = formatSqlTimeCN(new Date(Date.now() - RISK_WINDOW_HOURS * 3600 * 1000));
    const existingBuyers = toPlainList(
      db
        .prepare(
          `SELECT DISTINCT LOWER(TRIM(buyer_account)) AS buyer_account
           FROM orders
           WHERE normalized_address = ? AND created_at >= ?`
        )
        .all(normAddr, cutoff)
    );
    const distinctBuyers = new Set(existingBuyers.map((r) => String(r.buyer_account).trim().toLowerCase()));
    distinctBuyers.add(buyerAccount.toLowerCase());

    const isRisk = distinctBuyers.size >= RISK_DISTINCT_BUYER_THRESHOLD ? 1 : 0;
    const riskStatus = isRisk ? RISK_STATUS.PENDING : RISK_STATUS.NONE;

    const insertRes = db
      .prepare(
        `INSERT INTO orders (
          order_no, seller_id, buyer_account, shipping_address, normalized_address,
          dest_country, product_id, quantity, warehouse_code,
          declared_value, actual_weight, length_cm, width_cm, height_cm,
          volumetric_weight, chargeable_weight, shipping_fee,
          tariff_fee, vat_fee, tax_total, tax_source,
          logistics_status, customs_abnormal, customs_abnormal_note,
          is_risk, risk_handle_status, risk_remark, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING_PICK', 0, '', ?, ?, '', ?, ?)`
      )
      .run(
        orderNo,
        user.id,
        buyerAccount,
        shippingAddress,
        normAddr,
        destCountry,
        productId,
        quantity,
        warehouseCode,
        declaredValue,
        freight.actualWeight,
        freight.lengthCm,
        freight.widthCm,
        freight.heightCm,
        freight.volumetricWeight,
        freight.chargeableWeight,
        freight.shippingFee,
        tax.tariff,
        tax.vat,
        tax.taxTotal,
        tax.source,
        isRisk,
        riskStatus,
        nowStr,
        nowStr
      );

    const newOrderId = Number(insertRes.lastInsertRowid);
    const riskNote = isRisk
      ? `；触发风控：同地址24h内出现第 ${distinctBuyers.size} 个不同买家，已标为风险订单（未自动取消）`
      : '';
    db.prepare(
      `INSERT INTO logistics_logs (order_id, from_status, to_status, operator_id, action_type, note, created_at)
       VALUES (?, 'NONE', 'PENDING_PICK', ?, 'CREATE', ?, ?)`
    ).run(newOrderId, user.id, `${reason}${riskNote}`, nowStr);

    return newOrderId;
  });

  return getOrderById(db, orderId);
}

export function listOrders(db, filters = {}) {
  const conditions = [];
  const params = [];

  if (filters.onlyRisk === '1' || filters.onlyRisk === 'true') {
    conditions.push('o.is_risk = 1');
  }
  if (filters.warehouseCode && ['CN', 'US'].includes(String(filters.warehouseCode).toUpperCase())) {
    conditions.push('o.warehouse_code = ?');
    params.push(String(filters.warehouseCode).toUpperCase());
  }
  if (filters.status) {
    conditions.push('o.logistics_status = ?');
    params.push(filters.status);
  }
  if (filters.keyword) {
    const kw = `%${String(filters.keyword).trim()}%`;
    conditions.push('(o.order_no LIKE ? OR o.buyer_account LIKE ? OR o.shipping_address LIKE ? OR p.sku LIKE ?)');
    params.push(kw, kw, kw, kw);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = toPlainList(
    db
      .prepare(
        `SELECT o.*, p.sku, p.name AS product_name, p.safety_stock, u.display_name AS seller_name
         FROM orders o
         JOIN products p ON p.id = o.product_id
         JOIN users u ON u.id = o.seller_id
         ${whereClause}
         ORDER BY o.id DESC`
      )
      .all(...params)
  );

  const { todayReplenishMap, inventoryByProduct } = buildReplenishmentAndInventoryMaps(db);
  return rows.map((r) => enrichOrderRow(db, r, todayReplenishMap, inventoryByProduct));
}

export function getOrderById(db, orderId) {
  const id = Number(orderId);
  if (!Number.isInteger(id) || id <= 0) throw badRequest('无效的订单 ID');

  const row = toPlain(
    db
      .prepare(
        `SELECT o.*, p.sku, p.name AS product_name, p.safety_stock, u.display_name AS seller_name
         FROM orders o
         JOIN products p ON p.id = o.product_id
         JOIN users u ON u.id = o.seller_id
         WHERE o.id = ?`
      )
      .get(id)
  );
  if (!row) throw notFound('订单不存在');

  const { todayReplenishMap, inventoryByProduct } = buildReplenishmentAndInventoryMaps(db);
  const enriched = enrichOrderRow(db, row, todayReplenishMap, inventoryByProduct);

  const logs = toPlainList(
    db
      .prepare(
        `SELECT l.*, u.username AS operator_username, u.display_name AS operator_name, u.role AS operator_role
         FROM logistics_logs l
         JOIN users u ON u.id = l.operator_id
         WHERE l.order_id = ?
         ORDER BY l.id ASC`
      )
      .all(id)
  );

  return { ...enriched, logs };
}

export function handleRiskOrder(db, user, orderId, payload) {
  const action = String(payload.action ?? payload.riskHandleStatus ?? '').trim().toUpperCase();
  const remark = String(payload.remark ?? payload.riskRemark ?? '').trim();

  // 红线防守：运营人员绝不可直接取消被标记的风险订单
  if (action === 'CANCEL' || action === 'CANCELLED' || action === 'DELETE' || payload.cancelOrder === true) {
    throw forbidden('越权操作被拦截：运营人员不得直接取消被标记的风险订单，仅可确认已查看或要求补充说明');
  }

  if (action !== RISK_STATUS.ACKNOWLEDGED && action !== RISK_STATUS.NEED_INFO) {
    throw badRequest('运营处置动作仅允许 ACKNOWLEDGED（确认已查看）或 NEED_INFO（要求补充说明）');
  }

  if (action === RISK_STATUS.NEED_INFO && !remark) {
    throw badRequest('选择「要求补充说明」时，请填写具体需要补充的说明内容');
  }
  if (remark.length > 500) {
    throw badRequest('风控处置备注长度不得超过 500 个字符');
  }

  const order = getOrderById(db, orderId);
  if (!order.is_risk) {
    throw badRequest('该订单未被标记为风险订单，无需进行风控处置');
  }

  const nowStr = formatSqlTimeCN();
  withTransaction(db, () => {
    db.prepare(
      `UPDATE orders
       SET risk_handle_status = ?, risk_remark = ?, updated_at = ?
       WHERE id = ?`
    ).run(action, remark || '运营人员已确认查看该风险订单', nowStr, order.id);

    const actionLabel = RISK_STATUS_LABELS[action];
    db.prepare(
      `INSERT INTO logistics_logs (order_id, from_status, to_status, operator_id, action_type, note, created_at)
       VALUES (?, ?, ?, ?, 'RISK_HANDLE', ?, ?)`
    ).run(
      order.id,
      order.logistics_status,
      order.logistics_status,
      user.id,
      `运营风控处置：${actionLabel}${remark ? `（${remark}）` : ''}`,
      nowStr
    );
  });

  return getOrderById(db, order.id);
}
