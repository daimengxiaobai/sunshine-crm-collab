<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ExternalLink,
  GitMerge,
  Network,
  UserPlus,
  XCircle,
} from 'lucide-vue-next'
import { CrmEmptyState } from '../../../shared/ui'
import { useDedupStore } from '../useDedupStore'

const emit = defineEmits<{
  (e: 'go-merge', mergeCaseId?: string): void
}>()

const {
  crm,
  dedupState,
  isAuditor,
  resolveCandidateAsSamePersonMerge,
  resolveCandidateAsAppendContact,
  resolveCandidateAsSeparateGroupEntity,
  resolveCandidateAsNotDuplicate,
} = useDedupStore()

const statusFilter = ref<'pending' | 'resolved' | 'all'>('pending')

const counts = computed(() => ({
  pending: dedupState.verifyCandidates.filter((c) => c.resolution === 'pending').length,
  resolved: dedupState.verifyCandidates.filter((c) => c.resolution !== 'pending').length,
  all: dedupState.verifyCandidates.length,
}))

const visibleCandidates = computed(() => {
  if (statusFilter.value === 'pending') {
    return dedupState.verifyCandidates.filter((c) => c.resolution === 'pending')
  }
  if (statusFilter.value === 'resolved') {
    return dedupState.verifyCandidates.filter((c) => c.resolution !== 'pending')
  }
  return dedupState.verifyCandidates
})

function handleSamePersonMerge(candidateId: string) {
  const mergeId = resolveCandidateAsSamePersonMerge(candidateId)
  if (mergeId) {
    emit('go-merge', mergeId)
  }
}

const resolutionLabels: Record<string, { text: string; badge: string }> = {
  merge_same_person: { text: '同一自然人 · 已转入合并', badge: 'crm-badge-brand' },
  append_company_contact: { text: '同公司 · 已追加新联系人', badge: 'crm-badge-teal' },
  separate_group_entity: { text: '母子集团 · 已单独建档', badge: 'crm-badge-info' },
  confirmed_not_duplicate: { text: '核实非重复', badge: 'crm-badge-neutral' },
}
</script>

<template>
  <section class="verify-wrap">
    <!-- 顶部核实规则三原则卡片 -->
    <div class="crm-card rule-trio-card">
      <div class="rt-head">
        <div>
          <h3>重复记录人工核实三原则（先核实身份，再执行处置）</h3>
          <p>
            <strong>重要红线：</strong>共用邮箱（如 <code>sales@</code> / <code>info@</code>）或仅企业主域名一致，系统<strong>仅提示可能关联，绝不自动合并</strong>，必须先区分以下三种业务关系：
          </p>
        </div>
        <div class="filter-pills">
          <button
            type="button"
            class="crm-btn crm-btn-sm"
            :class="statusFilter === 'pending' ? 'crm-btn-primary' : 'crm-btn-outline'"
            @click="statusFilter = 'pending'"
          >
            待核实 ({{ counts.pending }})
          </button>
          <button
            type="button"
            class="crm-btn crm-btn-sm"
            :class="statusFilter === 'resolved' ? 'crm-btn-primary' : 'crm-btn-outline'"
            @click="statusFilter = 'resolved'"
          >
            已判定 ({{ counts.resolved }})
          </button>
          <button
            type="button"
            class="crm-btn crm-btn-sm"
            :class="statusFilter === 'all' ? 'crm-btn-primary' : 'crm-btn-outline'"
            @click="statusFilter = 'all'"
          >
            全部 ({{ counts.all }})
          </button>
        </div>
      </div>

      <div class="trio-grid">
        <div class="trio-item">
          <GitMerge :size="16" class="ti-icon brand" />
          <div>
            <strong>1. 同一自然人重复记录</strong>
            <p>邮箱/手机指向同一人重复留资 → 发起主档合并，迁移沟通与任务，剔除副本计数。</p>
          </div>
        </div>
        <div class="trio-item">
          <UserPlus :size="16" class="ti-icon teal" />
          <div>
            <strong>2. 同公司不同联系人</strong>
            <p>同一法人企业的新名片/新采购员 → 追加为该公司名下新联系人，不新建重复公司档。</p>
          </div>
        </div>
        <div class="trio-item">
          <Network :size="16" class="ti-icon info" />
          <div>
            <strong>3. 母子/集团关联企业</strong>
            <p>独立法人、独立税号或单独结算会员 → 必须单独建档，并双向绑定集团关联关系。</p>
          </div>
        </div>
      </div>
    </div>

    <div v-if="visibleCandidates.length === 0" class="crm-card">
      <CrmEmptyState
        title="当前筛选下暂无待核实重复记录"
        description="所有疑似重复记录均已完成人工判定，或可在「录入与导入查重」中将新导入的疑似重复行转入核实。"
      />
    </div>

    <!-- 逐组比对核实卡片 -->
    <div v-for="cand in visibleCandidates" :key="cand.id" class="crm-card cand-card">
      <div class="cc-top">
        <div class="cc-badges">
          <span
            class="crm-badge"
            :class="
              cand.signalType === 'shared_mailbox_or_domain_only'
                ? 'crm-badge-warning'
                : cand.signalType === 'parent_subsidiary_hint'
                  ? 'crm-badge-info'
                  : 'crm-badge-brand'
            "
          >
            <AlertTriangle :size="12" />
            {{ cand.signalBadge }}
          </span>
          <span class="cc-source">{{ cand.sourceBatchLabel }}</span>
          <span class="cc-time tabular-nums">{{ cand.createdAt }}</span>
        </div>

        <span
          v-if="cand.resolution !== 'pending'"
          class="crm-badge"
          :class="resolutionLabels[cand.resolution]?.badge || 'crm-badge-neutral'"
        >
          <CheckCircle2 :size="12" />
          {{ resolutionLabels[cand.resolution]?.text }}
        </span>
      </div>

      <!-- 规则警示条 -->
      <div
        class="cc-caution"
        :class="{ 'is-shared-warn': cand.signalType === 'shared_mailbox_or_domain_only' }"
      >
        {{ cand.cautionNotice }}
      </div>

      <!-- 左右对比面板 -->
      <div class="compare-grid">
        <div class="compare-side incoming">
          <div class="cs-label">
            <span class="crm-badge crm-badge-brand">新录入 / 待核实记录</span>
            <code class="tabular-nums">{{ cand.incoming.tempCode }}</code>
          </div>
          <h4>{{ cand.incoming.companyName }}</h4>
          <dl class="cs-dl">
            <div><dt>联系人</dt><dd><b>{{ cand.incoming.personName }}</b> · {{ cand.incoming.title }}</dd></div>
            <div><dt>国家/地区</dt><dd>{{ cand.incoming.country }}</dd></div>
            <div><dt>邮箱</dt><dd class="mono">{{ cand.incoming.email || '—' }}</dd></div>
            <div><dt>电话/WA</dt><dd class="mono tabular-nums">{{ cand.incoming.phone || '—' }}</dd></div>
            <div>
              <dt>来源</dt>
              <dd>{{ cand.incoming.source }}{{ cand.incoming.exhibitionName ? ` · ${cand.incoming.exhibitionName}` : '' }}</dd>
            </div>
            <div><dt>现场备注</dt><dd>{{ cand.incoming.note }}</dd></div>
          </dl>
        </div>

        <div class="compare-side existing">
          <div class="cs-label">
            <span class="crm-badge crm-badge-teal">
              {{ cand.existing.recordType === 'company' ? '库内已有 06 公司档案' : '库内已有 05 线索档案' }}
            </span>
            <code class="tabular-nums">{{ cand.existing.code }}</code>
          </div>
          <div class="existing-title-row">
            <h4>{{ cand.existing.companyName }}</h4>
            <button
              v-if="cand.existing.companyId"
              type="button"
              class="crm-btn crm-btn-sm crm-btn-outline"
              @click="crm.openCompanyDrawer(cand.existing.companyId)"
            >
              <Building2 :size="12" />
              360 档案
              <ExternalLink :size="11" />
            </button>
          </div>
          <dl class="cs-dl">
            <div><dt>已有联系人</dt><dd><b>{{ cand.existing.contactName }}</b></dd></div>
            <div><dt>当前负责人</dt><dd>{{ cand.existing.ownerName || '公海（未认领）' }}</dd></div>
            <div><dt>库内邮箱</dt><dd class="mono">{{ cand.existing.email || '—' }}</dd></div>
            <div><dt>库内电话</dt><dd class="mono tabular-nums">{{ cand.existing.phone || '—' }}</dd></div>
            <div><dt>首次建档来源</dt><dd><span class="crm-badge crm-badge-neutral">{{ cand.existing.firstSource }}（锁死）</span></dd></div>
          </dl>
        </div>
      </div>

      <!-- 处置操作栏 -->
      <div v-if="cand.resolution === 'pending'" class="cc-actions">
        <button
          type="button"
          class="crm-btn crm-btn-primary"
          :disabled="isAuditor"
          @click="handleSamePersonMerge(cand.id)"
        >
          <GitMerge :size="14" />
          同一自然人重复 → 转入合并
        </button>
        <button
          type="button"
          class="crm-btn crm-btn-teal"
          :disabled="isAuditor"
          @click="resolveCandidateAsAppendContact(cand.id)"
        >
          <UserPlus :size="14" />
          同公司新联系人 → 追加至该公司名下
        </button>
        <button
          type="button"
          class="crm-btn crm-btn-soft"
          :disabled="isAuditor"
          @click="resolveCandidateAsSeparateGroupEntity(cand.id, '子公司')"
        >
          <Network :size="14" />
          母子/集团企业 → 单独建档并关联
        </button>
        <button
          type="button"
          class="crm-btn crm-btn-outline"
          :disabled="isAuditor"
          @click="resolveCandidateAsNotDuplicate(cand.id)"
        >
          <XCircle :size="14" />
          确认非重复
        </button>
      </div>

      <div v-else class="cc-resolved-bar">
        <span>
          <strong>判定结论：</strong>{{ cand.resolutionSummary }}
        </span>
        <span class="cc-resolved-meta">
          操作人：{{ cand.resolvedBy }} · {{ cand.resolvedAt }}
        </span>
      </div>
    </div>
  </section>
</template>

<style scoped>
.verify-wrap {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.rule-trio-card {
  padding: 18px 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.rt-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
}

.rt-head h3 {
  font-size: 15px;
  font-weight: 600;
  color: var(--crm-ink);
}

.rt-head p {
  margin-top: 4px;
  font-size: 12px;
  color: var(--crm-text-secondary);
}

.rt-head code {
  font-family: var(--crm-font-mono);
  background: var(--crm-bg-hover);
  padding: 1px 5px;
  border-radius: 4px;
}

.filter-pills {
  display: flex;
  align-items: center;
  gap: 6px;
}

.trio-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}

@media (max-width: 960px) {
  .trio-grid {
    grid-template-columns: 1fr;
  }
}

.trio-item {
  padding: 12px 14px;
  border-radius: var(--crm-radius-md);
  background: var(--crm-bg-subtle);
  border: 1px solid var(--crm-border);
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.ti-icon {
  flex: none;
  margin-top: 2px;
}
.ti-icon.brand { color: var(--crm-brand); }
.ti-icon.teal { color: var(--crm-teal); }
.ti-icon.info { color: var(--crm-info); }

.trio-item strong {
  font-size: 13px;
  color: var(--crm-ink);
}

.trio-item p {
  margin-top: 3px;
  font-size: 12px;
  color: var(--crm-text-muted);
  line-height: 1.5;
}

.cand-card {
  padding: 18px 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.cc-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.cc-badges {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.cc-source {
  font-size: 12px;
  font-weight: 500;
  color: var(--crm-text-secondary);
}

.cc-time {
  font-size: 12px;
  color: var(--crm-text-muted);
}

.cc-caution {
  padding: 10px 14px;
  border-radius: 8px;
  background: var(--crm-bg-subtle);
  border-left: 3px solid var(--crm-brand);
  font-size: 12px;
  color: var(--crm-text);
  line-height: 1.55;
}

.cc-caution.is-shared-warn {
  background: var(--crm-warning-soft);
  border-left-color: var(--crm-warning);
  color: var(--crm-warning);
  font-weight: 500;
}

.compare-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}

@media (max-width: 960px) {
  .compare-grid {
    grid-template-columns: 1fr;
  }
}

.compare-side {
  padding: 14px 16px;
  border-radius: var(--crm-radius-md);
  border: 1px solid var(--crm-border);
  background: #fff;
}

.compare-side.incoming {
  border-color: var(--crm-brand-border);
  background: #FFFCF9;
}

.compare-side.existing {
  border-color: var(--crm-teal-border);
  background: #FAFEFC;
}

.cs-label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}

.cs-label code {
  font-family: var(--crm-font-mono);
  font-size: 12px;
  color: var(--crm-text-muted);
}

.compare-side h4 {
  font-size: 15px;
  font-weight: 650;
  color: var(--crm-ink);
  margin-bottom: 10px;
}

.existing-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
}

.existing-title-row h4 {
  margin-bottom: 0;
}

.cs-dl {
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.cs-dl > div {
  display: grid;
  grid-template-columns: 82px minmax(0, 1fr);
  gap: 8px;
  font-size: 12px;
}

.cs-dl dt {
  color: var(--crm-text-muted);
}

.cs-dl dd {
  margin: 0;
  color: var(--crm-text);
  word-break: break-word;
}

.cs-dl dd.mono {
  font-family: var(--crm-font-mono);
}

.cc-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding-top: 4px;
  border-top: 1px solid var(--crm-divider);
}

.cc-resolved-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  padding: 10px 14px;
  border-radius: 8px;
  background: var(--crm-teal-soft);
  color: var(--crm-teal);
  font-size: 12px;
}

.cc-resolved-meta {
  color: var(--crm-text-secondary);
}
</style>
