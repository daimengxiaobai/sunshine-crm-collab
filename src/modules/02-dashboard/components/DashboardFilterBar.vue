<script setup lang="ts">
import { ref } from 'vue'
import {
  AlertTriangle,
  Calendar,
  ChevronDown,
  ChevronUp,
  Filter,
  RotateCcw,
  ShieldAlert,
  SlidersHorizontal,
} from 'lucide-vue-next'
import type { CompanySegment } from '../../../shared/types'
import type {
  DashboardDataMode,
  DashboardFilterState,
  DrilldownMetricKey,
  FilterOptionsCatalog,
} from '../dashboardTypes'

defineProps<{
  filters: DashboardFilterState
  options: FilterOptionsCatalog
  segments: CompanySegment[]
  activeFilterCount: number
  dataMode: DashboardDataMode
  blacklistedCount: number
  syncAnomalyCount: number
  isSalesView: boolean
  salesPersonalOnly: boolean
  currentUserName: string
}>()

const emit = defineEmits<{
  reset: []
  drill: [key: DrilldownMetricKey]
  toggleSalesPersonal: [val: boolean]
}>()

const expandedMore = ref(false)
</script>

<template>
  <section class="filter-panel crm-card">
    <div class="fp-main-row">
      <div class="fp-field fp-date">
        <Calendar :size="14" class="fp-icon" />
        <select v-model="filters.dateRange" class="crm-select" aria-label="统计周期">
          <option value="7d">近 7 天新增趋势</option>
          <option value="30d">近 30 天新增趋势</option>
          <option value="90d">近 90 天（季度）</option>
        </select>
      </div>

      <input
        v-model="filters.cutoffDate"
        type="date"
        class="crm-input fp-cutoff"
        title="统计截止时点（总量按截止时点计算）"
        aria-label="统计截止日期"
      />

      <select v-model="filters.ownerName" class="crm-select" aria-label="按负责人筛选">
        <option value="all">全部负责人（含公海）</option>
        <option value="__public_pool__">仅公海未分配</option>
        <option v-for="owner in options.owners" :key="owner" :value="owner">{{ owner }}</option>
      </select>

      <select v-model="filters.country" class="crm-select" aria-label="按国家筛选">
        <option value="all">全部国家/地区</option>
        <option v-for="c in options.countries" :key="c" :value="c">{{ c }}</option>
      </select>

      <select v-model="filters.source" class="crm-select" aria-label="按首次来源筛选">
        <option value="all">全部首次来源</option>
        <option v-for="s in options.sources" :key="s" :value="s">{{ s }}</option>
      </select>

      <select v-model="filters.segmentId" class="crm-select fp-segment" aria-label="按已有客群筛选">
        <option value="all">全部客群（不限）</option>
        <option v-for="seg in segments" :key="seg.id" :value="seg.id">
          客群：{{ seg.name }}
        </option>
      </select>

      <div class="fp-actions">
        <button
          type="button"
          class="crm-btn crm-btn-outline crm-btn-sm"
          @click="expandedMore = !expandedMore"
        >
          <SlidersHorizontal :size="13" />
          更多维度
          <span v-if="filters.department !== 'all' || filters.exhibition !== 'all' || filters.material !== 'all' || filters.companyType !== 'all'" class="dot-ind" />
          <ChevronUp v-if="expandedMore" :size="13" />
          <ChevronDown v-else :size="13" />
        </button>

        <button
          v-if="activeFilterCount > 0"
          type="button"
          class="crm-btn crm-btn-soft crm-btn-sm"
          @click="emit('reset')"
        >
          <RotateCcw :size="13" />
          重置 ({{ activeFilterCount }})
        </button>
      </div>
    </div>

    <!-- 第二行可展开维度：部门 / 展会场次 / 主营品类 / 客户类型（完整覆盖 PDF P9 全部 9 维） -->
    <div v-if="expandedMore" class="fp-extra-row">
      <label class="extra-item">
        <span>所属部门</span>
        <select v-model="filters.department" class="crm-select">
          <option value="all">全部部门</option>
          <option v-for="d in options.departments" :key="d" :value="d">{{ d }}</option>
        </select>
      </label>

      <label class="extra-item">
        <span>展会场次</span>
        <select v-model="filters.exhibition" class="crm-select">
          <option value="all">全部展会场次</option>
          <option v-for="ex in options.exhibitions" :key="ex" :value="ex">{{ ex }}</option>
        </select>
      </label>

      <label class="extra-item">
        <span>主营品类</span>
        <select v-model="filters.material" class="crm-select">
          <option value="all">全部再生品类</option>
          <option v-for="m in options.materials" :key="m" :value="m">{{ m }}</option>
        </select>
      </label>

      <label class="extra-item">
        <span>客户类型</span>
        <select v-model="filters.companyType" class="crm-select">
          <option value="all">全部企业类型</option>
          <option v-for="t in options.companyTypes" :key="t" :value="t">{{ t }}</option>
        </select>
      </label>
    </div>

    <!-- 底部数据口径与豁免防呆条（PDF P15/P16/P18：黑名单单列、同步异常豁免保护、销售视角开关） -->
    <div class="fp-status-strip">
      <div class="strip-left">
        <span class="strip-summary">
          <Filter :size="12" />
          {{ filters.department === 'all' ? '全部团队' : filters.department }}
          /
          {{ filters.country === 'all' ? '全部国家' : filters.country }}与{{ filters.source === 'all' ? '全部来源' : filters.source }}
          /
          截至 <strong class="tabular-nums">{{ filters.cutoffDate }}</strong>
          /
          {{ dataMode === 'panorama' ? '全景经营演示（含沙盒实时增量）' : '实时沙盒联调（仅统计当前沙盒记录）' }}
        </span>
      </div>

      <div class="strip-right">
        <label v-if="isSalesView" class="sales-scope-toggle">
          <input
            type="checkbox"
            :checked="salesPersonalOnly"
            @change="emit('toggleSalesPersonal', ($event.target as HTMLInputElement).checked)"
          />
          仅看 {{ currentUserName }} 名下与授权公海
        </label>

        <button
          type="button"
          class="exemption-pill warn"
          title="PDF P16/P18：同步异常标为待核实，绝不当成未登录、未发布或未联系"
          @click="emit('drill', 'sync_anomaly_companies')"
        >
          <AlertTriangle :size="12" />
          同步异常待核实 <strong class="tabular-nums">{{ syncAnomalyCount }}</strong> 家（已豁免未活跃误判）
        </button>

        <button
          type="button"
          class="exemption-pill danger"
          title="PDF P15：整企禁联黑名单单列，不计入正常客户总量与营销候选"
          @click="emit('drill', 'blacklisted_companies')"
        >
          <ShieldAlert :size="12" />
          黑名单禁联单列 <strong class="tabular-nums">{{ blacklistedCount }}</strong> 家
        </button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.filter-panel {
  overflow: hidden;
  margin-bottom: 18px;
}

.fp-main-row {
  padding: 14px 18px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.fp-field {
  position: relative;
  display: flex;
  align-items: center;
}

.fp-icon {
  position: absolute;
  left: 10px;
  color: var(--crm-text-subtle);
  pointer-events: none;
}

.fp-date .crm-select {
  padding-left: 30px;
  min-width: 158px;
}

.fp-cutoff {
  width: 144px;
}

.fp-main-row > .crm-select {
  min-width: 132px;
  max-width: 196px;
}

.fp-segment {
  min-width: 168px !important;
  max-width: 240px !important;
}

.fp-actions {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 8px;
}

.dot-ind {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--crm-brand);
}

.fp-extra-row {
  padding: 12px 18px 14px;
  border-top: 1px dashed var(--crm-divider);
  background: var(--crm-bg-subtle);
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}

.extra-item {
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-size: 12px;
  color: var(--crm-text-muted);
}

.extra-item .crm-select {
  width: 100%;
  height: 34px;
}

.fp-status-strip {
  padding: 10px 18px;
  background: var(--crm-bg-subtle);
  border-top: 1px solid var(--crm-divider);
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  font-size: 12px;
  color: var(--crm-text-secondary);
}

.strip-summary {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.strip-summary strong {
  color: var(--crm-ink);
}

.strip-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.sales-scope-toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 10px;
  border-radius: var(--crm-radius-pill);
  background: #fff;
  border: 1px solid var(--crm-border-strong);
  font-size: 12px;
  color: var(--crm-ink);
  cursor: pointer;
}

.exemption-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  border-radius: var(--crm-radius-pill);
  border: 1px solid transparent;
  font-size: 12px;
  transition: filter 0.15s, border-color 0.15s;
}

.exemption-pill.warn {
  background: var(--crm-warning-soft);
  color: var(--crm-warning);
  border-color: #eedbb7;
}

.exemption-pill.danger {
  background: var(--crm-danger-soft);
  color: var(--crm-danger);
  border-color: #f6cecb;
}

.exemption-pill:hover {
  filter: brightness(0.97);
}

@media (max-width: 1180px) {
  .fp-extra-row {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
