# 华为云 FunctionGraph（函数工作流）免费额度部署与直调手册

> **费用与安全硬性红线**（严格对齐项目 22 需求文档第 3.8、6.2 条）：
> 1. **100% 零付费路线**：华为云北京四区已下线共享版 APIG，若创建 `APIG 专享版` 触发器会产生实例费用。本项目严格规避收费 APIG，直接通过华为云官方 **FunctionGraph 同步执行 REST API（`InvokeFunction` + `SDK-HMAC-SHA256` 签名）** 免费直调两支云函数，完全运行在 FunctionGraph 每月免费额度内（**0 元消耗**）。
> 2. **密钥绝不入库**：IAM 访问密钥（`HUAWEI_AK`、`HUAWEI_SK`）仅保存在个人电脑的本地 `.env` 文件中（已被 `.gitignore` 强制屏蔽），**严禁将 `.env` 或 AK/SK 提交至 GitHub 仓库或发送至群聊**！

---

## 一、已完成部署的两支云函数（华北-北京四 `cn-north-4`）

| 函数名称 | 运行时 / 内存 | 源码路径 | 已绑定免费触发器 | 在线自测结果 |
| :--- | :--- | :--- | :--- | :--- |
| `wms-calc-tax` | `Node.js 18.15` / `128 MB` | [`calc-tax/index.js`](./calc-tax/index.js) | 官方 `InvokeFunction` API 免费直调 | `100 → 关税 10.00 / 增值税 5.50 / 合计 15.50`（4.48ms） |
| `wms-generate-replenishment` | `Node.js 18.15` / `128 MB` | [`generate-replenishment/index.js`](./generate-replenishment/index.js) | **每日定时触发器** `daily-replenishment-timer`（Cron: `0 0 2 * * ?`，附加信息 `{"triggerType":"CRON"}`，状态：已启用）+ `InvokeFunction` 手工直调 | `US(5/20) → 建议 15`；`CN(50/20) → 建议 0`（11.04ms） |

---

## 二、队友或新账号复现部署步骤（3 分钟）

1. 在本地打包两支零依赖函数 ZIP（输出到被 `.gitignore` 忽略的 `cloud-functions/dist/`）：
   ```powershell
   node cloud-functions/scripts/pack-functions.mjs
   ```
2. 登录华为云控制台 → 进入 **函数工作流 FunctionGraph**（区域：`华北-北京四`）：
   - 新建空白事件函数 `wms-calc-tax`（`Node.js 18.15` / `128 MB` / 不使用委托），上传 `calc-tax.zip` 并部署。
   - 新建空白事件函数 `wms-generate-replenishment`（同配置），上传 `generate-replenishment.zip` 并部署；在 **设置 → 触发器** 中添加 **定时触发器（TIMER）**，名称 `daily-replenishment-timer`，Cron 表达式 `0 0 2 * * ?`，附加信息 `{"triggerType":"CRON"}`。
   - **切勿创建 `APIG 专享版` 实例！**

---

## 三、获取本人 AK/SK 并一键切换真实云端模式（30 秒）

1. 在华为云控制台右上角点击用户名 → **我的凭证** → 左侧 **访问密钥（Access Keys）** → **新增访问密钥** → 查看或下载 CSV 中的 `Access Key Id (AK)` 与 `Secret Access Key (SK)`。
2. 在仓库根目录复制 `.env.example` 为 `.env`（组长本机已自动建好 `.env` 并预填好区域、Project ID 与两支函数 URN），填入你的 `HUAWEI_AK` 与 `HUAWEI_SK`，并将 `CLOUD_MODE` 改为 `huawei`：
   ```env
   CLOUD_MODE=huawei
   HUAWEI_REGION=cn-north-4
   HUAWEI_PROJECT_ID=你的项目ID
   HUAWEI_TAX_FN_URN=urn:fss:cn-north-4:<你的项目ID>:function:default:wms-calc-tax:latest
   HUAWEI_REPLENISH_FN_URN=urn:fss:cn-north-4:<你的项目ID>:function:default:wms-generate-replenishment:latest
   HUAWEI_AK=你的AK
   HUAWEI_SK=你的SK
   HUAWEI_TIMEOUT_MS=5000
   ```
3. **一键实机联调校验（绝不打印密钥明文）**：
   ```powershell
   node backend/src/scripts/test-huawei-cloud.mjs
   ```
   看到两支函数均返回 `[LIVE HUAWEI CLOUD PASS]` 后，重启后端 `cd backend && npm run dev`，页面顶栏即显示绿色徽章 **`华为云 FunctionGraph 真实云端 (cn-north-4)`**！
4. 安全复检：执行 `git status`，确认 `.env` **完全不可见**。
