<template>
  <div>
    <el-alert
      class="role-rule-banner"
      type="info"
      show-icon
      :closable="false"
      title="卖家权限边界：可查看 CN/US 两仓库存、创建发货单、下载费用明细与导出报表；严禁修改税率与库存，运费与税费严格分列展示。"
    />

    <el-alert
      v-if="loadError"
      type="error"
      :closable="false"
      show-icon
      title="数据加载失败"
      :description="loadError"
      style="margin-bottom: 16px"
    >
      <template #default>
        <el-button size="small" type="danger" :loading="loading" @click="loadData">
          重试加载
        </el-button>
      </template>
    </el-alert>

    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">商品 SKU 总数</div>
        <div class="kpi-value num-mono">{{ products.length }}</div>
        <div class="kpi-sub">双仓独立核算（CN / US）</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">US 仓低于安全库存 SKU</div>
        <div class="kpi-value num-mono" style="color: #d97706">{{ usLowCount }}</div>
        <div class="kpi-sub">可至「云端分仓补货中心」查看建议</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">已创建发货单数</div>
        <div class="kpi-value num-mono">{{ orders.length }}</div>
        <div class="kpi-sub">含风险订单 {{ riskOrderCount }} 单（不自动取消）</div>
      </div>
    </div>

    <!-- 双仓库存只读看板 -->
    <section class="panel-card">
      <div class="panel-header">
        <h3 class="panel-title">
          <span>CN / US 双仓库存总览（只读）</span>
          <el-tag size="small" type="info">卖家不可修改库存</el-tag>
        </h3>
        <div style="display: flex; gap: 10px">
          <el-button
            type="primary"
            :disabled="isBusy || products.length === 0"
            @click="openCreateDialog()"
          >
            + 创建发货单
          </el-button>
          <el-button
            :loading="loading"
            :disabled="loading || submitting"
            @click="loadData"
          >
            刷新数据
          </el-button>
        </div>
      </div>

      <div tabindex="0" role="region" aria-label="双仓库存表格" class="table-scroll-region">
        <el-table
          v-loading="loading"
          :data="products"
          stripe
          border
          size="small"
          empty-text="暂无商品数据"
        >
          <el-table-column prop="sku" label="商品 SKU" width="160" fixed />
          <el-table-column prop="name" label="商品名称" min-width="160" />
          <el-table-column label="默认申报价值(元)" width="140" align="right">
            <template #default="{ row }">
              <span class="num-mono">{{ row.declaredValueText }}</span>
            </template>
          </el-table-column>
          <el-table-column prop="safetyStock" label="安全库存" width="95" align="center" />
          <el-table-column label="US 仓当前库存" width="130" align="center">
            <template #default="{ row }">
              <el-tag :type="row.usBelowSafety ? 'warning' : 'success'" effect="light">
                <span class="num-mono">{{ row.usStock }}</span>
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="CN 仓当前库存" width="130" align="center">
            <template #default="{ row }">
              <el-tag :type="row.cnBelowSafety ? 'warning' : 'success'" effect="light">
                <span class="num-mono">{{ row.cnStock }}</span>
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="US 建议补货量" width="125" align="center">
            <template #default="{ row }">
              <span class="num-mono" :style="{ color: row.usSuggestedLive > 0 ? '#dc2626' : '#059669' }">
                {{ row.usSuggestedLive }}
              </span>
            </template>
          </el-table-column>
          <el-table-column label="CN 建议补货量" width="125" align="center">
            <template #default="{ row }">
              <span class="num-mono" :style="{ color: row.cnSuggestedLive > 0 ? '#dc2626' : '#059669' }">
                {{ row.cnSuggestedLive }}
              </span>
            </template>
          </el-table-column>
          <el-table-column label="快捷下单" width="110" align="center" fixed="right">
            <template #default="{ row }">
              <el-button
                size="small"
                type="primary"
                link
                :disabled="isBusy"
                @click="openCreateDialog(row)"
              >
                选此商品下单
              </el-button>
            </template>
          </el-table-column>
        </el-table>
      </div>
    </section>

    <!-- 发货单列表（运费与税费严格分列） -->
    <section class="panel-card">
      <div class="panel-header">
        <h3 class="panel-title">
          <span>发货单与费用明细（运费 / 税费严格分列）</span>
        </h3>
        <el-button
          type="success"
          plain
          :loading="exportingAll"
          :disabled="exportingAll || exportingFeeId !== null || loading"
          @click="exportAllOrders"
        >
          导出订单与风险/分仓补货报表 (CSV)
        </el-button>
      </div>

      <search>
        <form class="filter-bar" aria-label="卖家发货单筛选" @submit.prevent="loadOrdersOnly">
          <label for="seller-order-kw" style="font-size: 13px; color: #475569">关键词：</label>
          <input
            id="seller-order-kw"
            v-model.trim="filters.keyword"
            name="keyword"
            type="search"
            class="filter-input"
            autocorrect="off"
            autocapitalize="none"
            spellcheck="false"
            placeholder="订单号 / 买家账号 / SKU / 地址"
          />
          <label for="seller-order-wh" style="font-size: 13px; color: #475569">发货仓：</label>
          <select id="seller-order-wh" v-model="filters.warehouseCode" name="warehouseCode" class="filter-select">
            <option value="">全部仓库 (CN / US)</option>
            <option value="US">美国仓 (US)</option>
            <option value="CN">中国仓 (CN)</option>
          </select>
          <button type="submit" class="filter-btn primary" :disabled="ordersLoading || loading">查询</button>
          <button type="button" class="filter-btn" :disabled="ordersLoading || loading" @click="resetFilters">重置</button>
        </form>
      </search>

      <div tabindex="0" role="region" aria-label="卖家发货单列表" class="table-scroll-region">
        <el-table
          v-loading="loading || ordersLoading"
          :data="orders"
          stripe
          border
          size="small"
          empty-text="暂无匹配的发货单数据"
        >
          <el-table-column prop="order_no" label="订单号" width="175" fixed />
          <el-table-column prop="buyer_account" label="买家账号" width="125" />
          <el-table-column prop="dest_country" label="目的国" width="80" align="center" />
          <el-table-column label="分配仓库" width="90" align="center">
            <template #default="{ row }">
              <el-tag :type="row.warehouse_code === 'US' ? 'primary' : 'success'" size="small">
                {{ row.warehouse_code }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="sku" label="商品SKU" width="145" />
          <el-table-column prop="quantity" label="数量" width="65" align="center" />
          <el-table-column label="申报价值(元)" width="115" align="right">
            <template #default="{ row }">
              <span class="num-mono">{{ row.declared_value_text }}</span>
            </template>
          </el-table-column>
          <el-table-column label="运费(元)" width="100" align="right">
            <template #default="{ row }">
              <el-tag type="primary" effect="plain">
                <span class="num-mono">{{ row.shipping_fee_text }}</span>
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="关税(元)" width="95" align="right">
            <template #default="{ row }">
              <span class="num-mono">{{ row.tariff_fee_text }}</span>
            </template>
          </el-table-column>
          <el-table-column label="增值税(元)" width="95" align="right">
            <template #default="{ row }">
              <span class="num-mono">{{ row.vat_fee_text }}</span>
            </template>
          </el-table-column>
          <el-table-column label="税费合计(元)" width="110" align="right">
            <template #default="{ row }">
              <el-tag type="success" effect="plain">
                <span class="num-mono">{{ row.tax_total_text }}</span>
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="物流状态" width="115" align="center">
            <template #default="{ row }">
              <el-tag size="small">{{ row.logistics_status_label }}</el-tag>
              <el-tag v-if="row.customs_abnormal" size="small" type="danger" style="margin-top: 4px">
                清关异常
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="风险标记" width="100" align="center">
            <template #default="{ row }">
              <el-tag :type="row.is_risk ? 'danger' : 'info'" size="small">
                {{ row.is_risk ? '风险订单' : '正常' }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="cn_suggested_replenishment" label="CN建议补货" width="100" align="center" />
          <el-table-column prop="us_suggested_replenishment" label="US建议补货" width="100" align="center" />
          <el-table-column label="操作" width="145" fixed="right" align="center">
            <template #default="{ row }">
              <el-button size="small" type="primary" link @click="openFeeDetail(row)">
                明细
              </el-button>
              <el-button
                size="small"
                type="success"
                link
                :loading="exportingFeeId === row.id"
                :disabled="exportingFeeId !== null || exportingAll"
                @click="downloadSingleFee(row)"
              >
                下载CSV
              </el-button>
            </template>
          </el-table-column>
        </el-table>
      </div>
    </section>

    <!-- 创建发货单弹窗 -->
    <el-dialog
      v-model="createVisible"
      title="创建跨境发货单"
      width="640px"
      destroy-on-close
      :close-on-click-modal="!submitting"
      :close-on-press-escape="!submitting"
      :show-close="!submitting"
    >
      <el-form :model="orderForm" label-width="115px">
        <el-form-item label="选择商品" required>
          <el-select
            v-model="orderForm.productId"
            style="width: 100%"
            :disabled="submitting"
            @change="onProductChange"
          >
            <el-option
              v-for="p in products"
              :key="p.id"
              :label="`${p.sku} · ${p.name}（US:${p.usStock} / CN:${p.cnStock}）`"
              :value="p.id"
            />
          </el-select>
        </el-form-item>

        <el-row :gutter="12">
          <el-col :span="12">
            <el-form-item label="目的国" required>
              <el-select
                v-model="orderForm.destCountry"
                style="width: 100%"
                :disabled="submitting"
                @change="refreshPreview"
              >
                <el-option label="美国 (US)" value="US" />
                <el-option label="英国 (UK)" value="UK" />
                <el-option label="德国 (DE)" value="DE" />
                <el-option label="日本 (JP)" value="JP" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="购买数量" required>
              <el-input-number
                v-model="orderForm.quantity"
                :min="1"
                :max="999"
                style="width: 100%"
                :disabled="submitting"
                @change="onQuantityChange"
              />
            </el-form-item>
          </el-col>
        </el-row>

        <el-row :gutter="12">
          <el-col :span="12">
            <el-form-item label="买家账号" required>
              <el-input v-model.trim="orderForm.buyerAccount" placeholder="如 buyer_01" :disabled="submitting" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="申报价值(元)" required>
              <el-input-number
                v-model="orderForm.declaredValue"
                :min="0.01"
                :precision="2"
                :step="10"
                style="width: 100%"
                :disabled="submitting"
              />
            </el-form-item>
          </el-col>
        </el-row>

        <el-form-item label="收货地址" required>
          <el-input
            v-model.trim="orderForm.shippingAddress"
            placeholder="同地址 24 小时内出现第 3 个不同买家将自动标为风险订单"
            :disabled="submitting"
          />
        </el-form-item>

        <el-row :gutter="10">
          <el-col :span="6">
            <el-form-item label="实重(kg)" label-width="72px">
              <el-input-number
                v-model="orderForm.actualWeight"
                :min="0.1"
                :precision="2"
                :controls="false"
                style="width: 100%"
                :disabled="submitting"
                @change="refreshPreview"
              />
            </el-form-item>
          </el-col>
          <el-col :span="6">
            <el-form-item label="长(cm)" label-width="62px">
              <el-input-number
                v-model="orderForm.lengthCm"
                :min="1"
                :controls="false"
                style="width: 100%"
                :disabled="submitting"
                @change="refreshPreview"
              />
            </el-form-item>
          </el-col>
          <el-col :span="6">
            <el-form-item label="宽(cm)" label-width="62px">
              <el-input-number
                v-model="orderForm.widthCm"
                :min="1"
                :controls="false"
                style="width: 100%"
                :disabled="submitting"
                @change="refreshPreview"
              />
            </el-form-item>
          </el-col>
          <el-col :span="6">
            <el-form-item label="高(cm)" label-width="62px">
              <el-input-number
                v-model="orderForm.heightCm"
                :min="1"
                :controls="false"
                style="width: 100%"
                :disabled="submitting"
                @change="refreshPreview"
              />
            </el-form-item>
          </el-col>
        </el-row>
      </el-form>

      <!-- 智能分仓与费用分列预览（含并发竞态保护） -->
      <div v-if="previewLoading" style="margin: 12px 0; display: flex; align-items: center; gap: 6px; color: #475569; font-size: 13px">
        <el-icon class="is-loading"><Loading /></el-icon>
        <span>正在计算费用和分仓建议...</span>
      </div>

      <el-alert
        v-if="previewError"
        type="warning"
        :closable="false"
        show-icon
        :title="previewError"
        style="margin-bottom: 12px"
      />

      <div v-if="preview" style="margin-top: 6px">
        <el-alert
          :type="preview.canOrder ? 'success' : 'error'"
          :closable="false"
          show-icon
          :title="
            preview.canOrder
              ? `智能分仓推荐：${preview.recommendedWarehouse} 仓（${preview.routingReason}）`
              : preview.rejectReason
          "
          style="margin-bottom: 12px"
        />
        <div class="fee-split-box">
          <div class="fee-chip freight">
            <div style="font-size: 12px; color: #1e40af">预计运费（独立展示，不与税费合并）</div>
            <div class="num-mono" style="font-size: 20px; color: #1d4ed8; margin-top: 4px">
              ¥ {{ Number(preview.freight.shippingFee).toFixed(2) }}
            </div>
            <div style="font-size: 12px; color: #475569; margin-top: 2px">
              体积重 {{ preview.freight.volumetricWeight }}kg / 计费重 {{ preview.freight.chargeableWeight }}kg
            </div>
          </div>
          <div class="fee-chip tax">
            <div style="font-size: 12px; color: #065f46">云端税费（提交时由华为云函数实时核算）</div>
            <div class="num-mono" style="font-size: 16px; color: #047857; margin-top: 6px">
              关税 10% + 增值税 5%（税率锁定）
            </div>
            <div style="font-size: 12px; color: #475569; margin-top: 2px">
              卖家不可修改税率，下单后展示云端返回结果
            </div>
          </div>
        </div>
      </div>

      <template #footer>
        <el-button :disabled="submitting" @click="createVisible = false">取消</el-button>
        <el-button
          type="primary"
          :loading="submitting"
          :disabled="submitting || !orderForm.productId"
          @click="submitOrder"
        >
          提交发货单（调用云端算税并扣库存）
        </el-button>
      </template>
    </el-dialog>

    <!-- 费用明细分离弹窗 -->
    <el-dialog v-model="feeDialogVisible" title="订单费用明细（运费与税费严格分离）" width="520px">
      <div v-if="activeFeeOrder" class="fee-split-box" style="margin-bottom: 16px">
        <div class="fee-chip freight">
          <div style="font-size: 12px; color: #1e40af">运费总额（独立展示）</div>
          <div class="num-mono" style="font-size: 22px; color: #1d4ed8; margin-top: 4px">
            ¥ {{ activeFeeOrder.shipping_fee_text }}
          </div>
          <div style="font-size: 12px; color: #475569">
            实重 {{ activeFeeOrder.actual_weight }}kg / 体积重 {{ activeFeeOrder.volumetric_weight }}kg / 计费重
            {{ activeFeeOrder.chargeable_weight }}kg
          </div>
        </div>
        <div class="fee-chip tax">
          <div style="font-size: 12px; color: #065f46">云端税费合计（独立展示）</div>
          <div class="num-mono" style="font-size: 22px; color: #047857; margin-top: 4px">
            ¥ {{ activeFeeOrder.tax_total_text }}
          </div>
          <div style="font-size: 12px; color: #475569">
            关税 ¥{{ activeFeeOrder.tariff_fee_text }} + 增值税 ¥{{ activeFeeOrder.vat_fee_text }}
          </div>
        </div>
      </div>
      <el-descriptions v-if="activeFeeOrder" :column="2" border size="small">
        <el-descriptions-item label="订单号">{{ activeFeeOrder.order_no }}</el-descriptions-item>
        <el-descriptions-item label="分配仓库">{{ activeFeeOrder.warehouse_code }}</el-descriptions-item>
        <el-descriptions-item label="申报价值">¥ {{ activeFeeOrder.declared_value_text }}</el-descriptions-item>
        <el-descriptions-item label="税费来源">{{ activeFeeOrder.tax_source }}</el-descriptions-item>
      </el-descriptions>
      <template #footer>
        <el-button @click="feeDialogVisible = false">关闭</el-button>
        <el-button
          type="success"
          :loading="exportingFeeId === activeFeeOrder?.id"
          :disabled="exportingFeeId !== null || exportingAll || !activeFeeOrder"
          @click="downloadSingleFee(activeFeeOrder)"
        >
          下载费用明细 CSV
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { Loading } from '@element-plus/icons-vue';
import api, { downloadCsvWithAuth, extractApiErrorMessage } from '../api/client.js';

const products = ref([]);
const orders = ref([]);
const filters = reactive({
  keyword: '',
  warehouseCode: ''
});
const loading = ref(false);
const ordersLoading = ref(false);
const loadError = ref('');
const createVisible = ref(false);
const submitting = ref(false);
const preview = ref(null);
const previewLoading = ref(false);
const previewError = ref('');
let previewRequestId = 0;

const feeDialogVisible = ref(false);
const activeFeeOrder = ref(null);
const exportingAll = ref(false);
const exportingFeeId = ref(null);

const orderForm = reactive({
  productId: null,
  destCountry: 'US',
  quantity: 1,
  buyerAccount: 'buyer_new_01',
  shippingAddress: '100 Market St, San Francisco, CA 94105, US',
  declaredValue: 100,
  actualWeight: 2,
  lengthCm: 30,
  widthCm: 20,
  heightCm: 10
});

const usLowCount = computed(() => products.value.filter((p) => p.usBelowSafety).length);
const riskOrderCount = computed(() => orders.value.filter((o) => o.is_risk).length);
const isBusy = computed(() => loading.value || submitting.value);

function buildOrderQueryParams() {
  const params = {};
  if (filters.keyword) params.keyword = filters.keyword;
  if (filters.warehouseCode) params.warehouseCode = filters.warehouseCode;
  return params;
}

async function loadOrdersOnly() {
  if (ordersLoading.value || loading.value) return false;
  ordersLoading.value = true;
  try {
    const oResp = await api.get('/orders', { params: buildOrderQueryParams() });
    orders.value = oResp.data.data || [];
    return true;
  } catch {
    return false;
  } finally {
    ordersLoading.value = false;
  }
}

async function resetFilters() {
  filters.keyword = '';
  filters.warehouseCode = '';
  await loadOrdersOnly();
}

async function loadData() {
  if (loading.value) return false;
  loading.value = true;
  loadError.value = '';
  try {
    const [pResp, oResp] = await Promise.all([
      api.get('/products'),
      api.get('/orders', { params: buildOrderQueryParams() })
    ]);
    products.value = pResp.data.data || [];
    orders.value = oResp.data.data || [];
    return true;
  } catch (error) {
    loadError.value = extractApiErrorMessage(error, '卖家工作台数据加载失败，请重试。');
    return false;
  } finally {
    loading.value = false;
  }
}

function openCreateDialog(product = null) {
  if (isBusy.value) return;
  const target = product || products.value[0];
  orderForm.quantity = 1;
  if (target) {
    orderForm.productId = target.id;
    orderForm.declaredValue = target.declaredValue;
    orderForm.actualWeight = target.defaultWeightKg;
    orderForm.lengthCm = target.defaultLengthCm;
    orderForm.widthCm = target.defaultWidthCm;
    orderForm.heightCm = target.defaultHeightCm;
  }
  preview.value = null;
  previewError.value = '';
  createVisible.value = true;
  refreshPreview();
}

function onProductChange() {
  const target = products.value.find((p) => p.id === orderForm.productId);
  if (target) {
    orderForm.declaredValue = Number((target.declaredValue * (orderForm.quantity || 1)).toFixed(2));
    orderForm.actualWeight = target.defaultWeightKg;
    orderForm.lengthCm = target.defaultLengthCm;
    orderForm.widthCm = target.defaultWidthCm;
    orderForm.heightCm = target.defaultHeightCm;
  }
  refreshPreview();
}

function onQuantityChange() {
  const target = products.value.find((p) => p.id === orderForm.productId);
  if (target && Number.isFinite(orderForm.quantity) && orderForm.quantity > 0) {
    orderForm.declaredValue = Number((target.declaredValue * orderForm.quantity).toFixed(2));
  }
  refreshPreview();
}

async function refreshPreview() {
  const currentRequestId = ++previewRequestId;
  if (!orderForm.productId) {
    preview.value = null;
    previewLoading.value = false;
    previewError.value = '';
    return;
  }
  previewLoading.value = true;
  previewError.value = '';
  try {
    const resp = await api.post('/orders/preview', {
      productId: orderForm.productId,
      quantity: orderForm.quantity,
      destCountry: orderForm.destCountry,
      actualWeight: orderForm.actualWeight,
      lengthCm: orderForm.lengthCm,
      widthCm: orderForm.widthCm,
      heightCm: orderForm.heightCm
    });
    // 仅采纳最新一次请求结果，避免并发乱序覆盖
    if (currentRequestId === previewRequestId) {
      preview.value = resp.data.data;
    }
  } catch (error) {
    if (currentRequestId === previewRequestId) {
      preview.value = null;
      previewError.value = extractApiErrorMessage(error, '费用预览失败，请检查输入后重试。');
    }
  } finally {
    if (currentRequestId === previewRequestId) {
      previewLoading.value = false;
    }
  }
}

async function submitOrder() {
  if (submitting.value || loading.value) return;
  if (!orderForm.productId) {
    ElMessage.warning('请先选择商品。');
    return;
  }
  if (!orderForm.buyerAccount || !orderForm.shippingAddress) {
    ElMessage.warning('请填写买家账号和收货地址。');
    return;
  }
  submitting.value = true;
  try {
    const resp = await api.post('/orders', { ...orderForm });
    const created = resp.data.data;
    ElMessage.success(
      `发货单 ${created.order_no} 创建成功！分配 ${created.warehouse_code} 仓，运费 ¥${created.shipping_fee_text}，云端税费 ¥${created.tax_total_text}`
    );
    createVisible.value = false;
    await loadData();
  } catch {
    // 错误提示已由 api 响应拦截器统一弹出
  } finally {
    submitting.value = false;
  }
}

function openFeeDetail(order) {
  activeFeeOrder.value = order;
  feeDialogVisible.value = true;
}

async function downloadSingleFee(order) {
  if (!order || exportingFeeId.value !== null || exportingAll.value) return;
  exportingFeeId.value = order.id;
  try {
    await downloadCsvWithAuth(`/orders/${order.id}/fee-detail?format=csv`, `fee-detail-${order.order_no}.csv`);
    ElMessage.success('已下载单笔费用明细 CSV');
  } catch {
    // 错误提示已由 api 响应拦截器统一弹出
  } finally {
    exportingFeeId.value = null;
  }
}

async function exportAllOrders() {
  if (exportingAll.value || exportingFeeId.value !== null || loading.value) return;
  exportingAll.value = true;
  try {
    await downloadCsvWithAuth('/exports/orders', 'cross-border-orders-export.csv');
    ElMessage.success('已导出订单税费、风险标记与分仓补货建议报表 CSV');
  } catch {
    // 错误提示已由 api 响应拦截器统一弹出
  } finally {
    exportingAll.value = false;
  }
}

onMounted(loadData);
</script>
