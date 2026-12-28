<script setup lang="ts">
import { ref } from 'vue'
import {
  CalendarCheck2,
  FileSpreadsheet,
  GitMerge,
  Scale,
  Search,
  ShieldBan,
  Upload,
} from 'lucide-vue-next'
import { CrmPageHeader, CrmStatCard } from '../../shared/ui'
import type { DedupTabKey } from './dedupTypes'
import { useDedupStore } from './useDedupStore'
import SevenWaySearchTab from './components/SevenWaySearchTab.vue'
import ImportDedupTab from './components/ImportDedupTab.vue'
import DuplicateVerifyTab from './components/DuplicateVerifyTab.vue'
import CrossExhibitionTab from './components/CrossExhibitionTab.vue'
import MergeAuditTab from './components/MergeAuditTab.vue'
import BlacklistControlTab from './components/BlacklistControlTab.vue'

const { crm, summaryMetrics } = useDedupStore()

const activeTab = ref<DedupTabKey>('search')
const focusMergeId = ref<string | null>(null)

function switchTab(tab: DedupTabKey) {
  activeTab.value = tab
}

function handleGoMerge(mergeCaseId?: string) {
  focusMergeId.value = mergeCaseId || null
  activeTab.value = 'merge'
}
</script>

<template>
  <div class="dedup-module">
    <CrmPageHeader
      code="04"
      title="客户查重"
      subtitle="同时跨 05 线索库与 06 公司客户库执行七类查询、导入标准化清洗、人工核实（同一人合并 / 同公司追加联系人 / 母子集团独立建档）、跨展会净新增识别及个人退订与整企禁联双层风控。"
    >
      <template #badges>
        <span class="crm-badge crm-badge-brand">负责人：吴欣华</span>
        <span class="crm-badge crm-badge-teal">
          当前视角：{{ crm.currentUser.value.name }} · {{ crm.currentUser.value.roleLabel }}
        </span>
      </template>

      <template #actions>
        <button type="button" class="crm-btn crm-btn-outline" @click="switchTab('exhibition')">
          <CalendarCheck2 :size="15" />
          跨展会补录
        </button>
        <button type="button" class="crm-btn crm-btn-soft" @click="switchTab('blacklist')">
          <ShieldBan :size="15" />
          黑名单拦截自检
        </button>
        <button type="button" class="crm-btn crm-btn-primary" @click="switchTab('import')">
          <Upload :size="15" />
          录入与导入查重
        </button>
      </template>
    </CrmPageHeader>

    <!-- 顶部 4 张核心 KPI 指标卡（可点击直达对应子工作台） -->
    <div class="kpi-grid">
      <CrmStatCard
        label="双库独立覆盖（绝不相加）"
        :value="`${summaryMetrics.totalCompanies} 家 · ${summaryMetrics.totalLeads} 人`"
        hint="06 公司客户按家去重 · 05 线索库按人去重（不含整企禁联）"
        tone="default"
        clickable
        :active="activeTab === 'search'"
        @click="switchTab('search')"
      />
      <CrmStatCard
        label="待核实疑似重复 / 待合并"
        :value="`${summaryMetrics.pendingVerifyCount} / ${summaryMetrics.pendingMergeCount}`"
        unit="组"
        hint="共用邮箱或同域名仅提示可能关联，人工核实后合并或追加"
        tone="brand"
        clickable
        :active="activeTab === 'verify' || activeTab === 'merge'"
        @click="switchTab(summaryMetrics.pendingVerifyCount > 0 ? 'verify' : 'merge')"
      />
      <CrmStatCard
        label="跨展会净新增公司（首次建档）"
        :value="summaryMetrics.totalNetNewExCompanies"
        unit="家"
        :hint="`已保留 ${summaryMetrics.totalRepeatExTouches} 次老客户重复参展接触（净新增不重复计入）`"
        tone="teal"
        clickable
        :active="activeTab === 'exhibition'"
        @click="switchTab('exhibition')"
      />
      <CrmStatCard
        label="整企禁联 / 个人退订拦截"
        :value="`${summaryMetrics.blacklistedCompaniesCount} 企 · ${summaryMetrics.personalUnsubCount} 人`"
        :hint="`${summaryMetrics.pendingRiskTickets} 条欺诈风控待主管复核 · 解除限授权管理员`"
        tone="danger"
        clickable
        :active="activeTab === 'blacklist'"
        @click="switchTab('blacklist')"
      />
    </div>

    <!-- 六大二级功能导航 Tab 栏 -->
    <nav class="dedup-tabs crm-card" role="tablist" aria-label="客户查重二级功能">
      <button
        type="button"
        role="tab"
        class="dt-btn"
        :class="{ active: activeTab === 'search' }"
        @click="switchTab('search')"
      >
        <Search :size="15" />
        <span>七类查询</span>
      </button>

      <button
        type="button"
        role="tab"
        class="dt-btn"
        :class="{ active: activeTab === 'import' }"
        @click="switchTab('import')"
      >
        <FileSpreadsheet :size="15" />
        <span>录入与导入查重</span>
      </button>

      <button
        type="button"
        role="tab"
        class="dt-btn"
        :class="{ active: activeTab === 'verify' }"
        @click="switchTab('verify')"
      >
        <Scale :size="15" />
        <span>重复记录核实</span>
        <span v-if="summaryMetrics.pendingVerifyCount > 0" class="dt-count brand tabular-nums">
          {{ summaryMetrics.pendingVerifyCount }}
        </span>
      </button>

      <button
        type="button"
        role="tab"
        class="dt-btn"
        :class="{ active: activeTab === 'exhibition' }"
        @click="switchTab('exhibition')"
      >
        <CalendarCheck2 :size="15" />
        <span>跨展会识别</span>
      </button>

      <button
        type="button"
        role="tab"
        class="dt-btn"
        :class="{ active: activeTab === 'merge' }"
        @click="switchTab('merge')"
      >
        <GitMerge :size="15" />
        <span>合并与纠错</span>
        <span v-if="summaryMetrics.pendingMergeCount > 0" class="dt-count warning tabular-nums">
          {{ summaryMetrics.pendingMergeCount }}
        </span>
      </button>

      <button
        type="button"
        role="tab"
        class="dt-btn"
        :class="{ active: activeTab === 'blacklist' }"
        @click="switchTab('blacklist')"
      >
        <ShieldBan :size="15" />
        <span>黑名单拦截</span>
        <span v-if="summaryMetrics.pendingRiskTickets > 0" class="dt-count danger tabular-nums">
          {{ summaryMetrics.pendingRiskTickets }}
        </span>
      </button>
    </nav>

    <!-- 当前激活的子工作台 -->
    <main class="dedup-body">
      <SevenWaySearchTab v-if="activeTab === 'search'" @go-tab="switchTab" />
      <ImportDedupTab v-else-if="activeTab === 'import'" @go-tab="switchTab" />
      <DuplicateVerifyTab v-else-if="activeTab === 'verify'" @go-merge="handleGoMerge" />
      <CrossExhibitionTab v-else-if="activeTab === 'exhibition'" />
      <MergeAuditTab v-else-if="activeTab === 'merge'" :focus-merge-id="focusMergeId" />
      <BlacklistControlTab v-else-if="activeTab === 'blacklist'" />
    </main>
  </div>
</template>

<style scoped>
.dedup-module {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

.kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
}

@media (max-width: 1120px) {
  .kpi-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.dedup-tabs {
  padding: 6px;
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.dt-btn {
  border: 1px solid transparent;
  background: transparent;
  padding: 9px 14px;
  border-radius: var(--crm-radius-md);
  color: var(--crm-text-secondary);
  font-size: 13px;
  font-weight: 500;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  transition: all 0.15s ease;
  white-space: nowrap;
}

.dt-btn:hover {
  background: var(--crm-bg-subtle);
  color: var(--crm-ink);
}

.dt-btn.active {
  background: var(--crm-brand-soft);
  border-color: var(--crm-brand-border);
  color: var(--crm-brand-active);
  font-weight: 600;
}

.dt-count {
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
}

.dt-count.brand {
  background: var(--crm-brand);
  color: #fff;
}

.dt-count.warning {
  background: var(--crm-warning-soft);
  color: var(--crm-warning);
}

.dt-count.danger {
  background: var(--crm-danger);
  color: #fff;
}

.dedup-body {
  min-width: 0;
}
</style>
