<template>
  <div>
    <el-alert
      class="role-rule-banner"
      type="warning"
      show-icon
      :closable="false"
      title="运营人员权限边界：仅处理被标记的风险订单（24小时内同收货地址出现第3个不同买家起标记，不自动取消），仅允许「确认已查看」或「要求补充说明」，严禁直接取消订单。"
    />

    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">风险订单总数</div>
        <div class="kpi-value num-mono" style="color: #dc2626">{{ riskOrders.length }}</div>
        <div class="kpi-sub">均保留存在，不被自动取消</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">待运营处置</div>
        <div class="kpi-value num-mono" style="color: #d97706">{{ pendingRiskCount }}</div>
        <div class="kpi-sub">仅可确认已查看或要求补充说明</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">全部订单数</div>
        <div class="kpi-value num-mono">{{ allOrders.length }}</div>
        <div class="kpi-sub">前 2 单同地址不标风险</div>
      </div>
    </div>

    <section class="panel-card">
      <div class="panel-header">
        <h3 class="panel-title">风险地址订单处置队列（无取消订单入口）</h3>
        <div style="display: flex; align-items: center; gap: 10px">
          <el-switch v-model="onlyRisk" active-text="仅看风险订单" inactive-text="查看全部订单" />
          <el-button
            type="success"
            plain
            :loading="exporting"
            :disabled="loading || confirmingId !== null || saving"
            @click="exportOrdersCsv"
          >
            导出风险与分仓补货报表 (CSV)
          </el-button>
          <el-button
            :loading="loading"
            :disabled="exporting || confirmingId !== null || saving"
            @click="loadOrders"
          >
            刷新
          </el-button>
        </div>
      </div>

      <search>
        <form class="filter-bar" aria-label="运营风险订单检索" @submit.prevent="loadOrders">
          <label for="op-order-kw" style="font-size: 13px; color: #475569">关键词：</label>
          <input
            id="op-order-kw"
            v-model.trim="keyword"
            name="keyword"
            type="search"
            class="filter-input"
            autocorrect="off"
            autocapitalize="none"
            spellcheck="false"
            placeholder="订单号 / 买家账号 / 收货地址 / SKU"
          />
          <button type="submit" class="filter-btn primary" :disabled="loading">查询</button>
          <button type="button" class="filter-btn" :disabled="loading" @click="resetSearch">重置</button>
        </form>
      </search>

      <el-alert
        v-if="loadError"
        type="error"
        show-icon
        :closable="false"
        title="订单数据加载失败"
        :description="loadError"
        style="margin-bottom: 16px"
      >
        <template #default>
          <el-button
            type="danger"
            size="small"
            :loading="loading"
            @click="loadOrders"
          >
            重新加载
          </el-button>
        </template>
      </el-alert>

      <div tabindex="0" role="region" aria-label="运营风险订单列表" class="table-scroll-region">
        <el-table
          v-loading="loading"
          :data="displayedOrders"
          stripe
          border
          size="small"
          empty-text="暂无匹配的订单数据"
        >
          <el-table-column prop="order_no" label="订单号" width="175" fixed />
          <el-table-column prop="buyer_account" label="买家账号" width="125" />
          <el-table-column prop="shipping_address" label="收货地址" min-width="220" show-overflow-tooltip />
          <el-table-column label="24h同址买家数" width="120" align="center">
            <template #default="{ row }">
              <el-tag :type="row.address_distinct_buyers_24h >= 3 ? 'danger' : 'info'" size="small">
                {{ row.address_distinct_buyers_24h }} 位不同买家
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="风险标记" width="95" align="center">
            <template #default="{ row }">
              <el-tag :type="row.is_risk ? 'danger' : 'info'" size="small">
                {{ row.is_risk ? '风险订单' : '正常' }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="处置状态" width="130" align="center">
            <template #default="{ row }">
              <el-tag :type="riskStatusTag(row.risk_handle_status)" size="small">
                {{ row.risk_handle_status_label }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="risk_remark" label="运营备注" min-width="150" show-overflow-tooltip />
          <el-table-column label="运费(元)" width="90" align="right">
            <template #default="{ row }"><span class="num-mono">{{ row.shipping_fee_text }}</span></template>
          </el-table-column>
          <el-table-column label="税费合计(元)" width="105" align="right">
            <template #default="{ row }"><span class="num-mono">{{ row.tax_total_text }}</span></template>
          </el-table-column>
          <el-table-column label="运营处置（严禁取消）" width="210" fixed="right" align="center">
            <template #default="{ row }">
              <template v-if="row.is_risk">
                <el-button
                  size="small"
                  type="success"
                  plain
                  :loading="confirmingId === row.id"
                  :disabled="confirmingId !== null || saving || exporting || loading"
                  @click="confirmViewed(row)"
                >
                  确认已查看
                </el-button>
                <el-button
                  size="small"
                  type="warning"
                  plain
                  :disabled="confirmingId !== null || saving || exporting || loading"
                  @click="openNeedInfoDialog(row)"
                >
                  要求补充说明
                </el-button>
              </template>
              <span v-else style="font-size: 12px; color: #94a3b8">非风险订单</span>
            </template>
          </el-table-column>
        </el-table>
      </div>
    </section>

    <el-dialog
      v-model="needInfoVisible"
      title="要求补充说明"
      width="460px"
      :close-on-click-modal="!saving"
      :close-on-press-escape="!saving"
      :show-close="!saving"
    >
      <el-form :model="needInfoForm" label-width="95px">
        <el-form-item label="补充要求" required>
          <el-input
            v-model.trim="needInfoForm.remark"
            type="textarea"
            :rows="3"
            :disabled="saving"
            placeholder="请填写要求卖家/买家补充说明的核验材料（不会取消该订单）"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="saving" @click="needInfoVisible = false">取消</el-button>
        <el-button type="warning" :loading="saving" @click="submitNeedInfo">提交补充要求</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { ElMessage } from 'element-plus';
import api, { downloadCsvWithAuth, extractApiErrorMessage } from '../api/client.js';

const allOrders = ref([]);
const keyword = ref('');
const onlyRisk = ref(false);
const loading = ref(false);
const saving = ref(false);
const exporting = ref(false);
const confirmingId = ref(null);
const loadError = ref('');
const needInfoVisible = ref(false);
const needInfoForm = reactive({ orderId: null, remark: '' });

const riskOrders = computed(() => allOrders.value.filter((o) => o.is_risk));
const pendingRiskCount = computed(
  () => riskOrders.value.filter((o) => o.risk_handle_status === 'PENDING').length
);
const displayedOrders = computed(() => (onlyRisk.value ? riskOrders.value : allOrders.value));

function riskStatusTag(status) {
  if (status === 'PENDING') return 'danger';
  if (status === 'ACKNOWLEDGED') return 'success';
  if (status === 'NEED_INFO') return 'warning';
  return 'info';
}

async function loadOrders() {
  if (loading.value) return false;
  loading.value = true;
  loadError.value = '';
  try {
    const params = {};
    if (keyword.value) params.keyword = keyword.value;
    const resp = await api.get('/orders', { params });
    allOrders.value = resp.data.data || [];
    return true;
  } catch (error) {
    loadError.value = extractApiErrorMessage(error, '请检查网络连接或后端服务状态。');
    return false;
  } finally {
    loading.value = false;
  }
}

async function resetSearch() {
  keyword.value = '';
  await loadOrders();
}

async function confirmViewed(row) {
  if (confirmingId.value !== null || saving.value || exporting.value || loading.value) {
    return;
  }
  confirmingId.value = row.id;
  try {
    await api.patch(`/orders/${row.id}/risk-handle`, {
      action: 'ACKNOWLEDGED',
      remark: '运营已核查该同址多买家订单，订单保持有效'
    });
    ElMessage.success(`已确认查看风险订单 ${row.order_no}`);
    await loadOrders();
  } catch {
    // 错误提示已由 api 响应拦截器统一弹出
  } finally {
    confirmingId.value = null;
  }
}

function openNeedInfoDialog(row) {
  if (confirmingId.value !== null || saving.value || exporting.value || loading.value) {
    return;
  }
  needInfoForm.orderId = row.id;
  needInfoForm.remark = '';
  needInfoVisible.value = true;
}

async function submitNeedInfo() {
  if (saving.value || confirmingId.value !== null) return;
  if (!needInfoForm.remark) {
    ElMessage.warning('请填写需要补充说明的内容');
    return;
  }
  saving.value = true;
  try {
    await api.patch(`/orders/${needInfoForm.orderId}/risk-handle`, {
      action: 'NEED_INFO',
      remark: needInfoForm.remark
    });
    ElMessage.success('已向相关方发出补充说明要求（订单保留未取消）');
    needInfoVisible.value = false;
    await loadOrders();
  } catch {
    // 错误提示已由 api 响应拦截器统一弹出
  } finally {
    saving.value = false;
  }
}

async function exportOrdersCsv() {
  if (exporting.value || loading.value || confirmingId.value !== null || saving.value) {
    return;
  }
  exporting.value = true;
  try {
    await downloadCsvWithAuth('/exports/orders', 'cross-border-orders-risk-export.csv');
    ElMessage.success('已导出风险标记与分仓补货报表 CSV');
  } catch {
    // 错误提示已由 api 响应拦截器统一弹出
  } finally {
    exporting.value = false;
  }
}

onMounted(loadOrders);
</script>
