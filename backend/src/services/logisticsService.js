import { LOGISTICS_LABELS, LOGISTICS_STEPS } from '../utils/constants.js';
import { badRequest, conflict, forbidden } from '../utils/errors.js';
import { formatSqlTimeCN } from '../utils/money.js';
import { withTransaction } from '../db/database.js';
import { calculateFreight } from './freightService.js';
import { getOrderById } from './orderService.js';

const WAREHOUSE_FORBIDDEN_FIELDS = [
  'declaredValue',
  'declared_value',
  'declaredValueCents',
  'tariffFee',
  'tariff_fee',
  'vatFee',
  'vat_fee',
  'taxTotal',
  'tax_total',
  'warehouseCode',
  'warehouse_code',
  'shippingFee',
  'shipping_fee',
  'isRisk',
  'is_risk'
];

export function weighAndAdvanceOrder(db, user, orderId, payload) {
  // 红线防守：仓库人员严禁修改申报价值或税费
  for (const key of WAREHOUSE_FORBIDDEN_FIELDS) {
    if (key in payload && payload[key] !== undefined) {
      throw forbidden(`越权操作被拦截：仓库人员不得修改申报价值或税费（禁止字段：${key}）`);
    }
  }

  const order = getOrderById(db, orderId);
  const hasWeighInput =
    payload.actualWeight !== undefined ||
    payload.lengthCm !== undefined ||
    payload.widthCm !== undefined ||
    payload.heightCm !== undefined;

  const nextStatusRaw = payload.nextStatus ?? payload.next_status;
  const note = String(payload.note ?? '').trim();

  if (!hasWeighInput && !nextStatusRaw) {
    throw badRequest('请提供称重数据或目标物流状态');
  }
  if (note.length > 500) {
    throw badRequest('操作备注长度不得超过 500 个字符');
  }
  if (hasWeighInput && order.logistics_status === 'DELIVERED') {
    throw conflict('该订单已处于最终状态「已送达」，禁止重复称重修改运费');
  }

  let targetStatus = order.logistics_status;
  let advancing = false;

  if (nextStatusRaw) {
    const candidate = String(nextStatusRaw).trim().toUpperCase();
    const curIdx = LOGISTICS_STEPS.indexOf(order.logistics_status);
    const nextIdx = LOGISTICS_STEPS.indexOf(candidate);

    if (nextIdx === -1) {
      throw badRequest(`非法物流状态：${candidate}`);
    }
    if (curIdx === LOGISTICS_STEPS.length - 1) {
      throw conflict('该订单已处于最终状态「已送达」，不可继续推进');
    }
    if (nextIdx !== curIdx + 1) {
      const expectedStep = LOGISTICS_STEPS[curIdx + 1];
      throw conflict(
        `非法状态跳步被拦截：当前状态「${LOGISTICS_LABELS[order.logistics_status]}」仅允许推进至下一环节「${LOGISTICS_LABELS[expectedStep]}」，不可跳至「${LOGISTICS_LABELS[candidate]}」`
      );
    }

    targetStatus = candidate;
    advancing = true;
  }

  let freight = null;
  if (hasWeighInput) {
    freight = calculateFreight({
      actualWeight: payload.actualWeight ?? order.actual_weight,
      lengthCm: payload.lengthCm ?? order.length_cm,
      widthCm: payload.widthCm ?? order.width_cm,
      heightCm: payload.heightCm ?? order.height_cm
    });
  }

  const nowStr = formatSqlTimeCN();
  withTransaction(db, () => {
    if (freight) {
      db.prepare(
        `UPDATE orders
         SET actual_weight = ?, length_cm = ?, width_cm = ?, height_cm = ?,
             volumetric_weight = ?, chargeable_weight = ?, shipping_fee = ?,
             logistics_status = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        freight.actualWeight,
        freight.lengthCm,
        freight.widthCm,
        freight.heightCm,
        freight.volumetricWeight,
        freight.chargeableWeight,
        freight.shippingFee,
        targetStatus,
        nowStr,
        order.id
      );
    } else {
      db.prepare('UPDATE orders SET logistics_status = ?, updated_at = ? WHERE id = ?').run(
        targetStatus,
        nowStr,
        order.id
      );
    }

    if (freight) {
      db.prepare(
        `INSERT INTO logistics_logs (order_id, from_status, to_status, operator_id, action_type, note, created_at)
         VALUES (?, ?, ?, ?, 'WEIGH', ?, ?)`
      ).run(
        order.id,
        order.logistics_status,
        order.logistics_status,
        user.id,
        `仓库称重复核：实重 ${freight.actualWeight}kg，尺寸 ${freight.lengthCm}×${freight.widthCm}×${freight.heightCm}cm，重算运费 ${freight.shippingFee.toFixed(2)} 元（申报价值保持只读不变）`,
        nowStr
      );
    }

    if (advancing) {
      db.prepare(
        `INSERT INTO logistics_logs (order_id, from_status, to_status, operator_id, action_type, note, created_at)
         VALUES (?, ?, ?, ?, 'ADVANCE', ?, ?)`
      ).run(
        order.id,
        order.logistics_status,
        targetStatus,
        user.id,
        note || `顺序推进：${LOGISTICS_LABELS[order.logistics_status]} → ${LOGISTICS_LABELS[targetStatus]}`,
        nowStr
      );
    }
  });

  return getOrderById(db, order.id);
}

export function markCustomsAbnormal(db, user, orderId, payload) {
  const order = getOrderById(db, orderId);
  if (order.logistics_status === 'DELIVERED') {
    throw conflict('该订单已处于最终状态「已送达」，不可再修改清关异常状态');
  }
  const abnormal = payload.abnormal === undefined ? true : Boolean(payload.abnormal);
  const note = String(payload.note ?? '').trim();

  if (abnormal && !note) {
    throw badRequest('标记「清关异常」时请填写异常原因说明');
  }
  if (note.length > 500) {
    throw badRequest('清关异常说明长度不得超过 500 个字符');
  }

  const nowStr = formatSqlTimeCN();
  withTransaction(db, () => {
    db.prepare(
      `UPDATE orders
       SET customs_abnormal = ?, customs_abnormal_note = ?, updated_at = ?
       WHERE id = ?`
    ).run(abnormal ? 1 : 0, abnormal ? note : '', nowStr, order.id);

    db.prepare(
      `INSERT INTO logistics_logs (order_id, from_status, to_status, operator_id, action_type, note, created_at)
       VALUES (?, ?, ?, ?, 'MARK_ABNORMAL', ?, ?)`
    ).run(
      order.id,
      order.logistics_status,
      order.logistics_status,
      user.id,
      abnormal ? `标记清关异常：${note}` : '解除清关异常标记',
      nowStr
    );
  });

  return getOrderById(db, order.id);
}
