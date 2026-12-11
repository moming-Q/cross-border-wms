<template>
  <div class="layout-root">
    <aside class="sidebar">
      <div class="logo-box">
        <div class="logo-badge">WMS</div>
        <div>
          <div class="logo-title">跨境智能仓储物流</div>
          <div class="logo-sub">Project 22 · CN / US</div>
        </div>
      </div>

      <nav class="nav-menu" aria-label="主功能导航">
        <router-link v-if="role === 'SELLER'" to="/seller" class="nav-link">
          <el-icon><ShoppingCart /></el-icon>
          <span>卖家工作台</span>
        </router-link>
        <router-link v-if="role === 'WAREHOUSE'" to="/warehouse" class="nav-link">
          <el-icon><Box /></el-icon>
          <span>仓库作业工作台</span>
        </router-link>
        <router-link v-if="role === 'OPERATOR'" to="/operator" class="nav-link">
          <el-icon><WarningFilled /></el-icon>
          <span>运营风控工作台</span>
        </router-link>
        <router-link to="/replenishment" class="nav-link">
          <el-icon><DataAnalysis /></el-icon>
          <span>云端分仓补货中心</span>
        </router-link>
      </nav>

      <div class="sidebar-footer">
        <div class="user-card">
          <div class="user-name">{{ authState.user?.displayName }}</div>
          <div class="user-meta">
            {{ authState.user?.username }} · {{ authState.user?.roleLabel }}
          </div>
        </div>
      </div>
    </aside>

    <div class="main-area">
      <header class="topbar">
        <div class="topbar-left">
          <el-tag :type="roleTagType" effect="dark" round>
            当前身份：{{ authState.user?.roleLabel }}（{{ role }}）
          </el-tag>
          <el-tag
            :type="cloudMode === 'huawei' ? 'success' : 'info'"
            effect="plain"
            round
          >
            {{ authState.cloudStatus?.modeLabel || '云端状态检测中...' }}
          </el-tag>
        </div>

        <div class="topbar-right">
          <el-button
            v-if="role === 'OPERATOR'"
            size="small"
            plain
            :loading="resetting"
            @click="handleResetSeed"
          >
            一键重置初始化数据
          </el-button>
          <el-button size="small" type="danger" plain @click="handleLogout">
            切换角色 / 退出
          </el-button>
        </div>
      </header>

      <main class="content-wrap">
        <router-view :key="viewKey" />
      </main>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import api from '../api/client.js';
import { authState, clearAuthSession, updateCloudStatus } from '../stores/auth.js';

const router = useRouter();
const resetting = ref(false);
const viewKey = ref(0);

const role = computed(() => authState.user?.role || '');
const cloudMode = computed(() => authState.cloudStatus?.mode || 'mock');

const roleTagType = computed(() => {
  if (role.value === 'SELLER') return 'primary';
  if (role.value === 'WAREHOUSE') return 'success';
  return 'warning';
});

onMounted(async () => {
  try {
    const resp = await api.get('/auth/me');
    if (resp.data?.data?.cloudStatus) {
      updateCloudStatus(resp.data.data.cloudStatus);
    }
  } catch {
    // handled by interceptor
  }
});

async function handleResetSeed() {
  try {
    await ElMessageBox.confirm(
      '将重置全部库存、订单与补货建议为初始演示基线（含 US 低库存商品与 24h 三买家同地址订单），确认继续？',
      '重置初始化数据',
      { type: 'warning', confirmButtonText: '确认重置', cancelButtonText: '取消' }
    );
  } catch {
    return;
  }
  resetting.value = true;
  try {
    const resp = await api.post('/admin/seed-reset');
    ElMessage.success(resp.data.message);
    viewKey.value += 1;
  } finally {
    resetting.value = false;
  }
}

function handleLogout() {
  clearAuthSession();
  router.push('/login');
}
</script>

<style scoped>
.layout-root {
  display: flex;
  min-height: 100vh;
}

.sidebar {
  width: 244px;
  flex-shrink: 0;
  background: var(--wms-sidebar);
  color: #f8fafc;
  display: flex;
  flex-direction: column;
  padding: 20px 14px;
}

.logo-box {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 6px 8px 22px;
  border-bottom: 1px solid rgba(148, 163, 184, 0.16);
}

.logo-badge {
  width: 38px;
  height: 38px;
  border-radius: 10px;
  background: linear-gradient(135deg, #2563eb, #0d9488);
  display: grid;
  place-items: center;
  font-weight: 800;
  font-size: 13px;
}

.logo-title {
  font-weight: 700;
  font-size: 15px;
}

.logo-sub {
  font-size: 11px;
  color: #94a3b8;
  margin-top: 2px;
}

.nav-menu {
  margin-top: 18px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  flex: 1;
}

.nav-link {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 11px 14px;
  border-radius: 8px;
  color: #cbd5e1;
  text-decoration: none;
  font-size: 14px;
  font-weight: 500;
  transition: background 0.15s ease, color 0.15s ease;
}

.nav-link:hover {
  background: var(--wms-sidebar-hover);
  color: #ffffff;
}

.nav-link.router-link-active {
  background: #1d4ed8;
  color: #ffffff;
}

.sidebar-footer {
  padding-top: 14px;
  border-top: 1px solid rgba(148, 163, 184, 0.16);
}

.user-card {
  background: rgba(255, 255, 255, 0.06);
  border-radius: 8px;
  padding: 10px 12px;
}

.user-name {
  font-size: 14px;
  font-weight: 600;
}

.user-meta {
  font-size: 12px;
  color: #94a3b8;
  margin-top: 2px;
}

.main-area {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.topbar {
  height: 60px;
  background: #ffffff;
  border-bottom: 1px solid var(--wms-border);
  padding: 0 24px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.topbar-left,
.topbar-right {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.content-wrap {
  padding: 20px 24px 32px;
  flex: 1;
}
</style>
