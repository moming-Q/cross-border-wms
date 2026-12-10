-- 跨境电商智能仓储与物流系统（项目22）SQLite 3 数据库结构
-- 严格对齐冻结契约（7张核心表 + CHECK库存非负 + 双重联合唯一约束）

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('SELLER', 'WAREHOUSE', 'OPERATOR')),
  created_at TEXT NOT NULL DEFAULT (datetime('now', '+8 hours'))
);

CREATE TABLE IF NOT EXISTS warehouses (
  code TEXT PRIMARY KEY CHECK (code IN ('CN', 'US')),
  name TEXT NOT NULL,
  country TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sku TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  declared_value_cents INTEGER NOT NULL CHECK (declared_value_cents > 0),
  default_weight_kg REAL NOT NULL DEFAULT 1.0 CHECK (default_weight_kg > 0),
  default_length_cm REAL NOT NULL DEFAULT 20.0 CHECK (default_length_cm > 0),
  default_width_cm REAL NOT NULL DEFAULT 15.0 CHECK (default_width_cm > 0),
  default_height_cm REAL NOT NULL DEFAULT 10.0 CHECK (default_height_cm > 0),
  safety_stock INTEGER NOT NULL CHECK (safety_stock >= 0),
  created_at TEXT NOT NULL DEFAULT (datetime('now', '+8 hours'))
);

CREATE TABLE IF NOT EXISTS inventory (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL,
  warehouse_code TEXT NOT NULL CHECK (warehouse_code IN ('CN', 'US')),
  quantity INTEGER NOT NULL CHECK (quantity >= 0),
  updated_at TEXT NOT NULL DEFAULT (datetime('now', '+8 hours')),
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
  FOREIGN KEY (warehouse_code) REFERENCES warehouses(code),
  UNIQUE (product_id, warehouse_code)
);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no TEXT NOT NULL UNIQUE,
  seller_id INTEGER NOT NULL,
  buyer_account TEXT NOT NULL,
  shipping_address TEXT NOT NULL,
  normalized_address TEXT NOT NULL,
  dest_country TEXT NOT NULL,
  product_id INTEGER NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  warehouse_code TEXT NOT NULL CHECK (warehouse_code IN ('CN', 'US')),
  declared_value REAL NOT NULL CHECK (declared_value > 0),
  actual_weight REAL NOT NULL CHECK (actual_weight > 0),
  length_cm REAL NOT NULL CHECK (length_cm > 0),
  width_cm REAL NOT NULL CHECK (width_cm > 0),
  height_cm REAL NOT NULL CHECK (height_cm > 0),
  volumetric_weight REAL NOT NULL,
  chargeable_weight REAL NOT NULL,
  shipping_fee REAL NOT NULL,
  tariff_fee REAL NOT NULL,
  vat_fee REAL NOT NULL,
  tax_total REAL NOT NULL,
  tax_source TEXT NOT NULL DEFAULT 'huawei-fg',
  logistics_status TEXT NOT NULL DEFAULT 'PENDING_PICK' CHECK (
    logistics_status IN (
      'PENDING_PICK', 'PICKED', 'PACKED', 'COLLECTED',
      'DOMESTIC', 'CUSTOMS', 'LAST_MILE', 'DELIVERED'
    )
  ),
  customs_abnormal INTEGER NOT NULL DEFAULT 0 CHECK (customs_abnormal IN (0, 1)),
  customs_abnormal_note TEXT NOT NULL DEFAULT '',
  is_risk INTEGER NOT NULL DEFAULT 0 CHECK (is_risk IN (0, 1)),
  risk_handle_status TEXT NOT NULL DEFAULT 'NONE' CHECK (
    risk_handle_status IN ('NONE', 'PENDING', 'ACKNOWLEDGED', 'NEED_INFO')
  ),
  risk_remark TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now', '+8 hours')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now', '+8 hours')),
  FOREIGN KEY (seller_id) REFERENCES users(id),
  FOREIGN KEY (product_id) REFERENCES products(id),
  FOREIGN KEY (warehouse_code) REFERENCES warehouses(code)
);

CREATE INDEX IF NOT EXISTS idx_orders_addr_time ON orders(normalized_address, created_at);
CREATE INDEX IF NOT EXISTS idx_orders_risk ON orders(is_risk, risk_handle_status);

CREATE TABLE IF NOT EXISTS logistics_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL,
  from_status TEXT NOT NULL,
  to_status TEXT NOT NULL,
  operator_id INTEGER NOT NULL,
  action_type TEXT NOT NULL CHECK (action_type IN ('CREATE', 'ADVANCE', 'WEIGH', 'MARK_ABNORMAL', 'RISK_HANDLE')),
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now', '+8 hours')),
  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
  FOREIGN KEY (operator_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS replenishment_suggestions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL,
  warehouse_code TEXT NOT NULL CHECK (warehouse_code IN ('CN', 'US')),
  suggest_date TEXT NOT NULL,
  current_stock INTEGER NOT NULL CHECK (current_stock >= 0),
  safety_stock INTEGER NOT NULL CHECK (safety_stock >= 0),
  suggested_qty INTEGER NOT NULL CHECK (suggested_qty >= 0),
  trigger_type TEXT NOT NULL CHECK (trigger_type IN ('CRON', 'MANUAL')),
  source TEXT NOT NULL DEFAULT 'huawei-fg',
  created_at TEXT NOT NULL DEFAULT (datetime('now', '+8 hours')),
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
  FOREIGN KEY (warehouse_code) REFERENCES warehouses(code),
  UNIQUE (product_id, warehouse_code, suggest_date)
);
