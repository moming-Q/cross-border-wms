import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../backend/src/app.js';
import { resetAndSeed } from '../backend/src/db/seed.js';

process.env.SUPPRESS_HTTP_LOG = '1';
process.env.CLOUD_MODE = 'mock';

const tempDbPath = path.join(os.tmpdir(), `cross-border-wms-verify-${Date.now()}.db`);
const { app, db } = createApp({ dbPath: tempDbPath, autoSeedIfEmpty: true });

function parseCsvLine(line) {
  const result = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      result.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current);
  return result;
}

const server = await new Promise((resolve) => {
  const s = app.listen(0, '127.0.0.1', () => resolve(s));
});
const { port } = server.address();
const baseUrl = `http://127.0.0.1:${port}/api`;

async function req(method, endpoint, { token, body, expectRaw = false } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const resp = await fetch(`${baseUrl}${endpoint}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  if (expectRaw) {
    const rawBuf = Buffer.from(await resp.arrayBuffer());
    return { status: resp.status, buffer: rawBuf, text: rawBuf.toString('utf8'), headers: resp.headers };
  }
  const text = await resp.text();
  return { status: resp.status, json: JSON.parse(text), headers: resp.headers };
}

async function login(username, password) {
  const res = await req('POST', '/auth/login', { body: { username, password } });
  assert.equal(res.status, 200);
  assert.equal(res.json.code, 0);
  return res.json.data.token;
}

const results = [];

async function runCase(id, title, fn) {
  try {
    const detail = await fn();
    results.push({ id, title, status: 'PASS', detail: detail || 'OK' });
    console.log(`[PASS] ${id} - ${title}${detail ? ` | ${detail}` : ''}`);
  } catch (err) {
    results.push({ id, title, status: 'FAIL', detail: err.message });
    console.error(`[FAIL] ${id} - ${title} | ${err.message}`);
  }
}

try {
  resetAndSeed(db);
  const sellerToken = await login('seller01', 'Seller@123');
  const warehouseToken = await login('warehouse01', 'Warehouse@123');
  const operatorToken = await login('operator01', 'Operator@123');

  const prodRes = await req('GET', '/products', { token: sellerToken });
  const products = prodRes.json.data;
  const skuLow = products.find((p) => p.sku === 'SKU-US-LOW-001'); // US=5, CN=50, safety=20
  const skuStd = products.find((p) => p.sku === 'SKU-STD-002'); // US=30, CN=40
  const skuFallback = products.find((p) => p.sku === 'SKU-FALLBACK-003'); // US=2, CN=25
  const skuOut = products.find((p) => p.sku === 'SKU-OUT-004'); // US=1, CN=1

  // TC-01: 目的国为 US 且 US 充足 -> 推荐并扣减 US，CN 不变
  let tc01OrderId;
  await runCase('TC-01', '智能分仓：目的国US且US充足 -> 分配US并仅扣US库存', async () => {
    const before = (await req('GET', '/inventory', { token: sellerToken })).json.data.find((x) => x.id === skuStd.id);
    const res = await req('POST', '/orders', {
      token: sellerToken,
      body: {
        productId: skuStd.id,
        quantity: 2,
        destCountry: 'US',
        buyerAccount: 'tc01_buyer',
        shippingAddress: '101 Pine St, Seattle, WA, US',
        declaredValue: 100,
        actualWeight: 2,
        lengthCm: 30,
        widthCm: 20,
        heightCm: 10
      }
    });
    assert.equal(res.status, 201);
    const order = res.json.data;
    tc01OrderId = order.id;
    assert.equal(order.warehouse_code, 'US');
    const after = (await req('GET', '/inventory', { token: sellerToken })).json.data.find((x) => x.id === skuStd.id);
    assert.equal(after.usStock, before.usStock - 2);
    assert.equal(after.cnStock, before.cnStock);
    return `US: ${before.usStock}->${after.usStock}, CN: ${after.cnStock}(不变)`;
  });

  // TC-02: 目的国非 US -> 分配 CN 且仅扣 CN 库存
  await runCase('TC-02', '智能分仓：目的国非US(DE) -> 分配CN并仅扣CN库存', async () => {
    const before = (await req('GET', '/inventory', { token: sellerToken })).json.data.find((x) => x.id === skuStd.id);
    const res = await req('POST', '/orders', {
      token: sellerToken,
      body: {
        productId: skuStd.id,
        quantity: 3,
        destCountry: 'DE',
        buyerAccount: 'tc02_buyer',
        shippingAddress: 'Unter den Linden 1, Berlin, DE',
        declaredValue: 200,
        actualWeight: 1.5,
        lengthCm: 20,
        widthCm: 20,
        heightCm: 10
      }
    });
    assert.equal(res.status, 201);
    assert.equal(res.json.data.warehouse_code, 'CN');
    const after = (await req('GET', '/inventory', { token: sellerToken })).json.data.find((x) => x.id === skuStd.id);
    assert.equal(after.cnStock, before.cnStock - 3);
    assert.equal(after.usStock, before.usStock);
    return `CN: ${before.cnStock}->${after.cnStock}, US: ${after.usStock}(不变)`;
  });

  // TC-03: US 不足而 CN 足够 -> 自动兜底发 CN
  await runCase('TC-03', '库存兜底：目的国US但US不足(2<5)、CN充足(25>=5) -> 自动兜底CN', async () => {
    const before = (await req('GET', '/inventory', { token: sellerToken })).json.data.find((x) => x.id === skuFallback.id);
    const res = await req('POST', '/orders', {
      token: sellerToken,
      body: {
        productId: skuFallback.id,
        quantity: 5,
        destCountry: 'US',
        buyerAccount: 'tc03_buyer',
        shippingAddress: '500 Oak Ave, Austin, TX, US',
        declaredValue: 150,
        actualWeight: 2,
        lengthCm: 30,
        widthCm: 20,
        heightCm: 10
      }
    });
    assert.equal(res.status, 201);
    assert.equal(res.json.data.warehouse_code, 'CN');
    const after = (await req('GET', '/inventory', { token: sellerToken })).json.data.find((x) => x.id === skuFallback.id);
    assert.equal(after.usStock, before.usStock);
    assert.equal(after.cnStock, before.cnStock - 5);
    return `US不变(${after.usStock}), CN兜底扣减(${before.cnStock}->${after.cnStock})`;
  });

  // TC-04: 两仓均不足 -> 拒绝下单且事务保障两仓库存均不变
  await runCase('TC-04', '库存不足拒单：US=1, CN=1 下单数量3 -> 40901拒单且两仓库存不变', async () => {
    const before = (await req('GET', '/inventory', { token: sellerToken })).json.data.find((x) => x.id === skuOut.id);
    const res = await req('POST', '/orders', {
      token: sellerToken,
      body: {
        productId: skuOut.id,
        quantity: 3,
        destCountry: 'US',
        buyerAccount: 'tc04_buyer',
        shippingAddress: '999 Empty Rd, Miami, FL, US',
        declaredValue: 260,
        actualWeight: 1.8,
        lengthCm: 30,
        widthCm: 20,
        heightCm: 10
      }
    });
    assert.equal(res.status, 409);
    assert.equal(res.json.code, 40901);
    const after = (await req('GET', '/inventory', { token: sellerToken })).json.data.find((x) => x.id === skuOut.id);
    assert.equal(after.usStock, before.usStock);
    assert.equal(after.cnStock, before.cnStock);
    return `拒单码40901，US=${after.usStock}/CN=${after.cnStock}均不变`;
  });

  // TC-05: 运费实重主导校验（需求三.2 标准样例）
  await runCase('TC-05', '运费实重主导：2kg、30×20×10cm -> 体积重1kg、计费重2kg、运费40.00', async () => {
    const res = await req('GET', `/orders/${tc01OrderId}/fee-detail`, { token: sellerToken });
    assert.equal(res.status, 200);
    const { freight } = res.json.data;
    assert.equal(freight.volumetricWeightKg, 1);
    assert.equal(freight.chargeableWeightKg, 2);
    assert.equal(freight.shippingFeeText, '40.00');
    return `运费=${freight.shippingFeeText}元`;
  });

  // TC-06: 运费体积重主导校验（1kg, 60×40×30cm -> 体积重12kg -> 240.00）
  await runCase('TC-06', '运费体积重主导：实重1kg、60×40×30cm -> 体积重12kg、运费240.00', async () => {
    const res = await req('POST', '/orders', {
      token: sellerToken,
      body: {
        productId: skuStd.id,
        quantity: 1,
        destCountry: 'US',
        buyerAccount: 'tc06_buyer',
        shippingAddress: '600 Volume Blvd, Denver, CO, US',
        declaredValue: 80,
        actualWeight: 1,
        lengthCm: 60,
        widthCm: 40,
        heightCm: 30
      }
    });
    assert.equal(res.status, 201);
    assert.equal(res.json.data.volumetric_weight, 12);
    assert.equal(res.json.data.chargeable_weight, 12);
    assert.equal(res.json.data.shipping_fee_text, '240.00');
    return `体积重=12kg, 运费=${res.json.data.shipping_fee_text}元`;
  });

  // TC-07: 税费云端计算与费用分离校验（需求三.3 / 三.6 标准样例）
  await runCase('TC-07', '云端税费与费用分离：申报100元 -> 关税10.00、增值税5.50、合计15.50，与运费40.00分离', async () => {
    const res = await req('GET', `/orders/${tc01OrderId}/fee-detail`, { token: sellerToken });
    const { freight, tax } = res.json.data;
    assert.equal(freight.shippingFeeText, '40.00');
    assert.equal(tax.tariffFeeText, '10.00');
    assert.equal(tax.vatFeeText, '5.50');
    assert.equal(tax.taxTotalText, '15.50');
    assert.equal('combinedTotal' in res.json.data, false);
    return `运费=${freight.shippingFeeText}, 关税=${tax.tariffFeeText}, 增值税=${tax.vatFeeText}, 税费合计=${tax.taxTotalText}`;
  });

  // TC-08: 小数精度边界校验（申报 199.99 -> 20.00 / 11.00 / 31.00）
  await runCase('TC-08', '小数精度边界：申报199.99元 -> 关税20.00、增值税11.00、税费合计31.00（无浮点尾差）', async () => {
    const res = await req('POST', '/orders', {
      token: sellerToken,
      body: {
        productId: skuStd.id,
        quantity: 1,
        destCountry: 'US',
        buyerAccount: 'tc08_buyer',
        shippingAddress: '88 Decimal Way, Boston, MA, US',
        declaredValue: 199.99,
        actualWeight: 1,
        lengthCm: 10,
        widthCm: 10,
        heightCm: 10
      }
    });
    assert.equal(res.status, 201);
    assert.equal(res.json.data.tariff_fee_text, '20.00');
    assert.equal(res.json.data.vat_fee_text, '11.00');
    assert.equal(res.json.data.tax_total_text, '31.00');
    return `199.99 -> 关税20.00 / 增值税11.00 / 合计31.00`;
  });

  // TC-09: 物流状态机严格 8 步顺序推进 + 清关异常独立标记
  await runCase('TC-09', '物流状态机：严格按8步顺序推进至已送达 + 独立标记清关异常', async () => {
    const seq = ['PICKED', 'PACKED', 'COLLECTED', 'DOMESTIC', 'CUSTOMS', 'LAST_MILE', 'DELIVERED'];
    for (const nextStatus of seq) {
      const r = await req('PATCH', `/orders/${tc01OrderId}/weigh-and-advance`, {
        token: warehouseToken,
        body: { nextStatus }
      });
      assert.equal(r.status, 200);
      assert.equal(r.json.data.logistics_status, nextStatus);
      if (nextStatus === 'CUSTOMS') {
        const ab = await req('PATCH', `/orders/${tc01OrderId}/customs-abnormal`, {
          token: warehouseToken,
          body: { abnormal: true, note: '自动化测试标记清关异常' }
        });
        assert.equal(ab.status, 200);
        assert.equal(ab.json.data.customs_abnormal, true);
      }
    }
    return '8步全部顺序通过并完成清关异常独立标记';
  });

  // TC-10: 物流状态跳步拦截
  await runCase('TC-10', '物流状态禁跳步：待拣货直接改已打包 -> 后端返回40901拦截', async () => {
    const orders = (await req('GET', '/orders', { token: warehouseToken })).json.data;
    const pendingOrder = orders.find((o) => o.logistics_status === 'PENDING_PICK');
    assert.ok(pendingOrder, '应存在待拣货订单');
    const r = await req('PATCH', `/orders/${pendingOrder.id}/weigh-and-advance`, {
      token: warehouseToken,
      body: { nextStatus: 'PACKED' }
    });
    assert.equal(r.status, 409);
    assert.equal(r.json.code, 40901);
    return `拦截码40901: ${r.json.message.slice(0, 26)}...`;
  });

  // TC-11: 24小时同地址3不同买家风控精确边界（第1、2单不标，同买家重复不标，第3个不同买家标风险且不自动取消）
  let tc11RiskOrderId;
  await runCase('TC-11', '24h风险地址边界：第1/2买家及第2买家复购不标风险，第3个不同买家标风险且订单留存', async () => {
    const addr = '300 Risk Test Blvd, Chicago, IL 60601, US';
    const mk = (buyer) =>
      req('POST', '/orders', {
        token: sellerToken,
        body: {
          productId: skuStd.id,
          quantity: 1,
          destCountry: 'US',
          buyerAccount: buyer,
          shippingAddress: addr,
          declaredValue: 100,
          actualWeight: 1,
          lengthCm: 10,
          widthCm: 10,
          heightCm: 10
        }
      });
    const o1 = await mk('risk_u1');
    const o2 = await mk('risk_u2');
    const o2Repeat = await mk('risk_u2'); // 仍只有2个不同买家
    const o3 = await mk('risk_u3'); // 第3个不同买家
    assert.equal(o1.json.data.is_risk, false);
    assert.equal(o2.json.data.is_risk, false);
    assert.equal(o2Repeat.json.data.is_risk, false);
    assert.equal(o3.json.data.is_risk, true);
    assert.equal(o3.json.data.risk_handle_status, 'PENDING');
    tc11RiskOrderId = o3.json.data.id;
    return `u1(false)->u2(false)->u2复购(false)->u3(true,PENDING留存)`;
  });

  // TC-12: 三角色后端越权红线全面拦截 + 运营合法处置
  await runCase('TC-12', '三角色RBAC红线：卖家禁改税率/库存、仓库禁改申报价值、运营禁取消风险单但可确认/补充', async () => {
    // 1. 卖家试图篡改税率
    const s1 = await req('POST', '/orders', {
      token: sellerToken,
      body: { productId: skuStd.id, quantity: 1, destCountry: 'US', buyerAccount: 'x', shippingAddress: 'x', tariffRate: 0.01 }
    });
    assert.equal(s1.status, 403);
    assert.equal(s1.json.code, 40301);

    // 2. 卖家试图改库存
    const s2 = await req('PATCH', '/inventory/1', { token: sellerToken, body: { quantity: 999 } });
    assert.equal(s2.status, 403);
    assert.equal(s2.json.code, 40301);

    // 3. 仓库试图修改申报价值
    const w1 = await req('PATCH', `/orders/${tc11RiskOrderId}/weigh-and-advance`, {
      token: warehouseToken,
      body: { declaredValue: 10, actualWeight: 2 }
    });
    assert.equal(w1.status, 403);
    assert.equal(w1.json.code, 40301);

    // 4. 运营试图取消风险订单（接口级 + 参数级双重拦截）
    const opCancel1 = await req('POST', `/orders/${tc11RiskOrderId}/cancel`, { token: operatorToken });
    assert.equal(opCancel1.status, 403);
    const opCancel2 = await req('PATCH', `/orders/${tc11RiskOrderId}/risk-handle`, {
      token: operatorToken,
      body: { action: 'CANCEL' }
    });
    assert.equal(opCancel2.status, 403);

    // 5. 运营合法执行「要求补充说明」与「确认已查看」
    const opOk1 = await req('PATCH', `/orders/${tc11RiskOrderId}/risk-handle`, {
      token: operatorToken,
      body: { action: 'NEED_INFO', remark: '请补充三个买家的收件人关系说明' }
    });
    assert.equal(opOk1.status, 200);
    assert.equal(opOk1.json.data.risk_handle_status, 'NEED_INFO');

    const opOk2 = await req('PATCH', `/orders/${tc11RiskOrderId}/risk-handle`, {
      token: operatorToken,
      body: { action: 'ACKNOWLEDGED', remark: '已核查留档' }
    });
    assert.equal(opOk2.status, 200);
    assert.equal(opOk2.json.data.risk_handle_status, 'ACKNOWLEDGED');
    return '5项越权全部40301拦截，运营合法处置200通过';
  });

  // TC-13: 拔尖进阶-分仓补货量计算（US=5/安全20->15，CN=50/安全20->0，不合并；仅运营可触发）
  await runCase('TC-13', '分仓补货计算：SKU-US-LOW-001 (安全20, US=5, CN=50) -> US建议15、CN建议0不合并', async () => {
    const trig1 = await req('POST', '/replenishments/trigger', {
      token: operatorToken,
      body: { triggerType: 'MANUAL' }
    });
    assert.equal(trig1.status, 200);
    const rows = trig1.json.data.records.filter((r) => r.product_id === skuLow.id);
    assert.equal(rows.length, 2);
    const usRow = rows.find((r) => r.warehouse_code === 'US');
    const cnRow = rows.find((r) => r.warehouse_code === 'CN');
    assert.equal(usRow.suggested_qty, 15);
    assert.equal(cnRow.suggested_qty, 0);
    return `US建议=${usRow.suggested_qty}, CN建议=${cnRow.suggested_qty}（严格分仓）`;
  });

  // TC-14: 华为云补货函数同日重复触发幂等校验（第2次触发新增0条，记录数不变）
  await runCase('TC-14', '云端补货幂等性：同日第二次手工触发同一函数 -> 新增0条、不产生第二条记录', async () => {
    const beforeCount = (await req('GET', '/replenishments', { token: sellerToken })).json.data.length;
    const trig2 = await req('POST', '/replenishments/trigger', {
      token: operatorToken,
      body: { triggerType: 'MANUAL' }
    });
    assert.equal(trig2.status, 200);
    assert.equal(trig2.json.data.insertedCount, 0);
    assert.equal(trig2.json.data.idempotentHit, true);
    const afterCount = (await req('GET', '/replenishments', { token: sellerToken })).json.data.length;
    assert.equal(afterCount, beforeCount);
    return `二次触发新增0条，数据库维持${afterCount}条不变`;
  });

  // TC-15: 拔尖进阶-批量导出CSV逐字段一致性（订单号、申报价值、运费、关税、增值税、税费合计、风险标记、CN/US补货分列）
  await runCase('TC-15', '拔尖CSV导出：订单费用、风险标记与CN/US补货建议严格分列且与页面订单一致', async () => {
    const csvRes = await req('GET', '/exports/orders', { token: sellerToken, expectRaw: true });
    assert.equal(csvRes.status, 200);
    assert.equal(
      csvRes.buffer[0] === 0xef && csvRes.buffer[1] === 0xbb && csvRes.buffer[2] === 0xbf,
      true,
      '响应原始字节流应带 UTF-8 BOM (EF BB BF) 防 Excel 打开中文乱码'
    );

    const lines = csvRes.text.replace(/^\uFEFF/, '').trim().split(/\r?\n/);
    const header = parseCsvLine(lines[0]);
    const idx = (col) => {
      const i = header.indexOf(col);
      assert.ok(i >= 0, `CSV缺少必须列：${col}`);
      return i;
    };

    const iOrderNo = idx('订单号');
    const iDeclared = idx('申报价值(元)');
    const iFreight = idx('运费(元)');
    const iTariff = idx('关税(元)');
    const iVat = idx('增值税(元)');
    const iTaxTotal = idx('税费合计(元)');
    const iRisk = idx('风险标记');
    const iCnRep = idx('CN仓建议补货量');
    const iUsRep = idx('US仓建议补货量');
    assert.notEqual(iRisk, iCnRep);
    assert.notEqual(iRisk, iUsRep);
    assert.notEqual(iCnRep, iUsRep);

    const parsedRows = lines.slice(1).map(parseCsvLine);
    // 验证预置标准订单 ORD-20261210-0001
    const stdRow = parsedRows.find((r) => r[iOrderNo] === 'ORD-20261210-0001');
    assert.ok(stdRow, '导出应包含标准样例订单 ORD-20261210-0001');
    assert.equal(stdRow[iDeclared], '100.00');
    assert.equal(stdRow[iFreight], '40.00');
    assert.equal(stdRow[iTariff], '10.00');
    assert.equal(stdRow[iVat], '5.50');
    assert.equal(stdRow[iTaxTotal], '15.50');
    assert.equal(stdRow[iRisk], '正常');
    assert.equal(stdRow[iCnRep], '0');
    assert.equal(stdRow[iUsRep], '15');

    // 验证预置24h 3买家同地址订单：前2单正常，第3单风险订单
    const rAlpha = parsedRows.find((r) => r[iOrderNo] === 'ORD-20261210-0002');
    const rBeta = parsedRows.find((r) => r[iOrderNo] === 'ORD-20261210-0003');
    const rGamma = parsedRows.find((r) => r[iOrderNo] === 'ORD-20261210-0004');
    assert.equal(rAlpha[iRisk], '正常');
    assert.equal(rBeta[iRisk], '正常');
    assert.equal(rGamma[iRisk], '风险订单');
    return `共导出${parsedRows.length}行，费用/风险/分仓补货全部逐列核对一致`;
  });

  // TC-16: 补货触发与数据库重置权限控制（合并自王雨柔 d19d017 安全加固）
  await runCase('TC-16', '高敏接口权限收紧：卖家/仓库触发补货或重置库返回40301，非开发环境重置返回40301，查看补货正常200', async () => {
    const sellerTrigger = await req('POST', '/replenishments/trigger', {
      token: sellerToken,
      body: { triggerType: 'MANUAL' }
    });
    assert.equal(sellerTrigger.status, 403);
    assert.equal(sellerTrigger.json.code, 40301);

    const warehouseTrigger = await req('POST', '/replenishments/trigger', {
      token: warehouseToken,
      body: { triggerType: 'MANUAL' }
    });
    assert.equal(warehouseTrigger.status, 403);
    assert.equal(warehouseTrigger.json.code, 40301);

    const sellerView = await req('GET', '/replenishments', { token: sellerToken });
    const warehouseView = await req('GET', '/replenishments', { token: warehouseToken });
    assert.equal(sellerView.status, 200);
    assert.equal(warehouseView.status, 200);

    // 卖家与仓库不可调用数据库重置
    const sellerReset = await req('POST', '/admin/seed-reset', { token: sellerToken });
    assert.equal(sellerReset.status, 403);
    assert.equal(sellerReset.json.code, 40301);

    const warehouseReset = await req('POST', '/admin/seed-reset', { token: warehouseToken });
    assert.equal(warehouseReset.status, 403);
    assert.equal(warehouseReset.json.code, 40301);

    // 非开发环境即便运营人员也禁止重置数据库
    const prevNodeEnv = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'production';
      const prodReset = await req('POST', '/admin/seed-reset', { token: operatorToken });
      assert.equal(prodReset.status, 403);
      assert.equal(prodReset.json.code, 40301);

      process.env.NODE_ENV = 'development';
      const devReset = await req('POST', '/admin/seed-reset', { token: operatorToken });
      assert.equal(devReset.status, 200);
    } finally {
      if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prevNodeEnv;
    }

    return '卖家/仓库触发补货与重置均40301，生产环境重置40301，开发环境运营重置200，查看200';
  });

  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;
  console.log(`\n==================== SUMMARY: ${passed}/${results.length} PASSED, ${failed} FAILED ====================`);
  if (failed > 0) {
    process.exitCode = 1;
  }
} finally {
  await new Promise((resolve) => server.close(resolve));
  db.close();
  for (const suffix of ['', '-wal', '-shm']) {
    const fp = `${tempDbPath}${suffix}`;
    if (fs.existsSync(fp)) {
      try {
        fs.unlinkSync(fp);
      } catch {
        // ignore Windows temp cleanup timing
      }
    }
  }
}
