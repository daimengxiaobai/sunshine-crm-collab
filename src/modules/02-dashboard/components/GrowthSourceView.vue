<script setup lang="ts">
import { ArrowUpRight, Info } from 'lucide-vue-next'
import DualLineChart from './DualLineChart.vue'
import { CrmEmptyState } from '../../../shared/ui'
import type {
  DistributionItem,
  DrilldownMetricKey,
  ExhibitionRoiRow,
  SourceDimension,
  TrendGranularity,
  TrendPoint,
} from '../dashboardTypes'

defineProps<{
  trendGranularity: TrendGranularity
  trendPoints: TrendPoint[]
  trendSummary: {
    leadsTotal: number
    prevLeadsTotal: number
    leadsDelta: { text: string; positive: boolean }
    companiesTotal: number
    prevCompaniesTotal: number
    companiesDelta: { text: string; positive: boolean }
  }
  sourceDimension: SourceDimension
  distributionItems: DistributionItem[]
  exhibitionRoiRows: ExhibitionRoiRow[]
}>()

const emit = defineEmits<{
  'update:trendGranularity': [val: TrendGranularity]
  'update:sourceDimension': [val: SourceDimension]
  drill: [key: DrilldownMetricKey, options?: { customTitle?: string; filterValue?: string; overrideCount?: number }]
}>()

const dimTabs: { key: SourceDimension; label: string }[] = [
  { key: 'source', label: '首次来源' },
  { key: 'country', label: '国家/地区' },
  { key: 'material', label: '主营品类' },
  { key: 'companyType', label: '客户类型' },
]

function barPct(val: number, items: DistributionItem[], key: 'leadsCount' | 'companiesCount'): string {
  const max = Math.max(1, ...items.map((i) => i[key]))
  return `${Math.max(val > 0 ? 4 : 0, Math.round((val / max) * 100))}%`
}
</script>

<template>
  <div class="growth-root">
    <!-- 1. 全宽双折线趋势 + 环比上周期对比卡 -->
    <section class="crm-card panel-card">
      <div class="panel-head">
        <div>
          <h2>新增线索（人）vs 新增公司（家）周期趋势</h2>
          <p class="panel-sub">严格按首次建档时间统计新增量；双口径同图对比、绝不相加，支持与上个同长度周期环比</p>
        </div>
        <div class="mini-seg" role="group" aria-label="时间粒度">
          <button type="button" :class="{ active: trendGranularity === 'day' }" @click="emit('update:trendGranularity', 'day')">按日对比</button>
          <button type="button" :class="{ active: trendGranularity === 'week' }" @click="emit('update:trendGranularity', 'week')">按周对比</button>
          <button type="button" :class="{ active: trendGranularity === 'month' }" @click="emit('update:trendGranularity', 'month')">按月对比</button>
        </div>
      </div>

      <div class="summary-strip">
        <div class="sum-box">
          <span class="sum-lbl"><i class="dot orange" /> 本期新增线索（按个人主档）</span>
          <div class="sum-val tabular-nums">
            <strong>{{ trendSummary.leadsTotal.toLocaleString() }}</strong>
            <span>人</span>
            <em :class="trendSummary.leadsDelta.positive ? 'up' : 'down'">环比 {{ trendSummary.leadsDelta.text }}</em>
          </div>
          <span class="sum-prev tabular-nums">上个同长度周期：{{ trendSummary.prevLeadsTotal.toLocaleString() }} 人</span>
        </div>

        <div class="sum-box">
          <span class="sum-lbl"><i class="dot teal" /> 本期新增公司（按企业主档去重）</span>
          <div class="sum-val tabular-nums">
            <strong>{{ trendSummary.companiesTotal.toLocaleString() }}</strong>
            <span>家</span>
            <em :class="trendSummary.companiesDelta.positive ? 'up' : 'down'">环比 {{ trendSummary.companiesDelta.text }}</em>
          </div>
          <span class="sum-prev tabular-nums">上个同长度周期：{{ trendSummary.prevCompaniesTotal.toLocaleString() }} 家</span>
        </div>
      </div>

      <DualLineChart
        :points="trendPoints"
        :height="248"
        @select-point="(pt) => emit('drill', 'trend_point', { customTitle: `${pt.label} 新增建档明细（线索 ${pt.leads} 人 / 公司 ${pt.companies} 家）`, overrideCount: pt.companies })"
      />
    </section>

    <!-- 2. 多维度来源分布（首次来源 / 国家 / 主营品类 / 客户类型） -->
    <section class="crm-card panel-card">
      <div class="panel-head">
        <div>
          <h2>多维度结构分布（线索人数与公司家数分列）</h2>
          <p class="panel-sub">点击任意行可下钻查明该维度的具体名单</p>
        </div>
        <div class="mini-seg">
          <button
            v-for="tab in dimTabs"
            :key="tab.key"
            type="button"
            :class="{ active: sourceDimension === tab.key }"
            @click="emit('update:sourceDimension', tab.key)"
          >
            {{ tab.label }}
          </button>
        </div>
      </div>

      <div v-if="distributionItems.length" class="dist-table-wrap crm-table-wrap">
        <table class="crm-table dist-table">
          <thead>
            <tr>
              <th>维度名称</th>
              <th>线索量（人 · 占比）</th>
              <th>公司客户量（家 · 占比）</th>
              <th>归因备注</th>
              <th class="th-right">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in distributionItems" :key="item.key">
              <td>
                <div class="dim-name-cell">
                  <span class="swatch" :style="{ backgroundColor: item.color }" />
                  <strong>{{ item.label }}</strong>
                </div>
              </td>
              <td>
                <div class="bar-metric">
                  <div class="bm-top tabular-nums">
                    <strong>{{ item.leadsCount.toLocaleString() }} 人</strong>
                    <span>{{ item.leadsShare }}</span>
                  </div>
                  <div class="bm-track">
                    <div class="bm-fill orange" :style="{ width: barPct(item.leadsCount, distributionItems, 'leadsCount') }" />
                  </div>
                </div>
              </td>
              <td>
                <div class="bar-metric">
                  <div class="bm-top tabular-nums">
                    <strong>{{ item.companiesCount.toLocaleString() }} 家</strong>
                    <span>{{ item.companiesShare }}</span>
                  </div>
                  <div class="bm-track">
                    <div class="bm-fill teal" :style="{ width: barPct(item.companiesCount, distributionItems, 'companiesCount') }" />
                  </div>
                </div>
              </td>
              <td class="hint-cell">{{ item.extraHint || '按首次归因维度去重统计' }}</td>
              <td class="td-right">
                <button
                  type="button"
                  class="drill-link"
                  @click="emit('drill', 'source_filter', { filterValue: item.key, overrideCount: item.leadsCount || item.companiesCount })"
                >
                  查明细 <ArrowUpRight :size="13" />
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <CrmEmptyState v-else title="当前筛选条件下暂无分布数据" description="尝试放宽上方筛选条件或切换全景经营演示模式查看完整结构。" />
    </section>

    <!-- 3. 展会 ROI 与跨展会老客重复接触专项拆解（落实 PDF P9 & P11 底注） -->
    <section class="crm-card panel-card">
      <div class="panel-head">
        <div>
          <h2>展会场次 ROI 与跨展会重复接触拆解</h2>
          <p class="panel-sub">
            同一家公司参加两场展会均保留两次接触记录，但<strong>只有首次建档场次计入净新增公司数</strong>，老客跨展重复接触单列统计。
          </p>
        </div>
        <span class="crm-badge crm-badge-teal">
          <Info :size="12" /> PDF P11 跨展会净新增口径
        </span>
      </div>

      <div v-if="exhibitionRoiRows.length" class="crm-table-wrap">
        <table class="crm-table">
          <thead>
            <tr>
              <th>展会场次</th>
              <th>时间 / 地点</th>
              <th class="th-right">采集名片（人）</th>
              <th class="th-right">触达公司合计（家）</th>
              <th class="th-right">首次建档净新增（家）</th>
              <th class="th-right">跨展会重复接触（家）</th>
              <th class="th-right">后续注册（家）</th>
              <th class="th-right">付费转化（家 · 净新增率）</th>
              <th class="th-right">明细</th>
            </tr>
          </thead>
          <tbody class="tabular-nums">
            <tr v-for="row in exhibitionRoiRows" :key="row.exhibition">
              <td><strong>{{ row.exhibition }}</strong></td>
              <td class="muted">{{ row.period }} · {{ row.location }}</td>
              <td class="td-right">{{ row.cardsCollectedPersons.toLocaleString() }}</td>
              <td class="td-right"><strong>{{ row.totalCompaniesTouched.toLocaleString() }}</strong></td>
              <td class="td-right">
                <span class="crm-badge crm-badge-teal">{{ row.netNewCompanies.toLocaleString() }} 家</span>
              </td>
              <td class="td-right">
                <span class="crm-badge crm-badge-warning">{{ row.repeatContactCompanies.toLocaleString() }} 家</span>
              </td>
              <td class="td-right">{{ row.registeredCompanies.toLocaleString() }}</td>
              <td class="td-right">
                <strong>{{ row.paidConvertedCompanies.toLocaleString() }}</strong>
                <span class="rate-sub">({{ row.conversionRate }})</span>
              </td>
              <td class="td-right">
                <button
                  type="button"
                  class="drill-link"
                  @click="emit('drill', 'exhibition_filter', { filterValue: row.exhibition, overrideCount: row.totalCompaniesTouched })"
                >
                  查企业 <ArrowUpRight :size="13" />
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <CrmEmptyState v-else title="当前筛选范围暂无展会记录" description="请清除展会/国家筛选条件或切换到全景演示模式查看全部国际再生资源展会表现。" />
    </section>
  </div>
</template>

<style scoped>
.growth-root {
  display: flex;
  flex-direction: column;
  gap: 16px;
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

.mini-seg {
  display: inline-flex;
  background: var(--crm-bg-hover);
  padding: 3px;
  border-radius: 8px;
  gap: 2px;
}

.mini-seg button {
  border: 0;
  background: transparent;
  padding: 5px 11px;
  border-radius: 6px;
  font-size: 12px;
  color: var(--crm-text-muted);
}

.mini-seg button.active {
  background: #fff;
  color: var(--crm-ink);
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(23, 36, 52, 0.12);
}

.summary-strip {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 14px;
}

.sum-box {
  padding: 13px 16px;
  border-radius: 10px;
  background: var(--crm-bg-subtle);
  border: 1px solid var(--crm-divider);
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.sum-lbl {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--crm-text-secondary);
}

.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}

.dot.orange {
  background: #ED6D1E;
}

.dot.teal {
  background: #0F766E;
}

.sum-val {
  display: flex;
  align-items: baseline;
  gap: 6px;
}

.sum-val strong {
  font-size: 22px;
  color: var(--crm-ink);
  font-weight: 650;
}

.sum-val span {
  font-size: 12px;
  color: var(--crm-text-muted);
}

.sum-val em {
  margin-left: auto;
  font-style: normal;
  font-size: 12px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 999px;
}

.sum-val em.up {
  background: var(--crm-teal-soft);
  color: var(--crm-teal);
}

.sum-val em.down {
  background: var(--crm-danger-soft);
  color: var(--crm-danger);
}

.sum-prev {
  font-size: 11.5px;
  color: var(--crm-text-muted);
}

.dim-name-cell {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.swatch {
  width: 9px;
  height: 9px;
  border-radius: 2px;
  flex: none;
}

.bar-metric {
  min-width: 150px;
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.bm-top {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
}

.bm-top span {
  color: var(--crm-text-muted);
}

.bm-track {
  height: 7px;
  border-radius: 999px;
  background: var(--crm-bg-hover);
  overflow: hidden;
}

.bm-fill {
  height: 100%;
  border-radius: 999px;
}

.bm-fill.orange {
  background: #ED6D1E;
}

.bm-fill.teal {
  background: #0F766E;
}

.hint-cell,
.muted {
  font-size: 12px;
  color: var(--crm-text-muted);
}

.th-right,
.td-right {
  text-align: right;
  white-space: nowrap;
}

.rate-sub {
  font-size: 12px;
  color: var(--crm-text-muted);
  margin-left: 4px;
}

.drill-link {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  border: 0;
  background: transparent;
  color: var(--crm-brand-active);
  font-size: 12.5px;
  font-weight: 550;
  padding: 4px 6px;
  border-radius: 6px;
}

.drill-link:hover {
  background: var(--crm-brand-soft);
}

@media (max-width: 960px) {
  .summary-strip {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
