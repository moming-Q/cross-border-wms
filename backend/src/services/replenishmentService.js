import { toPlainList, withTransaction } from '../db/database.js';
import { centsToYuan, formatSqlTimeCN, toFixed2, todayYmdCN } from '../utils/money.js';
import { runReplenishmentViaCloud } from './cloudAdapter.js';

export function getProductsWithInventory(db) {
  const products = toPlainList(db.prepare('SELECT * FROM products ORDER BY id ASC').all());
  const invRows = toPlainList(db.prepare('SELECT product_id, warehouse_code, quantity FROM inventory').all());

  const stockMap = new Map();
  for (const r of invRows) {
    if (!stockMap.has(r.product_id)) stockMap.set(r.product_id, { CN: 0, US: 0 });
    stockMap.get(r.product_id)[r.warehouse_code] = Number(r.quantity);
  }

  return products.map((p) => {
    const st = stockMap.get(p.id) || { CN: 0, US: 0 };
    const safety = Number(p.safety_stock);
    const declaredValue = centsToYuan(p.declared_value_cents);
    return {
      id: p.id,
      sku: p.sku,
      name: p.name,
      declaredValue,
      declaredValueText: toFixed2(declaredValue),
      defaultWeightKg: p.default_weight_kg,
      defaultLengthCm: p.default_length_cm,
      defaultWidthCm: p.default_width_cm,
      defaultHeightCm: p.default_height_cm,
      safetyStock: safety,
      // 严禁合并：CN 与 US 库存及建议补货量分别展示
      usStock: st.US,
      cnStock: st.CN,
      usBelowSafety: st.US < safety,
      cnBelowSafety: st.CN < safety,
      usSuggestedLive: st.US < safety ? safety - st.US : 0,
      cnSuggestedLive: st.CN < safety ? safety - st.CN : 0
    };
  });
}

export async function triggerReplenishment(db, { triggerType = 'MANUAL', suggestDate, requestId }) {
  const targetDate = suggestDate && /^\d{4}-\d{2}-\d{2}$/.test(suggestDate) ? suggestDate : todayYmdCN();
  const normalizedTrigger = triggerType === 'CRON' ? 'CRON' : 'MANUAL';

  const rows = toPlainList(
    db
      .prepare(
        `SELECT i.product_id, p.sku, p.name AS product_name, i.warehouse_code,
                i.quantity AS current_stock, p.safety_stock
         FROM inventory i
         JOIN products p ON p.id = i.product_id
         ORDER BY i.product_id ASC, i.warehouse_code DESC`
      )
      .all()
  );

  const cloudItems = rows.map((r) => ({
    productId: r.product_id,
    sku: r.sku,
    productName: r.product_name,
    warehouseCode: r.warehouse_code,
    currentStock: Number(r.current_stock),
    safetyStock: Number(r.safety_stock)
  }));

  const cloudResult = await runReplenishmentViaCloud({
    triggerType: normalizedTrigger,
    suggestDate: targetDate,
    items: cloudItems,
    requestId
  });

  const nowStr = formatSqlTimeCN();
  let insertedCount = 0;
  let skippedDuplicateCount = 0;

  // 依赖 UNIQUE(product_id, warehouse_code, suggest_date) + INSERT OR IGNORE 保证同商品同仓同天严格仅一条
  withTransaction(db, () => {
    const insertStmt = db.prepare(`
      INSERT OR IGNORE INTO replenishment_suggestions (
        product_id, warehouse_code, suggest_date,
        current_stock, safety_stock, suggested_qty,
        trigger_type, source, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const s of cloudResult.suggestions) {
      const res = insertStmt.run(
        s.productId,
        s.warehouseCode,
        targetDate,
        s.currentStock,
        s.safetyStock,
        s.suggestedQty,
        normalizedTrigger,
        cloudResult.source,
        nowStr
      );
      if (res.changes === 1) {
        insertedCount += 1;
      } else {
        skippedDuplicateCount += 1;
      }
    }
  });

  const records = listReplenishments(db, { suggestDate: targetDate });

  return {
    suggestDate: targetDate,
    triggerType: normalizedTrigger,
    source: cloudResult.source,
    insertedCount,
    skippedDuplicateCount,
    totalPersistedForDate: records.length,
    idempotentHit: insertedCount === 0 && skippedDuplicateCount > 0,
    records
  };
}

export function listReplenishments(db, { suggestDate } = {}) {
  const params = [];
  let where = '';
  if (suggestDate && /^\d{4}-\d{2}-\d{2}$/.test(suggestDate)) {
    where = 'WHERE r.suggest_date = ?';
    params.push(suggestDate);
  }

  return toPlainList(
    db
      .prepare(
        `SELECT r.*, p.sku, p.name AS product_name
         FROM replenishment_suggestions r
         JOIN products p ON p.id = r.product_id
         ${where}
         ORDER BY r.suggest_date DESC, r.product_id ASC, r.warehouse_code DESC`
      )
      .all(...params)
  );
}
