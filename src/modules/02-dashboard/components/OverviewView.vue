<script setup lang="ts">
import { ArrowRight, Sparkles } from 'lucide-vue-next'
import { CrmStatCard } from '../../../shared/ui'
import DualLineChart from './DualLineChart.vue'
import type {
  DistributionItem,
  DrilldownMetricKey,
  FollowUpStageItem,
  PendingExceptionItem,
  RegisterMembershipMetric,
  TrendGranularity,
  TrendPoint,
} from '../dashboardTypes'

defineProps<{
  overview: {
    totalLeadsPersons: number
    newLeadsHint: string
    totalCompanies: number
    newCompaniesHint: string
    followingCount: number
    followingRatioText: string
    overdueCompanies: number
    overdueTasksCount: number
    expiringCount: number
    expiringZeroCommCount: number
    expiringUsd: number
    expiringLabel: string
  }
  pendingExceptions: PendingExceptionItem[]
  trendGranularity: TrendGranularity
  trendPoints: TrendPoint[]
  trendSummary: {
    leadsTotal: number
    leadsDelta: { text: string; positive: boolean }
    companiesTotal: number
    companiesDelta: { text: string; positive: boolean }
  }
  leadFirstSources: DistributionItem[]
  stageBreakdown: FollowUpStageItem[]
  registerMembership: RegisterMembershipMetric[]
  isAuditorView: boolean
}>()

const emit = defineEmits<{
  'update:trendGranularity': [val: TrendGranularity]
  drill: [key: DrilldownMetricKey, options?: { customTitle?: string; filterValue?: string; defaultZeroComm?: boolean; overrideCount?: number }]
  switchTab: [tab: 'growth' | 'follow_convert' | 'weekly_ops']
}>()

const pendingKeyToDrill: Record<PendingExceptionItem['key'], DrilldownMetricKey> = {
  pending_first: 'pending_first',
  overdue: 'overdue_companies',
  no_next_step: 'no_next_step',
  pending_reply: 'pending_reply',
  expiring_soon: 'expiring_paid',
}

const stageKeyToDrill: Record<FollowUpStageItem['stage'], DrilldownMetricKey> = {
  following: 'following_companies',
  pending_first: 'pending_first',
  paused: 'paused_companies',
  closed: 'closed_companies',
  public_pool: 'public_pool_companies',
}

const regKeyToDrill: Record<RegisterMembershipMetric['key'], DrilldownMetricKey> = {
  registered: 'registered_companies',
  verified: 'verified_companies',
  trial_active: 'trial_active_companies',
  paid_active: 'paid_active_companies',
}

function sourceWidthPct(item: DistributionItem, list: DistributionItem[]): string {
  const total = list.reduce((s, i) => s + i.leadsCount, 0)
  if (!total) return '0%'
  return `${((item.leadsCount / total) * 100).toFixed(2)}%`
}
</script>

<template>
  <div class="overview-root">
    <!-- 顶部核心五卡：严格对齐 PDF 第 3 页与 P15 双计数口径（线索按人、客户按家，绝不相加） -->
    <section class="five-kpi-grid" aria-label="客户总览核心五卡">
      <CrmStatCard
        label="总线索量"
        :value="overview.totalLeadsPersons.toLocaleString()"
        unit="人"
        :hint="overview.newLeadsHint"
        tone="default"
        clickable
        @click="emit('drill', 'total_leads')"
      />
      <CrmStatCard
        label="客户总量"
        :value="overview.totalCompanies.toLocaleString()"
        unit="家"
        :hint="`${overview.newCompaniesHint} · 含公海`"
        tone="default"
        clickable
        @click="emit('drill', 'total_companies')"
      />
      <CrmStatCard
        label="在跟进客户量"
        :value="overview.followingCount.toLocaleString()"
        unit="家"
        :hint="`占全部客户 ${overview.followingRatioText}`"
        tone="brand"
        clickable
        @click="emit('drill', 'following_companies')"
      />
      <CrmStatCard
        label="逾期跟进客户"
        :value="overview.overdueCompanies.toLocaleString()"
        unit="家"
        :hint="`按公司去重 · 共 ${overview.overdueTasksCount} 条任务`"
        tone="danger"
        clickable
        @click="emit('drill', 'overdue_companies')"
      />
      <CrmStatCard
        :label="overview.expiringLabel"
        :value="overview.expiringCount.toLocaleString()"
        unit="家"
        :hint="isAuditorView ? '付费会员尚未续签' : `付费尚未续签 · 约 $${overview.expiringUsd.toLocaleString()}`"
        tone="teal"
        clickable
        @click="emit('drill', 'expiring_paid')"
      />
    </section>

    <!-- PDF P9 补齐：待处理客户五项速查胶囊条（待首联 / 逾期 / 无下一步 / 待回复 / 即将到期） -->
    <section class="pending-strip crm-card">
      <div class="ps-title">待处理客户速查（按公司去重）</div>
      <div class="ps-chips">
        <button
          v-for="item in pendingExceptions"
          :key="item.key"
          type="button"
          class="ps-chip"
          :class="item.tone"
          :title="item.hint"
          @click="emit('drill', pendingKeyToDrill[item.key])"
        >
          <span>{{ item.label }}</span>
          <strong class="tabular-nums">{{ item.count.toLocaleString() }} 家</strong>
        </button>
      </div>
    </section>

    <!-- PDF P3 经典 2x2 双栏大盘主体 -->
    <section class="overview-grid">
      <!-- 左列：新增双折线 + 线索首次来源分布 -->
      <div class="col-stack">
        <article class="crm-card panel-card">
          <div class="panel-head">
            <div>
              <h2>新增趋势</h2>
              <p class="panel-sub">
                线索按<strong>人</strong>、公司按<strong>家</strong>分别绘制（环比：线索
                <em :class="trendSummary.leadsDelta.positive ? 'up' : 'down'">{{ trendSummary.leadsDelta.text }}</em>
                · 公司
                <em :class="trendSummary.companiesDelta.positive ? 'up' : 'down'">{{ trendSummary.companiesDelta.text }}</em>）
              </p>
            </div>
            <div class="head-controls">
              <div class="legend-inline">
                <span><i class="lg-dot orange" /> 线索（人）</span>
                <span><i class="lg-dot teal" /> 公司（家）</span>
              </div>
              <div class="mini-seg" role="group" aria-label="趋势粒度">
                <button
                  type="button"
                  :class="{ active: trendGranularity === 'day' }"
                  @click="emit('update:trendGranularity', 'day')"
                >
                  日
                </button>
                <button
                  type="button"
                  :class="{ active: trendGranularity === 'week' }"
                  @click="emit('update:trendGranularity', 'week')"
                >
                  周
                </button>
                <button
                  type="button"
                  :class="{ active: trendGranularity === 'month' }"
                  @click="emit('update:trendGranularity', 'month')"
                >
                  月
                </button>
              </div>
            </div>
          </div>

          <DualLineChart
            :points="trendPoints"
            :height="218"
            @select-point="(pt) => emit('drill', 'trend_point', { customTitle: `${pt.label} 新增趋势节点明细（线索 ${pt.leads} 人 / 公司 ${pt.companies} 家）`, overrideCount: pt.companies })"
          />
        </article>

        <article class="crm-card panel-card">
          <div class="panel-head">
            <div>
              <h2>线索来源</h2>
              <p class="panel-sub">按首次来源统计 · 合计 <strong class="tabular-nums">{{ overview.totalLeadsPersons.toLocaleString() }}</strong> 人</p>
            </div>
            <button type="button" class="link-more" @click="emit('switchTab', 'growth')">
              查看跨展会净新增 <ArrowRight :size="13" />
            </button>
          </div>

          <!-- 分段占比横条（对齐 PDF P3） -->
          <div class="stacked-bar" role="presentation">
            <button
              v-for="src in leadFirstSources"
              :key="src.key"
              type="button"
              class="sb-seg"
              :style="{ width: sourceWidthPct(src, leadFirstSources), backgroundColor: src.color }"
              :title="`${src.label}：${src.leadsCount.toLocaleString()} 人（${src.leadsShare}）`"
              @click="emit('drill', 'source_filter', { filterValue: src.key, overrideCount: src.leadsCount })"
            />
          </div>

          <div class="source-legend-grid">
            <button
              v-for="src in leadFirstSources"
              :key="src.key"
              type="button"
              class="src-item"
              @click="emit('drill', 'source_filter', { filterValue: src.key, overrideCount: src.leadsCount })"
            >
              <span class="src-swatch" :style="{ backgroundColor: src.color }" />
              <span class="src-label">{{ src.label }}</span>
              <strong class="tabular-nums">{{ src.leadsCount.toLocaleString() }}</strong>
              <span class="src-share tabular-nums">{{ src.leadsShare }}</span>
            </button>
          </div>
        </article>
      </div>

      <!-- 右列：客户跟进五阶段 + 注册与会员四并列 -->
      <div class="col-stack">
        <article class="crm-card panel-card">
          <div class="panel-head">
            <div>
              <h2>客户跟进阶段</h2>
              <p class="panel-sub">点击任意阶段查看负责人、最近有效沟通与下次计划</p>
            </div>
            <span class="total-tag tabular-nums">合计 {{ overview.totalCompanies.toLocaleString() }} 家</span>
          </div>

          <div class="stage-list">
            <button
              v-for="st in stageBreakdown"
              :key="st.stage"
              type="button"
              class="stage-row"
              @click="emit('drill', stageKeyToDrill[st.stage])"
            >
              <span class="st-name">{{ st.label }}</span>
              <div class="st-bar-track">
                <div
                  class="st-bar-fill"
                  :style="{ width: `${Math.max(st.count > 0 ? 3 : 0, Math.min(100, st.ratioPercent * 2.15))}%`, backgroundColor: st.color }"
                />
              </div>
              <strong class="st-count tabular-nums">{{ st.count.toLocaleString() }}</strong>
              <span class="st-pct tabular-nums">{{ st.shareText }}</span>
            </button>
          </div>
        </article>

        <article class="crm-card panel-card">
          <div class="panel-head">
            <div>
              <h2>注册与会员</h2>
              <p class="panel-sub">同一公司可符合多项状态，各项独立统计不叠加</p>
            </div>
            <button type="button" class="link-more" @click="emit('switchTab', 'follow_convert')">
              全链路与审核卡点 <ArrowRight :size="13" />
            </button>
          </div>

          <div class="reg-grid">
            <button
              v-for="rm in registerMembership"
              :key="rm.key"
              type="button"
              class="reg-cell"
              @click="emit('drill', regKeyToDrill[rm.key])"
            >
              <span class="rc-label">{{ rm.label }}</span>
              <div class="rc-num tabular-nums">
                <strong>{{ rm.count.toLocaleString() }}</strong>
                <span>家</span>
              </div>
              <span class="rc-sub">{{ rm.subHint }}</span>
            </button>
          </div>

          <!-- PDF P3 & P5 经典穿透故事线快捷入口 -->
          <div class="classic-story-banner">
            <div class="csb-text">
              <Sparkles :size="14" class="csb-icon" />
              <span>
                经典续费排查：点开
                <strong class="tabular-nums">{{ overview.expiringCount }} 家</strong>待续签付费公司，可立即筛出
                <strong class="tabular-nums">{{ overview.expiringZeroCommCount }} 家</strong>近 30 天未有效沟通客户并去 06 建群回访。
              </span>
            </div>
            <button
              type="button"
              class="crm-btn crm-btn-soft crm-btn-sm"
              @click="emit('drill', 'expiring_zero_comm', { defaultZeroComm: true })"
            >
              直接筛出 {{ overview.expiringZeroCommCount }} 家沉默待续签
              <ArrowRight :size="13" />
            </button>
          </div>
        </article>
      </div>
    </section>
  </div>
</template>

<style scoped>
.overview-root {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.five-kpi-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 14px;
}

.pending-strip {
  padding: 12px 18px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
}

.ps-title {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--crm-text-secondary);
  white-space: nowrap;
}

.ps-chips {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.ps-chip {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 30px;
  padding: 0 11px;
  border-radius: var(--crm-radius-pill);
  border: 1px solid var(--crm-border);
  background: var(--crm-bg-subtle);
  color: var(--crm-text-secondary);
  font-size: 12px;
  transition: border-color 0.15s, background 0.15s;
}

.ps-chip strong {
  color: var(--crm-ink);
  font-weight: 650;
}

.ps-chip:hover {
  border-color: var(--crm-brand-border);
  background: var(--crm-brand-soft);
}

.ps-chip.danger strong {
  color: var(--crm-danger);
}

.ps-chip.warning strong {
  color: var(--crm-warning);
}

.ps-chip.brand strong {
  color: var(--crm-brand-active);
}

.ps-chip.teal strong {
  color: var(--crm-teal);
}

.overview-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.06fr) minmax(0, 0.94fr);
  gap: 16px;
  align-items: start;
}

.col-stack {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

.panel-card {
  padding: 20px 22px;
}

.panel-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 16px;
  flex-wrap: wrap;
}

.panel-head h2 {
  font-size: 15.5px;
  font-weight: 650;
  color: var(--crm-ink);
}

.panel-sub {
  margin-top: 3px;
  font-size: 12px;
  color: var(--crm-text-muted);
}

.panel-sub em {
  font-style: normal;
  font-weight: 600;
}

.panel-sub em.up {
  color: var(--crm-teal);
}

.panel-sub em.down {
  color: var(--crm-danger);
}

.head-controls {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.legend-inline {
  display: inline-flex;
  align-items: center;
  gap: 12px;
  font-size: 12px;
  color: var(--crm-text-secondary);
}

.legend-inline span {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.lg-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  display: inline-block;
}

.lg-dot.orange {
  background: #ED6D1E;
}

.lg-dot.teal {
  background: #0F766E;
}

.mini-seg {
  display: inline-flex;
  background: var(--crm-bg-hover);
  padding: 2px;
  border-radius: 7px;
  gap: 2px;
}

.mini-seg button {
  border: 0;
  background: transparent;
  padding: 3px 9px;
  border-radius: 5px;
  font-size: 12px;
  color: var(--crm-text-muted);
}

.mini-seg button.active {
  background: #fff;
  color: var(--crm-ink);
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(23, 36, 52, 0.12);
}

.link-more {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border: 0;
  background: transparent;
  color: var(--crm-brand-active);
  font-size: 12.5px;
  font-weight: 550;
  padding: 3px 6px;
  border-radius: 6px;
}

.link-more:hover {
  background: var(--crm-brand-soft);
}

.total-tag {
  font-size: 12.5px;
  color: var(--crm-text-secondary);
  font-weight: 550;
  background: var(--crm-bg-subtle);
  padding: 4px 10px;
  border-radius: 7px;
  border: 1px solid var(--crm-divider);
}

.stacked-bar {
  width: 100%;
  height: 16px;
  border-radius: 6px;
  overflow: hidden;
  display: flex;
  gap: 2px;
  background: var(--crm-bg-hover);
  margin-bottom: 14px;
}

.sb-seg {
  height: 100%;
  border: 0;
  padding: 0;
  transition: opacity 0.15s;
}

.sb-seg:hover {
  opacity: 0.85;
}

.source-legend-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px 14px;
}

.src-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  border-radius: 8px;
  border: 1px solid transparent;
  background: var(--crm-bg-subtle);
  text-align: left;
  font-size: 12.5px;
  color: var(--crm-text);
  transition: border-color 0.15s, background 0.15s;
}

.src-item:hover {
  border-color: var(--crm-brand-border);
  background: var(--crm-brand-soft);
}

.src-swatch {
  width: 9px;
  height: 9px;
  border-radius: 2px;
  flex: none;
}

.src-label {
  color: var(--crm-text-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.src-item strong {
  margin-left: auto;
  color: var(--crm-ink);
  font-weight: 650;
}

.src-share {
  font-size: 11.5px;
  color: var(--crm-text-muted);
  min-width: 42px;
  text-align: right;
}

.stage-list {
  display: flex;
  flex-direction: column;
  gap: 11px;
}

.stage-row {
  display: grid;
  grid-template-columns: 54px minmax(0, 1fr) 62px 50px;
  align-items: center;
  gap: 12px;
  padding: 6px 8px;
  margin: 0 -8px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  text-align: left;
  transition: background 0.15s;
}

.stage-row:hover {
  background: var(--crm-bg-subtle);
}

.st-name {
  font-size: 13px;
  font-weight: 550;
  color: var(--crm-ink);
}

.st-bar-track {
  height: 12px;
  background: var(--crm-bg-hover);
  border-radius: 4px;
  overflow: hidden;
}

.st-bar-fill {
  height: 100%;
  border-radius: 4px;
  transition: width 0.28s ease;
}

.st-count {
  text-align: right;
  font-size: 13.5px;
  font-weight: 650;
  color: var(--crm-ink);
}

.st-pct {
  text-align: right;
  font-size: 12px;
  color: var(--crm-text-muted);
}

.reg-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
}

.reg-cell {
  padding: 13px 12px;
  border-radius: 10px;
  border: 1px solid var(--crm-divider);
  background: var(--crm-bg-subtle);
  text-align: left;
  display: flex;
  flex-direction: column;
  gap: 4px;
  transition: border-color 0.15s, background 0.15s;
}

.reg-cell:hover {
  border-color: var(--crm-teal-border);
  background: var(--crm-teal-soft);
}

.rc-label {
  font-size: 12px;
  color: var(--crm-text-secondary);
}

.rc-num {
  display: flex;
  align-items: baseline;
  gap: 3px;
}

.rc-num strong {
  font-size: 21px;
  font-weight: 650;
  color: var(--crm-teal);
  line-height: 1.25;
}

.rc-num span {
  font-size: 11.5px;
  color: var(--crm-text-muted);
}

.rc-sub {
  font-size: 11px;
  color: var(--crm-text-muted);
  line-height: 1.45;
}

.classic-story-banner {
  margin-top: 14px;
  padding: 11px 14px;
  border-radius: 10px;
  background: #FFF9F3;
  border: 1px solid var(--crm-brand-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.csb-text {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 12.5px;
  color: var(--crm-text);
  line-height: 1.5;
}

.csb-icon {
  color: var(--crm-brand);
  flex: none;
}

@media (max-width: 1260px) {
  .five-kpi-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .reg-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 1060px) {
  .overview-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
