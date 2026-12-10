# 华为云 FunctionGraph（函数工作流）免费额度保姆级部署手册

> **费用与安全硬性红线**（严格遵守项目 22 需求文档第 3.8、6.2 条）：
> 1. 华为云 FunctionGraph 每月自带免费调用与资源额度，**严禁开通任何付费套餐或按需购买高配实例**！
> 2. 创建 APIG 触发器并拿到 URL / AppCode 后，**只能填写在你自己电脑的本地 `.env` 文件中**（已被 `.gitignore` 屏蔽），**绝对禁止将任何 AK/SK、AppCode、密钥提交到 GitHub 仓库**！

---

## 一、部署前准备（1 分钟）

两支云函数均采用**零外部依赖的纯 Node.js 代码**，可以直接在华为云网页端在线编辑器粘贴 `index.js`，也可以运行本地打包命令生成 `.zip` 上传：

- 函数 1 源码：[`calc-tax/index.js`](./calc-tax/index.js)（关税 + 增值税计算）
- 函数 2 源码：[`generate-replenishment/index.js`](./generate-replenishment/index.js)（每日定时 + 手工双触发同源幂等补货建议）

（可选）一键打包成上传用 `.zip`（输出到 `cloud-functions/dist/`，已被 `.gitignore` 忽略）：
```powershell
node cloud-functions/scripts/pack-functions.mjs
```

---

## 二、部署云函数 #1：`wms-calc-tax`（关税与增值税计算）

1. 登录 **华为云控制台** → 搜索并进入 **函数工作流 FunctionGraph**（建议选择离学校较近的区域，如 **华北-北京四** 或 **华东-上海一**）。
2. 点击右上角 **创建函数**：
   - 创建方式：**创建空白函数**
   - 函数类型：**事件函数**
   - 函数名称：`wms-calc-tax`
   - 运行时：**Node.js 20.x**（若当前区域最高为 Node.js 18.x 则选 `Node.js 18.x`）
   - 内存：`128 MB`（最低免费档即可）
   - 委托名称：不使用任何委托（保持默认无付费依赖）
3. 进入函数详情 → **代码** 页签：
   - 方式 A（最快）：直接将本地 `cloud-functions/calc-tax/index.js` 全选复制粘贴到在线编辑器的 `index.js` 中，点击 **部署**。
   - 方式 B：点击「上传代码」→ 上传 `cloud-functions/dist/calc-tax.zip`。
4. **在线验证（测试事件）**：
   - 点击 **配置测试事件** → 选择空白模板，填入：
     ```json
     { "declaredValue": 100, "requestId": "test-001" }
     ```
   - 点击 **测试**，确认返回结果包含：
     `"tariff": 10, "tariffText": "10.00", "vat": 5.5, "vatText": "5.50", "taxTotal": 15.5, "taxTotalText": "15.50"`。
5. **配置 APIG（HTTP）触发器**：
   - 切换到 **设置 → 触发器** → 点击 **创建触发器**：
   - 触发器类型：**API网关服务（APIG）**（注意选择共享版/免费按次调用，**不要新建独享收费实例**；如果当前区域 APIG 提示需购买实例，可改选 FunctionGraph 自带的 **函数 URL / HTTP 函数调用地址**，完全免费！）
   - 请求协议：`HTTPS`；请求方法：`POST`；安全认证：`App`（或按免费配置选 `None` 并仅在测试期间启用）
   - 创建完成后，复制生成的 **调用 URL**（以及如选 App 认证时的 `AppCode`）。

---

## 三、部署云函数 #2：`wms-generate-replenishment`（每日定时 + 手工双触发补货）

1. 回到 FunctionGraph 列表，点击 **创建函数**：
   - 函数名称：`wms-generate-replenishment`
   - 运行时：`Node.js 20.x`（或 `18.x`），内存 `128 MB`
2. 将 `cloud-functions/generate-replenishment/index.js` 复制粘贴至在线编辑器并点击 **部署**。
3. **在同一函数下同时绑定两个触发器（满足需求 3.8）**：
   - **触发器 ①（每日一次定时触发器 — Timer）**：
     - 触发器类型：**定时触发器（Timer）**
     - 触发器名称：`daily-replenishment-timer`
     - 定时规则类型：**Cron 表达式**
     - 规则：`0 0 2 * * ?`（每天凌晨 02:00 自动执行一次）
     - 附加信息（可选）：`{"triggerType":"CRON"}`
   - **触发器 ②（手工演示 HTTP 触发器 — APIG / 函数 URL）**：
     - 绑定方法与 `wms-calc-tax` 相同，复制调用 URL。
4. **在线测试验证**：
   - 配置测试事件：
     ```json
     {
       "triggerType": "MANUAL",
       "suggestDate": "2026-12-10",
       "items": [
         { "productId": 1, "sku": "SKU-US-LOW-001", "productName": "智能蓝牙降噪耳机", "warehouseCode": "US", "currentStock": 5, "safetyStock": 20 },
         { "productId": 1, "sku": "SKU-US-LOW-001", "productName": "智能蓝牙降噪耳机", "warehouseCode": "CN", "currentStock": 50, "safetyStock": 20 }
       ]
     }
     ```
   - 点击 **测试**，确认 `US` 建议补货量为 **`15`**、`CN` 建议补货量为 **`0`**，且两者分列在数组中未合并。

---

## 四、切换本地系统至真实华为云模式（10 秒无缝联调）

1. 在仓库根目录复制模板文件生成本地 `.env`（**切勿提交到 Git**）：
   ```powershell
   Copy-Item .env.example .env
   ```
2. 编辑 `.env`，修改以下几项：
   ```env
   CLOUD_MODE=huawei
   HUAWEI_TAX_FN_URL=https://你在华为云复制的calc-tax调用地址
   HUAWEI_REPLENISH_FN_URL=https://你在华为云复制的generate-replenishment调用地址
   HUAWEI_APIG_APPCODE=你的AppCode（若选None认证可留空）
   HUAWEI_TIMEOUT_MS=5000
   ```
3. 重启后端 `cd backend && npm run dev`，打开网页即可看到顶部状态栏变为绿色徽章 **`华为云 FunctionGraph 真实云端`**，此时下单算税与手工触发补货全部实时走华为云函数！
4. 验证密钥安全：执行 `git status`，确认 `.env` **完全不会出现在待提交列表中**。
