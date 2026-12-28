<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import {
  CalendarPlus,
  CheckCircle2,
  Filter,
  Mail,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-vue-next'
import type { SharedLeadSummary } from '../../../shared/types'
import { maskSensitiveText, useCrmStore } from '../../../shared/crmSharedStore'
import { CrmEmptyState } from '../../../shared/ui'
import { useLeadsModuleStore } from '../leadLocalStore'
import type { LeadFilterField, LeadSegment, LeadSegmentCondition } from '../leadTypes'

const props = defineProps<{
  mode: 'builder' | 'my_segments'
}>()

const emit = defineEmits<{
  switchMode: [mode: 'builder' | 'my_segments']
  openLead: [lead: SharedLeadSummary]
}>()

const crm = useCrmStore()
const leadsStore = useLeadsModuleStore()

const segForm = reactive({
  name: '美国废铜 · 未注册联系人（注册邀约）',
  segmentType: 'dynamic' as 'dynamic' | 'static',
  matchLogic: 'all' as 'all' | 'any',
  visibility: '授权团队' as '本人可见' | '授权团队',
})

const conditions = ref<LeadSegmentCondition[]>([
  { id: 'c1', field: 'country', operator: 'equals', value: '美国' },
  { id: 'c2', field: 'interestedMaterial', operator: 'contains', value: '废铜' },
  { id: 'c3', field: 'registerStatus', operator: 'equals', value: '未注册' },
])

const fieldOptions: { value: LeadFilterField; label: string }[] = [
  { value: 'country', label: '国家 / 地区' },
  { value: 'interestedMaterial', label: '关注品类' },
  { value: 'registerStatus', label: '注册状态' },
  { value: 'source', label: '首次来源' },
  { value: 'mailStatus', label: '邮箱状态' },
  { value: 'ownerScope', label: '归属范围' },
]

function addCondition() {
  conditions.value.push({
    id: `c-${Date.now()}`,
    field: 'country',
    operator: 'equals',
    value: '美国',
  })
}

function removeCondition(id: string) {
  conditions.value = conditions.value.filter((c) => c.id !== id)
}

function applyPreset(preset: 'us_copper' | 'expo_unconverted' | 'pool_unreg') {
  if (preset === 'us_copper') {
    segForm.name = '美国废铜 · 未注册联系人（注册邀约）'
    segForm.segmentType = 'dynamic'
    conditions.value = [
      { id: 'p1', field: 'country', operator: 'equals', value: '美国' },
      { id: 'p2', field: 'interestedMaterial', operator: 'contains', value: '废铜' },
      { id: 'p3', field: 'registerStatus', operator: 'equals', value: '未注册' },
    ]
  } else if (preset === 'expo_unconverted') {
    segForm.name = '展会来源 · 未转化待首联联系人'
    segForm.segmentType = 'static'
    conditions.value = [
      { id: 'p4', field: 'source', operator: 'equals', value: '展会' },
      { id: 'p5', field: 'ownerScope', operator: 'equals', value: 'unconverted' },
    ]
  } else {
    segForm.name = '线索公海 · 可发邮箱未注册人群'
    segForm.segmentType = 'dynamic'
    conditions.value = [
      { id: 'p6', field: 'ownerScope', operator: 'equals', value: 'pool' },
      { id: 'p7', field: 'registerStatus', operator: 'equals', value: '未注册' },
      { id: 'p8', field: 'mailStatus', operator: 'equals', value: '可发送' },
    ]
  }
}

const matchedLeads = computed(() =>
  leadsStore.evaluateLeadSegment(conditions.value, segForm.matchLogic)
)

const dedupPreview = computed(() => {
  const seenEmails = new Set<string>()
  let deliverable = 0
  let unsubscribedOrBounced = 0
  let blacklisted = 0
  let duplicateEmails = 0

  matchedLeads.value.forEach((lead) => {
    if (leadsStore.isCompanyBlacklisted(lead.companyName)) {
      blacklisted += 1
      return
    }
    if (lead.mailStatus !== '可发送') {
      unsubscribedOrBounced += 1
      return
    }
    const email = leadsStore.getLeadProfile(lead).email.trim().toLowerCase()
    if (!email) {
      unsubscribedOrBounced += 1
      return
    }
    if (seenEmails.has(email)) {
      duplicateEmails += 1
      return
    }
    seenEmails.add(email)
    deliverable += 1
  })

  return {
    matchedPersons: matchedLeads.value.length,
    deliverable,
    excludedTotal: unsubscribedOrBounced + blacklisted + duplicateEmails,
    unsubscribedOrBounced,
    blacklisted,
    duplicateEmails,
  }
})

function handleExecute(action: '仅保存' | '注册邀约邮件' | '批量安排首联') {
  if (!segForm.name.trim()) return
  const saved = leadsStore.saveLeadSegmentAndExecute({
    name: segForm.name,
    segmentType: segForm.segmentType,
    matchLogic: segForm.matchLogic,
    conditions: conditions.value,
    targetLeads: matchedLeads.value,
    visibility: segForm.visibility,
    executeAction: action,
  })
  if (saved) {
    emit('switchMode', 'my_segments')
  }
}

// 我的客群视图
const visibleSegments = computed(() =>
  leadsStore.localState.segments.filter(
    (s) =>
      s.visibility === '授权团队' ||
      s.ownerName === crm.currentUser.value.name ||
      crm.currentUser.value.role === 'manager' ||
      crm.currentUser.value.role === 'admin'
  )
)

const activeBatchSnapshot = ref<{ segName: string; batchId: string; leads: SharedLeadSummary[] } | null>(null)

function openBatchSnapshot(seg: LeadSegment, batchId: string, leadIds: string[]) {
  const list = leadIds
    .map((id) => crm.state.leads.find((l) => l.id === id))
    .filter((l): l is SharedLeadSummary => Boolean(l))
  activeBatchSnapshot.value = { segName: seg.name, batchId, leads: list }
}

function liveMatchedCount(seg: LeadSegment): number {
  if (seg.segmentType === 'static') return seg.staticLeadIds.length
  return leadsStore.evaluateLeadSegment(seg.conditions, seg.matchLogic).length
}
</script>

<template>
  <!-- 模式 A：线索客群构建器 -->
  <div v-if="props.mode === 'builder'" class="lsw-grid">
    <section class="crm-card lsw-panel">
      <div class="lsw-head">
        <div>
          <h3>按人建群 · 组合筛选规则</h3>
          <p>按个人主档去重（同一家公司可保留多位不同联系人），支持动态客群与固定快照</p>
        </div>
        <div class="lsw-presets">
          <button class="crm-btn crm-btn-soft crm-btn-sm" @click="applyPreset('us_copper')">
            <Sparkles :size="13" />
            美国废铜·未注册
          </button>
          <button class="crm-btn crm-btn-outline crm-btn-sm" @click="applyPreset('expo_unconverted')">
            展会未转化
          </button>
          <button class="crm-btn crm-btn-outline crm-btn-sm" @click="applyPreset('pool_unreg')">
            公海可发邀约
          </button>
        </div>
      </div>

      <div class="lsw-form-grid">
        <div class="lsw-col-2">
          <label class="lsw-label">客群名称 *</label>
          <input v-model="segForm.name" class="crm-input lsw-full" placeholder="如：美国废铜 · 未注册联系人" />
        </div>
        <div>
          <label class="lsw-label">客群类型</label>
          <select v-model="segForm.segmentType" class="crm-select lsw-full">
            <option value="dynamic">动态客群（已注册成员下次刷新自动移出，不自动发信）</option>
            <option value="static">固定客群（锁定当前名单快照，便于批次复盘）</option>
          </select>
        </div>
        <div>
          <label class="lsw-label">可见范围 & 匹配逻辑</label>
          <div class="lsw-inline-2">
            <select v-model="segForm.visibility" class="crm-select">
              <option value="授权团队">授权团队可见</option>
              <option value="本人可见">仅本人可见</option>
            </select>
            <select v-model="segForm.matchLogic" class="crm-select">
              <option value="all">满足全部条件 (AND)</option>
              <option value="any">满足任一条件 (OR)</option>
            </select>
          </div>
        </div>
      </div>

      <div class="lsw-cond-box">
        <div class="lsw-cond-head">
          <span><Filter :size="14" /> 筛选条件组合</span>
          <button class="crm-btn crm-btn-outline crm-btn-sm" @click="addCondition">
            <Plus :size="13" />
            添加条件
          </button>
        </div>
        <div v-for="cond in conditions" :key="cond.id" class="lsw-cond-row">
          <select v-model="cond.field" class="crm-select">
            <option v-for="opt in fieldOptions" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
          </select>
          <select v-model="cond.operator" class="crm-select">
            <option value="equals">等于</option>
            <option value="contains">包含</option>
          </select>
          <select v-if="cond.field === 'registerStatus'" v-model="cond.value" class="crm-select">
            <option value="未注册">未注册</option>
            <option value="已注册">已注册</option>
          </select>
          <select v-else-if="cond.field === 'source'" v-model="cond.value" class="crm-select">
            <option value="展会">展会</option>
            <option value="官网">官网</option>
            <option value="社媒">社媒</option>
            <option value="公开名录">公开名录</option>
          </select>
          <select v-else-if="cond.field === 'mailStatus'" v-model="cond.value" class="crm-select">
            <option value="可发送">可发送</option>
            <option value="已退订">已退订</option>
            <option value="退信">退信</option>
          </select>
          <select v-else-if="cond.field === 'ownerScope'" v-model="cond.value" class="crm-select">
            <option value="unconverted">未转化为公司客户</option>
            <option value="mine">仅我的线索</option>
            <option value="pool">仅线索公海</option>
          </select>
          <input v-else v-model="cond.value" class="crm-input" placeholder="输入筛选值..." />
          <button class="crm-btn crm-btn-outline crm-btn-sm" @click="removeCondition(cond.id)">
            <Trash2 :size="13" />
          </button>
        </div>
      </div>

      <!-- 四数分离预览 & 执行按钮 -->
      <div class="lsw-summary-bar">
        <div class="lsw-metric">
          <span>按人命中</span>
          <strong class="tabular-nums">{{ dedupPreview.matchedPersons }} 人</strong>
        </div>
        <div class="lsw-metric teal">
          <span>去重可发邮箱</span>
          <strong class="tabular-nums">{{ dedupPreview.deliverable }} 封</strong>
        </div>
        <div class="lsw-metric warn">
          <span>自动剔除（退订/黑名单/重邮）</span>
          <strong class="tabular-nums">{{ dedupPreview.excludedTotal }} 人</strong>
        </div>
      </div>

      <div class="lsw-actions">
        <button class="crm-btn crm-btn-outline" :disabled="!segForm.name.trim()" @click="handleExecute('仅保存')">
          <Save :size="14" />
          仅保存客群
        </button>
        <button
          class="crm-btn crm-btn-soft"
          :disabled="crm.currentUser.value.role === 'auditor' || matchedLeads.length === 0"
          @click="handleExecute('批量安排首联')"
        >
          <CalendarPlus :size="14" />
          保存并批量安排首联
        </button>
        <button
          class="crm-btn crm-btn-primary"
          :disabled="crm.currentUser.value.role === 'auditor' || dedupPreview.deliverable === 0"
          @click="handleExecute('注册邀约邮件')"
        >
          <Mail :size="14" />
          保存并发起注册邀约 ({{ dedupPreview.deliverable }})
        </button>
      </div>
    </section>

    <!-- 右侧实时命中名单预览（按人去重，同公司可保留多人） -->
    <section class="crm-card lsw-panel">
      <div class="lsw-head">
        <div>
          <h3>命中线索实时预览（{{ matchedLeads.length }} 人）</h3>
          <p>同一家公司可保留多位不同联系人；已退订或所属公司禁联将在发信时自动剔除</p>
        </div>
      </div>

      <CrmEmptyState
        v-if="matchedLeads.length === 0"
        title="当前条件未命中任何线索"
        description="请调整上方筛选条件或切换「满足任一条件 (OR)」。"
      />

      <div v-else class="lsw-preview-list">
        <div
          v-for="lead in matchedLeads"
          :key="lead.id"
          class="lsw-preview-row"
          @click="emit('openLead', lead)"
        >
          <div class="lsw-pr-main">
            <strong>{{ lead.name }}</strong>
            <span class="lsw-pr-code">{{ lead.leadCode }}</span>
            <span class="crm-badge" :class="lead.registerStatus === '已注册' ? 'crm-badge-teal' : 'crm-badge-neutral'">
              {{ lead.registerStatus }}
            </span>
            <span
              class="crm-badge"
              :class="lead.mailStatus === '可发送' ? 'crm-badge-info' : 'crm-badge-danger'"
            >
              {{ lead.mailStatus }}
            </span>
            <span v-if="leadsStore.isCompanyBlacklisted(lead.companyName)" class="crm-badge crm-badge-danger">
              企业禁联
            </span>
          </div>
          <p class="lsw-pr-sub">
            {{ lead.title }} · {{ lead.companyName }} ({{ lead.country }}) · {{ lead.interestedMaterial }} ·
            {{ maskSensitiveText(leadsStore.getLeadProfile(lead).email, leadsStore.shouldMaskLeadForUser(lead, crm.currentUser.value)) }}
          </p>
        </div>
      </div>
    </section>
  </div>

  <!-- 模式 B：我的客群（批次追踪与四数分离） -->
  <div v-else class="lsw-my-wrap">
    <CrmEmptyState
      v-if="visibleSegments.length === 0"
      title="暂无线索客群"
      description="前往「线索客群构建」组合条件建群，或在台账中勾选线索另存为固定客群。"
    >
      <template #actions>
        <button class="crm-btn crm-btn-primary" @click="emit('switchMode', 'builder')">
          去创建线索客群
        </button>
      </template>
    </CrmEmptyState>

    <div v-else class="lsw-seg-list">
      <article v-for="seg in visibleSegments" :key="seg.id" class="crm-card lsw-seg-card">
        <div class="lsw-seg-top">
          <div>
            <div class="lsw-seg-title-row">
              <h3>{{ seg.name }}</h3>
              <span class="crm-badge" :class="seg.segmentType === 'dynamic' ? 'crm-badge-brand' : 'crm-badge-info'">
                {{ seg.segmentType === 'dynamic' ? '动态客群' : '固定快照' }}
              </span>
              <span class="crm-badge crm-badge-neutral">{{ seg.visibility }}</span>
            </div>
            <p class="lsw-seg-meta">
              创建人：{{ seg.ownerName }} · 最近重算：{{ seg.updatedAt }} · 当前口径人数：<strong>{{ liveMatchedCount(seg) }} 人</strong>
            </p>
          </div>
          <div class="lsw-seg-ops">
            <button
              v-if="seg.segmentType === 'dynamic'"
              class="crm-btn crm-btn-outline crm-btn-sm"
              @click="leadsStore.refreshDynamicLeadSegment(seg.id)"
            >
              <RefreshCw :size="13" />
              刷新重算（已注册自动移出）
            </button>
          </div>
        </div>

        <div class="lsw-batches">
          <div v-for="batch in seg.batches" :key="batch.batchId" class="lsw-batch-card">
            <div class="lsw-batch-head">
              <div>
                <strong>{{ batch.actionType }}</strong>
                <span class="lsw-batch-id">{{ batch.batchId }} · {{ batch.executedAt }}</span>
              </div>
              <button
                class="crm-btn crm-btn-outline crm-btn-sm"
                @click="openBatchSnapshot(seg, batch.batchId, batch.snapshotLeadIds)"
              >
                <Users :size="13" />
                查看批次名单快照 ({{ batch.snapshotLeadIds.length }})
              </button>
            </div>

            <div class="lsw-funnel-grid tabular-nums">
              <div><span>命中人数</span><strong>{{ batch.matchedCount }}</strong></div>
              <div><span>去重可发</span><strong>{{ batch.dedupedDeliverableCount }}</strong></div>
              <div><span>实发</span><strong>{{ batch.sentCount }}</strong></div>
              <div><span>送达</span><strong>{{ batch.deliveredCount }}</strong></div>
              <div><span>退信</span><strong>{{ batch.bouncedCount }}</strong></div>
              <div><span>有效回复</span><strong>{{ batch.repliedCount }}</strong></div>
              <div class="highlight"><span>完成注册</span><strong>{{ batch.registeredCount }}</strong></div>
              <div v-if="batch.newTasksCreated || batch.reusedTasksCount">
                <span>首联任务</span>
                <strong>新建 {{ batch.newTasksCreated }} / 沿用 {{ batch.reusedTasksCount }}</strong>
              </div>
            </div>

            <p class="lsw-batch-advice">
              <CheckCircle2 :size="13" />
              {{ batch.nextAdvice }}
            </p>
          </div>
        </div>
      </article>
    </div>

    <!-- 批次名单快照弹窗 -->
    <div v-if="activeBatchSnapshot" class="lsw-modal-backdrop" @click.self="activeBatchSnapshot = null">
      <div class="lsw-modal crm-card">
        <header class="lsw-modal-head">
          <div>
            <h3>批次名单快照 · {{ activeBatchSnapshot.batchId }}</h3>
            <p>{{ activeBatchSnapshot.segName }}（历史快照锁定，不受后续退群影响）</p>
          </div>
          <button class="crm-btn crm-btn-outline crm-btn-sm" @click="activeBatchSnapshot = null">关闭</button>
        </header>
        <div class="lsw-modal-body">
          <div
            v-for="lead in activeBatchSnapshot.leads"
            :key="lead.id"
            class="lsw-preview-row"
            @click="emit('openLead', lead); activeBatchSnapshot = null"
          >
            <div class="lsw-pr-main">
              <strong>{{ lead.name }}</strong>
              <span class="lsw-pr-code">{{ lead.leadCode }}</span>
              <span class="crm-badge" :class="lead.registerStatus === '已注册' ? 'crm-badge-teal' : 'crm-badge-neutral'">
                {{ lead.registerStatus }}
              </span>
            </div>
            <p class="lsw-pr-sub">{{ lead.companyName }} ({{ lead.country }}) · {{ lead.interestedMaterial }}</p>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.lsw-grid {
  display: grid;
  grid-template-columns: 1.15fr 0.85fr;
  gap: 16px;
  align-items: start;
}

@media (max-width: 1120px) {
  .lsw-grid {
    grid-template-columns: 1fr;
  }
}

.lsw-panel {
  padding: 18px 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.lsw-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 10px;
  flex-wrap: wrap;
}

.lsw-head h3 {
  font-size: 15px;
  font-weight: 650;
  color: var(--crm-ink);
}

.lsw-head p {
  margin-top: 3px;
  font-size: 12.5px;
  color: var(--crm-text-muted);
}

.lsw-presets {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.lsw-form-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.lsw-col-2 {
  grid-column: span 2;
}

.lsw-label {
  display: block;
  font-size: 12px;
  color: var(--crm-text-secondary);
  margin-bottom: 4px;
}

.lsw-full {
  width: 100%;
}

.lsw-inline-2 {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.lsw-cond-box {
  padding: 12px;
  background: var(--crm-bg-subtle);
  border: 1px solid var(--crm-border);
  border-radius: var(--crm-radius-md);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.lsw-cond-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--crm-text-secondary);
}

.lsw-cond-head span {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.lsw-cond-row {
  display: grid;
  grid-template-columns: 1fr 0.7fr 1.2fr auto;
  gap: 8px;
  align-items: center;
}

.lsw-summary-bar {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
}

.lsw-metric {
  padding: 10px 12px;
  border-radius: var(--crm-radius-md);
  background: var(--crm-bg-subtle);
  border: 1px solid var(--crm-border);
}

.lsw-metric span {
  display: block;
  font-size: 12px;
  color: var(--crm-text-muted);
}

.lsw-metric strong {
  font-size: 17px;
  color: var(--crm-ink);
}

.lsw-metric.teal strong {
  color: var(--crm-teal);
}

.lsw-metric.warn strong {
  color: var(--crm-warning);
}

.lsw-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  justify-content: flex-end;
}

.lsw-preview-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: 520px;
  overflow-y: auto;
}

.lsw-preview-row {
  padding: 10px 12px;
  border: 1px solid var(--crm-border);
  border-radius: var(--crm-radius-md);
  cursor: pointer;
  transition: border-color 0.15s, background 0.15s;
}

.lsw-preview-row:hover {
  border-color: var(--crm-brand-border);
  background: var(--crm-brand-soft);
}

.lsw-pr-main {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.lsw-pr-code {
  font-family: var(--crm-font-mono);
  font-size: 12px;
  color: var(--crm-text-muted);
}

.lsw-pr-sub {
  margin-top: 4px;
  font-size: 12.5px;
  color: var(--crm-text-secondary);
}

.lsw-seg-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.lsw-seg-card {
  padding: 18px 20px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.lsw-seg-top {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
  flex-wrap: wrap;
}

.lsw-seg-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.lsw-seg-title-row h3 {
  font-size: 15.5px;
  font-weight: 650;
  color: var(--crm-ink);
}

.lsw-seg-meta {
  margin-top: 4px;
  font-size: 12.5px;
  color: var(--crm-text-secondary);
}

.lsw-batches {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.lsw-batch-card {
  padding: 12px 14px;
  background: var(--crm-bg-subtle);
  border: 1px solid var(--crm-border);
  border-radius: var(--crm-radius-md);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.lsw-batch-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.lsw-batch-id {
  margin-left: 8px;
  font-size: 12px;
  color: var(--crm-text-muted);
}

.lsw-funnel-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(95px, 1fr));
  gap: 8px;
}

.lsw-funnel-grid > div {
  background: #fff;
  padding: 8px 10px;
  border-radius: var(--crm-radius-sm);
  border: 1px solid var(--crm-border);
}

.lsw-funnel-grid span {
  display: block;
  font-size: 11.5px;
  color: var(--crm-text-muted);
}

.lsw-funnel-grid strong {
  font-size: 15px;
  color: var(--crm-ink);
}

.lsw-funnel-grid .highlight strong {
  color: var(--crm-teal);
}

.lsw-batch-advice {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  color: var(--crm-text-secondary);
}

.lsw-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 95;
  background: rgba(15, 23, 42, 0.45);
  display: grid;
  place-items: center;
  padding: 20px;
}

.lsw-modal {
  width: min(600px, 100%);
  max-height: 82vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.lsw-modal-head {
  padding: 16px 20px;
  border-bottom: 1px solid var(--crm-border);
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.lsw-modal-head h3 {
  font-size: 15px;
  font-weight: 650;
}

.lsw-modal-head p {
  font-size: 12px;
  color: var(--crm-text-muted);
  margin-top: 3px;
}

.lsw-modal-body {
  padding: 16px 20px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
</style>
