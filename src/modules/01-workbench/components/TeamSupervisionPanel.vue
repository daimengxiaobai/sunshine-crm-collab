<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import {
  AlertTriangle,
  ArrowRightLeft,
  Bell,
  CheckCircle2,
  Clock,
  ExternalLink,
  HandHelping,
  ShieldCheck,
  Users,
  X,
} from 'lucide-vue-next'
import { CrmEmptyState } from '../../../shared/ui'
import {
  formatNowTimestamp,
  notifyToast,
  useCrmStore,
} from '../../../shared/crmSharedStore'
import type { SupervisionAnomalyType, SupervisionItem, UrgeRecord, WorkbenchEmailAlert } from '../workbenchTypes'
import { computeWaitHours, formatWaitDuration, getTodayISO, isTaskOverdueDate } from '../workbenchLocalData'

const props = defineProps<{
  emails: WorkbenchEmailAlert[]
}>()

const emit = defineEmits<{
  (e: 'open-schedule', dateStr: string): void
}>()

const store = useCrmStore()
const todayISO = getTodayISO()

const isTeamRole = computed(() => store.currentUser.value.role === 'manager' || store.currentUser.value.role === 'admin')
const isAuditor = computed(() => store.currentUser.value.role === 'auditor')
const assignableStaff = computed(() => store.staffList.filter((s) => s.role !== 'auditor'))

const typeFilter = ref<'all' | SupervisionAnomalyType>('all')
const ownerFilter = ref<string>('all')
const sortBy = ref<'wait_desc' | 'type'>('wait_desc')

// 记录本次会话中的催办留痕
const urgeMap = reactive<Record<string, UrgeRecord>>({})

// 实时聚合 4 类销售跟进异常（严格排除黑名单企业 & 豁免 syncStatus === 'anomaly' 误判）
const allSupervisionItems = computed<SupervisionItem[]>(() => {
  const list: SupervisionItem[] = []
  const activeCompanies = store.state.companies.filter((c) => !c.isBlacklisted)

  // 1. 已分配未联系（公司 + 线索）
  activeCompanies.forEach((c) => {
    if (c.ownerName && c.syncStatus !== 'anomaly' && (c.followUpStage === 'pending_first' || c.lastContactAt === null)) {
      const primary = c.contacts.find((ct) => ct.isPrimary) || c.contacts[0]
      const hours = computeWaitHours(c.createdAt)
      list.push({
        id: `sup-nocontact-comp-${c.id}`,
        anomalyType: 'assigned_no_contact',
        anomalyLabel: '已分配未联系',
        targetType: 'company',
        targetId: c.id,
        targetName: c.name,
        contactName: primary?.name || '主联系人',
        ownerName: c.ownerName,
        waitHours: hours,
        waitLabel: formatWaitDuration(hours),
        detail: `已分配给 ${c.ownerName}，尚处于待首联状态（未产生联系记录）。`,
        suggestedAction: '催办尽快首联或协助创建首联日程',
      })
    }
  })

  store.state.leads.forEach((l) => {
    if (!l.ownerName) return
    const hasTask = store.state.tasks.some((t) => t.targetType === 'lead' && t.targetId === l.id)
    if (!hasTask && !l.convertedCompanyId) {
      const hours = computeWaitHours(l.createdAt)
      list.push({
        id: `sup-nocontact-lead-${l.id}`,
        anomalyType: 'assigned_no_contact',
        anomalyLabel: '已分配未联系',
        targetType: 'lead',
        targetId: l.id,
        targetName: l.companyName,
        contactName: l.name,
        ownerName: l.ownerName,
        waitHours: hours,
        waitLabel: formatWaitDuration(hours),
        detail: `线索 ${l.leadCode} 已分配给 ${l.ownerName}，但尚未安排首次联系日程。`,
        suggestedAction: '一键协助补充首联任务或催办响应',
      })
    }
  })

  // 2. 任务逾期
  store.state.tasks
    .filter((t) => isTaskOverdueDate(t.status, t.dueDate, todayISO))
    .forEach((t) => {
      const hours = computeWaitHours(`${t.dueDate} ${t.dueTime}`)
      list.push({
        id: `sup-overdue-${t.id}`,
        anomalyType: 'task_overdue',
        anomalyLabel: '任务逾期',
        targetType: t.targetType,
        targetId: t.targetId,
        targetName: t.targetName,
        contactName: t.contactName,
        ownerName: t.ownerName,
        waitHours: hours,
        waitLabel: formatWaitDuration(hours),
        detail: `原定 ${t.dueDate} ${t.dueTime} 办理「${t.title}」（${t.taskCategory}），至今未办结。`,
        suggestedAction: '催办按期办结/改期说明原因，必要时转派',
        relatedTaskId: t.id,
      })
    })

  // 3. 客户回信未处理
  props.emails
    .filter((m) => m.noiseType === 'none' && m.isUnread && !m.isProcessed)
    .forEach((m) => {
      const comp = m.companyId ? activeCompanies.find((c) => c.id === m.companyId) : undefined
      const liveOwner = comp ? comp.ownerName : m.ownerName
      const hours = computeWaitHours(m.receivedAt)
      list.push({
        id: `sup-mail-${m.id}`,
        anomalyType: 'unhandled_reply',
        anomalyLabel: '客户回信未处理',
        targetType: comp ? 'company' : 'lead',
        targetId: comp ? comp.id : m.leadId || m.id,
        targetName: m.companyName,
        contactName: m.senderName,
        ownerName: liveOwner || '公海（待指派/认领）',
        waitHours: hours,
        waitLabel: formatWaitDuration(hours),
        detail: `收到客户邮件「${m.subject.slice(0, 42)}…」，至今尚未回复或转日程。`,
        suggestedAction: liveOwner ? '催办今日回复客户邮件' : '优先转派指定销售认领响应',
        relatedMailId: m.id,
        isPool: !liveOwner,
      })
    })

  // 4. 跟进中却无下一步计划（核心健康度巡检）
  activeCompanies.forEach((c) => {
    if (c.followUpStage !== 'following' || !c.ownerName) return
    const hasOpenTask = store.state.tasks.some(
      (t) => t.targetType === 'company' && t.targetId === c.id && t.status !== 'completed'
    )
    if (!hasOpenTask) {
      const primary = c.contacts.find((ct) => ct.isPrimary) || c.contacts[0]
      const hours = computeWaitHours(c.lastContactAt || c.createdAt)
      list.push({
        id: `sup-noplan-${c.id}`,
        anomalyType: 'following_no_plan',
        anomalyLabel: '跟进中无下一步计划',
        targetType: 'company',
        targetId: c.id,
        targetName: c.name,
        contactName: primary?.name || '主联系人',
        ownerName: c.ownerName,
        waitHours: hours,
        waitLabel: formatWaitDuration(hours),
        detail: `客户处于「跟进中」阶段，但共享日程中无任何未结下一步跟进计划。`,
        suggestedAction: '一键协助补建下次回访计划',
      })
    }
  })

  return list
})

// 按角色默认过滤可见范围（销售看本人 + 公海，也可切看团队概况；主管默认看全团队）
const roleScopedItems = computed(() => {
  if (isTeamRole.value || isAuditor.value) return allSupervisionItems.value
  const myName = store.currentUser.value.name
  return allSupervisionItems.value.filter((i) => i.ownerName === myName || i.isPool)
})

// 按责任人聚合统计（主管视角核心指标条）
const ownerBreakdown = computed(() => {
  const map = new Map<string, { owner: string; count: number; maxWaitHours: number }>()
  roleScopedItems.value.forEach((item) => {
    const cur = map.get(item.ownerName) || { owner: item.ownerName, count: 0, maxWaitHours: 0 }
    cur.count += 1
    cur.maxWaitHours = Math.max(cur.maxWaitHours, item.waitHours)
    map.set(item.ownerName, cur)
  })
  return Array.from(map.values()).sort((a, b) => b.count - a.count || b.maxWaitHours - a.maxWaitHours)
})

const filteredItems = computed(() => {
  return [...roleScopedItems.value]
    .filter((i) => {
      if (typeFilter.value !== 'all' && i.anomalyType !== typeFilter.value) return false
      if (ownerFilter.value !== 'all' && i.ownerName !== ownerFilter.value) return false
      return true
    })
    .sort((a, b) => {
      if (sortBy.value === 'wait_desc') return b.waitHours - a.waitHours
      return a.anomalyType.localeCompare(b.anomalyType) || b.waitHours - a.waitHours
    })
})

const anomalyCounts = computed(() => ({
  all: roleScopedItems.value.length,
  assigned_no_contact: roleScopedItems.value.filter((i) => i.anomalyType === 'assigned_no_contact').length,
  task_overdue: roleScopedItems.value.filter((i) => i.anomalyType === 'task_overdue').length,
  unhandled_reply: roleScopedItems.value.filter((i) => i.anomalyType === 'unhandled_reply').length,
  following_no_plan: roleScopedItems.value.filter((i) => i.anomalyType === 'following_no_plan').length,
}))

// 边界隔离展示：平台资质/店铺审核积压交现有平台审核岗（不计入销售督办）
const platformAuditBacklog = computed(() =>
  store.state.companies.filter(
    (c) =>
      !c.isBlacklisted &&
      (c.verificationStatus === 'rejected_notified' ||
        c.verificationStatus === 'resubmitted_pending' ||
        c.storeStatus === 'pending_audit')
  )
)

function anomalyBadgeClass(type: SupervisionAnomalyType): string {
  const map: Record<SupervisionAnomalyType, string> = {
    task_overdue: 'crm-badge-danger',
    unhandled_reply: 'crm-badge-brand',
    assigned_no_contact: 'crm-badge-warning',
    following_no_plan: 'crm-badge-info',
  }
  return map[type]
}

// ============================================================================
// 督办动作 1：一键催办
// ============================================================================
const urgeTarget = ref<SupervisionItem | null>(null)
const urgeNote = ref('')

function openUrgeModal(item: SupervisionItem) {
  if (isAuditor.value) {
    notifyToast('审核岗仅查阅审批事项，不发起销售催办', 'warning')
    return
  }
  urgeTarget.value = item
  urgeNote.value = `请于今日下班前处理「${item.targetName}」的${item.anomalyLabel}异常并回写进展。`
}

function submitUrge() {
  if (!urgeTarget.value) return
  const item = urgeTarget.value
  const nowStr = formatNowTimestamp()
  urgeMap[item.id] = {
    itemId: item.id,
    urgedBy: store.currentUser.value.name,
    urgedAt: nowStr,
    note: urgeNote.value.trim() || '请优先跟进处理',
  }
  if (item.targetType === 'company') {
    store.state.timelineEvents.unshift({
      id: `tl-urge-${Date.now()}`,
      companyId: item.targetId,
      occurredAt: nowStr,
      category: 'org_merge',
      direction: 'system',
      actor: store.currentUser.value.name,
      title: `督办催办（${item.anomalyLabel}）`,
      summary: `向 ${item.ownerName} 发送催办提醒：${urgeMap[item.id].note}`,
    })
  }
  store.pushBusEvent(
    '01 My工作台',
    '02 数据看板 / 06 公司客户',
    store.currentUser.value.name,
    `向 ${item.ownerName} 发起督办催办：${item.targetName}（${item.anomalyLabel}）`
  )
  notifyToast(`已向 ${item.ownerName} 发送催办提醒并写入追踪轨迹！`)
  urgeTarget.value = null
}

// ============================================================================
// 督办动作 2：一键转派（公司调用 transferCompanyOwner 自动移交未结日程！）
// ============================================================================
const transferTarget = ref<SupervisionItem | null>(null)
const transferForm = reactive({
  newOwner: '陈倩倩',
  reason: '原负责人跟进等待过久，主管协同转派以保障响应时效',
})

function openTransferModal(item: SupervisionItem) {
  if (!isTeamRole.value) {
    notifyToast('团队转派需主管/管理员权限（可切换顶部视角至黄家宝/刘刚体验）', 'warning')
    return
  }
  transferTarget.value = item
  const fallback = assignableStaff.value.find((s) => s.name !== item.ownerName)?.name || '陈倩倩'
  transferForm.newOwner = fallback
  transferForm.reason = item.isPool
    ? '公海主动回信高优商机，主管直接指派专人跟进'
    : '等待时长超阈值，主管协同转派接手（同步移交未结日程）'
}

function submitTransfer() {
  if (!transferTarget.value || !transferForm.newOwner) return
  const item = transferTarget.value
  if (item.targetType === 'company') {
    store.transferCompanyOwner(item.targetId, transferForm.newOwner, transferForm.reason.trim() || '主管督办转派')
    store.pushBusEvent(
      '01 My工作台',
      '06 公司客户',
      store.currentUser.value.name,
      `督办转派「${item.targetName}」给 ${transferForm.newOwner}（名下未结任务已同步移交）`
    )
  } else {
    const lead = store.state.leads.find((l) => l.id === item.targetId)
    if (lead) {
      lead.ownerName = transferForm.newOwner
      store.state.tasks.forEach((t) => {
        if (t.targetType === 'lead' && t.targetId === lead.id && t.status !== 'completed') {
          t.ownerName = transferForm.newOwner
        }
      })
      store.pushBusEvent(
        '01 My工作台',
        '05 线索库',
        store.currentUser.value.name,
        `督办转派线索「${lead.name} / ${lead.companyName}」给 ${transferForm.newOwner}`
      )
      notifyToast(`已将线索「${lead.name}」转派给 ${transferForm.newOwner}！`)
    }
  }
  transferTarget.value = null
}

// ============================================================================
// 督办动作 3：一键协助（自动补建协同/下一步日程，即时消除“无计划”异常）
// ============================================================================
function assistWithPlan(item: SupervisionItem) {
  if (isAuditor.value) {
    notifyToast('审核岗不可创建销售协助计划', 'warning')
    return
  }
  const owner = item.isPool ? store.currentUser.value.name : item.ownerName
  const categoryMap: Record<SupervisionAnomalyType, '线索首联' | '续费回访' | '客户回信' | '常规跟进'> = {
    assigned_no_contact: '线索首联',
    task_overdue: '常规跟进',
    unhandled_reply: '客户回信',
    following_no_plan: '常规跟进',
  }
  const res = store.upsertSharedTask({
    targetType: item.targetType,
    targetId: item.targetId,
    targetName: item.targetName,
    contactName: item.contactName,
    taskCategory: categoryMap[item.anomalyType],
    title: `[督办协助] ${item.targetName} 下一步跟进计划`,
    dueDate: todayISO,
    dueTime: '17:00',
    ownerName: owner,
    note: `由 ${store.currentUser.value.name} 在团队异常督办中发起协助建计划（原异常：${item.anomalyLabel}）`,
  })

  store.pushBusEvent(
    '01 My工作台',
    item.targetType === 'company' ? '06 公司客户' : '05 线索库',
    store.currentUser.value.name,
    `协助「${item.targetName}」${res.created ? '补建今日 17:00 下一步计划' : '关联已有未结日程'}（消除${item.anomalyLabel}）`
  )
  notifyToast(
    res.created
      ? `已协助为「${item.targetName}」补建下一步日程并同步至我的日程！`
      : `「${item.targetName}」已有未结任务（${res.task.dueDate}），已为您定位到该日程！`,
    res.created ? 'success' : 'info'
  )
  emit('open-schedule', res.task.dueDate)
}
</script>

<template>
  <section class="sup-panel">
    <!-- 顶部筛选与视角提示 -->
    <div class="sp-toolbar crm-card">
      <div class="spt-left">
        <div class="seg-tabs">
          <button type="button" class="seg-btn" :class="{ active: typeFilter === 'all' }" @click="typeFilter = 'all'">
            全部异常 <strong class="tabular-nums">{{ anomalyCounts.all }}</strong>
          </button>
          <button
            type="button"
            class="seg-btn"
            :class="{ active: typeFilter === 'task_overdue' }"
            @click="typeFilter = 'task_overdue'"
          >
            任务逾期 <strong class="tabular-nums">{{ anomalyCounts.task_overdue }}</strong>
          </button>
          <button
            type="button"
            class="seg-btn"
            :class="{ active: typeFilter === 'unhandled_reply' }"
            @click="typeFilter = 'unhandled_reply'"
          >
            回信未处理 <strong class="tabular-nums">{{ anomalyCounts.unhandled_reply }}</strong>
          </button>
          <button
            type="button"
            class="seg-btn"
            :class="{ active: typeFilter === 'assigned_no_contact' }"
            @click="typeFilter = 'assigned_no_contact'"
          >
            已分配未联系 <strong class="tabular-nums">{{ anomalyCounts.assigned_no_contact }}</strong>
          </button>
          <button
            type="button"
            class="seg-btn"
            :class="{ active: typeFilter === 'following_no_plan' }"
            @click="typeFilter = 'following_no_plan'"
          >
            跟进无计划 <strong class="tabular-nums">{{ anomalyCounts.following_no_plan }}</strong>
          </button>
        </div>

        <select v-model="sortBy" class="crm-select compact-sel">
          <option value="wait_desc">按等待时长降序（最长优先）</option>
          <option value="type">按异常类型分组</option>
        </select>
      </div>

      <div class="spt-right">
        <span class="crm-badge" :class="isTeamRole ? 'crm-badge-teal' : 'crm-badge-info'">
          <Users :size="12" />
          {{ isTeamRole ? '主管团队督办视角（支持催办/转派/协助）' : '本人自查视角（切至黄家宝/刘刚可体验主管转派）' }}
        </span>
      </div>
    </div>

    <!-- 按责任人异常汇总条（主管按责任人一键下钻） -->
    <div v-if="ownerBreakdown.length > 0" class="owner-strip">
      <button
        type="button"
        class="owner-chip"
        :class="{ active: ownerFilter === 'all' }"
        @click="ownerFilter = 'all'"
      >
        <strong>全部责任人</strong>
        <span class="tabular-nums">{{ roleScopedItems.length }} 项异常</span>
      </button>
      <button
        v-for="row in ownerBreakdown"
        :key="row.owner"
        type="button"
        class="owner-chip"
        :class="{ active: ownerFilter === row.owner }"
        @click="ownerFilter = ownerFilter === row.owner ? 'all' : row.owner"
      >
        <strong>{{ row.owner }}</strong>
        <span class="tabular-nums">{{ row.count }} 项 · 最长等 {{ formatWaitDuration(row.maxWaitHours) }}</span>
      </button>
    </div>

    <!-- 异常明细表 -->
    <div class="crm-card">
      <div v-if="filteredItems.length === 0">
        <CrmEmptyState
          title="太棒了！当前筛选范围内无团队跟进异常"
          description="所有跟进中客户均已安排下一步计划，无逾期任务或未响应客户回信。"
        />
      </div>

      <div v-else class="crm-table-wrap">
        <table class="crm-table">
          <thead>
            <tr>
              <th>异常类型</th>
              <th>客户 / 线索与联系人</th>
              <th>责任人</th>
              <th>已等待时长</th>
              <th>异常详情与建议</th>
              <th>督办操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in filteredItems" :key="item.id">
              <td>
                <span class="crm-badge" :class="anomalyBadgeClass(item.anomalyType)">
                  <AlertTriangle :size="12" /> {{ item.anomalyLabel }}
                </span>
                <div v-if="urgeMap[item.id]" class="urged-tag">
                  <CheckCircle2 :size="11" /> 已催办（{{ urgeMap[item.id].urgedAt.slice(11) }}）
                </div>
              </td>
              <td>
                <button
                  v-if="item.targetType === 'company'"
                  type="button"
                  class="link-inline"
                  @click="store.openCompanyDrawer(item.targetId)"
                >
                  🏢 {{ item.targetName }} <ExternalLink :size="12" />
                </button>
                <button
                  v-else
                  type="button"
                  class="link-inline lead"
                  @click="store.navigateToModule('05-leads')"
                >
                  👤 {{ item.targetName }} <ExternalLink :size="12" />
                </button>
                <div class="cell-sub">联系人：{{ item.contactName }}</div>
              </td>
              <td>
                <span class="crm-badge" :class="item.isPool ? 'crm-badge-danger' : 'crm-badge-neutral'">
                  {{ item.ownerName }}
                </span>
              </td>
              <td class="tabular-nums">
                <span class="wait-pill" :class="{ critical: item.waitHours >= 72 }">
                  <Clock :size="12" /> {{ item.waitLabel }}
                </span>
              </td>
              <td>
                <div class="detail-text">{{ item.detail }}</div>
                <div class="cell-sub">建议：{{ item.suggestedAction }}</div>
              </td>
              <td>
                <div class="act-group">
                  <button
                    type="button"
                    class="crm-btn crm-btn-soft crm-btn-sm"
                    :disabled="isAuditor"
                    @click="openUrgeModal(item)"
                  >
                    <Bell :size="12" /> 催办
                  </button>
                  <button
                    type="button"
                    class="crm-btn crm-btn-outline crm-btn-sm"
                    :disabled="!isTeamRole"
                    :title="isTeamRole ? '转派负责人并同步移交未结日程' : '需主管/管理员权限'"
                    @click="openTransferModal(item)"
                  >
                    <ArrowRightLeft :size="12" /> 转派
                  </button>
                  <button
                    type="button"
                    class="crm-btn crm-btn-teal crm-btn-sm"
                    :disabled="isAuditor"
                    @click="assistWithPlan(item)"
                  >
                    <HandHelping :size="12" /> 协助建计划
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- 边界隔离卡：企业认证/店铺审核积压交现有平台审核岗 -->
    <div class="audit-boundary crm-card">
      <div class="ab-left">
        <ShieldCheck :size="18" class="ab-ico" />
        <div>
          <strong>系统边界提示：平台资质/店铺审核积压交由现有平台审核岗处理（不计入销售异常督办）</strong>
          <p>
            当前监测到 {{ platformAuditBacklog.length }} 家企业处于认证补件/店铺待审状态，CRM 仅同步展示状态与直达入口：
          </p>
          <div class="ab-tags">
            <a
              v-for="comp in platformAuditBacklog"
              :key="comp.id"
              :href="comp.platformAuditUrl"
              target="_blank"
              rel="noopener noreferrer"
              class="audit-link-chip"
            >
              {{ comp.name }}（{{ comp.verificationStatus === 'rejected_notified' ? '认证驳回待补件' : '店铺视频待审' }}）
              <ExternalLink :size="11" />
            </a>
          </div>
        </div>
      </div>
      <span class="crm-badge crm-badge-neutral">现有平台审核岗专属</span>
    </div>

    <!-- 弹窗 1：一键催办 -->
    <div v-if="urgeTarget" class="modal-backdrop" @click.self="urgeTarget = null">
      <div class="modal-card crm-card">
        <div class="modal-head">
          <div>
            <h3>发送督办催办提醒</h3>
            <p>对象：{{ urgeTarget.targetName }} · 责任人：{{ urgeTarget.ownerName }} · {{ urgeTarget.anomalyLabel }}</p>
          </div>
          <button type="button" class="icon-close" @click="urgeTarget = null"><X :size="16" /></button>
        </div>
        <div class="modal-body">
          <label class="field">
            <span>催办说明（将同步留痕至跨模块总线与客户时间线）</span>
            <textarea v-model="urgeNote" rows="3" class="crm-textarea" />
          </label>
        </div>
        <div class="modal-foot">
          <button type="button" class="crm-btn crm-btn-outline" @click="urgeTarget = null">取消</button>
          <button type="button" class="crm-btn crm-btn-primary" @click="submitUrge">确认发出催办</button>
        </div>
      </div>
    </div>

    <!-- 弹窗 2：一键转派 -->
    <div v-if="transferTarget" class="modal-backdrop" @click.self="transferTarget = null">
      <div class="modal-card crm-card">
        <div class="modal-head">
          <div>
            <h3>主管督办转派</h3>
            <p>{{ transferTarget.targetName }}（原负责人：{{ transferTarget.ownerName }}）</p>
          </div>
          <button type="button" class="icon-close" @click="transferTarget = null"><X :size="16" /></button>
        </div>
        <div class="modal-body">
          <div class="rule-callout">
            转派规则：转交客户负责人时，名下未结日程将<strong>同步移交给接手人</strong>，保留原定承诺日期与交接轨迹。
          </div>
          <label class="field">
            <span>选择接手负责人</span>
            <select v-model="transferForm.newOwner" class="crm-select">
              <option v-for="s in assignableStaff" :key="s.id" :value="s.name">
                {{ s.name }}（{{ s.roleLabel }}）
              </option>
            </select>
          </label>
          <label class="field">
            <span>转派原因说明</span>
            <textarea v-model="transferForm.reason" rows="3" class="crm-textarea" />
          </label>
        </div>
        <div class="modal-foot">
          <button type="button" class="crm-btn crm-btn-outline" @click="transferTarget = null">取消</button>
          <button type="button" class="crm-btn crm-btn-primary" @click="submitTransfer">确认转派并移交日程</button>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.sup-panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.sp-toolbar {
  padding: 12px 16px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.spt-left,
.spt-right {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.seg-tabs {
  display: inline-flex;
  background: var(--crm-bg-subtle);
  border: 1px solid var(--crm-border);
  border-radius: 8px;
  padding: 3px;
  gap: 2px;
  flex-wrap: wrap;
}

.seg-btn {
  border: none;
  background: transparent;
  padding: 5px 10px;
  border-radius: 6px;
  font-size: 12px;
  color: var(--crm-text-secondary);
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.seg-btn.active {
  background: #fff;
  color: var(--crm-brand-active);
  font-weight: 600;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.08);
}

.compact-sel {
  height: 32px;
  font-size: 12px;
}

.owner-strip {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.owner-chip {
  border: 1px solid var(--crm-border);
  background: #fff;
  border-radius: 10px;
  padding: 8px 12px;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  transition: all 0.15s;
}

.owner-chip:hover {
  border-color: var(--crm-brand-border);
}

.owner-chip.active {
  border-color: var(--crm-brand);
  background: var(--crm-brand-soft);
}

.owner-chip strong {
  font-size: 13px;
  color: var(--crm-ink);
}

.owner-chip span {
  font-size: 11px;
  color: var(--crm-text-muted);
}

.urged-tag {
  margin-top: 5px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  color: var(--crm-teal);
  font-weight: 600;
}

.link-inline {
  border: none;
  background: transparent;
  padding: 0;
  color: var(--crm-brand-active);
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.link-inline:hover {
  text-decoration: underline;
}

.link-inline.lead {
  color: var(--crm-teal);
}

.cell-sub {
  margin-top: 3px;
  font-size: 12px;
  color: var(--crm-text-muted);
}

.wait-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  border-radius: 6px;
  background: var(--crm-warning-soft);
  color: var(--crm-warning);
  font-weight: 600;
  font-size: 12px;
}

.wait-pill.critical {
  background: var(--crm-danger-soft);
  color: var(--crm-danger);
}

.detail-text {
  font-size: 13px;
  color: var(--crm-ink);
  line-height: 1.5;
}

.act-group {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.audit-boundary {
  padding: 14px 16px;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
  background: var(--crm-bg-subtle);
}

.ab-left {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.ab-ico {
  color: var(--crm-teal);
  margin-top: 2px;
  flex: none;
}

.ab-left strong {
  font-size: 13px;
  color: var(--crm-ink);
}

.ab-left p {
  margin-top: 4px;
  font-size: 12px;
  color: var(--crm-text-muted);
}

.ab-tags {
  margin-top: 8px;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.audit-link-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  border-radius: 6px;
  border: 1px solid var(--crm-border-strong);
  background: #fff;
  color: var(--crm-text);
  font-size: 12px;
  text-decoration: none;
}

.audit-link-chip:hover {
  border-color: var(--crm-teal-border);
  color: var(--crm-teal);
  background: var(--crm-teal-soft);
}

.modal-backdrop {
  position: fixed;
  inset: 0;
  background: var(--crm-overlay);
  display: grid;
  place-items: center;
  z-index: 900;
  padding: 20px;
}

.modal-card {
  width: min(500px, 100%);
  padding: 0;
}

.modal-head {
  padding: 16px 20px;
  border-bottom: 1px solid var(--crm-border);
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
}

.modal-head h3 {
  font-size: 16px;
  color: var(--crm-ink);
}

.modal-head p {
  margin-top: 4px;
  font-size: 12px;
  color: var(--crm-text-muted);
}

.icon-close {
  border: 1px solid var(--crm-border);
  background: #fff;
  border-radius: 8px;
  width: 30px;
  height: 30px;
  display: grid;
  place-items: center;
}

.modal-body {
  padding: 18px 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.modal-foot {
  padding: 14px 20px;
  border-top: 1px solid var(--crm-border);
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 12px;
  color: var(--crm-text-secondary);
}

.rule-callout {
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--crm-brand-soft);
  border: 1px solid var(--crm-brand-border);
  font-size: 12px;
  color: var(--crm-brand-active);
  line-height: 1.6;
}
</style>
