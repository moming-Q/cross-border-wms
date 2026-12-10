import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { openDatabase, withTransaction } from './database.js';
import { formatSqlTimeCN, normalizeAddress } from '../utils/money.js';

export const DEMO_ACCOUNTS = [
  { username: 'seller01', displayName: '跨境卖家小李', password: 'Seller@123', role: 'SELLER' },
  { username: 'warehouse01', displayName: '智能仓管员老王', password: 'Warehouse@123', role: 'WAREHOUSE' },
  { username: 'operator01', displayName: '风控运营专员小陈', password: 'Operator@123', role: 'OPERATOR' }
];

export const SEED_PRODUCTS = [
  {
    sku: 'SKU-US-LOW-001',
    name: '智能蓝牙降噪耳机',
    declaredValueCents: 10000, // 100.00 元（完全匹配需求税费10.00/5.50/15.50与US补货5/20->15示例）
    defaultWeightKg: 2.0,
    defaultLengthCm: 30,
    defaultWidthCm: 20,
    defaultHeightCm: 10,
    safetyStock: 20,
    stock: { US: 5, CN: 50 }
  },
  {
    sku: 'SKU-STD-002',
    name: '便携智能投影仪',
    declaredValueCents: 32000, // 320.00 元
    defaultWeightKg: 1.5,
    defaultLengthCm: 25,
    defaultWidthCm: 20,
    defaultHeightCm: 12,
    safetyStock: 15,
    stock: { US: 30, CN: 40 }
  },
  {
    sku: 'SKU-FALLBACK-003',
    name: '户外折叠露营灯',
    declaredValueCents: 15000, // 150.00 元（US=2 不足，CN=25 充足，便于演示库存兜底）
    defaultWeightKg: 1.2,
    defaultLengthCm: 24,
    defaultWidthCm: 18,
    defaultHeightCm: 15,
    safetyStock: 10,
    stock: { US: 2, CN: 25 }
  },
  {
    sku: 'SKU-OUT-004',
    name: '限量客制化机械键盘',
    declaredValueCents: 26000, // 260.00 元（双仓均仅剩 1，便于演示两仓不足拒绝下单）
    defaultWeightKg: 1.8,
    defaultLengthCm: 38,
    defaultWidthCm: 16,
    defaultHeightCm: 6,
    safetyStock: 10,
    stock: { US: 1, CN: 1 }
  },
  {
    sku: 'SKU-VOL-005',
    name: '轻质记忆棉护颈抱枕',
    declaredValueCents: 8000, // 80.00 元（体积重大于实重，且双仓均低于安全库存便于验证分仓不合并）
    defaultWeightKg: 0.8,
    defaultLengthCm: 60,
    defaultWidthCm: 40,
    defaultHeightCm: 30,
    safetyStock: 12,
    stock: { US: 8, CN: 10 }
  }
];

export function resetAndSeed(db) {
  return withTransaction(db, () => {
    db.exec(`
      DELETE FROM logistics_logs;
      DELETE FROM replenishment_suggestions;
      DELETE FROM orders;
      DELETE FROM inventory;
      DELETE FROM products;
      DELETE FROM warehouses;
      DELETE FROM users;
      DELETE FROM sqlite_sequence;
    `);

    const insertUser = db.prepare(
      'INSERT INTO users (username, display_name, password_hash, role) VALUES (?, ?, ?, ?)'
    );
    const userIdByUsername = {};
    for (const acc of DEMO_ACCOUNTS) {
      const hash = bcrypt.hashSync(acc.password, 8);
      const res = insertUser.run(acc.username, acc.displayName, hash, acc.role);
      userIdByUsername[acc.username] = Number(res.lastInsertRowid);
    }

    const insertWh = db.prepare('INSERT INTO warehouses (code, name, country) VALUES (?, ?, ?)');
    insertWh.run('CN', '中国深圳智能中心仓', 'CN');
    insertWh.run('US', '美国洛杉矶海外仓', 'US');

    const insertProd = db.prepare(`
      INSERT INTO products (
        sku, name, declared_value_cents,
        default_weight_kg, default_length_cm, default_width_cm, default_height_cm, safety_stock
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertInv = db.prepare(
      'INSERT INTO inventory (product_id, warehouse_code, quantity) VALUES (?, ?, ?)'
    );

    const productIdBySku = {};
    for (const p of SEED_PRODUCTS) {
      const res = insertProd.run(
        p.sku,
        p.name,
        p.declaredValueCents,
        p.defaultWeightKg,
        p.defaultLengthCm,
        p.defaultWidthCm,
        p.defaultHeightCm,
        p.safetyStock
      );
      const pid = Number(res.lastInsertRowid);
      productIdBySku[p.sku] = pid;
      insertInv.run(pid, 'US', p.stock.US);
      insertInv.run(pid, 'CN', p.stock.CN);
    }

    const sellerId = userIdByUsername.seller01;
    const warehouseId = userIdByUsername.warehouse01;

    const now = Date.now();
    const tAgo = (hours) => formatSqlTimeCN(new Date(now - hours * 3600 * 1000));

    const insertOrder = db.prepare(`
      INSERT INTO orders (
        order_no, seller_id, buyer_account, shipping_address, normalized_address,
        dest_country, product_id, quantity, warehouse_code,
        declared_value, actual_weight, length_cm, width_cm, height_cm,
        volumetric_weight, chargeable_weight, shipping_fee,
        tariff_fee, vat_fee, tax_total, tax_source,
        logistics_status, customs_abnormal, customs_abnormal_note,
        is_risk, risk_handle_status, risk_remark, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertLog = db.prepare(`
      INSERT INTO logistics_logs (order_id, from_status, to_status, operator_id, action_type, note, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    const riskAddress = '742 Evergreen Terrace, Springfield, IL 62704, US';
    const seedOrders = [
      {
        orderNo: 'ORD-20261210-0001',
        buyer: 'buyer_standard_01',
        addr: '100 Market St, San Francisco, CA 94105, US',
        destCountry: 'US',
        sku: 'SKU-US-LOW-001',
        qty: 1,
        wh: 'US',
        declared: 100.0,
        actualW: 2.0,
        l: 30,
        w: 20,
        h: 10,
        volW: 1.0,
        chargeW: 2.0,
        freight: 40.0,
        tariff: 10.0,
        vat: 5.5,
        taxTotal: 15.5,
        status: 'PENDING_PICK',
        abnormal: 0,
        abnormalNote: '',
        isRisk: 0,
        riskStatus: 'NONE',
        createdAt: tAgo(5)
      },
      // === 需求五要求：1 组 24 小时内 3 个不同账号、同一收货地址的订单 ===
      {
        orderNo: 'ORD-20261210-0002',
        buyer: 'buyer_alpha',
        addr: riskAddress,
        destCountry: 'US',
        sku: 'SKU-STD-002',
        qty: 1,
        wh: 'US',
        declared: 320.0,
        actualW: 1.5,
        l: 25,
        w: 20,
        h: 12,
        volW: 1.0,
        chargeW: 1.5,
        freight: 30.0,
        tariff: 32.0,
        vat: 17.6,
        taxTotal: 49.6,
        status: 'PICKED',
        abnormal: 0,
        abnormalNote: '',
        isRisk: 0, // 第 1 个买家不标记风险
        riskStatus: 'NONE',
        createdAt: tAgo(3)
      },
      {
        orderNo: 'ORD-20261210-0003',
        buyer: 'buyer_beta',
        addr: riskAddress,
        destCountry: 'US',
        sku: 'SKU-STD-002',
        qty: 1,
        wh: 'US',
        declared: 320.0,
        actualW: 1.5,
        l: 25,
        w: 20,
        h: 12,
        volW: 1.0,
        chargeW: 1.5,
        freight: 30.0,
        tariff: 32.0,
        vat: 17.6,
        taxTotal: 49.6,
        status: 'PACKED',
        abnormal: 0,
        abnormalNote: '',
        isRisk: 0, // 第 2 个买家不标记风险
        riskStatus: 'NONE',
        createdAt: tAgo(2)
      },
      {
        orderNo: 'ORD-20261210-0004',
        buyer: 'buyer_gamma',
        addr: riskAddress,
        destCountry: 'US',
        sku: 'SKU-STD-002',
        qty: 1,
        wh: 'US',
        declared: 320.0,
        actualW: 1.5,
        l: 25,
        w: 20,
        h: 12,
        volW: 1.0,
        chargeW: 1.5,
        freight: 30.0,
        tariff: 32.0,
        vat: 17.6,
        taxTotal: 49.6,
        status: 'PENDING_PICK',
        abnormal: 0,
        abnormalNote: '',
        isRisk: 1, // 第 3 个不同买家标记为风险订单，不自动取消
        riskStatus: 'PENDING',
        createdAt: tAgo(1)
      },
      {
        orderNo: 'ORD-20261210-0005',
        buyer: 'buyer_eu_01',
        addr: '221B Baker Street, London NW1 6XE, UK',
        destCountry: 'UK',
        sku: 'SKU-FALLBACK-003',
        qty: 2,
        wh: 'CN',
        declared: 300.0,
        actualW: 2.4,
        l: 30,
        w: 20,
        h: 15,
        volW: 1.5,
        chargeW: 2.4,
        freight: 48.0,
        tariff: 30.0,
        vat: 16.5,
        taxTotal: 46.5,
        status: 'CUSTOMS',
        abnormal: 1,
        abnormalNote: '清关品名与商业发票待复核',
        isRisk: 0,
        riskStatus: 'NONE',
        createdAt: tAgo(4)
      }
    ];

    for (const o of seedOrders) {
      const res = insertOrder.run(
        o.orderNo,
        sellerId,
        o.buyer,
        o.addr,
        normalizeAddress(o.addr),
        o.destCountry,
        productIdBySku[o.sku],
        o.qty,
        o.wh,
        o.declared,
        o.actualW,
        o.l,
        o.w,
        o.h,
        o.volW,
        o.chargeW,
        o.freight,
        o.tariff,
        o.vat,
        o.taxTotal,
        'huawei-fg',
        o.status,
        o.abnormal,
        o.abnormalNote,
        o.isRisk,
        o.riskStatus,
        '',
        o.createdAt,
        o.createdAt
      );
      const oid = Number(res.lastInsertRowid);
      insertLog.run(oid, 'NONE', 'PENDING_PICK', sellerId, 'CREATE', `初始发货单创建，分配 ${o.wh} 仓`, o.createdAt);
      if (o.status !== 'PENDING_PICK') {
        insertLog.run(oid, 'PENDING_PICK', o.status, warehouseId, 'ADVANCE', '历史预置状态推进记录', o.createdAt);
      }
      if (o.abnormal) {
        insertLog.run(oid, o.status, o.status, warehouseId, 'MARK_ABNORMAL', o.abnormalNote, o.createdAt);
      }
    }

    return {
      users: DEMO_ACCOUNTS.length,
      warehouses: 2,
      products: SEED_PRODUCTS.length,
      orders: seedOrders.length
    };
  });
}

// 允许直接通过 `npm run db:init` 执行初始化
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const dbPath = process.env.DB_PATH || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../data/wms.db');
  const db = openDatabase(dbPath);
  const summary = resetAndSeed(db);
  db.close();
  console.log('[DB INIT OK]', JSON.stringify({ dbPath, ...summary }));
}
