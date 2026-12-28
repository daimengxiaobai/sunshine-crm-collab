<script setup lang="ts">
import {
  AlertCircle,
  ArrowUpRight,
  BadgeCheck,
  ChevronRight,
  ExternalLink,
  ShieldAlert,
  Store,
} from 'lucide-vue-next'
import { CrmEmptyState } from '../../../shared/ui'
import type {
  AuditBottleneckItem,
  DrilldownMetricKey,
  FollowUpStageItem,
  FullChainNode,
  HighValueRiskItem,
  RenewalHorizonBucket,
  TierBreakdownRow,
} from '../dashboardTypes'

defineProps<{
  stageBreakdown: FollowUpStageItem[]
  totalCompanies: number
  noNextStepCount: number
  zeroComm30dCount: number
  overdueCount: number
  fullChainNodes: FullChainNode[]
  auditBottlenecks: AuditBottleneckItem[]
  tierBreakdown: TierBreakdownRow[]
  renewalBuckets: RenewalHorizonBucket[]
  highValueRisks: HighValueRiskItem[]
  isAuditorView: boolean
}>()

const emit = defineEmits<{
  drill: [key: DrilldownMetricKey, options?: { filterValue?: string; overrideCount?: number }]
  openCompany: [companyId: string, sourceLabel?: string]
}>()

const stageKeyToDrill: Record<FollowUpStageItem['stage'], DrilldownMetricKey> = {
  following: 'following_companies',
  pending_first: 'pending_first',
  paused: 'paused_companies',
  closed: 'closed_companies',
  public_pool: 'public_pool_companies',
}

function tierBadgeClass(tier: string): string {
  return `tier-pill tier-${tier.toLowerCase()}`
}

function creditClass(grade: string): string {
  return `grade-pill grade-${grade.toLowerCase()}`
}
</script>

<template>
  <div class="fc-root">
    <!-- 1. 客户全链路状态总览（呼应 PDF P22 “黄家宝 · 客户全链路”） -->
    <section class="crm-card panel-card">
      <div class="panel-head">
        <div>
          <h2>客户全链路转化视图（按公司去重 · 状态独立记录）</h2>
          <p class="panel-sub">
            并列追踪注册、企业认证、体验/付费会员、店铺上线与双市场供求/解锁；同一公司可同时符合多项状态，点击任意节点查明细。
          </p>
        </div>
        <span class="crm-badge crm-badge-neutral">认证与店铺审核流在现有 SUNSHINE 平台后台</span>
      </div>

      <div class="chain-grid">
        <button
          v-for="(node, idx) in fullChainNodes"
          :key="node.key"
          type="button"
          class="chain-node"
          :class="node.tone"
          @click="emit('drill', node.drillKey, { overrideCount: node.count })"
        >
          <div class="cn-top">
            <span class="cn-step">0{{ idx + 1 }}</span>
            <span class="cn-lbl">{{ node.label }}</span>
          </div>
          <div class="cn-val tabular-nums">
            <strong>{{ node.count.toLocaleString() }}</strong>
            <span>家</span>
          </div>
          <span class="cn-sub">{{ node.subText }}</span>
        </button>
      </div>
    </section>

    <!-- 2. 左：五阶段分布与跟进质量诊断 | 右：企业认证三态 & 店铺上线双审核卡点 -->
    <section class="two-col">
      <article class="crm-card panel-card">
        <div class="panel-head">
          <div>
            <h2>跟进五阶段与跟进质量诊断</h2>
            <p class="panel-sub">核查无下一步、逾期未办及近 30 天 0 有效沟通（严格排除单向发信刷假活跃与同步异常）</p>
          </div>
          <span class="muted-tag tabular-nums">分母：{{ totalCompanies.toLocaleString() }} 家</span>
        </div>

        <div class="stage-bars">
          <button
            v-for="st in stageBreakdown"
            :key="st.stage"
            type="button"
            class="sb-row"
            @click="emit('drill', stageKeyToDrill[st.stage])"
          >
            <div class="sbr-info">
              <strong>{{ st.label }}</strong>
              <span>{{ st.desc }}</span>
            </div>
            <div class="sbr-bar">
              <div class="sbr-fill" :style="{ width: `${Math.max(st.count > 0 ? 3 : 0, Math.min(100, st.ratioPercent * 2.1))}%`, backgroundColor: st.color }" />
            </div>
            <div class="sbr-nums tabular-nums">
              <strong>{{ st.count.toLocaleString() }} 家</strong>
              <span>{{ st.shareText }}</span>
            </div>
          </button>
        </div>

        <div class="quality-cards">
          <button type="button" class="q-card warn" @click="emit('drill', 'no_next_step')">
            <span>无下一步计划</span>
            <strong class="tabular-nums">{{ noNextStepCount.toLocaleString() }} 家</strong>
            <em>跟进中但无待办/复查日</em>
          </button>
          <button type="button" class="q-card danger" @click="emit('drill', 'overdue_companies')">
            <span>逾期未跟进</span>
            <strong class="tabular-nums">{{ overdueCount.toLocaleString() }} 家</strong>
            <em>按公司去重统计</em>
          </button>
          <button type="button" class="q-card brand" @click="emit('drill', 'zero_comm_30d')">
            <span>近30天0有效沟通</span>
            <strong class="tabular-nums">{{ zeroComm30dCount.toLocaleString() }} 家</strong>
            <em>已豁免同步异常企业</em>
          </button>
        </div>
      </article>

      <article class="crm-card panel-card">
        <div class="panel-head">
          <div>
            <h2>企业认证三态 & 店铺上线双审核卡点</h2>
            <p class="panel-sub">
              区分「销售已提醒补件」「客户已重交待复审」「审核通过」与店铺上线，一眼定位卡在销售还是平台审核岗。
            </p>
          </div>
        </div>

        <div class="audit-stack">
          <button
            v-for="ab in auditBottlenecks"
            :key="ab.key"
            type="button"
            class="audit-row"
            @click="emit('drill', ab.drillKey, { overrideCount: ab.count })"
          >
            <div class="ar-icon" :class="ab.tone">
              <Store v-if="ab.category === '店铺上线'" :size="16" />
              <BadgeCheck v-else :size="16" />
            </div>
            <div class="ar-body">
              <div class="ar-top">
                <span class="ar-cat">{{ ab.category }}</span>
                <strong>{{ ab.label }}</strong>
              </div>
              <span class="ar-resp">当前责任归属：{{ ab.responsibility }}</span>
            </div>
            <div class="ar-right tabular-nums">
              <strong>{{ ab.count.toLocaleString() }} 家</strong>
              <ChevronRight :size="14" />
            </div>
          </button>
        </div>

        <div class="audit-note">
          <ExternalLink :size="13" />
          <span>审核审批流留在现有 SUNSHINE 平台后台；在明细中点开公司 360 档案即可一键直达对应企业审核链接。</span>
        </div>
      </article>
    </section>

    <!-- 3. 五档会员（Basic / Bronze / Silver / Gold / Diamond）使用成果与转化表 -->
    <section class="crm-card panel-card">
      <div class="panel-head">
        <div>
          <h2>五档会员体系使用成果与转化拆解</h2>
          <p class="panel-sub">
            对齐 SUNSHINE 前台五档会员（Basic ~ Diamond 邀约授牌），严格区分<strong>实付年费</strong>、<strong>3M/6M 赠送体验</strong>与<strong>再次赠送（单列不计续费）</strong>。
          </p>
        </div>
      </div>

      <div class="crm-table-wrap">
        <table class="crm-table">
          <thead>
            <tr>
              <th>会员等级</th>
              <th class="th-right">客户总数（家）</th>
              <th class="th-right">实付年费/升级</th>
              <th class="th-right">首期赠送体验</th>
              <th class="th-right">再次赠送（单列）</th>
              <th>权益使用均值</th>
              <th>有效询盘/回复成果</th>
              <th class="th-right">续签/转付费率</th>
              <th class="th-right">明细</th>
            </tr>
          </thead>
          <tbody class="tabular-nums">
            <tr v-for="row in tierBreakdown" :key="row.tier">
              <td>
                <span class="tier-pill" :class="row.badgeClass">{{ row.tierLabel }}</span>
              </td>
              <td class="td-right"><strong>{{ row.companiesCount.toLocaleString() }}</strong></td>
              <td class="td-right">{{ row.paidAnnualCount.toLocaleString() }}</td>
              <td class="td-right">{{ row.trialOrGiftCount.toLocaleString() }}</td>
              <td class="td-right">
                <span v-if="row.secondGiftCount > 0" class="crm-badge crm-badge-warning">{{ row.secondGiftCount }} 家</span>
                <span v-else class="muted">0</span>
              </td>
              <td class="muted">{{ row.avgQuotaUsageText }}</td>
              <td>{{ row.effectiveRepliesAvg }}</td>
              <td class="td-right">
                <strong class="rate-teal">{{ row.renewedOrConvertedRate }}</strong>
              </td>
              <td class="td-right">
                <button
                  type="button"
                  class="drill-link"
                  @click="emit('drill', 'tier_filter', { filterValue: row.tier, overrideCount: row.companiesCount })"
                >
                  查看 <ArrowUpRight :size="13" />
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- 4. 90 / 60 / 30 天续费梯队 + S/A 级高价值沉默流失预警（审核岗自动隐藏商业续费金额） -->
    <section class="crm-card panel-card">
      <div class="panel-head">
        <div>
          <h2>续费预警梯队（90/60/30天）与高价值流失风险名单</h2>
          <p class="panel-sub">
            提前 90 / 60 / 30 天分层预警到期付费会员，并结合 S/A 信用评估与活跃度三维度分离规则锁定高危沉默客户。
          </p>
        </div>
        <span class="crm-badge crm-badge-danger">
          <ShieldAlert :size="12" /> 点击公司直接打开 06 公司 360 档案
        </span>
      </div>

      <div class="horizon-grid">
        <button
          v-for="b in renewalBuckets"
          :key="b.key"
          type="button"
          class="horizon-card"
          :class="b.tone"
          @click="emit('drill', b.drillKey, { overrideCount: b.companiesCount })"
        >
          <span class="hc-lbl">{{ b.label }}</span>
          <div class="hc-main tabular-nums">
            <strong>{{ b.companiesCount.toLocaleString() }} 家</strong>
            <span v-if="!isAuditorView" class="hc-usd">≈ ${{ b.estimatedUsd.toLocaleString() }}</span>
          </div>
          <span class="hc-sub">其中近 30 天 0 有效沟通：{{ b.zeroCommCount }} 家</span>
        </button>
      </div>

      <div v-if="highValueRisks.length" class="risk-wrap crm-table-wrap">
        <table class="crm-table">
          <thead>
            <tr>
              <th>风险预警公司（点名开 360 档案）</th>
              <th>等级 / 信用评估</th>
              <th>负责人</th>
              <th>风险信号标签</th>
              <th>最近有效沟通</th>
              <th>组长核查建议</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="risk in highValueRisks" :key="risk.companyId">
              <td>
                <button
                  type="button"
                  class="comp-btn"
                  @click="emit('openCompany', risk.companyId, '高价值流失预警')"
                >
                  {{ risk.companyName }}
                </button>
                <div class="sub-line">{{ risk.country }} · 活跃度：{{ risk.activityLevel }}</div>
              </td>
              <td>
                <div class="badge-pair">
                  <span :class="tierBadgeClass(risk.tier)">{{ risk.tier }}</span>
                  <span :class="creditClass(risk.creditGrade)">{{ risk.creditGrade === 'Unrated' ? '待评' : `${risk.creditGrade} 级` }}</span>
                </div>
              </td>
              <td>{{ risk.ownerName }}</td>
              <td>
                <div class="tag-wrap">
                  <span v-for="tag in risk.riskTags" :key="tag" class="crm-badge crm-badge-danger">
                    <AlertCircle :size="11" /> {{ tag }}
                  </span>
                </div>
              </td>
              <td class="tabular-nums muted">{{ risk.lastEffectiveCommAt || '尚无实质回复' }}</td>
              <td class="hint-col">{{ risk.actionHint }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <CrmEmptyState
        v-else
        title="当前筛选范围内暂无高价值流失风险预警"
        description="所有高信用及在期付费客户状态正常（同步异常企业已自动豁免防误报）。"
      />
    </section>
  </div>
</template>

<style scoped>
.fc-root {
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

.muted-tag {
  font-size: 12px;
  color: var(--crm-text-muted);
  background: var(--crm-bg-subtle);
  padding: 4px 10px;
  border-radius: 7px;
  border: 1px solid var(--crm-divider);
}

.chain-grid {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 10px;
}

.chain-node {
  padding: 13px 12px;
  border-radius: 10px;
  border: 1px solid var(--crm-border);
  background: var(--crm-bg-subtle);
  text-align: left;
  display: flex;
  flex-direction: column;
  gap: 5px;
  transition: border-color 0.15s, background 0.15s;
}

.chain-node:hover {
  border-color: var(--crm-brand-border);
  background: var(--crm-brand-soft);
}

.cn-top {
  display: flex;
  align-items: center;
  gap: 6px;
}

.cn-step {
  font-family: var(--crm-font-mono);
  font-size: 10.5px;
  padding: 1px 5px;
  border-radius: 4px;
  background: #fff;
  border: 1px solid var(--crm-border);
  color: var(--crm-text-muted);
}

.cn-lbl {
  font-size: 12px;
  font-weight: 550;
  color: var(--crm-text-secondary);
}

.cn-val {
  display: flex;
  align-items: baseline;
  gap: 3px;
}

.cn-val strong {
  font-size: 20px;
  font-weight: 650;
  color: var(--crm-ink);
}

.chain-node.teal .cn-val strong {
  color: var(--crm-teal);
}

.chain-node.brand .cn-val strong {
  color: var(--crm-brand-active);
}

.chain-node.warning .cn-val strong {
  color: var(--crm-warning);
}

.cn-val span {
  font-size: 11.5px;
  color: var(--crm-text-muted);
}

.cn-sub {
  font-size: 11px;
  color: var(--crm-text-muted);
  line-height: 1.45;
}

.two-col {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
  align-items: start;
}

.stage-bars {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.sb-row {
  display: grid;
  grid-template-columns: 156px minmax(0, 1fr) 92px;
  align-items: center;
  gap: 12px;
  padding: 7px 8px;
  margin: 0 -8px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  text-align: left;
}

.sb-row:hover {
  background: var(--crm-bg-subtle);
}

.sbr-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.sbr-info strong {
  font-size: 13px;
  color: var(--crm-ink);
}

.sbr-info span {
  font-size: 11px;
  color: var(--crm-text-muted);
}

.sbr-bar {
  height: 10px;
  border-radius: 999px;
  background: var(--crm-bg-hover);
  overflow: hidden;
}

.sbr-fill {
  height: 100%;
  border-radius: 999px;
}

.sbr-nums {
  text-align: right;
  display: flex;
  flex-direction: column;
}

.sbr-nums strong {
  font-size: 13px;
  color: var(--crm-ink);
}

.sbr-nums span {
  font-size: 11.5px;
  color: var(--crm-text-muted);
}

.quality-cards {
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px solid var(--crm-divider);
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.q-card {
  padding: 11px 12px;
  border-radius: 9px;
  border: 1px solid var(--crm-divider);
  background: var(--crm-bg-subtle);
  text-align: left;
  display: flex;
  flex-direction: column;
  gap: 3px;
  transition: border-color 0.15s;
}

.q-card:hover {
  border-color: var(--crm-brand-border);
}

.q-card span {
  font-size: 12px;
  color: var(--crm-text-secondary);
}

.q-card strong {
  font-size: 18px;
  font-weight: 650;
}

.q-card.warn strong {
  color: var(--crm-warning);
}

.q-card.danger strong {
  color: var(--crm-danger);
}

.q-card.brand strong {
  color: var(--crm-brand-active);
}

.q-card em {
  font-style: normal;
  font-size: 11px;
  color: var(--crm-text-muted);
}

.audit-stack {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.audit-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  border-radius: 10px;
  border: 1px solid var(--crm-divider);
  background: var(--crm-bg-subtle);
  text-align: left;
  transition: border-color 0.15s, background 0.15s;
}

.audit-row:hover {
  border-color: var(--crm-brand-border);
  background: #fff;
}

.ar-icon {
  width: 34px;
  height: 34px;
  border-radius: 9px;
  display: grid;
  place-items: center;
  flex: none;
}

.ar-icon.danger {
  background: var(--crm-danger-soft);
  color: var(--crm-danger);
}

.ar-icon.warning {
  background: var(--crm-warning-soft);
  color: var(--crm-warning);
}

.ar-icon.teal {
  background: var(--crm-teal-soft);
  color: var(--crm-teal);
}

.ar-body {
  flex: 1;
  min-width: 0;
}

.ar-top {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
}

.ar-cat {
  font-size: 11px;
  padding: 1px 6px;
  border-radius: 4px;
  background: #fff;
  border: 1px solid var(--crm-border);
  color: var(--crm-text-secondary);
}

.ar-top strong {
  font-size: 13px;
  color: var(--crm-ink);
}

.ar-resp {
  display: block;
  margin-top: 3px;
  font-size: 11.5px;
  color: var(--crm-text-muted);
}

.ar-right {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--crm-ink);
  font-size: 14px;
}

.audit-note {
  margin-top: 12px;
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--crm-info-soft);
  color: var(--crm-info);
  font-size: 12px;
  display: flex;
  align-items: center;
  gap: 7px;
  line-height: 1.5;
}

.tier-pill,
.grade-pill {
  display: inline-flex;
  align-items: center;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 6px;
  font-size: 12px;
  white-space: nowrap;
}

.tier-diamond {
  color: #66588B;
  background: #F4F2F9;
}

.tier-gold {
  background: var(--crm-warning-soft);
  color: #865D21;
}

.tier-silver {
  background: var(--crm-bg-hover);
  color: #51647B;
}

.tier-bronze {
  background: #FBF2EB;
  color: #8B5734;
}

.tier-basic,
.tier-none,
.grade-unrated {
  background: var(--crm-bg-subtle);
  color: var(--crm-text-secondary);
}

.grade-s,
.grade-a {
  background: var(--crm-teal-soft);
  color: var(--crm-teal);
}

.grade-b {
  background: var(--crm-info-soft);
  color: var(--crm-info);
}

.grade-c {
  background: var(--crm-danger-soft);
  color: var(--crm-danger);
}

.th-right,
.td-right {
  text-align: right;
  white-space: nowrap;
}

.rate-teal {
  color: var(--crm-teal);
}

.muted {
  color: var(--crm-text-muted);
  font-size: 12px;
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

.horizon-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 18px;
}

.horizon-card {
  padding: 13px 14px;
  border-radius: 10px;
  border: 1px solid var(--crm-border);
  background: var(--crm-bg-subtle);
  text-align: left;
  display: flex;
  flex-direction: column;
  gap: 4px;
  transition: border-color 0.15s, background 0.15s;
}

.horizon-card:hover {
  border-color: var(--crm-brand-border);
  background: #fff;
}

.hc-lbl {
  font-size: 12px;
  color: var(--crm-text-secondary);
}

.hc-main {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.hc-main strong {
  font-size: 19px;
  font-weight: 650;
  color: var(--crm-ink);
}

.horizon-card.danger .hc-main strong {
  color: var(--crm-danger);
}

.horizon-card.warning .hc-main strong {
  color: var(--crm-warning);
}

.horizon-card.info .hc-main strong {
  color: var(--crm-info);
}

.hc-usd {
  font-size: 12px;
  color: var(--crm-text-secondary);
  font-weight: 550;
}

.hc-sub {
  font-size: 11.5px;
  color: var(--crm-text-muted);
}

.comp-btn {
  border: 0;
  background: transparent;
  padding: 0;
  font-weight: 650;
  color: var(--crm-ink);
  text-align: left;
}

.comp-btn:hover {
  color: var(--crm-brand-active);
  text-decoration: underline;
}

.sub-line {
  font-size: 11.5px;
  color: var(--crm-text-muted);
  margin-top: 2px;
}

.badge-pair {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.tag-wrap {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.hint-col {
  font-size: 12px;
  color: var(--crm-text-secondary);
  max-width: 240px;
}

@media (max-width: 1280px) {
  .chain-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .horizon-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 1080px) {
  .two-col {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
