# Git 与 GitHub 协作规范及不可用应急方案

> 本文档面向四人小组（亓晟泽、张博文、王雨柔、宣思羽），提供基于本机实测的环境审查结果、GitHub 唯一主仓配置 SOP、校园网排障方法，以及当本机或组员电脑无法使用 Git/GitHub 时的**三级应急协作方案**。

---

## 一、组长本机环境实测审查报告

已在当前开发机上完成实际检测，环境状态如下：

| 检测项 | 实测结果 | 状态与说明 |
| :--- | :--- | :--- |
| **Git 客户端** | `git version 2.56.0.windows.2`（`d:\Program Files\Git\cmd\git.exe`） | ✅ 已安装且版本较新 |
| **默认分支与凭据** | `init.defaultbranch=main`；`credential.helper=manager`；编辑器为 VS Code | ✅ 无需额外配凭据管理器 |
| **Git 用户身份** | 已配置 Git 全局身份（现 GitHub 账号已更名为 `moming-Q`） | ✅ 已完成全局配置，可直接提交 |
| **GitHub CLI (`gh`)** | 未安装（`gh` 命令不存在） | ℹ️ 不影响使用，在网页端建仓后用 `git remote` 推送即可 |
| **GitHub 连通性** | `git ls-remote https://github.com/octocat/Hello-World.git HEAD` **成功** | ⚠️ **实测可用但耗时约 14 秒**，校园网存在抖动或被限流风险 |
| **前后端运行时** | `Node.js v24.15.0`、`npm 11.12.1`、Java/Maven 3.9.16、VS Code | ✅ 完全满足 `Vue 3 + Express + SQLite` 全栈开发 |
| **仓库隔离** | 独立建于 `实验项目/cross-border-wms/` | ✅ 自动避开上级目录中 50MB+ 课件 PPT 与空白模板 |

---

## 二、组长（亓晟泽）首次配置与 GitHub 建仓 SOP

### 1. 配置个人 Git 身份（仅需执行 1 次）
```powershell
git config --global user.name "moming-Q"
git config --global user.email "<你的GitHub主邮箱>"
```

### 2. 完成本地首次提交
```powershell
cd "C:\Users\QSZ\Desktop\软件项目\软件工程\实验项目\cross-border-wms"
git status
git add .
git commit -m "chore: 初始化项目22起步仓库、AI交接文档、四人分工与实验1基线"
```

### 3. 在 GitHub 建立唯一主仓并推送
1. 登录 GitHub → 点击右上角 `+` → `New repository`：
   - Repository name：`cross-border-wms`（或 `se-project22-cross-border-wms`）
   - 可见性：建议 **Private（私有）**（防止作业代码被抄袭，同时绝不提交 `.env` 和华为云密钥）
   - **不要勾选** `Add a README file` / `.gitignore`（本地仓库已备齐，避免冲突）。
2. 关联远端并首次推送：
```powershell
git remote add origin https://github.com/moming-Q/cross-border-wms.git
git branch -M main
git push -u origin main
```
3. **邀请三位队友为协作者**：进入 GitHub 仓库 `Settings` → `Collaborators` → `Add people`，把张博文、王雨柔、宣思羽的 GitHub 账号加入（具备 Write 权限）。
4. **分支保护建议**（可选）：在 `Settings` → `Branches` 为 `main` 勾选 `Require a pull request before merging`，避免队友误操作直接强推覆盖他人成果。

---

## 三、组员日常 GitHub 协作标准流

### 1. 首次克隆仓库（Role B / C / D）
```powershell
# 先配置本人身份
git config --global user.name "你的名字或拼音"
git config --global user.email "你的GitHub邮箱@example.com"

# 克隆仓库到本地纯英文路径（不要放到带中文/空格太深或 OneDrive 同步目录）
git clone https://github.com/moming-Q/cross-border-wms.git
cd cross-border-wms
```

### 2. 推荐分支流（Feature Branch + 目录隔离，零冲突）
**绝对禁止 4 个人同时直接在 `main` 分支直接改代码或同时改同一份 Word！**
```powershell
# 1. 每次开工前先同步最新 main
git checkout main
git pull origin main

# 2. 创建自己的任务分支（命名格式：feat/role-角色-任务名 或 docs/role-角色-任务名）
git checkout -b docs/role-b-overview-design

# 3. 只修改自己负责的目录（例如 docs/drafts/role-b/ 或各自模块目录）
git add .
git commit -m "docs(role-b): 完成概要设计第6章运行设计与时序图草稿"

# 4. 推送个人分支到 GitHub 并提 Pull Request
git push -u origin docs/role-b-overview-design
```
在 GitHub 页面点击 `Compare & pull request`，指定交叉审查搭档（`A ↔ D`、`B ↔ C`）Review 无误后合并到 `main`。

### 3. 提交信息（Commit Message）规范
采用简洁 Conventional Commits 格式，便于期末整理开发日志与 AI 记录：
- `docs(role-x): ...`（文档与设计稿）
- `feat(mod-0x): ...`（新增功能或模块代码）
- `fix(mod-0x): ...`（缺陷修复或 AI 生成纠偏）
- `test: ...`（10+ 组验收测试集）
- `chore: ...`（配置、依赖、脚手架）

---

## 四、校园网 GitHub 慢 / 连接失败排障工具箱

本机实测 GitHub HTTPS 延迟约 14 秒，如果组员在宿舍或教室遇到 `Failed to connect to github.com port 443` 或 `Recv failure: Connection was reset`，按顺序尝试以下 3 招：

### 招式 1：配置本地代理端口（如果你本机有代理工具）
```powershell
# 假设本地代理端口为 7890（请替换为实际端口）
git config --global http.proxy http://127.0.0.1:7890
git config --global https.proxy https://127.0.0.1:7890

# 不使用代理时务必取消，否则会报连接失败：
git config --global --unset http.proxy
git config --global --unset https.proxy
```

### 招式 2：SSH 走 `ssh.github.com:443` 端口穿透（校园网常封 22 端口但放行 443）
1. 生成 SSH 密钥并添加到 GitHub `Settings -> SSH and GPG keys`：
```powershell
ssh-keygen -t ed25519 -C "你的邮箱@example.com"
cat ~/.ssh/id_ed25519.pub
```
2. 编辑 `C:\Users\<用户名>\.ssh\config`（无则新建），写入：
```text
Host github.com
  Hostname ssh.github.com
  Port 443
  User git
```
3. 测试连通性并切换仓库地址：
```powershell
ssh -T git@github.com
git remote set-url origin git@github.com:moming-Q/cross-border-wms.git
```

### 招式 3：HTTPS 推送认证报错（密码已废弃，须用 Token）
GitHub 已禁止使用账号密码直接 `git push`，请使用 Windows 弹出的 `Git Credential Manager` 浏览器一键授权登录；若无法弹窗，在 GitHub `Settings -> Developer settings -> Personal access tokens (Tokens classic)` 生成勾选 `repo` 权限的 PAT，弹窗密码栏填入该 Token 即可。

---

## 五、本机或队友机器 Git / GitHub 不可用时的【三级应急协作方案】

如果实验课现场校园网彻底断连 GitHub、或某位同学电脑临时没装好 Git / 报错卡住，**绝不卡死进度**，立即按以下三级降级方案无缝切换：

### Level 1：本地 Git 可用，但连不上 GitHub → 离线 `git bundle` 微信传补丁（强烈推荐）
`git bundle` 会把分支和完整的 Git 提交记录打包成一个单文件，**100% 保留作者、时间戳与提交历史**，完全等价于离线版 `git push`：

**① 断网组员导出提交包（在仓库根目录执行）：**
```powershell
# 假设组员在自己的分支 docs/role-b-overview-design 上已经 commit 了
git bundle create 20261127-role-b.bundle main..docs/role-b-overview-design
# 若你是首次导出或记不清起点，直接导出整条分支（稍大几百KB）：
git bundle create 20261127-role-b.bundle docs/role-b-overview-design
```
把生成的 `.bundle` 文件直接通过微信/QQ 发给组长（注：`.gitignore` 已忽略 `*.bundle`，不会误入库）。

**② 组长（或有网成员）接收并合并入库：**
```powershell
# 1. 把收到的 20261127-role-b.bundle 放到桌面或临时目录
# 2. 验证 bundle 完整性
git bundle verify C:\Users\QSZ\Desktop\20261127-role-b.bundle

# 3. 拉取组员分支到本地并合并
git fetch C:\Users\QSZ\Desktop\20261127-role-b.bundle docs/role-b-overview-design:docs/role-b-overview-design
git checkout main
git merge --no-ff docs/role-b-overview-design -m "merge: 合并Role B离线bundle提交"
```

---

### Level 2：组员电脑完全没有 Git / 无法运行命令行 → 目录强隔离 + 规范压缩包交付
如果某位组员暂时无法运行任何 Git 命令：
1. **严格目录隔离**：只允许修改自己所属目录（例如 `docs/drafts/role-c/`，或实验 4 阶段只改自己负责的路由/组件文件），**严禁修改共享文件**（如 `README.md`、`package.json`、`docs/00`）。
2. **统一交付命名**：打包自己修改的文件，命名为 `YYYYMMDD-RoleX-阶段-简述.zip`（例如 `20261127-RoleC-实验2概要设计第5章.zip`）微信发给组长。
3. **组长代提交并保留贡献记录**：组长核对后放入对应目录并提交，在 Commit Message 末尾加上 GitHub 规范的联合署名字样，GitHub 仍会统计该同学的贡献记录：
```powershell
git commit -m "docs(role-c): 合并第5章数据结构与外部接口草稿

Co-authored-by: 队友姓名 <队友GitHub邮箱@example.com>"
```

---

### Level 3：组长本机也断网 / 全班校园网彻底屏蔽 GitHub → 本地接力 + 双远端应急镜像
如果组长本机也临时无法推送到 GitHub：
1. **文档阶段（实验 1–3）**：4 人通过「本地 Markdown + 微信传 `docs/drafts/role-x/`」或「腾讯文档/飞书协同定稿」，最终由组长统一转入 `.docx` 提交课程平台，同步保存在本地 Git 仓库 `main` 分支中。
2. **编码阶段（实验 4）**：组长本机作为临时「中心仓库」，组员全部通过 **Level 1 (`git bundle`)** 向组长交作业；组长合并测试通过后，通过手机热点恢复网络执行一次 `git push origin --all` 同步回 GitHub 主仓。
3. **极端持续断网兜底（Gitee 应急镜像）**：若整周都无法访问 GitHub（本机审查显示曾有 `gitee.com` 凭据），可临时建 Gitee 私有仓作为双远端镜像，等能连 GitHub 时同步过去：
```powershell
# 仅作极端断网应急：新增第二个远端名 backup，不动 origin
git remote add backup https://gitee.com/<用户名>/cross-border-wms.git
git push -u backup main
```
