<script setup lang="ts">
import { computed, nextTick, reactive, ref } from 'vue'
import {
  ExternalLink,
  Plus,
  ShieldAlert,
} from 'lucide-vue-next'
import { CrmPageHeader, CrmStatCard } from '../../shared/ui'
import { useCrmStore } from '../../shared/crmSharedStore'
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
</script>

<template>
  <div class="wb-page">
    <!-- 顶部标准页头 -->
    <CrmPageHeader
      code="01"
      title="My工作台"
      :subtitle="`${store.currentUser.value.name} · ${store.currentUser.value.roleLabel}`"
    >
      <template #actions>
        <button
          type="button"
          class="crm-btn crm-btn-outline"
          @click="store.navigateToModule('05-leads')"
        >
          线索库 <ExternalLink :size="13" />
        </button>
        <button
          type="button"
          class="crm-btn crm-btn-outline"
          @click="store.navigateToModule('06-customers')"
        >
          公司客户 <ExternalLink :size="13" />
        </button>
        <button
          type="button"
          class="crm-btn crm-btn-primary"
          :disabled="isAuditor"
          @click="triggerQuickCreateTask"
        >
          <Plus :size="15" /> 新建日程
        </button>
      </template>
    </CrmPageHeader>

    <!-- 审核岗只读提示 -->
    <div v-if="isAuditor" class="auditor-banner">
      <ShieldAlert :size="16" />
      <span>当前为平台审核只读账号，仅支持查看数据，不可执行认领、发信或日程编辑。</span>
    </div>

    <!-- 顶部 5 个可点击 KPI 统计卡片（二级功能切换入口） -->
    <div class="kpi-grid" role="tablist" aria-label="My工作台功能切换">
      <CrmStatCard
        label="我的日程"
        :value="openTasksCount"
        unit="项"
        :hint="overdueTasksCount > 0 ? `含 ${overdueTasksCount} 项已逾期` : '暂无逾期任务'"
        :tone="overdueTasksCount > 0 ? 'danger' : 'brand'"
        clickable
        :active="activeTab === 'schedule'"
        @click="activeTab = 'schedule'"
        @keydown.enter="activeTab = 'schedule'"
      />
      <CrmStatCard
        label="新增线索"
        :value="recentLeadsCount"
        unit="人"
        :hint="`未分配 ${unassignedLeadsCount} 人待安排`"
        tone="teal"
        clickable
        :active="activeTab === 'new_leads'"
        @click="activeTab = 'new_leads'"
        @keydown.enter="activeTab = 'new_leads'"
      />
      <CrmStatCard
        label="新邮件提醒"
        :value="validUnreadEmails.length"
        unit="封"
        :hint="
          poolReplyCount > 0
            ? `含 ${poolReplyCount} 封公海客户回信`
            : `已过滤 ${filteredNoiseCount} 封退信与自动回复`
        "
        :tone="poolReplyCount > 0 ? 'brand' : 'default'"
        clickable
        :active="activeTab === 'mail_alerts'"
        @click="activeTab = 'mail_alerts'"
        @keydown.enter="activeTab = 'mail_alerts'"
      />
      <CrmStatCard
        label="续签到期提醒"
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
        hint="逾期 / 回信未处理 / 未首联 / 无计划"
        :tone="supervisionCount > 0 ? 'danger' : 'teal'"
        clickable
        :active="activeTab === 'supervision'"
        @click="activeTab = 'supervision'"
        @keydown.enter="activeTab = 'supervision'"
      />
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

.wb-content {
  min-width: 0;
}
</style>
