<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'
import {
  BookOpen,
  ClipboardCheck,
  Database,
  GitBranch,
  LayoutDashboard,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-vue-next'
import { CrmPageHeader } from '../../shared/ui'
import { useDashboardEngine } from './useDashboardEngine'
import DashboardFilterBar from './components/DashboardFilterBar.vue'
import OverviewView from './components/OverviewView.vue'
import GrowthSourceView from './components/GrowthSourceView.vue'
import FollowConvertView from './components/FollowConvertView.vue'
import WeeklyOpsView from './components/WeeklyOpsView.vue'
import DrilldownDrawer from './components/DrilldownDrawer.vue'
import MetricGlossaryModal from './components/MetricGlossaryModal.vue'
import type { DashboardSubTab } from './dashboardTypes'

const engine = useDashboardEngine()
const { store } = engine

const tabs: { key: DashboardSubTab; label: string; icon: typeof LayoutDashboard }[] = [
  { key: 'overview', label: '核心总览', icon: LayoutDashboard },
  { key: 'growth', label: '新增与来源展会', icon: TrendingUp },
  { key: 'follow_convert', label: '跟进与全链路会员', icon: GitBranch },
  { key: 'weekly_ops', label: '主管周报与经营复盘', icon: ClipboardCheck },
]

function onSwitchDataMode(mode: 'panorama' | 'sandbox') {
  engine.dataMode.value = mode
  engine.filters.cutoffDate = mode === 'panorama' ? '2026-12-19' : '2026-12-28'
}

function handleEsc(e: KeyboardEvent) {
  if (e.key !== 'Escape') return
  if (engine.showGlossaryModal.value) {
    e.stopPropagation()
    engine.showGlossaryModal.value = false
  } else if (engine.drilldown.value && !store.selectedCompanyIdForDrawer.value) {
    e.stopPropagation()
    engine.closeDrilldown()
  }
}

onMounted(() => window.addEventListener('keydown', handleEsc, true))
onUnmounted(() => window.removeEventListener('keydown', handleEsc, true))
</script>

<template>
  <div class="dashboard-page">
    <!-- 顶部页头：复用标准 CrmPageHeader + 双数据模式开关 + PDF P3 右上角「指标口径 →」 -->
    <CrmPageHeader
      code="02"
      title="数据看板"
      subtitle="分析线索增长（人）、公司客户跟进（家）、全链路会员转化与主管周报复盘；点击任意指标穿透明细并直达业务库。"
    >
      <template #badges>
        <span class="crm-badge crm-badge-teal">
          {{ store.currentUser.value.name }} · {{ store.currentUser.value.roleLabel }}
        </span>
        <span v-if="engine.isManagerView.value" class="crm-badge crm-badge-neutral">全团队管理视角</span>
        <span v-else-if="engine.isSalesView.value" class="crm-badge crm-badge-brand">业务员视角（他人客户自动脱敏）</span>
        <span v-else class="crm-badge crm-badge-warning">审核专员视角（聚焦认证与店铺）</span>
      </template>

      <template #actions>
        <div class="mode-switch" role="group" aria-label="数据源模式">
          <button
            type="button"
            :class="{ active: engine.dataMode.value === 'panorama' }"
            title="以规划稿 P3/P21 经营规模为基准，并实时叠加 7 人共享沙盒变更"
            @click="onSwitchDataMode('panorama')"
          >
            <Sparkles :size="13" /> 全景经营演示
          </button>
          <button
            type="button"
            :class="{ active: engine.dataMode.value === 'sandbox' }"
            title="100% 仅实时统计当前 7 人共享沙盒 store.state 里的真实记录"
            @click="onSwitchDataMode('sandbox')"
          >
            <Database :size="13" /> 实时沙盒联调
          </button>
        </div>

        <button
          type="button"
          class="crm-btn crm-btn-outline"
          @click="engine.showGlossaryModal.value = true"
        >
          <BookOpen :size="14" /> 指标口径 →
        </button>
      </template>
    </CrmPageHeader>

    <!-- 审核岗角色引导提示（落实 PDF P14 RBAC 边界） -->
    <div v-if="engine.isAuditorView.value" class="auditor-banner crm-card">
      <ShieldCheck :size="16" class="ab-icon" />
      <span>
        当前为<strong>平台审核岗视角</strong>：已按权限隐藏销售业绩排名与商业金额；建议优先在「跟进与全链路会员」中排查企业认证重交待复审及店铺待审积压。
      </span>
      <button
        v-if="engine.activeTab.value !== 'follow_convert'"
        type="button"
        class="crm-btn crm-btn-soft crm-btn-sm"
        @click="engine.activeTab.value = 'follow_convert'"
      >
        直达双审核卡点
      </button>
    </div>

    <!-- 4 大专题清爽分段切换导航（对齐 06 公司客户 .subview-segmented 视觉语言） -->
    <nav class="subview-bar" aria-label="数据看板专题视图">
      <div class="subview-segmented">
        <button
          v-for="t in tabs"
          :key="t.key"
          type="button"
          :class="{ active: engine.activeTab.value === t.key }"
          @click="engine.activeTab.value = t.key"
        >
          <component :is="t.icon" :size="14" />
          {{ t.label }}
        </button>
      </div>
      <div class="dual-count-pill">
        双计数铁律：<strong>线索按「人」</strong> / <strong>客户按「家」</strong> · 绝不相加
      </div>
    </nav>

    <!-- 全局共享 9 维筛选栏 + 同步异常/黑名单防呆豁免条 -->
    <DashboardFilterBar
      :filters="engine.filters"
      :options="engine.filterOptions.value"
      :segments="store.state.companySegments"
      :active-filter-count="engine.activeFilterCount.value"
      :data-mode="engine.dataMode.value"
      :blacklisted-count="engine.overviewMetrics.value.blacklistedCount"
      :sync-anomaly-count="engine.overviewMetrics.value.syncAnomalyCount"
      :is-sales-view="engine.isSalesView.value"
      :sales-personal-only="engine.salesPersonalOnly.value"
      :current-user-name="store.currentUser.value.name"
      @reset="engine.resetAllFilters"
      @drill="(k) => engine.openDrilldown(k)"
      @toggle-sales-personal="(v) => (engine.salesPersonalOnly.value = v)"
    />

    <!-- 视图 1：核心总览（1:1 对齐 PDF 第 3 页经典排版 + PDF P9 五项待处理） -->
    <OverviewView
      v-if="engine.activeTab.value === 'overview'"
      :overview="engine.overviewMetrics.value"
      :pending-exceptions="engine.pendingExceptions.value"
      :trend-granularity="engine.trendGranularity.value"
      :trend-points="engine.trendSeries.value"
      :trend-summary="engine.trendSummary.value"
      :lead-first-sources="engine.leadFirstSources.value"
      :stage-breakdown="engine.stageBreakdown.value"
      :register-membership="engine.registerMembershipMetrics.value"
      :is-auditor-view="engine.isAuditorView.value"
      @update:trend-granularity="(v) => (engine.trendGranularity.value = v)"
      @drill="(k, opts) => engine.openDrilldown(k, opts)"
      @switch-tab="(tab) => (engine.activeTab.value = tab)"
    />

    <!-- 视图 2：新增与来源展会（双折线环比 + 4 维分布 + 跨展会净新增 ROI） -->
    <GrowthSourceView
      v-else-if="engine.activeTab.value === 'growth'"
      :trend-granularity="engine.trendGranularity.value"
      :trend-points="engine.trendSeries.value"
      :trend-summary="engine.trendSummary.value"
      :source-dimension="engine.sourceDimension.value"
      :distribution-items="engine.activeDistributionItems.value"
      :exhibition-roi-rows="engine.exhibitionRoiRows.value"
      @update:trend-granularity="(v) => (engine.trendGranularity.value = v)"
      @update:source-dimension="(v) => (engine.sourceDimension.value = v)"
      @drill="(k, opts) => engine.openDrilldown(k, opts)"
    />

    <!-- 视图 3：跟进与全链路会员（五阶段质量 + 客户全链路 + 审核卡点 + 五档等级 + 流失预警） -->
    <FollowConvertView
      v-else-if="engine.activeTab.value === 'follow_convert'"
      :stage-breakdown="engine.stageBreakdown.value"
      :total-companies="engine.overviewMetrics.value.totalCompanies"
      :no-next-step-count="engine.pendingExceptions.value.find((p) => p.key === 'no_next_step')?.count || 0"
      :zero-comm-30d-count="engine.zeroComm30dCount.value"
      :overdue-count="engine.overviewMetrics.value.overdueCompanies"
      :full-chain-nodes="engine.fullChainNodes.value"
      :audit-bottlenecks="engine.auditBottlenecks.value"
      :tier-breakdown="engine.tierBreakdown.value"
      :renewal-buckets="engine.renewalBuckets.value"
      :high-value-risks="engine.highValueRisks.value"
      :is-auditor-view="engine.isAuditorView.value"
      @drill="(k, opts) => engine.openDrilldown(k, opts)"
      @open-company="(id, lbl) => engine.openCompanyProfileFromDashboard(id, lbl)"
    />

    <!-- 视图 4：主管周报与经营复盘（PDF P21 六大指标 + 销售横向对比 + 商机管道 USD） -->
    <WeeklyOpsView
      v-else
      :weekly-kpis="engine.weeklyOpsKpis.value"
      :staff-rows="engine.staffComparisonRows.value"
      :deal-pipeline="engine.dealPipelineRows.value"
      :lost-reasons="engine.lostReasons.value"
      :observation="engine.observation"
      :is-manager-view="engine.isManagerView.value"
      :is-sales-view="engine.isSalesView.value"
      :is-auditor-view="engine.isAuditorView.value"
      :current-user-name="store.currentUser.value.name"
      @drill="(k, opts) => engine.openDrilldown(k, opts)"
      @open-glossary="engine.showGlossaryModal.value = true"
    />

    <!-- 精准口径穿透下钻抽屉（支持点击公司直滑 06 360 档案抽屉 + 跳转业务库建群） -->
    <DrilldownDrawer
      :payload="engine.drilldown.value"
      :displayed-companies="engine.displayedDrilldownCompanies.value"
      :zero-comm-only="engine.drilldownZeroCommOnly.value"
      :ratio-scope="engine.drilldownRatioScope.value"
      :current-user="store.currentUser.value"
      :data-mode="engine.dataMode.value"
      @close="engine.closeDrilldown"
      @update:zero-comm-only="(v) => (engine.drilldownZeroCommOnly.value = v)"
      @update:ratio-scope="(v) => (engine.drilldownRatioScope.value = v)"
      @open-company="(id, lbl) => engine.openCompanyProfileFromDashboard(id, lbl)"
      @jump-module="(p) => engine.jumpToTargetModule(p)"
    />

    <!-- 指标口径说明 & 观察窗口试算弹窗 -->
    <MetricGlossaryModal
      :open="engine.showGlossaryModal.value"
      :observation="engine.observation"
      @close="engine.showGlossaryModal.value = false"
    />
  </div>
</template>

<style scoped>
.dashboard-page {
  width: 100%;
  min-width: 0;
  padding-bottom: 24px;
}

.mode-switch {
  display: inline-flex;
  align-items: center;
  background: var(--crm-bg-hover);
  border: 1px solid var(--crm-border);
  border-radius: 9px;
  padding: 3px;
  gap: 3px;
}

.mode-switch button {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 30px;
  padding: 0 11px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  font-size: 12.5px;
  font-weight: 500;
  color: var(--crm-text-secondary);
  white-space: nowrap;
}

.mode-switch button.active {
  background: #fff;
  color: var(--crm-ink);
  font-weight: 600;
  box-shadow: 0 1px 3px rgba(23, 36, 52, 0.12);
}

.auditor-banner {
  margin-bottom: 14px;
  padding: 11px 16px;
  background: var(--crm-warning-soft);
  border-color: #eedbb7;
  color: var(--crm-warning);
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  font-size: 12.5px;
}

.ab-icon {
  flex: none;
}

.auditor-banner .crm-btn {
  margin-left: auto;
}

.subview-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 14px;
}

.subview-segmented {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  background: var(--crm-bg-hover);
  padding: 4px;
  border-radius: 10px;
  flex-wrap: wrap;
}

.subview-segmented button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 13px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  font-size: 13px;
  font-weight: 500;
  color: var(--crm-text-secondary);
  white-space: nowrap;
  transition: background 0.15s, color 0.15s;
}

.subview-segmented button:hover:not(.active) {
  color: var(--crm-brand-active);
}

.subview-segmented button.active {
  background: #fff;
  color: var(--crm-ink);
  font-weight: 600;
  box-shadow: 0 0 0 1px var(--crm-border), var(--crm-shadow-xs);
}

.dual-count-pill {
  font-size: 12px;
  color: var(--crm-text-muted);
  background: #fff;
  border: 1px solid var(--crm-border);
  border-radius: var(--crm-radius-pill);
  padding: 5px 12px;
  white-space: nowrap;
}

.dual-count-pill strong {
  color: var(--crm-ink);
  font-weight: 600;
}
</style>
