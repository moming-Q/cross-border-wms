<template>
  <div>
    <el-alert
      class="role-rule-banner"
      type="success"
      show-icon
      :closable="false"
      title="仓库人员权限边界：可按单拣货、称重、严格按「待拣货→已拣货→已打包→已取件→国内段→清关→末端→已送达」顺序推进并独立标记清关异常；严禁跳步，严禁修改申报价值。"
    />

    <section class="panel-card">
      <div class="panel-header">
        <h3 class="panel-title">仓库作业订单列表（8 步严格顺序流转）</h3>
        <el-button
          :loading="loading"
          :disabled="isBusy"
          @click="loadOrders"
        >
          刷新作业单
        </el-button>
      </div>

      <search>
        <form class="filter-bar" aria-label="仓库作业单筛选" @submit.prevent="loadOrders">
          <label for="wh-order-kw" style="font-size: 13px; color: #475569">关键词：</label>
          <input
            id="wh-order-kw"
            v-model.trim="filters.keyword"
            name="keyword"
            type="search"
            class="filter-input"
            autocorrect="off"
            autocapitalize="none"
            spellcheck="false"
            placeholder="订单号 / 买家账号 / SKU"
          />
          <label for="wh-order-wh" style="font-size: 13px; color: #475569">发货仓：</label>
          <select id="wh-order-wh" v-model="filters.warehouseCode" name="warehouseCode" class="filter-select">
            <option value="">全部仓库 (CN / US)</option>
            <option value="US">美国仓 (US)</option>
            <option value="CN">中国仓 (CN)</option>
          </select>
          <button type="submit" class="filter-btn primary" :disabled="loading">查询</button>
          <button type="button" class="filter-btn" :disabled="loading" @click="resetFilters">重置</button>
        </form>
      </search>

      <el-alert
        v-if="loadError"
        type="error"
        show-icon
        :closable="false"
        title="作业单加载失败"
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

      <div tabindex="0" role="region" aria-label="仓库作业订单表格" class="table-scroll-region">
        <el-table
          v-loading="loading"
          :data="orders"
          stripe
          border
          size="small"
          empty-text="暂无仓库作业订单"
        >
          <el-table-column prop="order_no" label="订单号" width="175" fixed />
          <el-table-column label="发货仓" width="80" align="center">
            <template #default="{ row }">
              <el-tag :type="row.warehouse_code === 'US' ? 'primary' : 'success'" size="small">
                {{ row.warehouse_code }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="sku" label="商品SKU" width="145" />
          <el-table-column prop="quantity" label="数量" width="65" align="center" />
          <el-table-column label="申报价值(锁定只读)" width="145" align="right">
            <template #default="{ row }">
              <span class="num-mono" style="color: #64748b">🔒 ¥{{ row.declared_value_text }}</span>
            </template>
          </el-table-column>
          <el-table-column label="实重 / 尺寸(cm)" width="175">
            <template #default="{ row }">
              <span class="num-mono">
                {{ row.actual_weight }}kg · {{ row.length_cm }}×{{ row.width_cm }}×{{ row.height_cm }}
              </span>
            </template>
          </el-table-column>
          <el-table-column label="运费(元)" width="95" align="right">
            <template #default="{ row }">
              <span class="num-mono">{{ row.shipping_fee_text }}</span>
            </template>
          </el-table-column>
          <el-table-column label="当前物流状态" width="130" align="center">
            <template #default="{ row }">
              <el-tag size="small">{{ row.logistics_status_label }}</el-tag>
              <div v-if="row.customs_abnormal" style="margin-top: 4px">
                <el-tag size="small" type="danger">清关异常</el-tag>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="290" fixed="right">
            <template #default="{ row }">
              <el-button
                v-if="nextStepInfo(row.logistics_status)"
                size="small"
                type="primary"
                :loading="advancingId === row.id"
                :disabled="isBusy"
                @click="advanceOneStep(row)"
              >
                推进至：{{ nextStepInfo(row.logistics_status).label }}
              </el-button>
              <el-tag v-else size="small" type="success">已送达完结</el-tag>
              <el-button
                size="small"
                plain
                style="margin-left: 6px"
                :class="{ 'is-soft-disabled': row.logistics_status === 'DELIVERED' }"
                :aria-disabled="row.logistics_status === 'DELIVERED' ? 'true' : undefined"
                :disabled="isBusy"
                @click="openWeighDialog(row)"
              >
                称重
              </el-button>
              <el-button
                size="small"
                :type="row.customs_abnormal ? 'info' : 'danger'"
                plain
                :class="{ 'is-soft-disabled': row.logistics_status === 'DELIVERED' }"
                :aria-disabled="row.logistics_status === 'DELIVERED' ? 'true' : undefined"
                :disabled="isBusy"
                @click="openAbnormalDialog(row)"
              >
                {{ row.customs_abnormal ? '解除异常' : '清关异常' }}
              </el-button>
              <el-button
                size="small"
                link
                type="primary"
                :loading="trackingId === row.id"
                :disabled="isBusy"
                @click="openTrackDrawer(row)"
              >
                轨迹
              </el-button>
            </template>
          </el-table-column>
        </el-table>
      </div>
    </section>

    <!-- 称重复核弹窗（申报价值严格只读禁用） -->
    <el-dialog
      v-model="weighVisible"
      title="仓库拣货称重复核（申报价值只读锁定）"
      width="520px"
      :close-on-click-modal="!saving"
      :close-on-press-escape="!saving"
      :show-close="!saving"
    >
      <el-form :model="weighForm" label-width="115px">
        <el-form-item label="申报价值(元)">
          <el-input :model-value="`🔒 ¥ ${weighForm.declaredValueText}（仓库人员严禁修改）`" disabled />
        </el-form-item>
        <el-form-item label="实重(kg)" required>
          <el-input-number v-model="weighForm.actualWeight" :min="0.1" :precision="2" :disabled="saving" style="width: 100%" />
        </el-form-item>
        <el-row :gutter="10">
          <el-col :span="8">
            <el-form-item label="长(cm)" label-width="64px">
              <el-input-number v-model="weighForm.lengthCm" :min="1" :controls="false" :disabled="saving" style="width: 100%" />
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="宽(cm)" label-width="64px">
              <el-input-number v-model="weighForm.widthCm" :min="1" :controls="false" :disabled="saving" style="width: 100%" />
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="高(cm)" label-width="64px">
              <el-input-number v-model="weighForm.heightCm" :min="1" :controls="false" :disabled="saving" style="width: 100%" />
            </el-form-item>
          </el-col>
        </el-row>
      </el-form>
      <template #footer>
        <el-button :disabled="saving" @click="weighVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="submitWeigh">保存称重并重算运费</el-button>
      </template>
    </el-dialog>

    <!-- 清关异常弹窗 -->
    <el-dialog
      v-model="abnormalVisible"
      title="清关异常标记"
      width="460px"
      :close-on-click-modal="!saving"
      :close-on-press-escape="!saving"
      :show-close="!saving"
    >
      <el-form :model="abnormalForm" label-width="95px">
        <el-form-item label="异常状态">
          <el-switch
            v-model="abnormalForm.abnormal"
            :disabled="saving"
            active-text="标记清关异常"
            inactive-text="正常"
          />
        </el-form-item>
        <el-form-item v-if="abnormalForm.abnormal" label="异常原因" required>
          <el-input
            v-model.trim="abnormalForm.note"
            type="textarea"
            :rows="3"
            :disabled="saving"
            placeholder="请填写清关异常具体原因（如报关资料待复核）"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="saving" @click="abnormalVisible = false">取消</el-button>
        <el-button type="danger" :loading="saving" @click="submitAbnormal">确认提交</el-button>
      </template>
    </el-dialog>

    <!-- 8 步进度与轨迹抽屉 -->
    <el-drawer v-model="trackVisible" title="物流 8 步状态进度与操作轨迹" size="560px">
      <div v-if="trackError" style="margin-bottom: 16px">
        <el-alert
          type="error"
          show-icon
          :closable="false"
          title="物流轨迹加载失败"
          :description="trackError"
        />
        <el-button
          type="primary"
          size="small"
          style="margin-top: 10px"
          :loading="trackingId !== null"
          @click="lastTrackOrder && openTrackDrawer(lastTrackOrder)"
        >
          重新加载轨迹
        </el-button>
      </div>

      <div v-if="activeOrder || trackingId !== null" v-loading="trackingId !== null" style="min-height: 180px">
        <template v-if="activeOrder">
          <el-steps :active="stepIndex(activeOrder.logistics_status) + 1" finish-status="success" align-center style="margin-bottom: 24px">
            <el-step v-for="s in STEPS" :key="s.code" :title="s.label" />
          </el-steps>

          <el-alert
            v-if="activeOrder.customs_abnormal"
            type="error"
            show-icon
            :closable="false"
            :title="`当前存在清关异常：${activeOrder.customs_abnormal_note}`"
            style="margin-bottom: 16px"
          />

          <el-timeline>
            <el-timeline-item
              v-for="log in activeOrder.logs || []"
              :key="log.id"
              :timestamp="log.created_at"
              placement="top"
            >
              <div style="font-weight: 600">{{ log.note }}</div>
              <div style="font-size: 12px; color: #64748b">
                操作人：{{ log.operator_name }}（{{ log.operator_role }}）
              </div>
            </el-timeline-item>
          </el-timeline>

          <el-empty
            v-if="!activeOrder.logs || activeOrder.logs.length === 0"
            description="暂无物流操作记录"
          />
        </template>
      </div>

      <el-empty
        v-else-if="!trackError"
        description="请选择订单查看物流轨迹"
      />
    </el-drawer>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { ElMessage } from 'element-plus';
import api, { extractApiErrorMessage } from '../api/client.js';

const STEPS = [
  { code: 'PENDING_PICK', label: '待拣货' },
  { code: 'PICKED', label: '已拣货' },
  { code: 'PACKED', label: '已打包' },
  { code: 'COLLECTED', label: '已取件' },
  { code: 'DOMESTIC', label: '国内段' },
  { code: 'CUSTOMS', label: '清关' },
  { code: 'LAST_MILE', label: '末端' },
  { code: 'DELIVERED', label: '已送达' }
];

const orders = ref([]);
const filters = reactive({
  keyword: '',
  warehouseCode: ''
});
const loading = ref(false);
const saving = ref(false);
const advancingId = ref(null);
const trackingId = ref(null);
const loadError = ref('');
const trackError = ref('');
const weighVisible = ref(false);
const abnormalVisible = ref(false);
const trackVisible = ref(false);
const activeOrder = ref(null);
const lastTrackOrder = ref(null);

const isBusy = computed(
  () => loading.value || saving.value || advancingId.value !== null || trackingId.value !== null
);

const weighForm = reactive({
  orderId: null,
  declaredValueText: '0.00',
  actualWeight: 1,
  lengthCm: 20,
  widthCm: 15,
  heightCm: 10
});

const abnormalForm = reactive({
  orderId: null,
  abnormal: true,
  note: ''
});

function stepIndex(code) {
  return STEPS.findIndex((s) => s.code === code);
}

function nextStepInfo(code) {
  const idx = stepIndex(code);
  if (idx === -1 || idx >= STEPS.length - 1) return null;
  return STEPS[idx + 1];
}

async function loadOrders() {
  if (loading.value) return false;
  loading.value = true;
  loadError.value = '';
  try {
    const params = {};
    if (filters.keyword) params.keyword = filters.keyword;
    if (filters.warehouseCode) params.warehouseCode = filters.warehouseCode;
    const resp = await api.get('/orders', { params });
    orders.value = resp.data.data || [];
    return true;
  } catch (error) {
    loadError.value = extractApiErrorMessage(error, '请检查网络连接或后端服务状态。');
    return false;
  } finally {
    loading.value = false;
  }
}

async function resetFilters() {
  filters.keyword = '';
  filters.warehouseCode = '';
  await loadOrders();
}

async function advanceOneStep(row) {
  if (isBusy.value) return;
  const next = nextStepInfo(row.logistics_status);
  if (!next) return;
  advancingId.value = row.id;
  try {
    await api.patch(`/orders/${row.id}/weigh-and-advance`, {
      nextStatus: next.code,
      note: `仓库按序推进至「${next.label}」`
    });
    ElMessage.success(`订单 ${row.order_no} 已顺序推进至「${next.label}」`);
    await loadOrders();
  } catch {
    // 错误提示已由 api 响应拦截器统一弹出
  } finally {
    advancingId.value = null;
  }
}

function openWeighDialog(row) {
  if (isBusy.value) return;
  if (row.logistics_status === 'DELIVERED') {
    ElMessage.info('该订单已送达完结，禁止重复称重修改运费');
    return;
  }
  abnormalVisible.value = false;
  weighForm.orderId = row.id;
  weighForm.declaredValueText = row.declared_value_text;
  weighForm.actualWeight = row.actual_weight;
  weighForm.lengthCm = row.length_cm;
  weighForm.widthCm = row.width_cm;
  weighForm.heightCm = row.height_cm;
  weighVisible.value = true;
}

async function submitWeigh() {
  if (saving.value || isBusy.value) return;
  if (
    !weighForm.orderId ||
    !Number.isFinite(Number(weighForm.actualWeight)) ||
    Number(weighForm.actualWeight) < 0.1 ||
    Number(weighForm.lengthCm) < 1 ||
    Number(weighForm.widthCm) < 1 ||
    Number(weighForm.heightCm) < 1
  ) {
    ElMessage.warning('请检查实重和包裹尺寸，确保填写有效数值。');
    return;
  }
  saving.value = true;
  try {
    await api.patch(`/orders/${weighForm.orderId}/weigh-and-advance`, {
      actualWeight: weighForm.actualWeight,
      lengthCm: weighForm.lengthCm,
      widthCm: weighForm.widthCm,
      heightCm: weighForm.heightCm
    });
    ElMessage.success('称重完成，运费已重新核算（申报价值只读未变）');
    weighVisible.value = false;
    await loadOrders();
  } catch {
    // 错误提示已由 api 响应拦截器统一弹出
  } finally {
    saving.value = false;
  }
}

function openAbnormalDialog(row) {
  if (isBusy.value) return;
  if (row.logistics_status === 'DELIVERED') {
    ElMessage.info('该订单已送达完结，不可再修改清关异常状态');
    return;
  }
  weighVisible.value = false;
  abnormalForm.orderId = row.id;
  abnormalForm.abnormal = !row.customs_abnormal;
  abnormalForm.note = row.customs_abnormal_note || '';
  abnormalVisible.value = true;
}

async function submitAbnormal() {
  if (saving.value || isBusy.value) return;
  if (!abnormalForm.orderId) {
    ElMessage.warning('未获取到当前订单，请关闭弹窗后重新选择。');
    return;
  }
  if (abnormalForm.abnormal && !abnormalForm.note.trim()) {
    ElMessage.warning('请填写清关异常的具体原因。');
    return;
  }
  saving.value = true;
  try {
    await api.patch(`/orders/${abnormalForm.orderId}/customs-abnormal`, {
      abnormal: abnormalForm.abnormal,
      note: abnormalForm.note
    });
    ElMessage.success('清关异常状态已更新');
    abnormalVisible.value = false;
    await loadOrders();
  } catch {
    // 错误提示已由 api 响应拦截器统一弹出
  } finally {
    saving.value = false;
  }
}

async function openTrackDrawer(row) {
  if (isBusy.value) return;
  lastTrackOrder.value = row;
  trackingId.value = row.id;
  trackError.value = '';
  activeOrder.value = null;
  trackVisible.value = true;
  try {
    const resp = await api.get(`/orders/${row.id}`);
    activeOrder.value = resp.data.data;
  } catch (error) {
    trackError.value = extractApiErrorMessage(error, '物流轨迹加载失败，请稍后重试。');
  } finally {
    trackingId.value = null;
  }
}

onMounted(loadOrders);
</script>
