# 跨境电商智能仓储与物流系统（Cross-Border WMS · 项目 22）

- **课程**：软件工程导论实验（软件学院 2025 级大二四人小组项目）
- **选题编号**：项目 22 — 《跨境电商智能仓储与物流系统》
- **班型与标准**：普通班，**全面对标拔尖班要求**（8 项基础功能 + 4 项拔尖进阶功能 + 15 组自动化验收测试集 + 4 份国标 `.docx` 成品报告 + 华为云免费额度双函数）
- **仓库地址**：`https://github.com/moming-Q/cross-border-wms.git`（基线里程碑：`v1.0-baseline`）

---

## 一、小组成员与职责分工

| 角色编号 | 角色定位 | 负责成员 | 核心负责模块与交付物 |
| :--- | :--- | :--- | :--- |
| **Role A** | **组长 / 架构、安全与集成总控** | **亓晟泽** | `MOD-01` JWT/RBAC 后端防越权、`app.js`、4 份国标 `.docx` 生成管线、Git 仓库治理、总控联调 |
| **Role B** | **后端核心业务负责人** | **张博文** | `MOD-03/04(运费)/05/06` 智能分仓与库存事务、运费计算、8 步顺序物流状态机+清关异常、24h 风控判定与运营处置 |
| **Role C** | **数据建模与华为云函数负责人** | **宣思羽** | `MOD-02/04(云税费)/07` SQLite 7 张表与唯一约束、初始化数据脚本、华为云 FunctionGraph 双函数与免费额度部署 |
| **Role D** | **前端交互、导出与测试验收负责人** | **王雨柔** | `MOD-08` Vue 3 + Element Plus 三角色工作台、费用分列展示与 CSV 导出、15 组拔尖验收测试集与演示录屏脚本 |

---

## 二、环境要求与技术栈

- **Node.js**：`>= 22.5.0`（本机基准 `v24.15.0`，使用 Node 原生内置 `node:sqlite`，**零 C++ 编译、零 MySQL 安装**）
- **npm**：`>= 10.x`（本机基准 `11.12.1`）
- **前端**：`Vue 3` + `Vite 6` + `Element Plus` + `Axios`
- **后端**：`Express 4` + `node:sqlite (DatabaseSync)` + `bcryptjs` + `jsonwebtoken`
- **云端计算**：华为云 `FunctionGraph`（Node.js 18.x / 20.x 免费额度内运行）

---

## 三、快速启动指南（环境、依赖、初始化数据与启动命令）

### 1. 克隆仓库并准备环境变量
```powershell
git clone https://github.com/moming-Q/cross-border-wms.git
cd cross-border-wms
Copy-Item .env.example .env
```
> **安全红线**：`.env` 已被 `.gitignore` 忽略，**严禁将任何华为云 AK/SK、AppCode 或真实 `.env` 提交到仓库**。本地默认 `CLOUD_MODE=mock`（后端直接加载 `cloud-functions/` 中与华为云完全同源的函数代码）；完成华为云部署后，按 [`cloud-functions/DEPLOY_HUAWEI_FG.md`](cloud-functions/DEPLOY_HUAWEI_FG.md) 填入 URL 并将 `CLOUD_MODE` 改为 `huawei` 即可无缝切换真云端。

### 2. 安装后端依赖、初始化数据并启动后端（端口 3000）
```powershell
cd backend
npm install
npm run db:init    # 建 7 张 SQLite 表并导入全部预置演示数据（backend/data/wms.db）
npm run dev        # 启动后端服务 http://127.0.0.1:3000
```

### 3. 安装前端依赖并启动 Web 页面（端口 5173）
新开一个终端窗口：
```powershell
cd frontend
npm install
npm run dev        # 启动前端服务 http://127.0.0.1:5173
```

### 4. 运行 15 组拔尖自动化验收测试（输入与期望输出逐条核对）
```powershell
cd backend
npm test           # 执行 node --no-warnings ../tests/verify-all.mjs（预期 15/15 PASS）
```

---

## 四、初始化演示数据与三角色登录账号

执行 `npm run db:init`（或点击页面右上角「一键重置初始化数据」）会自动重置以下满足题目第五节要求的数据：

### 1. 预置账号（登录页支持一键填充，仍走真实 bcrypt + JWT 后端鉴权）

| 角色 | 用户名 | 密码 | 权限边界 |
| :--- | :--- | :--- | :--- |
| **卖家 (`SELLER`)** | `seller01` | `Seller@123` | 查看两仓库存、创建发货单、下载费用明细与导出报表；**禁改税率与库存** |
| **仓库 (`WAREHOUSE`)** | `warehouse01` | `Warehouse@123` | 拣货称重、严格顺序推进 8 步物流状态、标记清关异常；**禁跳步、禁改申报价值** |
| **运营 (`OPERATOR`)** | `operator01` | `Operator@123` | 处理风险订单（仅「确认已查看」或「要求补充说明」）；**严禁取消订单** |

### 2. 预置仓库、商品与订单
- **2 个仓库**：`CN`（中国深圳智能中心仓）、`US`（美国洛杉矶海外仓）。
- **5 个商品**：含 `SKU-US-LOW-001`（智能蓝牙降噪耳机，申报 `100.00` 元、安全库存 `20`、**`US=5` 低于安全库存 → 建议补货 `15`**、**`CN=50` 充足 → 建议补货 `0`**）、`SKU-FALLBACK-003`（`US=2, CN=25` 供兜底演示）、`SKU-OUT-004`（`US=1, CN=1` 供两仓不足拒单演示）等。
- **5 笔预置订单**：含标准算费样例订单 `ORD-20261210-0001`（运费 `40.00`、关税 `10.00`、增值税 `5.50`、税费合计 `15.50`），以及 **1 组 24 小时内 3 个不同账号同一收货地址订单**（`buyer_alpha` 正常、`buyer_beta` 正常、`buyer_gamma` **风险订单待处置**）。

---

## 五、全套课程交付物与仓库目录索引

```text
cross-border-wms/
├── backend/                          # Node.js v24 + Express + 原生 node:sqlite 后端源码
├── frontend/                         # Vue 3 + Vite + Element Plus 三角色前端源码
├── cloud-functions/                  # 华为云 FunctionGraph 双函数源码（零依赖）
│   ├── calc-tax/index.js             # 云函数1：关税(10%)与增值税(5%)计算
│   ├── generate-replenishment/index.js # 云函数2：每日定时 + 手工双触发同源幂等补货
│   ├── scripts/pack-functions.mjs    # 一键打包上传 ZIP 脚本
│   └── DEPLOY_HUAWEI_FG.md           # 华为云免费额度保姆级部署手册
├── tests/
│   ├── verify-all.mjs                # 15 组端到端自动化验收脚本（超出拔尖 10+ 要求）
│   └── test-cases-15.md              # 15 组输入与期望输出标准对照表
├── scripts/
│   └── build-reports.mjs             # 基于学校原空白模板一键生成 4 份 .docx + 组队 .xlsx
└── docs/
    ├── 00-AI统一进度交接说明.md       # 全组冻结契约与 AI 统一上下文
    ├── 01-四人分工职责与工作流程.md   # 四人分工、互查机制与 AI 审查规范
    ├── 02-Git与GitHub协作及不可用应急方案.md # GitHub SOP 与三级断网/无 Git 应急方案
    ├── 03-实验1精简基线-开发计划与需求编号清单.md
    ├── 04-队友比对与二次优化指南.md   # 队友基于 v1.0-baseline 开分支提 PR 优化手册
    ├── 05-AI编程助手使用记录-3条精选.md # 3 条精准定位文件与行号的 AI 编程记录
    ├── 06-功能演示录屏分镜脚本.md     # 4 分钟全功能演示录屏逐镜脚本
    ├── final/                        # 4 份国标实验报告 Markdown 终稿（含 Mermaid 图）
    └── reports/                      # 可直接提交的 4 份国标 .docx 成品 + 组队信息表 .xlsx
```

---

## 六、重新生成 4 份国标 `.docx` 与组队 `.xlsx`

队友修改 `docs/final/` 下的 Markdown 报告后，可在根目录一键重新导出最新 Word / Excel 成品（只读复用上级目录空白模板，绝不改动原模板）：
```powershell
cd scripts && npm install
cd .. && node scripts/build-reports.mjs
```
