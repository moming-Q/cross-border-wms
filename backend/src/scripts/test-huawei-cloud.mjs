import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import {
  calculateTaxViaCloud,
  getCloudStatus,
  runReplenishmentViaCloud
} from '../services/cloudAdapter.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootEnv = path.resolve(__dirname, '../../../.env');
if (fs.existsSync(rootEnv)) {
  dotenv.config({ path: rootEnv });
}

const status = getCloudStatus();
console.log('=== Cloud Configuration Status (Secrets Masked) ===');
console.log(
  JSON.stringify(
    {
      mode: status.mode,
      invokeTransport: status.invokeTransport,
      region: status.region,
      taxConfigured: status.taxConfigured,
      replenishConfigured: status.replenishConfigured,
      hasAK: Boolean(process.env.HUAWEI_AK && !process.env.HUAWEI_AK.includes('replace_with')),
      hasSK: Boolean(process.env.HUAWEI_SK && !process.env.HUAWEI_SK.includes('replace_with'))
    },
    null,
    2
  )
);

if (status.mode !== 'huawei') {
  console.log('\n[INFO] 当前 CLOUD_MODE 为 mock。请先在本地 .env 填入 HUAWEI_AK / HUAWEI_SK 并设 CLOUD_MODE=huawei 后重跑本脚本进行真实云端校验。');
  process.exit(0);
}

console.log('\n--- 1. Testing live Huawei Cloud FunctionGraph: wms-calc-tax (declaredValue=100) ---');
const tax = await calculateTaxViaCloud(100, 'live-check-tax-001');
console.log('Tax Response:', tax);
assert.equal(tax.source, 'huawei-fg');
assert.equal(tax.tariff, 10);
assert.equal(tax.vat, 5.5);
assert.equal(tax.taxTotal, 15.5);
console.log('[LIVE HUAWEI CLOUD PASS] wms-calc-tax -> 10.00 / 5.50 / 15.50');

console.log('\n--- 2. Testing live Huawei Cloud FunctionGraph: wms-generate-replenishment ---');
const rep = await runReplenishmentViaCloud({
  triggerType: 'MANUAL',
  suggestDate: '2026-12-10',
  requestId: 'live-check-rep-001',
  items: [
    { productId: 1, sku: 'SKU-US-LOW-001', productName: '智能蓝牙降噪耳机', warehouseCode: 'US', currentStock: 5, safetyStock: 20 },
    { productId: 1, sku: 'SKU-US-LOW-001', productName: '智能蓝牙降噪耳机', warehouseCode: 'CN', currentStock: 50, safetyStock: 20 }
  ]
});
console.log('Replenishment Summary:', {
  source: rep.source,
  suggestDate: rep.suggestDate,
  totalEvaluated: rep.totalEvaluated,
  lowStockCount: rep.lowStockCount
});
assert.equal(rep.source, 'huawei-fg');
const us = rep.suggestions.find((s) => s.warehouseCode === 'US');
const cn = rep.suggestions.find((s) => s.warehouseCode === 'CN');
assert.equal(us.suggestedQty, 15);
assert.equal(cn.suggestedQty, 0);
console.log('[LIVE HUAWEI CLOUD PASS] wms-generate-replenishment -> US=15, CN=0 (per-warehouse separated)');
console.log('\nALL LIVE HUAWEI CLOUD FUNCTIONGRAPH CHECKS PASSED!');
