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
        <el-button @click="loadOrders">刷新作业单</el-button>
      </div>

      <div tabindex="0" role="region" aria-label="仓库作业订单表格" class="table-scroll-region">
        <el-table :data="orders" stripe border size="small">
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
                @click="advanceOneStep(row)"
              >
                推进至：{{ nextStepInfo(row.logistics_status).label }}
              </el-button>
              <el-tag v-else size="small" type="success">已送达完结</el-tag>
              <el-button size="small" plain style="margin-left: 6px" @click="openWeighDialog(row)">
                称重
              </el-button>
              <el-button
                size="small"
                :type="row.customs_abnormal ? 'info' : 'danger'"
                plain
                @click="openAbnormalDialog(row)"
              >
                {{ row.customs_abnormal ? '解除异常' : '清关异常' }}
              </el-button>
              <el-button size="small" link type="primary" @click="openTrackDrawer(row)">
                轨迹
              </el-button>
            </template>
          </el-table-column>
        </el-table>
      </div>
    </section>

    <!-- 称重复核弹窗（申报价值严格只读禁用） -->
    <el-dialog v-model="weighVisible" title="仓库拣货称重复核（申报价值只读锁定）" width="520px">
      <el-form :model="weighForm" label-width="115px">
        <el-form-item label="申报价值(元)">
          <el-input :model-value="`🔒 ¥ ${weighForm.declaredValueText}（仓库人员严禁修改）`" disabled />
        </el-form-item>
        <el-form-item label="实重(kg)" required>
          <el-input-number v-model="weighForm.actualWeight" :min="0.1" :precision="2" style="width: 100%" />
        </el-form-item>
        <el-row :gutter="10">
          <el-col :span="8">
            <el-form-item label="长(cm)" label-width="64px">
              <el-input-number v-model="weighForm.lengthCm" :min="1" :controls="false" style="width: 100%" />
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="宽(cm)" label-width="64px">
              <el-input-number v-model="weighForm.widthCm" :min="1" :controls="false" style="width: 100%" />
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="高(cm)" label-width="64px">
              <el-input-number v-model="weighForm.heightCm" :min="1" :controls="false" style="width: 100%" />
            </el-form-item>
          </el-col>
        </el-row>
      </el-form>
      <template #footer>
        <el-button @click="weighVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="submitWeigh">保存称重并重算运费</el-button>
      </template>
    </el-dialog>

    <!-- 清关异常弹窗 -->
    <el-dialog v-model="abnormalVisible" title="清关异常标记" width="460px">
      <el-form :model="abnormalForm" label-width="95px">
        <el-form-item label="异常状态">
          <el-switch v-model="abnormalForm.abnormal" active-text="标记清关异常" inactive-text="正常" />
        </el-form-item>
        <el-form-item v-if="abnormalForm.abnormal" label="异常原因" required>
          <el-input
            v-model.trim="abnormalForm.note"
            type="textarea"
            :rows="3"
            placeholder="请填写清关异常具体原因（如报关资料待复核）"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="abnormalVisible = false">取消</el-button>
        <el-button type="danger" :loading="saving" @click="submitAbnormal">确认提交</el-button>
      </template>
    </el-dialog>

    <!-- 8 步进度与轨迹抽屉 -->
    <el-drawer v-model="trackVisible" title="物流 8 步状态进度与操作轨迹" size="560px">
      <div v-if="activeOrder">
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
      </div>
    </el-drawer>
  </div>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue';
import { ElMessage } from 'element-plus';
import api from '../api/client.js';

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
const saving = ref(false);
const weighVisible = ref(false);
const abnormalVisible = ref(false);
const trackVisible = ref(false);
const activeOrder = ref(null);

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
  const resp = await api.get('/orders');
  orders.value = resp.data.data || [];
}

async function advanceOneStep(row) {
  const next = nextStepInfo(row.logistics_status);
  if (!next) return;
  await api.patch(`/orders/${row.id}/weigh-and-advance`, {
    nextStatus: next.code,
    note: `仓库按序推进至「${next.label}」`
  });
  ElMessage.success(`订单 ${row.order_no} 已顺序推进至「${next.label}」`);
  await loadOrders();
}

function openWeighDialog(row) {
  weighForm.orderId = row.id;
  weighForm.declaredValueText = row.declared_value_text;
  weighForm.actualWeight = row.actual_weight;
  weighForm.lengthCm = row.length_cm;
  weighForm.widthCm = row.width_cm;
  weighForm.heightCm = row.height_cm;
  weighVisible.value = true;
}

async function submitWeigh() {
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
  } finally {
    saving.value = false;
  }
}

function openAbnormalDialog(row) {
  abnormalForm.orderId = row.id;
  abnormalForm.abnormal = !row.customs_abnormal;
  abnormalForm.note = row.customs_abnormal_note || '';
  abnormalVisible.value = true;
}

async function submitAbnormal() {
  saving.value = true;
  try {
    await api.patch(`/orders/${abnormalForm.orderId}/customs-abnormal`, {
      abnormal: abnormalForm.abnormal,
      note: abnormalForm.note
    });
    ElMessage.success('清关异常状态已更新');
    abnormalVisible.value = false;
    await loadOrders();
  } finally {
    saving.value = false;
  }
}

async function openTrackDrawer(row) {
  const resp = await api.get(`/orders/${row.id}`);
  activeOrder.value = resp.data.data;
  trackVisible.value = true;
}

onMounted(loadOrders);
</script>
