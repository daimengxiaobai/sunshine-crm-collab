<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import {
  Calendar,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  History,
  Layers,
  Plus,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-vue-next'
import { CrmEmptyState } from '../../../shared/ui'
import type { SharedCrmTask } from '../../../shared/types'
import { notifyToast, useCrmStore } from '../../../shared/crmSharedStore'
import {
  addDaysISO,
  buildMonthGrid,
  buildWeekGrid,
  formatWeekdayZh,
  getTodayISO,
  isTaskOverdueDate,
  parseDateISO,
} from '../workbenchLocalData'

const emit = defineEmits<{
  (e: 'jump-to-date', dateStr: string): void
}>()

const store = useCrmStore()

const isTeamRole = computed(() => store.currentUser.value.role === 'manager' || store.currentUser.value.role === 'admin')
const isAuditor = computed(() => store.currentUser.value.role === 'auditor')
const todayISO = getTodayISO()

// 视角、模式与筛选
const calendarMode = ref<'month' | 'week'>('month')
const ownerScope = ref<'mine' | 'team'>('mine')
const statusFilter = ref<'all' | 'open' | 'overdue' | 'completed'>('all')
const categoryFilter = ref<'all' | SharedCrmTask['taskCategory']>('all')
const rightListMode = ref<'selected_day' | 'all_open'>('selected_day')

// 默认定位到 2026-12-19（种子数据最丰富的一天，严格对齐 PDF P2）或当前用户最近有任务的日期
function pickInitialDate(): string {
  const myName = store.currentUser.value.name
  const mine = store.state.tasks.filter((t) => isTeamRole.value || t.ownerName === myName)
  const pendingOrOverdue = mine.find((t) => t.status !== 'completed')
  if (pendingOrOverdue) return pendingOrOverdue.dueDate
  if (mine.length) return mine[0].dueDate
  return '2026-12-19'
}

const selectedDate = ref<string>(pickInitialDate())
const viewYear = ref<number>(parseDateISO(selectedDate.value).getFullYear())
const viewMonth = ref<number>(parseDateISO(selectedDate.value).getMonth())

watch(
  () => store.currentUser.value.id,
  () => {
    ownerScope.value = isTeamRole.value ? 'team' : 'mine'
    const nextDate = pickInitialDate()
    selectedDate.value = nextDate
    const dt = parseDateISO(nextDate)
    viewYear.value = dt.getFullYear()
    viewMonth.value = dt.getMonth()
  },
  { immediate: true }
)

const weekdayHeaders = ['一', '二', '三', '四', '五', '六', '日']

const scopedTasks = computed(() => {
  const myName = store.currentUser.value.name
  return store.state.tasks.filter((t) => {
    if (ownerScope.value === 'mine' && !isAuditor.value) {
      if (t.ownerName !== myName) return false
    }
    if (categoryFilter.value !== 'all' && t.taskCategory !== categoryFilter.value) return false
    const overdue = isTaskOverdueDate(t.status, t.dueDate, todayISO)
    if (statusFilter.value === 'open' && t.status === 'completed') return false
    if (statusFilter.value === 'overdue' && !overdue) return false
    if (statusFilter.value === 'completed' && t.status !== 'completed') return false
    return true
  })
})

const tasksByDateMap = computed(() => {
  const map = new Map<string, SharedCrmTask[]>()
  scopedTasks.value.forEach((t) => {
    const arr = map.get(t.dueDate) || []
    arr.push(t)
    map.set(t.dueDate, arr)
  })
  map.forEach((arr) => arr.sort((a, b) => a.dueTime.localeCompare(b.dueTime)))
  return map
})

const monthCells = computed(() => buildMonthGrid(viewYear.value, viewMonth.value, todayISO))
const weekCells = computed(() => buildWeekGrid(selectedDate.value, todayISO))
const activeCells = computed(() => (calendarMode.value === 'month' ? monthCells.value : weekCells.value))

const calendarTitle = computed(() => {
  if (calendarMode.value === 'month') {
    return `${viewYear.value} 年 ${viewMonth.value + 1} 月`
  }
  const first = weekCells.value[0]?.dateStr || selectedDate.value
  const last = weekCells.value[6]?.dateStr || selectedDate.value
  return `${first.slice(5)} ~ ${last.slice(5)}（周历）`
})

function dayStats(dateStr: string) {
  const list = tasksByDateMap.value.get(dateStr) || []
  let overdue = 0
  let pending = 0
  let completed = 0
  list.forEach((t) => {
    if (t.status === 'completed') completed += 1
    else if (isTaskOverdueDate(t.status, t.dueDate, todayISO)) overdue += 1
    else pending += 1
  })
  return { total: list.length, overdue, pending, completed, list }
}

function selectDay(dateStr: string) {
  selectedDate.value = dateStr
  rightListMode.value = 'selected_day'
  const dt = parseDateISO(dateStr)
  viewYear.value = dt.getFullYear()
  viewMonth.value = dt.getMonth()
}

function shiftCalendar(dir: -1 | 1) {
  if (calendarMode.value === 'month') {
    const dt = new Date(viewYear.value, viewMonth.value + dir, 1)
    viewYear.value = dt.getFullYear()
    viewMonth.value = dt.getMonth()
  } else {
    const shifted = addDaysISO(selectedDate.value, dir * 7)
    selectDay(shifted)
  }
}

function jumpToToday() {
  selectDay(todayISO)
}

function jumpToNearestTaskDay() {
  const firstOpen = scopedTasks.value.find((t) => t.status !== 'completed') || scopedTasks.value[0]
  if (firstOpen) {
    selectDay(firstOpen.dueDate)
  } else {
    selectDay(todayISO)
  }
}

const displayedTasks = computed(() => {
  if (rightListMode.value === 'selected_day') {
    return tasksByDateMap.value.get(selectedDate.value) || []
  }
  return [...scopedTasks.value]
    .filter((t) => t.status !== 'completed')
    .sort((a, b) => {
      const aOver = isTaskOverdueDate(a.status, a.dueDate, todayISO) ? 0 : 1
      const bOver = isTaskOverdueDate(b.status, b.dueDate, todayISO) ? 0 : 1
      if (aOver !== bOver) return aOver - bOver
      return `${a.dueDate} ${a.dueTime}`.localeCompare(`${b.dueDate} ${b.dueTime}`)
    })
})

const openTasksCount = computed(() => scopedTasks.value.filter((t) => t.status !== 'completed').length)
const overdueTasksCount = computed(
  () => scopedTasks.value.filter((t) => isTaskOverdueDate(t.status, t.dueDate, todayISO)).length
)
const segmentOriginCount = computed(
  () => scopedTasks.value.filter((t) => Boolean(t.sourceSegmentName) && t.status !== 'completed').length
)

function canOperateTask(task: SharedCrmTask): boolean {
  if (isAuditor.value) return false
  if (isTeamRole.value) return true
  return task.ownerName === store.currentUser.value.name
}

function taskStatusMeta(task: SharedCrmTask) {
  if (task.status === 'completed') return { label: '已办结', tone: 'crm-badge-success' }
  if (isTaskOverdueDate(task.status, task.dueDate, todayISO)) return { label: '已逾期', tone: 'crm-badge-danger' }
  return { label: '待处理', tone: 'crm-badge-brand' }
}

function categoryTone(cat: SharedCrmTask['taskCategory']) {
  const map: Record<SharedCrmTask['taskCategory'], string> = {
    续费回访: 'crm-badge-brand',
    客户回信: 'crm-badge-danger',
    线索首联: 'crm-badge-teal',
    认证补件: 'crm-badge-warning',
    常规跟进: 'crm-badge-info',
  }
  return map[cat] || 'crm-badge-neutral'
}

// ============================================================================
// 弹窗 1：直接新建日程任务（严格走 upsertSharedTask 防重规则）
// ============================================================================
const showCreateModal = ref(false)
const createForm = reactive({
  targetType: 'company' as 'company' | 'lead',
  targetId: '',
  contactName: '',
  taskCategory: '常规跟进' as SharedCrmTask['taskCategory'],
  title: '',
  dueDate: selectedDate.value,
  dueTime: '10:30',
  ownerName: store.currentUser.value.name,
  note: '',
})

const selectableCompanies = computed(() => store.state.companies.filter((c) => !c.isBlacklisted))

function syncContactFromTarget() {
  if (createForm.targetType === 'company') {
    const comp = selectableCompanies.value.find((c) => c.id === createForm.targetId)
    if (comp) {
      const primary = comp.contacts.find((ct) => ct.isPrimary) || comp.contacts[0]
      createForm.contactName = primary?.name || '主联系人'
    }
  } else {
    const lead = store.state.leads.find((l) => l.id === createForm.targetId)
    if (lead) {
      createForm.contactName = lead.name
    }
  }
}

function openCreateModal(presetDate?: string) {
  if (isAuditor.value) {
    notifyToast('审核岗为只读视角，不可新建销售跟进日程', 'warning')
    return
  }
  createForm.targetType = 'company'
  createForm.targetId = selectableCompanies.value[0]?.id || ''
  syncContactFromTarget()
  createForm.taskCategory = '常规跟进'
  createForm.title = ''
  createForm.dueDate = presetDate || selectedDate.value || todayISO
  createForm.dueTime = '10:30'
  createForm.ownerName = store.currentUser.value.name
  createForm.note = ''
  showCreateModal.value = true
}

function submitCreateTask() {
  if (!createForm.targetId || !createForm.title.trim() || !createForm.dueDate) {
    notifyToast('请选择关联客户/线索并填写日程事项与日期', 'warning')
    return
  }
  const targetName =
    createForm.targetType === 'company'
      ? selectableCompanies.value.find((c) => c.id === createForm.targetId)?.name || '未知公司'
      : store.state.leads.find((l) => l.id === createForm.targetId)?.companyName || '未知线索'

  const res = store.upsertSharedTask({
    targetType: createForm.targetType,
    targetId: createForm.targetId,
    targetName,
    contactName: createForm.contactName.trim() || '主联系人',
    taskCategory: createForm.taskCategory,
    title: createForm.title.trim(),
    dueDate: createForm.dueDate,
    dueTime: createForm.dueTime || '10:30',
    ownerName: isTeamRole.value ? createForm.ownerName : store.currentUser.value.name,
    note: createForm.note.trim() || '在 01 My工作台日程新建，与线索/公司档案实时同步。',
  })

  if (res.created) {
    store.pushBusEvent(
      '01 My工作台',
      createForm.targetType === 'company' ? '06 公司客户' : '05 线索库',
      store.currentUser.value.name,
      `新建日程「${res.task.title}」（${targetName} · ${res.task.dueDate} ${res.task.dueTime}）`
    )
    notifyToast(`已新建日程并同步至${createForm.targetType === 'company' ? ' 06 公司客户' : ' 05 线索库'}！`)
  } else {
    notifyToast(
      `共用日程防重提示：「${targetName}」已有未结「${createForm.taskCategory}」任务（${res.task.dueDate}），已沿用原任务不重复新建！`,
      'info'
    )
  }

  selectDay(res.task.dueDate)
  showCreateModal.value = false
}

// ============================================================================
// 弹窗 2：任务改期（严格只改原任务、保留原时间与原因，不新建任务）
// ============================================================================
const rescheduleTarget = ref<SharedCrmTask | null>(null)
const rescheduleForm = reactive({
  newDate: '',
  newTime: '14:00',
  reason: '',
})
const quickRescheduleReasons = ['客户出差/休假另约', '等待客户内部预算审批', '补齐报价与供应商资料后回访', '时差原因顺延至次日']

function openRescheduleModal(task: SharedCrmTask) {
  if (!canOperateTask(task)) {
    notifyToast('当前账号对该日程仅有查看权限，无法改期', 'warning')
    return
  }
  rescheduleTarget.value = task
  rescheduleForm.newDate = addDaysISO(task.dueDate < todayISO ? todayISO : task.dueDate, 2)
  rescheduleForm.newTime = task.dueTime || '14:00'
  rescheduleForm.reason = ''
}

function submitReschedule() {
  if (!rescheduleTarget.value) return
  if (!rescheduleForm.newDate || !rescheduleForm.reason.trim()) {
    notifyToast('请填写改期后的日期与改期原因（保留追溯轨迹）', 'warning')
    return
  }
  const t = rescheduleTarget.value
  const oldDateStr = `${t.dueDate} ${t.dueTime}`
  store.rescheduleTask(t.id, rescheduleForm.newDate, rescheduleForm.newTime || '14:00', rescheduleForm.reason.trim())
  store.pushBusEvent(
    '01 My工作台',
    t.targetType === 'company' ? '06 公司客户' : '05 线索库',
    store.currentUser.value.name,
    `将「${t.targetName}」日程从 ${oldDateStr} 改期至 ${rescheduleForm.newDate}（仅修改原任务，原因：${rescheduleForm.reason.trim()}）`
  )
  selectDay(rescheduleForm.newDate)
  rescheduleTarget.value = null
}

// ============================================================================
// 弹窗 3：记录跟进结果并办结（支持双时间戳区分 + 办结后另约下次回访才建新任务）
// ============================================================================
const completeTarget = ref<SharedCrmTask | null>(null)
const completeForm = reactive({
  commMode: 'inbound_effective' as 'inbound_effective' | 'outbound_only',
  conclusion: '',
  scheduleNext: true,
  nextTitle: '',
  nextDate: '',
  nextTime: '10:30',
})

function openCompleteModal(task: SharedCrmTask) {
  if (!canOperateTask(task)) {
    notifyToast('当前账号对该日程仅有查看权限，无法办结', 'warning')
    return
  }
  completeTarget.value = task
  completeForm.commMode = 'inbound_effective'
  completeForm.conclusion = ''
  completeForm.scheduleNext = true
  completeForm.nextTitle = `后续回访：${task.targetName} 推进下一步方案`
  completeForm.nextDate = addDaysISO(todayISO, 3)
  completeForm.nextTime = '10:30'
}

function submitComplete() {
  if (!completeTarget.value) return
  if (!completeForm.conclusion.trim()) {
    notifyToast('请先填写本次沟通/处理结果结论', 'warning')
    return
  }
  if (completeForm.scheduleNext && (!completeForm.nextTitle.trim() || !completeForm.nextDate)) {
    notifyToast('勾选另约下次回访时，请填写下次回访主题与日期', 'warning')
    return
  }

  const t = completeTarget.value
  const nextPayload = completeForm.scheduleNext
    ? {
        title: completeForm.nextTitle.trim(),
        dueDate: completeForm.nextDate,
        dueTime: completeForm.nextTime || '10:30',
      }
    : undefined

  // 严格执行会议手写修订：区分「单向发信（仅更新最近联系时间）」与「实质回复（同步更新最近有效沟通时间）」
  if (completeForm.commMode === 'inbound_effective') {
    store.completeTaskAndOptionalNext(t.id, completeForm.conclusion.trim(), nextPayload)
  } else {
    t.status = 'completed'
    t.note = `${t.note} | 办结结论（单向联系）：${completeForm.conclusion.trim()}`
    if (t.targetType === 'company') {
      store.recordCompanyFollowUp({
        companyId: t.targetId,
        contactName: t.contactName,
        communicationMode: 'outbound_only',
        channel: 'email',
        title: `完成日程任务（单向触达）：${t.title}`,
        summary: completeForm.conclusion.trim(),
        nextPlan: nextPayload ? `${nextPayload.dueDate} ${nextPayload.title}` : undefined,
      })
    }
    if (nextPayload) {
      store.upsertSharedTask({
        targetType: t.targetType,
        targetId: t.targetId,
        targetName: t.targetName,
        contactName: t.contactName,
        taskCategory: t.taskCategory,
        title: nextPayload.title,
        dueDate: nextPayload.dueDate,
        dueTime: nextPayload.dueTime,
        ownerName: t.ownerName,
        note: '上一任务办结后另约的下一次回访（生成新日程）',
      })
    }
    notifyToast('任务已办结！单向联系仅更新「最近联系时间」，未改动「最近有效沟通时间」。')
  }

  store.pushBusEvent(
    '01 My工作台',
    t.targetType === 'company' ? '06 公司客户' : '05 线索库',
    store.currentUser.value.name,
    `办结「${t.targetName}」日程（${completeForm.commMode === 'inbound_effective' ? '实质回复' : '单向联系'}）${nextPayload ? `并另约 ${nextPayload.dueDate} 下次回访` : ''}`
  )

  if (nextPayload) {
    emit('jump-to-date', nextPayload.dueDate)
  }
  completeTarget.value = null
}

defineExpose({ openCreateModal, selectDay })
</script>

<template>
  <section class="sched-root">
    <!-- 顶部工具条 + 会议修订重点提醒 -->
    <div class="sched-toolbar crm-card">
      <div class="st-left">
        <div class="mode-switch" role="tablist" aria-label="日历视图切换">
          <button
            type="button"
            class="ms-btn"
            :class="{ active: calendarMode === 'month' }"
            @click="calendarMode = 'month'"
          >
            <Calendar :size="14" /> 月历视图
          </button>
          <button
            type="button"
            class="ms-btn"
            :class="{ active: calendarMode === 'week' }"
            @click="calendarMode = 'week'"
          >
            <CalendarClock :size="14" /> 周历视图
          </button>
        </div>

        <div v-if="isTeamRole" class="mode-switch">
          <button
            type="button"
            class="ms-btn"
            :class="{ active: ownerScope === 'mine' }"
            @click="ownerScope = 'mine'"
          >
            本人日程
          </button>
          <button
            type="button"
            class="ms-btn"
            :class="{ active: ownerScope === 'team' }"
            @click="ownerScope = 'team'"
          >
            团队全部
          </button>
        </div>

        <select v-model="statusFilter" class="crm-select st-select" aria-label="状态筛选">
          <option value="all">全部状态</option>
          <option value="open">仅看未结 ({{ openTasksCount }})</option>
          <option value="overdue">仅看逾期 ({{ overdueTasksCount }})</option>
          <option value="completed">已办结</option>
        </select>

        <select v-model="categoryFilter" class="crm-select st-select" aria-label="类别筛选">
          <option value="all">全部任务类别</option>
          <option value="续费回访">续费回访</option>
          <option value="客户回信">客户回信</option>
          <option value="线索首联">线索首联</option>
          <option value="认证补件">认证补件</option>
          <option value="常规跟进">常规跟进</option>
        </select>
      </div>

      <div class="st-right">
        <span class="crm-badge crm-badge-brand">
          <Sparkles :size="12" /> 修订重点 ■ 共用日程防重 · 客群来源 {{ segmentOriginCount }} 项
        </span>
        <button
          type="button"
          class="crm-btn crm-btn-primary crm-btn-sm"
          :disabled="isAuditor"
          @click="openCreateModal()"
        >
          <Plus :size="14" /> 新建日程
        </button>
      </div>
    </div>

    <!-- 主体双栏：左侧月历/周历，右侧同步选中日期的任务列表 -->
    <div class="sched-grid">
      <!-- 左侧日历面板 -->
      <div class="cal-panel crm-card">
        <div class="cal-head">
          <div class="cal-nav">
            <button type="button" class="crm-btn crm-btn-outline crm-btn-sm" @click="shiftCalendar(-1)">
              <ChevronLeft :size="14" />
            </button>
            <strong class="cal-title tabular-nums">{{ calendarTitle }}</strong>
            <button type="button" class="crm-btn crm-btn-outline crm-btn-sm" @click="shiftCalendar(1)">
              <ChevronRight :size="14" />
            </button>
          </div>
          <div class="cal-quick">
            <button type="button" class="crm-btn crm-btn-outline crm-btn-sm" @click="jumpToNearestTaskDay">
              定位待办日
            </button>
            <button type="button" class="crm-btn crm-btn-soft crm-btn-sm" @click="jumpToToday">今天</button>
          </div>
        </div>

        <div class="cal-weekdays">
          <span v-for="w in weekdayHeaders" :key="w">周{{ w }}</span>
        </div>

        <!-- 月历 6x7 网格 -->
        <div v-if="calendarMode === 'month'" class="cal-month-grid">
          <button
            v-for="cell in activeCells"
            :key="cell.dateStr"
            type="button"
            class="cal-cell"
            :class="{
              other: !cell.isCurrentMonth,
              today: cell.isToday,
              selected: cell.dateStr === selectedDate && rightListMode === 'selected_day',
              'has-overdue': dayStats(cell.dateStr).overdue > 0,
            }"
            @click="selectDay(cell.dateStr)"
          >
            <div class="cc-top">
              <span class="cc-num tabular-nums">{{ cell.dayNum }}</span>
              <span v-if="dayStats(cell.dateStr).overdue > 0" class="cc-red-dot" title="存在逾期任务" />
            </div>

            <div v-if="dayStats(cell.dateStr).total > 0" class="cc-badges">
              <span
                class="cc-count tabular-nums"
                :class="{
                  overdue: dayStats(cell.dateStr).overdue > 0,
                  done: dayStats(cell.dateStr).pending === 0 && dayStats(cell.dateStr).overdue === 0,
                }"
              >
                {{ dayStats(cell.dateStr).total }} 项
              </span>
              <span v-if="dayStats(cell.dateStr).overdue > 0" class="cc-overdue-mini tabular-nums">
                逾 {{ dayStats(cell.dateStr).overdue }}
              </span>
            </div>
            <div v-else class="cc-empty-slot" />
          </button>
        </div>

        <!-- 周历 7 列细化视图（直接展示每天日程条，对齐 PDF 第 2 页） -->
        <div v-else class="cal-week-grid">
          <div
            v-for="cell in activeCells"
            :key="cell.dateStr"
            class="week-col"
            :class="{
              today: cell.isToday,
              selected: cell.dateStr === selectedDate && rightListMode === 'selected_day',
            }"
            role="button"
            tabindex="0"
            @click="selectDay(cell.dateStr)"
            @keydown.enter="selectDay(cell.dateStr)"
          >
            <div class="wc-head">
              <span class="wc-day tabular-nums">{{ cell.dateStr.slice(5) }}</span>
              <span v-if="dayStats(cell.dateStr).overdue > 0" class="cc-red-dot" title="存在逾期任务" />
            </div>
            <div class="wc-body">
              <div
                v-for="task in dayStats(cell.dateStr).list"
                :key="task.id"
                class="wc-pill"
                :class="{
                  overdue: isTaskOverdueDate(task.status, task.dueDate, todayISO),
                  completed: task.status === 'completed',
                }"
                :title="`${task.dueTime} ${task.targetName} - ${task.title}`"
              >
                <span class="wc-time tabular-nums">{{ task.dueTime }}</span>
                <span class="wc-name">{{ task.targetName }}</span>
              </div>
              <span v-if="dayStats(cell.dateStr).total === 0" class="wc-none">无排期</span>
            </div>
          </div>
        </div>

        <div class="cal-legend">
          <span><i class="dot dot-overdue" /> 逾期红点</span>
          <span><i class="dot dot-pending" /> 待办任务数</span>
          <span><i class="dot dot-done" /> 已办结</span>
          <span class="legend-rule">提示：与 05 线索库 / 06 公司客户共用同一条任务记录</span>
        </div>
      </div>

      <!-- 右侧任务列表面板 -->
      <div class="list-panel crm-card">
        <div class="lp-head">
          <div class="lp-title-wrap">
            <h3 class="tabular-nums">
              <template v-if="rightListMode === 'selected_day'">
                {{ selectedDate }} {{ formatWeekdayZh(selectedDate) }} 日程
              </template>
              <template v-else>全部未结与逾期任务</template>
            </h3>
            <span class="lp-sub">
              共 {{ displayedTasks.length }} 条 · 点击公司名称直接滑出 06 公司客户 360 档案
            </span>
          </div>
          <div class="lp-tabs">
            <button
              type="button"
              class="ms-btn"
              :class="{ active: rightListMode === 'selected_day' }"
              @click="rightListMode = 'selected_day'"
            >
              当日 ({{ dayStats(selectedDate).total }})
            </button>
            <button
              type="button"
              class="ms-btn"
              :class="{ active: rightListMode === 'all_open' }"
              @click="rightListMode = 'all_open'"
            >
              全部未结 ({{ openTasksCount }})
            </button>
          </div>
        </div>

        <div v-if="displayedTasks.length === 0" class="lp-empty">
          <CrmEmptyState
            :title="rightListMode === 'selected_day' ? `${selectedDate} 暂无安排的日程任务` : '当前筛选条件下无未结任务'"
            description="可直接为当天新建跟进日程，或在左侧日历点击标有任务数的日期查看详情。"
          >
            <template #actions>
              <button
                type="button"
                class="crm-btn crm-btn-primary crm-btn-sm"
                :disabled="isAuditor"
                @click="openCreateModal(selectedDate)"
              >
                <Plus :size="14" /> 在 {{ selectedDate }} 新建日程
              </button>
              <button
                v-if="rightListMode === 'selected_day' && openTasksCount > 0"
                type="button"
                class="crm-btn crm-btn-outline crm-btn-sm"
                @click="rightListMode = 'all_open'"
              >
                查看全部 {{ openTasksCount }} 条未结任务
              </button>
            </template>
          </CrmEmptyState>
        </div>

        <div v-else class="task-list">
          <article
            v-for="task in displayedTasks"
            :key="task.id"
            class="task-card"
            :class="{
              overdue: isTaskOverdueDate(task.status, task.dueDate, todayISO),
              completed: task.status === 'completed',
            }"
          >
            <div class="tc-top">
              <div class="tc-time-group">
                <span class="tc-time tabular-nums">
                  <Clock :size="13" />
                  <template v-if="rightListMode === 'all_open'">{{ task.dueDate }} </template>
                  {{ task.dueTime }}
                </span>
                <span class="crm-badge" :class="categoryTone(task.taskCategory)">{{ task.taskCategory }}</span>
                <span class="crm-badge" :class="taskStatusMeta(task).tone">{{ taskStatusMeta(task).label }}</span>
              </div>
              <span class="tc-owner">
                <UserCheck :size="12" /> {{ task.ownerName }}
              </span>
            </div>

            <div class="tc-main">
              <div class="tc-title">{{ task.title }}</div>
              <div class="tc-meta-row">
                <button
                  v-if="task.targetType === 'company'"
                  type="button"
                  class="tc-link-btn"
                  @click="store.openCompanyDrawer(task.targetId)"
                >
                  🏢 {{ task.targetName }}
                  <ExternalLink :size="12" />
                </button>
                <button
                  v-else
                  type="button"
                  class="tc-link-btn lead"
                  @click="store.navigateToModule('05-leads')"
                >
                  👤 [线索] {{ task.targetName }}
                  <ExternalLink :size="12" />
                </button>
                <span class="tc-sep">·</span>
                <span class="tc-contact">联系人：{{ task.contactName }}</span>
              </div>

              <div v-if="task.sourceSegmentName" class="tc-segment">
                <button
                  type="button"
                  class="seg-pill"
                  @click="store.navigateToModule('06-customers', undefined, 'my_segments')"
                >
                  <Layers :size="12" /> 来源客群：{{ task.sourceSegmentName }}
                </button>
              </div>

              <p class="tc-note">{{ task.note }}</p>

              <!-- 改期轨迹（保留原承诺日期与原因） -->
              <div v-if="task.rescheduleHistory?.length" class="tc-history">
                <div class="th-title"><History :size="12" /> 改期轨迹（未新建重复任务）：</div>
                <div v-for="(h, idx) in task.rescheduleHistory" :key="idx" class="th-item tabular-nums">
                  原定 {{ h.oldDate }} → 原因：{{ h.reason }}（{{ h.updatedAt }}）
                </div>
              </div>
            </div>

            <div class="tc-actions">
              <template v-if="task.status !== 'completed'">
                <button
                  type="button"
                  class="crm-btn crm-btn-outline crm-btn-sm"
                  :disabled="!canOperateTask(task)"
                  @click="openRescheduleModal(task)"
                >
                  <CalendarClock :size="13" /> 改期（改原任务）
                </button>
                <button
                  type="button"
                  class="crm-btn crm-btn-teal crm-btn-sm"
                  :disabled="!canOperateTask(task)"
                  @click="openCompleteModal(task)"
                >
                  <CheckCircle2 :size="13" /> 记录结果并办结
                </button>
              </template>
              <span v-else class="tc-done-hint">
                <CheckCircle2 :size="13" /> 已同步回写档案时间线
              </span>

              <button
                v-if="task.targetType === 'company'"
                type="button"
                class="crm-btn crm-btn-soft crm-btn-sm"
                @click="store.openCompanyDrawer(task.targetId)"
              >
                360 档案
              </button>
            </div>
          </article>
        </div>
      </div>
    </div>

    <!-- 弹窗 1：新建共用日程 -->
    <div v-if="showCreateModal" class="modal-backdrop" @click.self="showCreateModal = false">
      <div class="modal-card crm-card">
        <div class="modal-head">
          <div>
            <h3>新建共用跟进日程</h3>
            <p>同一对象同一事项若已有未结任务，系统将自动沿用原任务，绝不重复建单</p>
          </div>
          <button type="button" class="icon-close" @click="showCreateModal = false"><X :size="16" /></button>
        </div>

        <div class="modal-body">
          <div class="form-row-2">
            <label class="field">
              <span>关联对象类型</span>
              <select
                v-model="createForm.targetType"
                class="crm-select"
                @change="
                  createForm.targetId =
                    createForm.targetType === 'company'
                      ? selectableCompanies[0]?.id || ''
                      : store.state.leads[0]?.id || '';
                  syncContactFromTarget()
                "
              >
                <option value="company">06 公司客户（按公司主档）</option>
                <option value="lead">05 线索库（按个人主档）</option>
              </select>
            </label>

            <label class="field">
              <span>选择{{ createForm.targetType === 'company' ? '公司客户' : '线索联系人' }}</span>
              <select v-model="createForm.targetId" class="crm-select" @change="syncContactFromTarget">
                <template v-if="createForm.targetType === 'company'">
                  <option v-for="c in selectableCompanies" :key="c.id" :value="c.id">
                    {{ c.name }}（{{ c.ownerName || '公海' }}）
                  </option>
                </template>
                <template v-else>
                  <option v-for="l in store.state.leads" :key="l.id" :value="l.id">
                    {{ l.name }} · {{ l.companyName }}（{{ l.ownerName || '未分配' }}）
                  </option>
                </template>
              </select>
            </label>
          </div>

          <div class="form-row-2">
            <label class="field">
              <span>联系人姓名</span>
              <input v-model="createForm.contactName" type="text" class="crm-input" placeholder="如：Ella Park" />
            </label>
            <label class="field">
              <span>任务类别（防重维度）</span>
              <select v-model="createForm.taskCategory" class="crm-select">
                <option value="常规跟进">常规跟进</option>
                <option value="续费回访">续费回访</option>
                <option value="客户回信">客户回信</option>
                <option value="线索首联">线索首联</option>
                <option value="认证补件">认证补件</option>
              </select>
            </label>
          </div>

          <label class="field">
            <span>日程事项标题 *</span>
            <input
              v-model="createForm.title"
              type="text"
              class="crm-input"
              placeholder="如：核对 2026 年度成果报告并确认 Gold 续签 PI"
            />
          </label>

          <div class="form-row-3">
            <label class="field">
              <span>约定日期 *</span>
              <input v-model="createForm.dueDate" type="date" class="crm-input" />
            </label>
            <label class="field">
              <span>约定时间</span>
              <input v-model="createForm.dueTime" type="time" class="crm-input" />
            </label>
            <label class="field">
              <span>负责同事</span>
              <select v-model="createForm.ownerName" class="crm-select" :disabled="!isTeamRole">
                <option v-for="s in store.staffList.filter((x) => x.role !== 'auditor')" :key="s.id" :value="s.name">
                  {{ s.name }}（{{ s.roleLabel }}）
                </option>
              </select>
            </label>
          </div>

          <label class="field">
            <span>备注与准备要点</span>
            <textarea
              v-model="createForm.note"
              rows="3"
              class="crm-textarea"
              placeholder="补充本次回访准备的报价单、供应商清单或痛点..."
            />
          </label>
        </div>

        <div class="modal-foot">
          <button type="button" class="crm-btn crm-btn-outline" @click="showCreateModal = false">取消</button>
          <button type="button" class="crm-btn crm-btn-primary" @click="submitCreateTask">保存并同步日程</button>
        </div>
      </div>
    </div>

    <!-- 弹窗 2：任务改期 -->
    <div v-if="rescheduleTarget" class="modal-backdrop" @click.self="rescheduleTarget = null">
      <div class="modal-card crm-card">
        <div class="modal-head">
          <div>
            <h3>改期日程（只更新原任务）</h3>
            <p>
              对象：{{ rescheduleTarget.targetName }} · 原定 {{ rescheduleTarget.dueDate }} {{ rescheduleTarget.dueTime }}
            </p>
          </div>
          <button type="button" class="icon-close" @click="rescheduleTarget = null"><X :size="16" /></button>
        </div>

        <div class="modal-body">
          <div class="rule-callout">
            会议手写规则：改期直接更新当前任务的截止时间并留存原承诺日期与改期原因，<strong>绝不新建重复任务</strong>。
          </div>

          <div class="form-row-2">
            <label class="field">
              <span>改期后日期 *</span>
              <input v-model="rescheduleForm.newDate" type="date" class="crm-input" />
            </label>
            <label class="field">
              <span>改期后时间</span>
              <input v-model="rescheduleForm.newTime" type="time" class="crm-input" />
            </label>
          </div>

          <label class="field">
            <span>改期原因（留痕必填）*</span>
            <input
              v-model="rescheduleForm.reason"
              type="text"
              class="crm-input"
              placeholder="请输入改期原因，或点选下方快捷原因"
            />
          </label>

          <div class="quick-chips">
            <button
              v-for="r in quickRescheduleReasons"
              :key="r"
              type="button"
              class="chip-btn"
              @click="rescheduleForm.reason = r"
            >
              {{ r }}
            </button>
          </div>
        </div>

        <div class="modal-foot">
          <button type="button" class="crm-btn crm-btn-outline" @click="rescheduleTarget = null">取消</button>
          <button type="button" class="crm-btn crm-btn-primary" @click="submitReschedule">确认改期</button>
        </div>
      </div>
    </div>

    <!-- 弹窗 3：记录结果并办结（支持另约下次回访） -->
    <div v-if="completeTarget" class="modal-backdrop" @click.self="completeTarget = null">
      <div class="modal-card crm-card">
        <div class="modal-head">
          <div>
            <h3>记录跟进结果并办结任务</h3>
            <p>{{ completeTarget.targetName }} · {{ completeTarget.contactName }} · {{ completeTarget.title }}</p>
          </div>
          <button type="button" class="icon-close" @click="completeTarget = null"><X :size="16" /></button>
        </div>

        <div class="modal-body">
          <div class="field">
            <span>本次沟通时间戳口径（会议手写双时间戳铁律）*</span>
            <div class="radio-cards">
              <label class="radio-card" :class="{ active: completeForm.commMode === 'inbound_effective' }">
                <input v-model="completeForm.commMode" type="radio" value="inbound_effective" />
                <div>
                  <strong>客户实质回复 / 双向有效沟通</strong>
                  <small>同时更新「最近联系时间」与「最近有效沟通时间」</small>
                </div>
              </label>
              <label class="radio-card" :class="{ active: completeForm.commMode === 'outbound_only' }">
                <input v-model="completeForm.commMode" type="radio" value="outbound_only" />
                <div>
                  <strong>单向发信 / 留言未接通</strong>
                  <small>仅更新「最近联系时间」，绝不刷高有效沟通次数</small>
                </div>
              </label>
            </div>
          </div>

          <label class="field">
            <span>本次跟进结论 *</span>
            <textarea
              v-model="completeForm.conclusion"
              rows="3"
              class="crm-textarea"
              placeholder="记录客户真实反馈、障碍或推进结果（将实时同步写入客户档案时间线）..."
            />
          </label>

          <label class="next-toggle">
            <input v-model="completeForm.scheduleNext" type="checkbox" />
            <span><strong>办结后另约下一次回访</strong>（满足“办结后另约才建新任务”规则）</span>
          </label>

          <div v-if="completeForm.scheduleNext" class="next-box">
            <label class="field">
              <span>下次回访主题 *</span>
              <input v-model="completeForm.nextTitle" type="text" class="crm-input" />
            </label>
            <div class="form-row-2">
              <label class="field">
                <span>下次回访日期 *</span>
                <input v-model="completeForm.nextDate" type="date" class="crm-input" />
              </label>
              <label class="field">
                <span>下次回访时间</span>
                <input v-model="completeForm.nextTime" type="time" class="crm-input" />
              </label>
            </div>
          </div>
        </div>

        <div class="modal-foot">
          <button type="button" class="crm-btn crm-btn-outline" @click="completeTarget = null">取消</button>
          <button type="button" class="crm-btn crm-btn-primary" @click="submitComplete">确认办结并同步</button>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.sched-root {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.sched-toolbar {
  padding: 12px 16px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.st-left,
.st-right {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.mode-switch {
  display: inline-flex;
  background: var(--crm-bg-subtle);
  border: 1px solid var(--crm-border);
  border-radius: 8px;
  padding: 3px;
  gap: 2px;
}

.ms-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  border: none;
  background: transparent;
  padding: 5px 10px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 500;
  color: var(--crm-text-secondary);
  transition: all 0.15s;
}

.ms-btn.active {
  background: #fff;
  color: var(--crm-brand-active);
  font-weight: 600;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.08);
}

.st-select {
  height: 32px;
  font-size: 12px;
  padding: 0 10px;
}

.sched-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
  gap: 16px;
  align-items: start;
}

@media (max-width: 1120px) {
  .sched-grid {
    grid-template-columns: 1fr;
  }
}

.cal-panel {
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.cal-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.cal-nav,
.cal-quick {
  display: flex;
  align-items: center;
  gap: 8px;
}

.cal-title {
  font-size: 15px;
  color: var(--crm-ink);
  min-width: 126px;
  text-align: center;
}

.cal-weekdays {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 6px;
  text-align: center;
  font-size: 12px;
  font-weight: 600;
  color: var(--crm-text-muted);
  padding: 4px 0;
}

.cal-month-grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 6px;
}

.cal-cell {
  min-height: 70px;
  padding: 8px 7px;
  border-radius: 10px;
  border: 1px solid var(--crm-border);
  background: #fff;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  text-align: left;
  transition: border-color 0.15s, background 0.15s, box-shadow 0.15s;
}

.cal-cell:hover {
  border-color: var(--crm-brand-border);
  background: var(--crm-bg-subtle);
}

.cal-cell.other {
  background: var(--crm-bg-subtle);
  opacity: 0.55;
}

.cal-cell.today {
  border-color: var(--crm-teal-border);
  background: var(--crm-teal-soft);
}

.cal-cell.selected {
  border-color: var(--crm-brand);
  background: var(--crm-brand-soft);
  box-shadow: 0 0 0 2px rgba(237, 109, 30, 0.14);
}

.cal-cell.has-overdue:not(.selected) {
  border-color: #f3c6c3;
}

.cc-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.cc-num {
  font-size: 13px;
  font-weight: 600;
  color: var(--crm-ink);
}

.cal-cell.today .cc-num {
  color: var(--crm-teal);
}

.cal-cell.selected .cc-num {
  color: var(--crm-brand-active);
}

.cc-red-dot {
  width: 8px;
  height: 8px;
  border-radius: 999px;
  background: var(--crm-danger);
  box-shadow: 0 0 0 2px rgba(191, 65, 59, 0.2);
  flex: none;
}

.cc-badges {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.cc-count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  font-weight: 600;
  padding: 2px 5px;
  border-radius: 5px;
  background: var(--crm-brand-soft);
  color: var(--crm-brand-active);
  width: fit-content;
}

.cc-count.overdue {
  background: var(--crm-danger-soft);
  color: var(--crm-danger);
}

.cc-count.done {
  background: var(--crm-teal-soft);
  color: var(--crm-teal);
}

.cc-overdue-mini {
  font-size: 10px;
  color: var(--crm-danger);
  font-weight: 600;
}

.cc-empty-slot {
  height: 16px;
}

/* 周历视图 */
.cal-week-grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 6px;
}

.week-col {
  min-height: 220px;
  border: 1px solid var(--crm-border);
  border-radius: 10px;
  padding: 8px 6px;
  background: #fff;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 8px;
  transition: all 0.15s;
}

.week-col:hover {
  border-color: var(--crm-brand-border);
}

.week-col.today {
  background: var(--crm-teal-soft);
  border-color: var(--crm-teal-border);
}

.week-col.selected {
  background: var(--crm-brand-soft);
  border-color: var(--crm-brand);
}

.wc-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-bottom: 6px;
  border-bottom: 1px solid var(--crm-divider);
}

.wc-day {
  font-size: 12px;
  font-weight: 650;
  color: var(--crm-ink);
}

.wc-body {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.wc-pill {
  padding: 5px 6px;
  border-radius: 6px;
  background: var(--crm-bg-subtle);
  border-left: 3px solid var(--crm-brand);
  font-size: 11px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.wc-pill.overdue {
  background: var(--crm-danger-soft);
  border-left-color: var(--crm-danger);
}

.wc-pill.completed {
  background: var(--crm-teal-soft);
  border-left-color: var(--crm-teal);
  opacity: 0.78;
}

.wc-time {
  font-weight: 600;
  color: var(--crm-text-secondary);
}

.wc-name {
  color: var(--crm-ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.wc-none {
  font-size: 11px;
  color: var(--crm-text-subtle);
  text-align: center;
  margin-top: 12px;
}

.cal-legend {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
  font-size: 12px;
  color: var(--crm-text-muted);
  padding-top: 6px;
  border-top: 1px solid var(--crm-divider);
}

.cal-legend span {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.dot {
  width: 8px;
  height: 8px;
  border-radius: 999px;
  display: inline-block;
}

.dot-overdue { background: var(--crm-danger); }
.dot-pending { background: var(--crm-brand); }
.dot-done { background: var(--crm-teal); }

.legend-rule {
  margin-left: auto;
  color: var(--crm-text-secondary);
}

/* 右侧日程详情列表 */
.list-panel {
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-height: 480px;
}

.lp-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--crm-divider);
}

.lp-title-wrap h3 {
  font-size: 16px;
  color: var(--crm-ink);
}

.lp-sub {
  display: block;
  margin-top: 4px;
  font-size: 12px;
  color: var(--crm-text-muted);
}

.lp-tabs {
  display: inline-flex;
  background: var(--crm-bg-subtle);
  border: 1px solid var(--crm-border);
  border-radius: 8px;
  padding: 3px;
}

.task-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-height: 560px;
  overflow-y: auto;
  padding-right: 2px;
}

.task-card {
  border: 1px solid var(--crm-border);
  border-left: 3px solid var(--crm-brand);
  border-radius: 10px;
  padding: 13px 14px;
  background: #fff;
  display: flex;
  flex-direction: column;
  gap: 10px;
  transition: box-shadow 0.15s;
}

.task-card:hover {
  box-shadow: var(--crm-shadow-sm);
}

.task-card.overdue {
  border-left-color: var(--crm-danger);
  background: #fffbfa;
}

.task-card.completed {
  border-left-color: var(--crm-teal);
  background: var(--crm-bg-subtle);
  opacity: 0.88;
}

.tc-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.tc-time-group {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.tc-time {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 13px;
  font-weight: 650;
  color: var(--crm-ink);
}

.tc-owner {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: var(--crm-text-secondary);
}

.tc-main {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.tc-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--crm-ink);
}

.tc-meta-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  font-size: 12px;
}

.tc-link-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border: none;
  background: transparent;
  padding: 0;
  color: var(--crm-brand-active);
  font-weight: 600;
  font-size: 13px;
}

.tc-link-btn:hover {
  text-decoration: underline;
}

.tc-link-btn.lead {
  color: var(--crm-teal);
}

.tc-sep {
  color: var(--crm-text-subtle);
}

.tc-contact {
  color: var(--crm-text-secondary);
}

.seg-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  border: 1px solid var(--crm-brand-border);
  background: var(--crm-brand-soft);
  color: var(--crm-brand-active);
  padding: 3px 8px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 500;
}

.seg-pill:hover {
  background: #fdebd9;
}

.tc-note {
  font-size: 12px;
  color: var(--crm-text-secondary);
  line-height: 1.6;
}

.tc-history {
  background: var(--crm-warning-soft);
  border: 1px solid #f2dfb7;
  border-radius: 8px;
  padding: 8px 10px;
  font-size: 12px;
  color: var(--crm-warning);
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.th-title {
  display: flex;
  align-items: center;
  gap: 4px;
  font-weight: 600;
}

.tc-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding-top: 8px;
  border-top: 1px solid var(--crm-divider);
}

.tc-done-hint {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: var(--crm-teal);
  font-weight: 500;
}

/* 弹窗通用样式 */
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
  width: min(560px, 100%);
  max-height: 90vh;
  overflow-y: auto;
  padding: 0;
}

.modal-head {
  padding: 18px 20px;
  border-bottom: 1px solid var(--crm-border);
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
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
  color: var(--crm-text-secondary);
}

.icon-close:hover {
  background: var(--crm-bg-hover);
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
  font-weight: 500;
  color: var(--crm-text-secondary);
}

.form-row-2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.form-row-3 {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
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

.quick-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.chip-btn {
  border: 1px solid var(--crm-border-strong);
  background: var(--crm-bg-subtle);
  border-radius: 999px;
  padding: 4px 10px;
  font-size: 12px;
  color: var(--crm-text-secondary);
}

.chip-btn:hover {
  border-color: var(--crm-brand-border);
  background: var(--crm-brand-soft);
  color: var(--crm-brand-active);
}

.radio-cards {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.radio-card {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid var(--crm-border-strong);
  cursor: pointer;
  transition: all 0.15s;
}

.radio-card.active {
  border-color: var(--crm-brand);
  background: var(--crm-brand-soft);
}

.radio-card strong {
  display: block;
  font-size: 13px;
  color: var(--crm-ink);
}

.radio-card small {
  display: block;
  margin-top: 2px;
  font-size: 11px;
  color: var(--crm-text-muted);
  line-height: 1.45;
}

.next-toggle {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: var(--crm-ink);
  cursor: pointer;
}

.next-box {
  padding: 12px;
  border-radius: 10px;
  background: var(--crm-bg-subtle);
  border: 1px solid var(--crm-border);
  display: flex;
  flex-direction: column;
  gap: 10px;
}
</style>
