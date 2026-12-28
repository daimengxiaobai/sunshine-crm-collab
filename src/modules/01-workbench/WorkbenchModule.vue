<script setup lang="ts">
import { computed, nextTick, reactive, ref } from 'vue'
import {
  Activity,
  AlertTriangle,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  Crown,
  ExternalLink,
  Info,
  Mail,
  Plus,
  ShieldAlert,
  UserPlus,
} from 'lucide-vue-next'
import { CrmPageHeader, CrmStatCard } from '../../shared/ui'
import { shouldMaskCompanyForUser, useCrmStore } from '../../shared/crmSharedStore'
import { INITIAL_WORKBENCH_EMAIL_ALERTS, getTodayISO, isTaskOverdueDate } from './workbenchLocalData'
import type { WorkbenchEmailAlert, WorkbenchTab } from './workbenchTypes'
import SchedulePanel from './components/SchedulePanel.vue'
import NewLeadsPanel from './components/NewLeadsPanel.vue'
import EmailAlertsPanel from './components/EmailAlertsPanel.vue'
import RenewalRemindersPanel from './components/RenewalRemindersPanel.vue'
import TeamSupervisionPanel from './components/TeamSupervisionPanel.vue'

const store = useCrmStore()
const todayISO = getTodayISO()

const activeTab = ref<WorkbenchTab>('schedule')
const showRulesDrawer = ref(false)
const schedulePanelRef = ref<InstanceType<typeof SchedulePanel> | null>(null)

// 工作台本地新邮件提醒流（跨 EmailAlertsPanel 与 TeamSupervisionPanel 实时共享）
const workbenchEmails = reactive<WorkbenchEmailAlert[]>(
  INITIAL_WORKBENCH_EMAIL_ALERTS.map((m) => ({ ...m }))
)

const isTeamRole = computed(() => store.currentUser.value.role === 'manager' || store.currentUser.value.role === 'admin')
const isAuditor = computed(() => store.currentUser.value.role === 'auditor')

// ============================================================================
// 5 大核心 KPI 实时计算（严格遵循双计数口径：线索按人、客户按家、任务按项、邮件按封）
// ============================================================================
const scopedTasks = computed(() => {
  const myName = store.currentUser.value.name
  return store.state.tasks.filter((t) => isTeamRole.value || isAuditor.value || t.ownerName === myName)
})

const openTasksCount = computed(() => scopedTasks.value.filter((t) => t.status !== 'completed').length)
const overdueTasksCount = computed(
  () => scopedTasks.value.filter((t) => isTaskOverdueDate(t.status, t.dueDate, todayISO)).length
)

const recentLeadsCount = computed(
  () => store.state.leads.filter((l) => l.createdAt >= '2026-12-19' || l.createdAt === todayISO).length
)
const unassignedLeadsCount = computed(() => store.state.leads.filter((l) => l.ownerName === null).length)

const validUnreadEmails = computed(() => {
  const myName = store.currentUser.value.name
  return workbenchEmails.filter((m) => {
    if (m.noiseType !== 'none' || !m.isUnread || m.isProcessed) return false
    const comp = m.companyId ? store.state.companies.find((c) => c.id === m.companyId) : undefined
    const owner = comp ? comp.ownerName : m.ownerName
    if (isTeamRole.value || isAuditor.value) return true
    return owner === null || owner === myName
  })
})

const poolReplyCount = computed(() =>
  validUnreadEmails.value.filter((m) => {
    const comp = m.companyId ? store.state.companies.find((c) => c.id === m.companyId) : undefined
    return (comp ? comp.ownerName : m.ownerName) === null
  }).length
)

const filteredNoiseCount = computed(() => workbenchEmails.filter((m) => m.noiseType !== 'none').length)

const renewalBreakdown = computed(() => {
  const active = store.state.companies.filter((c) => !c.isBlacklisted)
  const trial = active.filter(
    (c) => c.membershipState === '体验在期' && c.daysToExpire !== null && c.daysToExpire >= 0 && c.daysToExpire <= 30
  ).length
  const paid = active.filter(
    (c) =>
      c.membershipState === '付费在期·尚未续签' &&
      c.daysToExpire !== null &&
      c.daysToExpire >= 0 &&
      c.daysToExpire <= 30
  ).length
  const expired = active.filter(
    (c) =>
      c.membershipState === '已过期未续' ||
      ((c.membershipState === '付费在期·尚未续签' || c.membershipState === '体验在期') &&
        c.daysToExpire !== null &&
        c.daysToExpire < 0)
  ).length
  return { trial, paid, expired, total: trial + paid + expired }
})

const supervisionCount = computed(() => {
  const myName = store.currentUser.value.name
  const activeCompanies = store.state.companies.filter((c) => !c.isBlacklisted)
  let count = 0

  // 1. 已分配未联系
  activeCompanies.forEach((c) => {
    if (
      c.ownerName &&
      c.syncStatus !== 'anomaly' &&
      (c.followUpStage === 'pending_first' || c.lastContactAt === null) &&
      (isTeamRole.value || isAuditor.value || c.ownerName === myName)
    ) {
      count += 1
    }
  })
  store.state.leads.forEach((l) => {
    if (!l.ownerName || l.convertedCompanyId) return
    if (!isTeamRole.value && !isAuditor.value && l.ownerName !== myName) return
    const hasTask = store.state.tasks.some((t) => t.targetType === 'lead' && t.targetId === l.id)
    if (!hasTask) count += 1
  })

  // 2. 逾期任务
  count += overdueTasksCount.value

  // 3. 客户回信未处理
  count += validUnreadEmails.value.length

  // 4. 跟进中无下一步计划
  activeCompanies.forEach((c) => {
    if (c.followUpStage !== 'following' || !c.ownerName) return
    if (!isTeamRole.value && !isAuditor.value && c.ownerName !== myName) return
    const hasOpen = store.state.tasks.some(
      (t) => t.targetType === 'company' && t.targetId === c.id && t.status !== 'completed'
    )
    if (!hasOpen) count += 1
  })

  return count
})

const maskedCompanyCount = computed(
  () =>
    store.state.companies.filter(
      (c) => !c.isBlacklisted && shouldMaskCompanyForUser(c, store.currentUser.value)
    ).length
)

const latestBusEvent = computed(() => store.busActivityLog.value[0] || null)

function markEmailProcessed(emailId: string) {
  const target = workbenchEmails.find((m) => m.id === emailId)
  if (target) {
    target.isUnread = false
    target.isProcessed = true
  }
}

async function openScheduleOnDate(dateStr: string) {
  activeTab.value = 'schedule'
  await nextTick()
  schedulePanelRef.value?.selectDay(dateStr)
}

async function triggerQuickCreateTask() {
  activeTab.value = 'schedule'
  await nextTick()
  schedulePanelRef.value?.openCreateModal()
}

const tabs = computed(() => [
  {
    key: 'schedule' as WorkbenchTab,
    label: '我的日程',
    badge: `${openTasksCount.value}`,
    focus: true,
    icon: CalendarDays,
  },
  {
    key: 'new_leads' as WorkbenchTab,
    label: '新增线索',
    badge: `${recentLeadsCount.value}人`,
    focus: false,
    icon: UserPlus,
  },
  {
    key: 'mail_alerts' as WorkbenchTab,
    label: '新邮件提醒',
    badge: `${validUnreadEmails.value.length}`,
    focus: false,
    icon: Mail,
  },
  {
    key: 'renewals' as WorkbenchTab,
    label: '续签到期提醒',
    badge: `${renewalBreakdown.value.total}家`,
    focus: false,
    icon: Crown,
  },
  {
    key: 'supervision' as WorkbenchTab,
    label: '团队异常督办',
    badge: `${supervisionCount.value}`,
    focus: false,
    icon: AlertTriangle,
  },
])
</script>

<template>
  <div class="wb-page">
    <!-- 顶部标准页头 -->
    <CrmPageHeader
      code="01"
      title="My工作台"
      :subtitle="`欢迎回来，${store.currentUser.value.name}（${store.currentUser.value.roleLabel}）· 统一调度月历/周历日程、今日新增线索首联、公海高优回信、30天续签转正与团队异常督办`"
    >
      <template #badges>
        <span
          class="crm-badge"
          :class="isAuditor ? 'crm-badge-warning' : isTeamRole ? 'crm-badge-teal' : 'crm-badge-brand'"
        >
          {{ isAuditor ? '平台审核只读视角' : isTeamRole ? '主管团队督办视角' : '业务员执行视角' }}
        </span>
        <button type="button" class="rules-toggle-btn" @click="showRulesDrawer = !showRulesDrawer">
          <Info :size="13" />
          会议拍板口径
          <ChevronUp v-if="showRulesDrawer" :size="13" />
          <ChevronDown v-else :size="13" />
        </button>
      </template>

      <template #actions>
        <button
          type="button"
          class="crm-btn crm-btn-outline"
          @click="store.navigateToModule('05-leads')"
        >
          05 线索库 <ExternalLink :size="13" />
        </button>
        <button
          type="button"
          class="crm-btn crm-btn-outline"
          @click="store.navigateToModule('06-customers')"
        >
          06 公司客户 <ExternalLink :size="13" />
        </button>
        <button
          type="button"
          class="crm-btn crm-btn-primary"
          :disabled="isAuditor"
          @click="triggerQuickCreateTask"
        >
          <Plus :size="15" /> 新建日程任务
        </button>
      </template>
    </CrmPageHeader>

    <!-- 审核岗只读保护提示 -->
    <div v-if="isAuditor" class="auditor-banner">
      <ShieldAlert :size="16" />
      <span>
        当前处于<strong>平台审核岗（只读视角）</strong>：可全局巡检工作台日程、线索与到期分布，但不允许认领公海客户、发信或派发销售日程；资质与店铺审核请通过对应入口前往现有 SUNSHINE 平台后台办理。
      </span>
    </div>

    <!-- 会议手写拍板与跨模块联动规则说明（可折叠） -->
    <div v-if="showRulesDrawer" class="rules-box crm-card">
      <div class="rb-grid">
        <div class="rb-item">
          <strong>■ 修订重点：共用日程与防重规则</strong>
          <p>
            本工作台与「05 线索库」「06 公司客户」共用全局 <code>store.state.tasks</code>：改期只改原任务并留存原承诺日期与原因；只有当前任务办结后另约下一次回访才建新任务。
          </p>
        </div>
        <div class="rb-item">
          <strong>■ 双时间戳铁律（防假活跃）</strong>
          <p>
            销售发出邮件或未接通留言仅更新「最近联系时间」；仅当客户作出实质回复或完成双向有效沟通后，才同步更新「最近有效沟通时间」。
          </p>
        </div>
        <div class="rb-item">
          <strong>■ 权限脱敏与系统边界</strong>
          <p>
            当前视角下有 {{ maskedCompanyCount }} 家非本人/未认领客户受联系方式脱敏保护；企业资质与店铺审核积压交由现有平台审核岗处理，不混入销售异常督办。
          </p>
        </div>
      </div>
    </div>

    <!-- 顶部 5 个可点击 KPI 统计卡片（一键切换对应二级工作面板） -->
    <div class="kpi-grid">
      <CrmStatCard
        label="我的日程（未结）"
        :value="openTasksCount"
        unit="项"
        :hint="overdueTasksCount > 0 ? `含 ${overdueTasksCount} 项逾期任务，点此进入月历/周历` : '无逾期任务 · 共用全局日程池'"
        :tone="overdueTasksCount > 0 ? 'danger' : 'brand'"
        clickable
        :active="activeTab === 'schedule'"
        @click="activeTab = 'schedule'"
        @keydown.enter="activeTab = 'schedule'"
      />
      <CrmStatCard
        label="新增线索（最新批次）"
        :value="recentLeadsCount"
        unit="人"
        :hint="`未分配 ${unassignedLeadsCount} 人待指派/认领 · 仅按人去重`"
        tone="teal"
        clickable
        :active="activeTab === 'new_leads'"
        @click="activeTab = 'new_leads'"
        @keydown.enter="activeTab = 'new_leads'"
      />
      <CrmStatCard
        label="新邮件提醒（有效未读）"
        :value="validUnreadEmails.length"
        unit="封"
        :hint="
          poolReplyCount > 0
            ? `含 ${poolReplyCount} 封公海回信置顶 · 已滤噪音 ${filteredNoiseCount} 封`
            : `已自动过滤退信/退订/自动回复 ${filteredNoiseCount} 封`
        "
        :tone="poolReplyCount > 0 ? 'brand' : 'default'"
        clickable
        :active="activeTab === 'mail_alerts'"
        @click="activeTab = 'mail_alerts'"
        @keydown.enter="activeTab = 'mail_alerts'"
      />
      <CrmStatCard
        label="30天续签到期提醒"
        :value="renewalBreakdown.total"
        unit="家"
        :hint="`体验待转正 ${renewalBreakdown.trial} · 付费待续 ${renewalBreakdown.paid} · 已过期 ${renewalBreakdown.expired}`"
        tone="brand"
        clickable
        :active="activeTab === 'renewals'"
        @click="activeTab = 'renewals'"
        @keydown.enter="activeTab = 'renewals'"
      />
      <CrmStatCard
        label="团队异常督办"
        :value="supervisionCount"
        unit="项"
        hint="逾期 / 回信未处理 / 未首联 / 跟进无计划"
        :tone="supervisionCount > 0 ? 'danger' : 'teal'"
        clickable
        :active="activeTab === 'supervision'"
        @click="activeTab = 'supervision'"
        @keydown.enter="activeTab = 'supervision'"
      />
    </div>

    <!-- 5 大二级功能导航栏 + 最新跨模块联动脉冲条 -->
    <div class="nav-strip">
      <div class="tab-bar" role="tablist" aria-label="My工作台二级功能切换">
        <button
          v-for="tab in tabs"
          :key="tab.key"
          type="button"
          role="tab"
          :aria-selected="activeTab === tab.key"
          class="tab-btn"
          :class="{ active: activeTab === tab.key }"
          @click="activeTab = tab.key"
        >
          <component :is="tab.icon" :size="15" />
          <span>{{ tab.label }}</span>
          <span v-if="tab.focus" class="focus-dot" title="本次会议手写修订重点">■</span>
          <span class="tab-count tabular-nums">{{ tab.badge }}</span>
        </button>
      </div>

      <div v-if="latestBusEvent" class="bus-pulse" :title="latestBusEvent.summary">
        <Activity :size="13" class="bp-ico" />
        <span class="bp-src">{{ latestBusEvent.sourceModule }} → {{ latestBusEvent.targetModules }}</span>
        <span class="bp-text">{{ latestBusEvent.summary }}</span>
      </div>
    </div>

    <!-- 动态渲染当前激活的二级功能区 -->
    <main class="wb-content">
      <SchedulePanel
        v-if="activeTab === 'schedule'"
        ref="schedulePanelRef"
        @jump-to-date="openScheduleOnDate"
      />
      <NewLeadsPanel
        v-else-if="activeTab === 'new_leads'"
        @open-schedule="openScheduleOnDate"
      />
      <EmailAlertsPanel
        v-else-if="activeTab === 'mail_alerts'"
        :emails="workbenchEmails"
        @mark-processed="markEmailProcessed"
        @open-schedule="openScheduleOnDate"
      />
      <RenewalRemindersPanel
        v-else-if="activeTab === 'renewals'"
        @open-schedule="openScheduleOnDate"
      />
      <TeamSupervisionPanel
        v-else
        :emails="workbenchEmails"
        @open-schedule="openScheduleOnDate"
      />
    </main>
  </div>
</template>

<style scoped>
.wb-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

.rules-toggle-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border: 1px solid var(--crm-border-strong);
  background: #fff;
  color: var(--crm-text-secondary);
  border-radius: 6px;
  padding: 3px 9px;
  font-size: 12px;
  font-weight: 500;
}

.rules-toggle-btn:hover {
  border-color: var(--crm-brand-border);
  color: var(--crm-brand-active);
  background: var(--crm-brand-soft);
}

.auditor-banner {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 11px 15px;
  border-radius: 10px;
  background: var(--crm-warning-soft);
  border: 1px solid #f0d7a6;
  color: var(--crm-warning);
  font-size: 13px;
}

.rules-box {
  padding: 14px 16px;
  background: var(--crm-bg-subtle);
}

.rb-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
}

@media (max-width: 1020px) {
  .rb-grid {
    grid-template-columns: 1fr;
  }
}

.rb-item strong {
  display: block;
  font-size: 13px;
  color: var(--crm-ink);
  margin-bottom: 5px;
}

.rb-item p {
  font-size: 12px;
  color: var(--crm-text-secondary);
  line-height: 1.6;
}

.rb-item code {
  font-family: var(--crm-font-mono);
  font-size: 11px;
  background: #fff;
  padding: 1px 5px;
  border-radius: 4px;
  border: 1px solid var(--crm-border);
}

.kpi-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 14px;
}

@media (max-width: 1240px) {
  .kpi-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 820px) {
  .kpi-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.nav-strip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.tab-bar {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  background: var(--crm-bg-surface);
  border: 1px solid var(--crm-border);
  border-radius: 10px;
  padding: 4px;
}

.tab-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border: none;
  background: transparent;
  padding: 7px 12px;
  border-radius: 7px;
  font-size: 13px;
  font-weight: 500;
  color: var(--crm-text-secondary);
  transition: all 0.15s;
}

.tab-btn:hover {
  background: var(--crm-bg-subtle);
  color: var(--crm-ink);
}

.tab-btn.active {
  background: var(--crm-brand-soft);
  color: var(--crm-brand-active);
  font-weight: 650;
}

.focus-dot {
  font-size: 10px;
  color: var(--crm-brand);
  line-height: 1;
}

.tab-count {
  font-size: 11px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--crm-bg-hover);
  color: var(--crm-text-secondary);
}

.tab-btn.active .tab-count {
  background: var(--crm-brand);
  color: #fff;
}

.bus-pulse {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 440px;
  min-width: 0;
  padding: 6px 11px;
  border-radius: 8px;
  background: var(--crm-bg-surface);
  border: 1px solid var(--crm-border);
  font-size: 12px;
  color: var(--crm-text-secondary);
}

.bp-ico {
  color: var(--crm-teal);
  flex: none;
}

.bp-src {
  font-weight: 600;
  color: var(--crm-teal);
  white-space: nowrap;
  flex: none;
}

.bp-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.wb-content {
  min-width: 0;
}
</style>
