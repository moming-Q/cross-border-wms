import { toFixed2 } from '../utils/money.js';

function csvCell(value) {
  let str = String(value ?? '');
  // 防范 CSV 公式注入（CWE-1236）：非纯数字但以 =/+/-/@/Tab/CR 开头的文本前置单引号中和
  if (typeof value !== 'number' && /^[=+\-@\t\r]/.test(str) && !/^-?\d+(\.\d+)?$/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * 单笔订单费用明细（REQ-F-006）：运费与税费严格分列展示
 */
export function buildSingleOrderFeeCsv(order) {
  const headers = [
    '订单号',
    '商品SKU',
    '商品名称',
    '分配仓库',
    '购买数量',
    '实重(kg)',
    '体积重(kg)',
    '计费重(kg)',
    '运费(元)',
    '申报价值(元)',
    '关税(元)',
    '增值税(元)',
    '税费合计(元)',
    '税费来源'
  ];

  const row = [
    order.order_no,
    order.sku,
    order.product_name,
    order.warehouse_code,
    order.quantity,
    order.actual_weight,
    order.volumetric_weight,
    order.chargeable_weight,
    toFixed2(order.shipping_fee),
    toFixed2(order.declared_value),
    toFixed2(order.tariff_fee),
    toFixed2(order.vat_fee),
    toFixed2(order.tax_total),
    order.tax_source
  ];

  return `\uFEFF${headers.map(csvCell).join(',')}\r\n${row.map(csvCell).join(',')}\r\n`;
}

/**
 * 批量订单导出（REQ-F-011 拔尖进阶）：
 *   1. 导出订单号、申报价值、关税、增值税与税费合计，并与订单完全一致；
 *   2. 运费与税费严格分列；
 *   3. 风险标记与 CN/US 分仓补货建议严格分列且均清晰可见。
 */
export function buildOrdersExportCsv(orders) {
  const headers = [
    '订单号',
    '买家账号',
    '收货地址',
    '目的国',
    '分配仓库',
    '商品SKU',
    '商品名称',
    '购买数量',
    '申报价值(元)',
    '运费(元)',
    '关税(元)',
    '增值税(元)',
    '税费合计(元)',
    '物流状态',
    '清关异常',
    '风险标记',
    '风险处置状态',
    'CN仓建议补货量',
    'US仓建议补货量',
    '下单时间'
  ];

  const lines = [headers.map(csvCell).join(',')];

  for (const o of orders) {
    const row = [
      o.order_no,
      o.buyer_account,
      o.shipping_address,
      o.dest_country,
      o.warehouse_code,
      o.sku,
      o.product_name,
      o.quantity,
      toFixed2(o.declared_value),
      toFixed2(o.shipping_fee),
      toFixed2(o.tariff_fee),
      toFixed2(o.vat_fee),
      toFixed2(o.tax_total),
      o.logistics_status_label,
      o.customs_abnormal ? `是(${o.customs_abnormal_note || '清关异常'})` : '否',
      o.is_risk ? '风险订单' : '正常',
      o.risk_handle_status_label,
      o.cn_suggested_replenishment,
      o.us_suggested_replenishment,
      o.created_at
    ];
    lines.push(row.map(csvCell).join(','));
  }

  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
