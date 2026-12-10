export const ROLES = Object.freeze({
  SELLER: 'SELLER',
  WAREHOUSE: 'WAREHOUSE',
  OPERATOR: 'OPERATOR'
});

export const ROLE_LABELS = Object.freeze({
  SELLER: '卖家',
  WAREHOUSE: '仓库人员',
  OPERATOR: '运营人员'
});

export const WAREHOUSES = Object.freeze(['CN', 'US']);

export const LOGISTICS_STEPS = Object.freeze([
  'PENDING_PICK',
  'PICKED',
  'PACKED',
  'COLLECTED',
  'DOMESTIC',
  'CUSTOMS',
  'LAST_MILE',
  'DELIVERED'
]);

export const LOGISTICS_LABELS = Object.freeze({
  PENDING_PICK: '待拣货',
  PICKED: '已拣货',
  PACKED: '已打包',
  COLLECTED: '已取件',
  DOMESTIC: '国内段',
  CUSTOMS: '清关',
  LAST_MILE: '末端',
  DELIVERED: '已送达'
});

export const RISK_STATUS = Object.freeze({
  NONE: 'NONE',
  PENDING: 'PENDING',
  ACKNOWLEDGED: 'ACKNOWLEDGED',
  NEED_INFO: 'NEED_INFO'
});

export const RISK_STATUS_LABELS = Object.freeze({
  NONE: '正常订单',
  PENDING: '待运营处理',
  ACKNOWLEDGED: '已确认查看',
  NEED_INFO: '已要求补充说明'
});

export const ERROR_CODES = Object.freeze({
  VALIDATION: 40001,
  UNAUTHORIZED: 40101,
  FORBIDDEN: 40301,
  NOT_FOUND: 40401,
  CONFLICT: 40901,
  CLOUD_ERROR: 50201,
  INTERNAL: 50001
});

export const FREIGHT_RATE_PER_KG = 20;
export const VOLUMETRIC_DIVISOR = 6000;
export const RISK_WINDOW_HOURS = 24;
export const RISK_DISTINCT_BUYER_THRESHOLD = 3;
