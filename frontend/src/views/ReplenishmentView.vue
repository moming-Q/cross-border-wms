<template>
  <div>
    <el-alert
      class="role-rule-banner"
      type="info"
      show-icon
      :closable="false"
      title="华为云 FunctionGraph 补货规则：每日一次定时触发器与此处「手工触发」执行完全同一支云函数；按 CN / US 分仓独立计算（库存低于安全库存建议补差值，否则为 0，绝不合并）；同一商品同仓同一天仅保留 1 条，重复触发不产生第二条记录。"
    />

    <section class="panel-card">
      <div class="panel-header">
        <h3 class="panel-title">华为云分仓补货建议中心（同日幂等验证）</h3>
        <div style="display: flex; align-items: center; gap: 10px">
          <el-button
            v-if="isOperator"
            type="primary"
            :loading="triggering"
            :disabled="loading"
            @click="handleManualTrigger"
          >
            手工触发华为云补货函数（可重复点击验证幂等）
          </el-button>
          <el-tag v-else type="info" effect="plain">
            只读查看模式（仅运营人员可手工触发云端补货）
          </el-tag>
          <el-button
            :loading="loading"
            :disabled="triggering"
            @click="loadAll"
          >
            刷新
          </el-button>
        </div>
      </div>

      <el-alert
        v-if="loadError"
        type="error"
        show-icon
        :closable="false"
        title="补货数据加载失败"
        :description="loadError"
        style="margin-bottom: 16px"
      >
        <template #default>
          <el-button
            type="danger"
            size="small"
            :loading="loading"
            @click="loadAll"
          >
            重新加载
          </el-button>
        </template>
      </el-alert>

      <el-alert
        v-if="lastTriggerBanner"
        :type="lastTriggerBanner.idempotentHit ? 'warning' : 'success'"
        show-icon
        :title="lastTriggerBanner.message"
        :description="`日期：${lastTriggerBanner.suggestDate} ｜ 新增：${lastTriggerBanner.insertedCount} 条 ｜ 幂等跳过重复：${lastTriggerBanner.skippedDuplicateCount} 条 ｜ 来源：${lastTriggerBanner.source}`"
        style="margin-bottom: 16px"
      />

      <div tabindex="0" role="region" aria-label="已持久化补货建议表格" class="table-scroll-region">
        <el-table
          v-loading="loading"
          :data="records"
          stripe
          border
          size="small"
          :empty-text="
            isOperator
              ? '今日尚未触发补货云函数，请点击上方「手工触发华为云补货函数」生成分仓建议'
              : '今日尚未触发补货云函数，请联系运营人员手工触发或等待每日 02:00 定时任务'
          "
        >
          <el-table-column prop="suggest_date" label="建议日期" width="115" align="center" />
          <el-table-column prop="sku" label="商品 SKU" width="160" />
          <el-table-column prop="product_name" label="商品名称" min-width="150" />
          <el-table-column label="所属仓库（分仓不合并）" width="165" align="center">
            <template #default="{ row }">
              <el-tag :type="row.warehouse_code === 'US' ? 'primary' : 'success'" size="small">
                {{ row.warehouse_code }} 仓
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="current_stock" label="当前库存" width="95" align="center" />
          <el-table-column prop="safety_stock" label="安全库存" width="95" align="center" />
          <el-table-column label="建议补货量" width="115" align="center">
            <template #default="{ row }">
              <el-tag :type="row.suggested_qty > 0 ? 'danger' : 'success'" effect="dark">
                <span class="num-mono">{{ row.suggested_qty }}</span>
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="触发方式" width="105" align="center">
            <template #default="{ row }">
              <el-tag size="small" :type="row.trigger_type === 'CRON' ? 'warning' : 'info'">
                {{ row.trigger_type === 'CRON' ? '每日定时' : '手工触发' }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="source" label="计算来源" width="175" />
          <el-table-column prop="created_at" label="生成时间" width="170" />
        </el-table>
      </div>
    </section>

    <section class="panel-card">
      <div class="panel-header">
        <h3 class="panel-title">实时双仓对比视图（US 与 CN 严格分列）</h3>
      </div>
      <div tabindex="0" role="region" aria-label="双仓实时补货对比表" class="table-scroll-region">
        <el-table
          v-loading="loading"
          :data="products"
          stripe
          border
          size="small"
          empty-text="暂无商品库存数据"
        >
          <el-table-column prop="sku" label="商品 SKU" width="160" />
          <el-table-column prop="name" label="商品名称" min-width="150" />
          <el-table-column prop="safetyStock" label="安全库存" width="95" align="center" />
          <el-table-column prop="usStock" label="US 当前库存" width="115" align="center" />
          <el-table-column label="US 建议补货量" width="130" align="center">
            <template #default="{ row }">
              <span class="num-mono" :style="{ color: row.usSuggestedLive > 0 ? '#dc2626' : '#059669' }">
                {{ row.usSuggestedLive }}
              </span>
            </template>
          </el-table-column>
          <el-table-column prop="cnStock" label="CN 当前库存" width="115" align="center" />
          <el-table-column label="CN 建议补货量" width="130" align="center">
            <template #default="{ row }">
              <span class="num-mono" :style="{ color: row.cnSuggestedLive > 0 ? '#dc2626' : '#059669' }">
                {{ row.cnSuggestedLive }}
              </span>
            </template>
          </el-table-column>
        </el-table>
      </div>
    </section>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import { ElMessage } from 'element-plus';
import api, { extractApiErrorMessage } from '../api/client.js';
import { authState } from '../stores/auth.js';

const isOperator = computed(() => authState.user?.role === 'OPERATOR');

const records = ref([]);
const products = ref([]);
const triggering = ref(false);
const loading = ref(false);
const loadError = ref('');
const lastTriggerBanner = ref(null);

async function loadAll() {
  if (loading.value) return false;
  loading.value = true;
  loadError.value = '';
  try {
    const [rResp, pResp] = await Promise.all([api.get('/replenishments'), api.get('/products')]);
    records.value = rResp.data.data || [];
    products.value = pResp.data.data || [];
    return true;
  } catch (error) {
    loadError.value = extractApiErrorMessage(error, '请检查网络连接或后端服务状态。');
    return false;
  } finally {
    loading.value = false;
  }
}

async function handleManualTrigger() {
  if (!isOperator.value || triggering.value || loading.value) return;
  triggering.value = true;
  try {
    const resp = await api.post('/replenishments/trigger', { triggerType: 'MANUAL' });
    const data = resp.data.data;
    lastTriggerBanner.value = {
      message: resp.data.message,
      ...data
    };
    ElMessage.success(resp.data.message);
    await loadAll();
  } catch {
    // 错误提示已由 api 响应拦截器统一弹出，避免双弹
  } finally {
    triggering.value = false;
  }
}

onMounted(loadAll);
</script>
