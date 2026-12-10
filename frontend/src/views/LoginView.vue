<template>
  <div class="login-shell">
    <div class="login-hero">
      <div class="brand-pill">PROJECT 22 · 跨境电商智能仓储与物流系统</div>
      <h1>双仓协同 · 精准算费 · 全链路可控</h1>
      <p class="hero-desc">
        覆盖中国仓（CN）与美国仓（US）智能分仓与库存兜底、体积重/实重运费核算、华为云 FunctionGraph 在线税费与定时/手工双触发幂等补货、8 步严格顺序物流状态机以及 24 小时风险地址识别。
      </p>

      <div class="rule-cards">
        <div class="rule-item">
          <div class="rule-title">卖家（SELLER）</div>
          <div class="rule-text">查看两仓库存、创建发货单、下载费用明细与导出报表；严禁修改税率与库存。</div>
        </div>
        <div class="rule-item">
          <div class="rule-title">仓库人员（WAREHOUSE）</div>
          <div class="rule-text">按单拣货、称重、严格顺序推进 8 步状态并标记清关异常；严禁跳步与修改申报价值。</div>
        </div>
        <div class="rule-item">
          <div class="rule-title">运营人员（OPERATOR）</div>
          <div class="rule-text">处理 24 小时同地址 3 买家风险订单，仅可确认已查看或要求补充说明；严禁取消订单。</div>
        </div>
      </div>
    </div>

    <div class="login-panel">
      <h2>账号登录</h2>
      <p class="panel-sub">演示账号一键填充后仍走后端 bcrypt 密码校验与真实 JWT + RBAC 鉴权</p>

      <div class="quick-fill-row">
        <span class="quick-label">演示角色一键填充：</span>
        <el-button size="small" type="primary" plain @click="fillDemo('seller01', 'Seller@123')">
          卖家 (seller01)
        </el-button>
        <el-button size="small" type="success" plain @click="fillDemo('warehouse01', 'Warehouse@123')">
          仓库 (warehouse01)
        </el-button>
        <el-button size="small" type="warning" plain @click="fillDemo('operator01', 'Operator@123')">
          运营 (operator01)
        </el-button>
      </div>

      <!-- 遵循 autofill-sign-in-form 与 validate-input-after-interaction 指南 -->
      <form class="signin-form" @submit.prevent="handleLogin">
        <div class="form-field">
          <label for="wms-username">登录账号</label>
          <span id="username-hint" class="field-hint">支持卖家 seller01、仓库 warehouse01、运营 operator01</span>
          <input
            id="wms-username"
            v-model.trim="form.username"
            name="username"
            type="text"
            class="native-input"
            autocomplete="username"
            spellcheck="false"
            autocorrect="off"
            autocapitalize="off"
            enterkeyhint="next"
            aria-describedby="username-hint"
            required
            placeholder="请输入用户名"
          />
        </div>

        <div class="form-field">
          <label for="wms-password">登录密码</label>
          <span id="password-hint" class="field-hint">默认演示密码已通过 bcrypt 哈希存库</span>
          <div class="password-wrap">
            <input
              id="wms-password"
              v-model="form.password"
              name="password"
              :type="showPwd ? 'text' : 'password'"
              class="native-input"
              autocomplete="current-password"
              enterkeyhint="done"
              aria-describedby="password-hint"
              required
              placeholder="请输入密码"
            />
            <button
              type="button"
              class="toggle-pwd-btn"
              :aria-pressed="showPwd"
              @click="showPwd = !showPwd"
            >
              {{ showPwd ? '隐藏' : '显示' }}
            </button>
          </div>
        </div>

        <button type="submit" class="submit-btn" :disabled="submitting">
          {{ submitting ? '正在验证身份...' : '登录工作台' }}
        </button>
      </form>

      <div class="team-footer">
        开发小组：软件学院 2025 级 · 亓晟泽 / 张博文 / 宣思羽 / 王雨柔
      </div>
    </div>
  </div>
</template>

<script setup>
import { reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import api from '../api/client.js';
import { setAuthSession, getDefaultHomeByRole } from '../stores/auth.js';

const router = useRouter();
const submitting = ref(false);
const showPwd = ref(false);

const form = reactive({
  username: 'seller01',
  password: 'Seller@123'
});

function fillDemo(username, password) {
  form.username = username;
  form.password = password;
}

async function handleLogin() {
  if (!form.username || !form.password) {
    ElMessage.warning('请填写账号和密码');
    return;
  }
  submitting.value = true;
  try {
    const resp = await api.post('/auth/login', {
      username: form.username,
      password: form.password
    });
    const data = resp.data.data;
    setAuthSession(data);
    ElMessage.success(`欢迎回来，${data.user.displayName}（${data.user.roleLabel}）`);
    await router.push(getDefaultHomeByRole(data.user.role));
  } finally {
    submitting.value = false;
  }
}
</script>

<style scoped>
.login-shell {
  min-height: 100vh;
  display: grid;
  grid-template-columns: 1.2fr 0.9fr;
  background: linear-gradient(135deg, #0f172a 0%, #1e3a8a 58%, #0f766e 100%);
}

.login-hero {
  color: #f8fafc;
  padding: 56px 52px;
  display: flex;
  flex-direction: column;
  justify-content: center;
}

.brand-pill {
  display: inline-block;
  width: fit-content;
  background: rgba(255, 255, 255, 0.14);
  border: 1px solid rgba(255, 255, 255, 0.24);
  padding: 6px 14px;
  border-radius: 999px;
  font-size: 12px;
  letter-spacing: 0.06em;
  margin-bottom: 18px;
}

.login-hero h1 {
  font-size: 34px;
  line-height: 1.25;
  margin: 0 0 14px;
}

.hero-desc {
  font-size: 15px;
  line-height: 1.7;
  color: rgba(241, 245, 249, 0.9);
  max-width: 600px;
  margin-bottom: 28px;
}

.rule-cards {
  display: grid;
  gap: 12px;
  max-width: 600px;
}

.rule-item {
  background: rgba(15, 23, 42, 0.45);
  border: 1px solid rgba(148, 163, 184, 0.28);
  border-radius: 10px;
  padding: 12px 16px;
}

.rule-title {
  font-weight: 700;
  font-size: 14px;
  color: #93c5fd;
  margin-bottom: 4px;
}

.rule-text {
  font-size: 13px;
  color: #e2e8f0;
  line-height: 1.5;
}

.login-panel {
  background: #ffffff;
  padding: 52px 44px;
  display: flex;
  flex-direction: column;
  justify-content: center;
}

.login-panel h2 {
  margin: 0 0 6px;
  font-size: 24px;
  color: #0f172a;
}

.panel-sub {
  margin: 0 0 20px;
  font-size: 13px;
  color: #64748b;
}

.quick-fill-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-bottom: 22px;
  padding: 12px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
}

.quick-label {
  font-size: 12px;
  color: #475569;
  font-weight: 600;
}

.signin-form {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.form-field label {
  display: block;
  font-size: 14px;
  font-weight: 600;
  color: #1e293b;
  margin-bottom: 4px;
}

.native-input {
  width: 100%;
  height: 42px;
  padding: 0 12px;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  font-size: 14px;
  color: #0f172a;
  background: #fff;
  transition: border-color 0.15s ease;
}

.native-input:focus {
  outline: none;
  border-color: #1d4ed8;
  box-shadow: 0 0 0 3px rgba(29, 78, 216, 0.14);
}

.password-wrap {
  position: relative;
  display: flex;
  align-items: center;
}

.password-wrap .native-input {
  padding-right: 64px;
}

.toggle-pwd-btn {
  position: absolute;
  right: 8px;
  border: none;
  background: #f1f5f9;
  color: #334155;
  padding: 5px 10px;
  border-radius: 6px;
  font-size: 12px;
  cursor: pointer;
}

.submit-btn {
  height: 44px;
  border: none;
  border-radius: 8px;
  background: #1d4ed8;
  color: #ffffff;
  font-size: 15px;
  font-weight: 600;
  cursor: pointer;
  margin-top: 6px;
}

.submit-btn:hover:not(:disabled) {
  background: #1e40af;
}

.submit-btn:disabled {
  opacity: 0.65;
  cursor: not-allowed;
}

.team-footer {
  margin-top: 32px;
  padding-top: 16px;
  border-top: 1px solid #e2e8f0;
  font-size: 12px;
  color: #64748b;
  text-align: center;
}

@media (max-width: 920px) {
  .login-shell {
    grid-template-columns: 1fr;
  }
  .login-hero {
    padding: 32px 24px;
  }
}
</style>
