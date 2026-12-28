<script setup lang="ts">
import { computed } from 'vue'
import { ArrowUpRight, HelpCircle, Lock, Sliders, TrendingUp } from 'lucide-vue-next'
import { CrmEmptyState } from '../../../shared/ui'
import type {
  DealPipelineStageRow,
  DrilldownMetricKey,
  LostReasonItem,
  ObservationConfig,
  StaffComparisonRow,
  WeeklyKpiItem,
} from '../dashboardTypes'

const props = defineProps<{
  weeklyKpis: WeeklyKpiItem[]
  staffRows: StaffComparisonRow[]
  dealPipeline: DealPipelineStageRow[]
  lostReasons: LostReasonItem[]
  observation: ObservationConfig
  isManagerView: boolean
  isSalesView: boolean
  isAuditorView: boolean
  currentUserName: string
}>()

const emit = defineEmits<{
  drill: [key: DrilldownMetricKey, options?: { customTitle?: string; overrideCount?: number }]
  openGlossary: []
}>()

const groups: ('销售执行' | '客户使用' | '付费结果')[] = ['销售执行', '客户使用', '付费结果']

const groupedKpis = computed(() =>
  groups.map((g) => ({
    name: g,
    desc:
      g === '销售执行'
        ? '核查响应速度、跟进闭环与资质补件推动'
        : g === '客户使用'
          ? '核查买家找货源与卖家有效发布激活成果'
          : '核查体验转首次付费与实付年费续签（纯赠送单列）',
    items: props.weeklyKpis.filter((k) => k.group === g),
  }))
)

const totalPipelineUsd = computed(() =>
  props.dealPipeline
    .filter((r) => !r.stage.includes('赢单'))
    .reduce((sum, r) => sum + r.estimatedUsd, 0)
)
</script>

<template>
  <div class="weekly-root">
    <!-- 顶部观察窗口提示条（响应 PDF P21 底注：工作时段、激活观察期与预警窗可配置） -->
    <section class="obs-banner crm-card">
      <div class="ob-left">
        <TrendingUp :size="15" class="ob-icon" />
        <span>
          主管周报口径（PDF P21）当前观察窗口：
          <strong>首次响应 {{ observation.firstResponseSlaHours }}h</strong> ·
          <strong>体验激活观察 {{ observation.activationWindowDays }} 天</strong> ·
          <strong>年费续签预警 {{ observation.renewalWindowDays }} 天</strong>
        </span>
      </div>
      <button type="button" class="crm-btn crm-btn-outline crm-btn-sm" @click="emit('openGlossary')">
        <Sliders :size="13" /> 调整观察窗口 & 口径说明
      </button>
    </section>

    <!-- 1. PDF P21 三大分组六项经营指标 -->
    <section v-for="grp in groupedKpis" :key="grp.name" class="group-block">
      <div class="gb-head">
        <h2>{{ grp.name }}</h2>
        <span>{{ grp.desc }}</span>
      </div>

      <div class="kpi-grid" :class="`cols-${grp.items.length}`">
        <article
          v-for="kpi in grp.items"
          :key="kpi.key"
          class="crm-card wk-card"
          role="button"
          tabindex="0"
          @click="emit('drill', kpi.drillKey, { customTitle: `${kpi.title} · 分子/分母与异常核查名单`, overrideCount: kpi.denominator })"
          @keydown.enter="emit('drill', kpi.drillKey, { customTitle: `${kpi.title} · 分子/分母与异常核查名单`, overrideCount: kpi.denominator })"
        >
          <div class="wk-top">
            <strong>{{ kpi.title }}</strong>
            <span class="wk-delta" :class="kpi.deltaPositive ? 'good' : 'bad'">{{ kpi.deltaText }}</span>
          </div>

          <div class="wk-value-row tabular-nums">
            <span class="wk-rate" :class="{ lower: kpi.isLowerBetter }">{{ kpi.rateText }}</span>
            <span class="wk-frac">
              分子 <strong>{{ kpi.numerator.toLocaleString() }}</strong> {{ kpi.numeratorUnit }}
              / 分母 <strong>{{ kpi.denominator.toLocaleString() }}</strong> {{ kpi.denominatorUnit }}
            </span>
          </div>

          <div class="wk-formula">{{ kpi.formulaText }}</div>

          <div class="wk-check">
            <HelpCircle :size="13" class="wk-q-icon" />
            <span><strong>主管重点核查：</strong>{{ kpi.managerQuestion }}</span>
          </div>

          <div class="wk-foot">
            <span class="wk-obs">{{ kpi.observationText }}</span>
            <span v-if="kpi.extraNote" class="wk-extra">{{ kpi.extraNote }}</span>
            <span class="wk-drill">查明细 <ArrowUpRight :size="12" /></span>
          </div>
        </article>
      </div>
    </section>

    <!-- 2. 团队与销售个人横向对比表（RBAC：主管/管理员看全组；业务员仅看本人自查；审核岗提示受限） -->
    <section class="crm-card panel-card">
      <div class="panel-head">
        <div>
          <h2>
            {{ isManagerView ? '团队与销售个人周报横向复盘' : isSalesView ? `个人经营指标自查（${currentUserName}）` : '审核视角受限说明' }}
          </h2>
          <p class="panel-sub">
            {{
              isManagerView
                ? '按负责人对比客户负载、逾期家数、执行及时率、体验转化与年费续签率（分母为 0 显示暂无数据）'
                : isSalesView
                  ? '根据权限规则（PDF P14），业务员仅展示本人名下业绩与执行达标情况，隐藏其他同事排名。'
                  : '审核岗仅关注企业资质与店铺审核积压，销售业绩对比与商业金额已按权限隐藏。'
            }}
          </p>
        </div>
        <span v-if="!isManagerView" class="crm-badge crm-badge-info">
          <Lock :size="12" /> RBAC 角色权限已生效
        </span>
      </div>

      <template v-if="!isAuditorView">
        <div v-if="staffRows.length" class="crm-table-wrap">
          <table class="crm-table">
            <thead>
              <tr>
                <th>负责人</th>
                <th class="th-right">客户总量（家）</th>
                <th class="th-right">在跟进（家）</th>
                <th class="th-right">逾期（家）</th>
                <th class="th-right">首次响应及时率</th>
                <th class="th-right">无下一步占比</th>
                <th class="th-right">驳回后补件率</th>
                <th class="th-right">体验激活率</th>
                <th class="th-right">体验转付费率</th>
                <th class="th-right">年费续费率</th>
                <th class="th-right">在途商机 (USD)</th>
              </tr>
            </thead>
            <tbody class="tabular-nums">
              <tr v-for="row in staffRows" :key="row.staffName">
                <td>
                  <strong>{{ row.staffName }}</strong>
                  <span class="role-sub">{{ row.roleLabel }}</span>
                </td>
                <td class="td-right">{{ row.activeCompanies.toLocaleString() }}</td>
                <td class="td-right">{{ row.followingCompanies.toLocaleString() }}</td>
                <td class="td-right">
                  <span :class="row.overdueCompanies > 15 ? 'txt-danger' : ''">{{ row.overdueCompanies }}</span>
                </td>
                <td class="td-right"><strong>{{ row.firstResponseRate }}</strong></td>
                <td class="td-right">{{ row.noNextStepRate }}</td>
                <td class="td-right">{{ row.resubmitRate }}</td>
                <td class="td-right">{{ row.trialActivationRate }}</td>
                <td class="td-right">{{ row.trialToPaidRate }}</td>
                <td class="td-right"><strong class="txt-teal">{{ row.annualRenewalRate }}</strong></td>
                <td class="td-right">${{ row.pipelineUsd.toLocaleString() }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <CrmEmptyState v-else title="暂无可展示的个人复盘记录" description="尝试重置负责人筛选条件。" />
      </template>

      <CrmEmptyState
        v-else
        title="审核岗视角已隐藏销售业绩排行与商业金额"
        description="按规划稿 P14 权限规范，平台审核岗聚焦企业资质复审与店铺上线审核；可切换顶部「跟进与全链路会员」查看双审核积压名单。"
      />
    </section>

    <!-- 3. 在途商机金额管道（USD）& 未成交/未续签原因复盘（审核岗隐藏） -->
    <section v-if="!isAuditorView" class="two-col">
      <article class="crm-card panel-card">
        <div class="panel-head">
          <div>
            <h2>在途商机阶段管道（USD）</h2>
            <p class="panel-sub">不含未成交商机；当前在途预估总额 <strong class="tabular-nums">${{ totalPipelineUsd.toLocaleString() }}</strong></p>
          </div>
          <button
            type="button"
            class="drill-link"
            @click="emit('drill', 'deal_pipeline', { customTitle: '在途商机与 PI 待核验企业名单' })"
          >
            查商机企业 <ArrowUpRight :size="13" />
          </button>
        </div>

        <div class="pipe-list">
          <div v-for="st in dealPipeline" :key="st.stage" class="pipe-row">
            <div class="pr-head">
              <strong>{{ st.stage }}</strong>
              <span class="tabular-nums">
                {{ st.companiesCount }} 家 · {{ st.dealsCount }} 笔 · <strong>${{ st.estimatedUsd.toLocaleString() }}</strong>
              </span>
            </div>
            <div class="pr-track">
              <div class="pr-fill" :style="{ width: `${Math.max(st.estimatedUsd > 0 ? 4 : 0, st.sharePercent)}%`, backgroundColor: st.color }" />
            </div>
          </div>
        </div>
      </article>

      <article class="crm-card panel-card">
        <div class="panel-head">
          <div>
            <h2>未成交 / 未续签原因复盘</h2>
            <p class="panel-sub">结合 06 商机未成交与会员未续原因登记，定位产品权益或辅导改进抓手</p>
          </div>
        </div>

        <div v-if="lostReasons.length" class="reason-list">
          <div v-for="(r, idx) in lostReasons" :key="r.reason" class="reason-row">
            <span class="r-rank">{{ idx + 1 }}</span>
            <span class="r-text">{{ r.reason }}</span>
            <strong class="r-cnt tabular-nums">{{ r.count }} 家</strong>
            <span class="r-pct tabular-nums">{{ r.shareText }}</span>
          </div>
        </div>
        <CrmEmptyState
          v-else
          title="当前沙盒暂无未成交/未续签原因记录"
          description="在 06 公司客户登记未成交原因后将在此自动汇总分布。"
        />
      </article>
    </section>
  </div>
</template>

<style scoped>
.weekly-root {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.obs-banner {
  padding: 12px 18px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  background: #FFFBF7;
  border-color: var(--crm-brand-border);
}

.ob-left {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12.5px;
  color: var(--crm-text);
}

.ob-icon {
  color: var(--crm-brand);
  flex: none;
}

.group-block {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.gb-head {
  display: flex;
  align-items: baseline;
  gap: 10px;
  flex-wrap: wrap;
}

.gb-head h2 {
  font-size: 15px;
  font-weight: 650;
  color: var(--crm-ink);
}

.gb-head span {
  font-size: 12px;
  color: var(--crm-text-muted);
}

.kpi-grid {
  display: grid;
  gap: 14px;
}

.kpi-grid.cols-3 {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

.kpi-grid.cols-2 {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.kpi-grid.cols-1 {
  grid-template-columns: minmax(0, 1fr);
}

.wk-card {
  padding: 18px 20px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  cursor: pointer;
  transition: border-color 0.15s, box-shadow 0.15s;
}

.wk-card:hover {
  border-color: var(--crm-brand-border);
  box-shadow: var(--crm-shadow-sm);
}

.wk-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.wk-top strong {
  font-size: 14.5px;
  color: var(--crm-ink);
}

.wk-delta {
  font-size: 11.5px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 999px;
}

.wk-delta.good {
  background: var(--crm-teal-soft);
  color: var(--crm-teal);
}

.wk-delta.bad {
  background: var(--crm-danger-soft);
  color: var(--crm-danger);
}

.wk-value-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.wk-rate {
  font-size: 26px;
  font-weight: 700;
  color: var(--crm-teal);
  line-height: 1.15;
}

.wk-rate.lower {
  color: var(--crm-brand-active);
}

.wk-frac {
  font-size: 12px;
  color: var(--crm-text-secondary);
}

.wk-frac strong {
  color: var(--crm-ink);
}

.wk-formula {
  font-size: 12px;
  color: var(--crm-text-muted);
  background: var(--crm-bg-subtle);
  padding: 7px 10px;
  border-radius: 7px;
  line-height: 1.5;
}

.wk-check {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  font-size: 12px;
  color: var(--crm-text-secondary);
  line-height: 1.5;
}

.wk-q-icon {
  color: var(--crm-brand);
  flex: none;
  margin-top: 2px;
}

.wk-foot {
  margin-top: auto;
  padding-top: 10px;
  border-top: 1px solid var(--crm-divider);
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 11.5px;
  color: var(--crm-text-muted);
}

.wk-extra {
  background: var(--crm-warning-soft);
  color: var(--crm-warning);
  padding: 1px 7px;
  border-radius: 5px;
}

.wk-drill {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  color: var(--crm-brand-active);
  font-weight: 600;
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

.role-sub {
  margin-left: 6px;
  font-size: 11.5px;
  color: var(--crm-text-muted);
}

.th-right,
.td-right {
  text-align: right;
  white-space: nowrap;
}

.txt-danger {
  color: var(--crm-danger);
  font-weight: 650;
}

.txt-teal {
  color: var(--crm-teal);
}

.two-col {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
  align-items: start;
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

.pipe-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.pipe-row {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.pr-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 12.5px;
}

.pr-head span {
  color: var(--crm-text-secondary);
}

.pr-track {
  height: 10px;
  border-radius: 999px;
  background: var(--crm-bg-hover);
  overflow: hidden;
}

.pr-fill {
  height: 100%;
  border-radius: 999px;
}

.reason-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.reason-row {
  display: grid;
  grid-template-columns: 24px minmax(0, 1fr) auto 52px;
  align-items: center;
  gap: 10px;
  padding: 9px 12px;
  border-radius: 8px;
  background: var(--crm-bg-subtle);
  font-size: 12.5px;
}

.r-rank {
  width: 22px;
  height: 22px;
  border-radius: 6px;
  background: #fff;
  border: 1px solid var(--crm-border);
  display: grid;
  place-items: center;
  font-size: 11.5px;
  font-weight: 650;
  color: var(--crm-text-secondary);
}

.r-text {
  color: var(--crm-ink);
}

.r-cnt {
  color: var(--crm-ink);
}

.r-pct {
  text-align: right;
  color: var(--crm-text-muted);
}

@media (max-width: 1180px) {
  .kpi-grid.cols-3 {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .two-col {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 820px) {
  .kpi-grid.cols-3,
  .kpi-grid.cols-2 {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
