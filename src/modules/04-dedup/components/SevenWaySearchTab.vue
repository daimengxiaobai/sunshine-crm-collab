<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  AlertTriangle,
  Building2,
  EyeOff,
  ExternalLink,
  Globe,
  Info,
  Mail,
  Phone,
  Search,
  Share2,
  ShieldAlert,
  User,
  Users,
  X,
} from 'lucide-vue-next'
import { CrmEmptyState } from '../../../shared/ui'
import type { QueryFieldType } from '../dedupTypes'
import { formatMaskedValue } from '../dedupUtils'
import { useDedupStore } from '../useDedupStore'

const emit = defineEmits<{
  (e: 'go-tab', tab: 'import' | 'verify' | 'exhibition' | 'merge' | 'blacklist'): void
}>()

const { crm, runSevenWaySearch } = useDedupStore()

const queryType = ref<QueryFieldType>('all')
const keyword = ref('')
const poolFilter = ref<'both' | 'company' | 'lead'>('both')

const queryOptions: { key: QueryFieldType; label: string; placeholder: string }[] = [
  { key: 'all', label: '全部七类', placeholder: '输入公司名、邮箱、后缀、姓名、电话/WA、社媒或旧编号（如 meridian / @cedarmetals.com / CUS-2026-0244）...' },
  { key: 'company', label: '公司名', placeholder: '支持中英文公司名、去尾缀核心词（如 Meridian Plastics、Cedar、Apex）...' },
  { key: 'email', label: '邮箱', placeholder: '输入完整或局部邮箱（如 ella.park@meridianplastics.com、ava.kim）...' },
  { key: 'email_domain', label: '邮箱后缀', placeholder: '输入企业域名或 @后缀（如 @cedarmetals.com、meridianplastics.com）...' },
  { key: 'name', label: '姓名', placeholder: '输入联系人或线索姓名（如 Ella Park、Lukas、Mia Chen、Leo Cruz）...' },
  { key: 'phone', label: '电话', placeholder: '输入电话或 WhatsApp 号段（如 713、404-555、+971）...' },
  { key: 'social', label: '社媒', placeholder: '输入 LinkedIn / WhatsApp 账号或社媒链接片段（如 LinkedIn、SummitCopperMX）...' },
]

const currentOption = computed(
  () => queryOptions.find((o) => o.key === queryType.value) || queryOptions[0]
)

const quickPresets = [
  { label: 'Meridian（跨展会老客）', type: 'company' as QueryFieldType, q: 'Meridian' },
  { label: '@cedarmetals.com（含个人退订）', type: 'email_domain' as QueryFieldType, q: '@cedarmetals.com' },
  { label: '+1-713（电话脱敏测试）', type: 'phone' as QueryFieldType, q: '713' },
  { label: 'LinkedIn（社媒检索）', type: 'social' as QueryFieldType, q: 'LinkedIn' },
  { label: 'Shadow Alloys（整企黑名单）', type: 'company' as QueryFieldType, q: 'Shadow Alloys' },
  { label: 'CUS-2026-0244（已合并旧编号反查）', type: 'all' as QueryFieldType, q: 'CUS-2026-0244' },
]

function applyPreset(p: { type: QueryFieldType; q: string }) {
  queryType.value = p.type
  keyword.value = p.q
}

const searchResult = computed(() => runSevenWaySearch(keyword.value, queryType.value))

const visibleCompanies = computed(() =>
  poolFilter.value === 'lead' ? [] : searchResult.value.companyHits
)
const visibleLeads = computed(() =>
  poolFilter.value === 'company' ? [] : searchResult.value.leadHits
)

const totalVisibleCount = computed(
  () => visibleCompanies.value.length + visibleLeads.value.length
)

const roleScopeTip = computed(() => {
  const u = crm.currentUser.value
  if (u.role === 'manager' || u.role === 'admin') {
    return `当前视角：${u.name}（${u.roleLabel}）· 可查阅全团队明文联系方式与归属`
  }
  if (u.role === 'auditor') {
    return `当前视角：${u.name}（审核专员）· 仅查阅审批与风控资料，不可认领或外联`
  }
  return `当前视角：${u.name}（业务员）· 本人负责客户显示明文，公海未认领及他人私海联系方式自动脱敏保护`
})
</script>

<template>
  <section class="dedup-search-wrap">
    <!-- 顶部查询控制卡 -->
    <div class="crm-card search-panel">
      <div class="sp-top-row">
        <div class="query-type-pills" role="tablist" aria-label="七类查重维度">
          <button
            v-for="opt in queryOptions"
            :key="opt.key"
            type="button"
            class="qt-pill"
            :class="{ active: queryType === opt.key }"
            @click="queryType = opt.key"
          >
            {{ opt.label }}
          </button>
        </div>
        <span class="role-hint-pill">
          <EyeOff v-if="crm.currentUser.value.role === 'sales'" :size="13" />
          <Info v-else :size="13" />
          {{ roleScopeTip }}
        </span>
      </div>

      <div class="sp-input-row">
        <div class="search-input-box">
          <Search :size="16" class="sib-icon" />
          <input
            v-model="keyword"
            type="text"
            class="crm-input sib-field"
            :placeholder="currentOption.placeholder"
          />
          <button
            v-if="keyword"
            type="button"
            class="sib-clear"
            aria-label="清空搜索"
            @click="keyword = ''"
          >
            <X :size="14" />
          </button>
        </div>

        <div class="pool-switch">
          <button
            type="button"
            class="crm-btn crm-btn-sm"
            :class="poolFilter === 'both' ? 'crm-btn-soft' : 'crm-btn-outline'"
            @click="poolFilter = 'both'"
          >
            双库同查
          </button>
          <button
            type="button"
            class="crm-btn crm-btn-sm"
            :class="poolFilter === 'company' ? 'crm-btn-soft' : 'crm-btn-outline'"
            @click="poolFilter = 'company'"
          >
            仅 06 公司 ({{ searchResult.companyHits.length }} 家)
          </button>
          <button
            type="button"
            class="crm-btn crm-btn-sm"
            :class="poolFilter === 'lead' ? 'crm-btn-soft' : 'crm-btn-outline'"
            @click="poolFilter = 'lead'"
          >
            仅 05 线索 ({{ searchResult.leadHits.length }} 人)
          </button>
        </div>
      </div>

      <div class="preset-bar">
        <span class="preset-label">快捷查重示例：</span>
        <button
          v-for="p in quickPresets"
          :key="p.label"
          type="button"
          class="preset-chip"
          @click="applyPreset(p)"
        >
          {{ p.label }}
        </button>
      </div>
    </div>

    <!-- 旧编号合并溯源命中提示 -->
    <div v-if="searchResult.shadowCodeHit" class="shadow-hit-banner crm-card">
      <div class="shb-left">
        <span class="crm-badge crm-badge-info">已合并副本编号溯源命中</span>
        <strong>原编号 {{ searchResult.shadowCodeHit.oldCode }}（{{ searchResult.shadowCodeHit.oldName }}）</strong>
        <span>
          已于 {{ searchResult.shadowCodeHit.mergedAt }} 合并至保留主档
          <b>{{ searchResult.shadowCodeHit.masterCode }} · {{ searchResult.shadowCodeHit.masterName }}</b>
          （看板已剔除该副本计数）
        </span>
      </div>
      <div class="shb-actions">
        <button
          v-if="searchResult.shadowCodeHit.targetKind === 'company'"
          type="button"
          class="crm-btn crm-btn-sm crm-btn-primary"
          @click="crm.openCompanyDrawer(searchResult.shadowCodeHit.masterId)"
        >
          打开主档 360 档案
        </button>
        <button
          type="button"
          class="crm-btn crm-btn-sm crm-btn-outline"
          @click="emit('go-tab', 'merge')"
        >
          查看合并审计日志
        </button>
      </div>
    </div>

    <!-- 双主档独立计数铁律提醒栏 -->
    <div class="dual-count-strip">
      <div class="dcs-metrics tabular-nums">
        <span class="dcs-pill company">
          <Building2 :size="14" />
          06 公司客户命中 <strong>{{ searchResult.companyHits.length }}</strong> 家
        </span>
        <span class="dcs-sep">·</span>
        <span class="dcs-pill lead">
          <Users :size="14" />
          05 线索库命中 <strong>{{ searchResult.leadHits.length }}</strong> 人
        </span>
      </div>
      <span class="dcs-rule-note">
        口径铁律：05 线索按「人」去重、06 公司按「家」去重，双主档严格独立展示，绝不相加。
      </span>
    </div>

    <!-- 空状态 -->
    <div v-if="totalVisibleCount === 0" class="crm-card">
      <CrmEmptyState
        title="未在 05 线索库或 06 公司客户库中命中匹配记录"
        description="该客户或联系人当前未建档，可前往「录入与导入查重」进行标准化清洗后安全新增入库。"
      >
        <template #actions>
          <button type="button" class="crm-btn crm-btn-primary" @click="emit('go-tab', 'import')">
            前往录入查重清洗
          </button>
          <button type="button" class="crm-btn crm-btn-outline" @click="keyword = ''">
            清空条件查看全库索引
          </button>
        </template>
      </CrmEmptyState>
    </div>

    <!-- 06 公司客户命中结果表 -->
    <div v-if="visibleCompanies.length > 0" class="crm-card result-card">
      <div class="rc-header">
        <div class="rc-title">
          <Building2 :size="16" class="rc-icon brand" />
          <h3>06 公司客户库命中结果</h3>
          <span class="crm-badge crm-badge-brand tabular-nums">{{ visibleCompanies.length }} 家</span>
        </div>
        <span class="rc-sub">点击公司名称可一键滑出 360 深度客户档案抽屉</span>
      </div>

      <div class="crm-table-wrap">
        <table class="crm-table">
          <thead>
            <tr>
              <th>公司主体 / 编号</th>
              <th>命中字段与线索提示</th>
              <th>联系人与联系方式（按角色脱敏）</th>
              <th>原始首次来源（锁死）</th>
              <th>当前负责人 / 归属</th>
              <th>风险与状态</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="hit in visibleCompanies" :key="hit.uid" :class="{ 'row-blacklisted': hit.isBlacklisted }">
              <td>
                <div class="comp-cell">
                  <button
                    type="button"
                    class="comp-link"
                    @click="hit.companyId && crm.openCompanyDrawer(hit.companyId)"
                  >
                    {{ hit.companyName }}
                    <ExternalLink :size="12" />
                  </button>
                  <div class="cell-meta tabular-nums">
                    <span>{{ hit.code }}</span>
                    <span>·</span>
                    <span>{{ hit.country }}</span>
                  </div>
                  <div v-if="hit.shadowMergedNote" class="shadow-mini-note">
                    {{ hit.shadowMergedNote }}
                  </div>
                </div>
              </td>

              <td>
                <div class="matched-tags">
                  <span
                    v-for="(tag, idx) in hit.matchedFields"
                    :key="idx"
                    class="crm-badge"
                    :class="tag.field === 'shadow_code' ? 'crm-badge-info' : 'crm-badge-teal'"
                  >
                    {{ tag.label }}：{{ tag.snippet }}
                  </span>
                </div>
              </td>

              <td>
                <div class="contact-box">
                  <div class="cb-name">
                    <User :size="13" />
                    <strong>{{ hit.contactName }}</strong>
                    <span v-if="hit.isMasked" class="crm-badge crm-badge-neutral">已脱敏</span>
                  </div>
                  <div class="cb-line">
                    <Mail :size="12" />
                    <span>{{ formatMaskedValue(hit.email, hit.isMasked) }}</span>
                  </div>
                  <div class="cb-line tabular-nums">
                    <Phone :size="12" />
                    <span>{{ formatMaskedValue(hit.phone, hit.isMasked) }}</span>
                  </div>
                  <div v-if="hit.socialMedia || hit.website" class="cb-line">
                    <Share2 v-if="hit.socialMedia" :size="12" />
                    <Globe v-else :size="12" />
                    <span class="truncate-line">{{ hit.socialMedia || hit.website }}</span>
                  </div>
                </div>
              </td>

              <td>
                <div class="source-cell">
                  <span class="crm-badge crm-badge-neutral">{{ hit.firstSource }}</span>
                  <span v-if="hit.firstExhibitionLabel" class="source-detail">
                    {{ hit.firstExhibitionLabel }}
                  </span>
                </div>
              </td>

              <td>
                <span v-if="hit.ownerName" class="owner-pill">{{ hit.ownerName }}</span>
                <span v-else class="crm-badge crm-badge-warning">公海 · 未认领</span>
              </td>

              <td>
                <div class="status-stack">
                  <span v-if="hit.isBlacklisted" class="crm-badge crm-badge-danger">
                    <ShieldAlert :size="12" />
                    整企禁联黑名单
                  </span>
                  <span v-else-if="hit.mailStatus === 'unsubscribed'" class="crm-badge crm-badge-warning">
                    <AlertTriangle :size="12" />
                    个人邮箱退订
                  </span>
                  <span v-else class="crm-badge crm-badge-success">正常可跟进</span>
                </div>
              </td>

              <td>
                <div class="action-col">
                  <button
                    type="button"
                    class="crm-btn crm-btn-sm crm-btn-outline"
                    @click="hit.companyId && crm.openCompanyDrawer(hit.companyId)"
                  >
                    360 档案
                  </button>
                  <button
                    v-if="!hit.ownerName && !hit.isBlacklisted && crm.currentUser.value.role !== 'auditor'"
                    type="button"
                    class="crm-btn crm-btn-sm crm-btn-soft"
                    @click="hit.companyId && crm.claimCompanyFromPool(hit.companyId)"
                  >
                    公海认领
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- 05 线索库命中结果表 -->
    <div v-if="visibleLeads.length > 0" class="crm-card result-card">
      <div class="rc-header">
        <div class="rc-title">
          <Users :size="16" class="rc-icon teal" />
          <h3>05 线索库命中结果（按人去重）</h3>
          <span class="crm-badge crm-badge-teal tabular-nums">{{ visibleLeads.length }} 人</span>
        </div>
        <span class="rc-sub">已转化线索保留溯源记录，未认领公海线索对普通销售自动脱敏</span>
      </div>

      <div class="crm-table-wrap">
        <table class="crm-table">
          <thead>
            <tr>
              <th>线索姓名 / 编号</th>
              <th>所属公司</th>
              <th>命中字段</th>
              <th>联系方式（按角色脱敏）</th>
              <th>原始首次来源</th>
              <th>当前负责人</th>
              <th>邮件与转化状态</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="hit in visibleLeads" :key="hit.uid">
              <td>
                <div class="comp-cell">
                  <strong>{{ hit.contactName }}</strong>
                  <div class="cell-meta tabular-nums">
                    <span>{{ hit.code }}</span>
                    <span>·</span>
                    <span>{{ hit.contactTitle || '线索联系人' }}</span>
                  </div>
                </div>
              </td>
              <td>
                <button
                  v-if="hit.companyId"
                  type="button"
                  class="comp-link"
                  @click="crm.openCompanyDrawer(hit.companyId)"
                >
                  {{ hit.companyName }}
                  <ExternalLink :size="12" />
                </button>
                <span v-else class="plain-company">{{ hit.companyName }}</span>
                <div class="cell-meta">{{ hit.country }}</div>
              </td>
              <td>
                <div class="matched-tags">
                  <span
                    v-for="(tag, idx) in hit.matchedFields"
                    :key="idx"
                    class="crm-badge crm-badge-brand"
                  >
                    {{ tag.label }}：{{ tag.snippet }}
                  </span>
                </div>
              </td>
              <td>
                <div class="contact-box">
                  <div class="cb-line">
                    <Mail :size="12" />
                    <span>{{ formatMaskedValue(hit.email, hit.isMasked) }}</span>
                    <span v-if="hit.isMasked" class="crm-badge crm-badge-neutral">脱敏</span>
                  </div>
                  <div class="cb-line tabular-nums">
                    <Phone :size="12" />
                    <span>{{ formatMaskedValue(hit.phone, hit.isMasked) }}</span>
                  </div>
                  <div v-if="hit.socialMedia" class="cb-line">
                    <Share2 :size="12" />
                    <span class="truncate-line">{{ hit.socialMedia }}</span>
                  </div>
                </div>
              </td>
              <td>
                <span class="crm-badge crm-badge-neutral">{{ hit.firstSource }}</span>
              </td>
              <td>
                <span v-if="hit.ownerName" class="owner-pill">{{ hit.ownerName }}</span>
                <span v-else class="crm-badge crm-badge-warning">线索公海 · 未认领</span>
              </td>
              <td>
                <div class="status-stack">
                  <span
                    class="crm-badge"
                    :class="hit.mailStatus === 'unsubscribed' ? 'crm-badge-warning' : 'crm-badge-success'"
                  >
                    {{ hit.mailStatus === 'unsubscribed' ? '个人已退订' : '邮箱可发送' }}
                  </span>
                  <span v-if="hit.companyId" class="crm-badge crm-badge-info">已关联公司档案</span>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </section>
</template>

<style scoped>
.dedup-search-wrap {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.search-panel {
  padding: 18px 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.sp-top-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.query-type-pills {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.qt-pill {
  padding: 6px 12px;
  border-radius: var(--crm-radius-pill);
  border: 1px solid var(--crm-border-strong);
  background: #fff;
  color: var(--crm-text-secondary);
  font-size: 12px;
  font-weight: 500;
  transition: all 0.15s ease;
}

.qt-pill:hover {
  border-color: var(--crm-brand-border);
  color: var(--crm-brand-active);
}

.qt-pill.active {
  background: var(--crm-brand);
  border-color: var(--crm-brand);
  color: #fff;
  font-weight: 600;
}

.role-hint-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  border-radius: 8px;
  background: var(--crm-bg-subtle);
  border: 1px solid var(--crm-border);
  color: var(--crm-text-secondary);
  font-size: 12px;
}

.sp-input-row {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.search-input-box {
  position: relative;
  flex: 1 1 360px;
  min-width: 240px;
  display: flex;
  align-items: center;
}

.sib-icon {
  position: absolute;
  left: 12px;
  color: var(--crm-text-muted);
  pointer-events: none;
}

.sib-field {
  width: 100%;
  padding-left: 36px;
  padding-right: 34px;
  height: 40px;
}

.sib-clear {
  position: absolute;
  right: 8px;
  width: 24px;
  height: 24px;
  border: none;
  border-radius: 50%;
  background: var(--crm-bg-hover);
  color: var(--crm-text-secondary);
  display: grid;
  place-items: center;
}

.pool-switch {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.preset-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.preset-label {
  font-size: 12px;
  color: var(--crm-text-muted);
}

.preset-chip {
  padding: 4px 10px;
  border-radius: 6px;
  border: 1px dashed var(--crm-border-strong);
  background: var(--crm-bg-subtle);
  color: var(--crm-text-secondary);
  font-size: 12px;
  transition: all 0.15s ease;
}

.preset-chip:hover {
  border-color: var(--crm-brand-border);
  background: var(--crm-brand-soft);
  color: var(--crm-brand-active);
}

.shadow-hit-banner {
  padding: 14px 18px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  border-color: #C7D9EE;
  background: var(--crm-info-soft);
}

.shb-left {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  font-size: 13px;
  color: var(--crm-ink);
}

.shb-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.dual-count-strip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 10px 14px;
  border-radius: var(--crm-radius-md);
  background: var(--crm-bg-surface);
  border: 1px solid var(--crm-border);
}

.dcs-metrics {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  font-size: 13px;
}

.dcs-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--crm-text);
}

.dcs-pill.company strong {
  color: var(--crm-brand);
}

.dcs-pill.lead strong {
  color: var(--crm-teal);
}

.dcs-sep {
  color: var(--crm-text-subtle);
}

.dcs-rule-note {
  font-size: 12px;
  color: var(--crm-text-muted);
}

.result-card {
  overflow: hidden;
}

.rc-header {
  padding: 14px 18px;
  border-bottom: 1px solid var(--crm-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.rc-title {
  display: flex;
  align-items: center;
  gap: 8px;
}

.rc-title h3 {
  font-size: 15px;
  font-weight: 600;
  color: var(--crm-ink);
}

.rc-icon.brand {
  color: var(--crm-brand);
}

.rc-icon.teal {
  color: var(--crm-teal);
}

.rc-sub {
  font-size: 12px;
  color: var(--crm-text-muted);
}

.row-blacklisted {
  background: #FFF9F8;
}

.comp-cell {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.comp-link {
  border: none;
  background: none;
  padding: 0;
  text-align: left;
  color: var(--crm-ink);
  font-weight: 600;
  font-size: 13px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.comp-link:hover {
  color: var(--crm-brand);
  text-decoration: underline;
}

.plain-company {
  font-weight: 600;
  color: var(--crm-ink);
}

.cell-meta {
  font-size: 12px;
  color: var(--crm-text-muted);
  display: flex;
  align-items: center;
  gap: 5px;
}

.shadow-mini-note {
  font-size: 11px;
  color: var(--crm-info);
}

.matched-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  max-width: 240px;
}

.contact-box {
  display: flex;
  flex-direction: column;
  gap: 3px;
  font-size: 12px;
}

.cb-name {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--crm-ink);
}

.cb-line {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--crm-text-secondary);
}

.truncate-line {
  max-width: 200px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.source-cell {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
}

.source-detail {
  font-size: 11px;
  color: var(--crm-text-muted);
  max-width: 170px;
}

.owner-pill {
  font-size: 13px;
  font-weight: 500;
  color: var(--crm-ink);
}

.status-stack {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
}

.action-col {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
</style>
