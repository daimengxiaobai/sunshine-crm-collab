<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import {
  CalendarPlus,
  CheckCircle2,
  Clock,
  ExternalLink,
  Plus,
  Search,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-vue-next'
import { CrmEmptyState } from '../../../shared/ui'
import type { SharedLeadSummary } from '../../../shared/types'
import { notifyToast, useCrmStore } from '../../../shared/crmSharedStore'
import { getTodayISO, LEAD_INTAKE_META } from '../workbenchLocalData'

const emit = defineEmits<{
  (e: 'open-schedule', dateStr: string): void
}>()

const store = useCrmStore()
const todayISO = getTodayISO()

const isTeamRole = computed(() => store.currentUser.value.role === 'manager' || store.currentUser.value.role === 'admin')
const isAuditor = computed(() => store.currentUser.value.role === 'auditor')
const assignableStaff = computed(() => store.staffList.filter((s) => s.role !== 'auditor'))

const scopeFilter = ref<'recent' | 'unassigned' | 'mine' | 'all'>('recent')
const sourceFilter = ref<'all' | SharedLeadSummary['source']>('all')
const keyword = ref('')

// 为每条未分配线索保留主管指派的下拉人选
const assignDraftMap = reactive<Record<string, string>>({})

function getAssignTarget(leadId: string): string {
  if (!assignDraftMap[leadId]) {
    assignDraftMap[leadId] = '陈倩倩'
  }
  return assignDraftMap[leadId]
}

function getIntakeMeta(lead: SharedLeadSummary) {
  return (
    LEAD_INTAKE_META[lead.id] || {
      intakeTime: '11:20',
      channelDetail: `${lead.source}入库线索`,
      remark: `意向品类：${lead.interestedMaterial}，建议尽快首联核实需求并引导注册 SUNSHINE。`,
    }
  )
}

function findFirstContactTask(lead: SharedLeadSummary) {
  return store.state.tasks.find(
    (t) =>
      (t.targetType === 'lead' && t.targetId === lead.id) ||
      (lead.convertedCompanyId && t.targetType === 'company' && t.targetId === lead.convertedCompanyId && t.taskCategory === '线索首联')
  )
}

const recentLeadsCount = computed(
  () => store.state.leads.filter((l) => l.createdAt >= '2026-12-19' || l.createdAt === todayISO).length
)
const unassignedCount = computed(() => store.state.leads.filter((l) => l.ownerName === null).length)
const myLeadsCount = computed(
  () => store.state.leads.filter((l) => l.ownerName === store.currentUser.value.name).length
)

const filteredLeads = computed(() => {
  const q = keyword.value.trim().toLowerCase()
  return [...store.state.leads]
    .filter((l) => {
      if (scopeFilter.value === 'recent' && !(l.createdAt >= '2026-12-19' || l.createdAt === todayISO)) return false
      if (scopeFilter.value === 'unassigned' && l.ownerName !== null) return false
      if (scopeFilter.value === 'mine' && l.ownerName !== store.currentUser.value.name) return false
      if (sourceFilter.value !== 'all' && l.source !== sourceFilter.value) return false
      if (!q) return true
      return (
        l.name.toLowerCase().includes(q) ||
        l.companyName.toLowerCase().includes(q) ||
        l.leadCode.toLowerCase().includes(q) ||
        l.interestedMaterial.toLowerCase().includes(q) ||
        l.country.toLowerCase().includes(q)
      )
    })
    .sort((a, b) => {
      const aTime = `${a.createdAt} ${getIntakeMeta(a).intakeTime}`
      const bTime = `${b.createdAt} ${getIntakeMeta(b).intakeTime}`
      return bTime.localeCompare(aTime)
    })
})

function ensureFirstContactTask(lead: SharedLeadSummary, ownerName: string, actionLabel: string) {
  const res = store.upsertSharedTask({
    targetType: 'lead',
    targetId: lead.id,
    targetName: lead.companyName,
    contactName: lead.name,
    taskCategory: '线索首联',
    title: `线索首联：联系 ${lead.name}（核实 ${lead.interestedMaterial} 需求）`,
    dueDate: todayISO,
    dueTime: '16:00',
    ownerName,
    note: `${actionLabel}自动生成首联任务（来源：${lead.source} · 同步至 01 My工作台与 05 线索库）`,
  })

  store.pushBusEvent(
    '01 My工作台',
    '05 线索库',
    store.currentUser.value.name,
    `${actionLabel}线索「${lead.name} / ${lead.companyName}」给 ${ownerName}，${res.created ? '自动生成首次联系任务' : '沿用已有首联任务'}`
  )

  notifyToast(
    `${actionLabel}成功！已为 ${ownerName} ${res.created ? '自动生成今日 16:00 首联任务' : '沿用既有首联任务'}并同步至「我的日程」。`
  )
}

function claimLead(lead: SharedLeadSummary) {
  if (isAuditor.value) {
    notifyToast('审核岗不可认领公海线索', 'warning')
    return
  }
  const myName = store.currentUser.value.name
  lead.ownerName = myName
  ensureFirstContactTask(lead, myName, '认领')
}

function assignLeadByManager(lead: SharedLeadSummary) {
  if (!isTeamRole.value) {
    notifyToast('仅主管或管理员可指派未分配线索给他人', 'warning')
    return
  }
  const targetOwner = getAssignTarget(lead.id)
  lead.ownerName = targetOwner
  ensureFirstContactTask(lead, targetOwner, '主管指派')
}

function createFirstContactNow(lead: SharedLeadSummary) {
  if (isAuditor.value) {
    notifyToast('审核岗不可安排销售首联任务', 'warning')
    return
  }
  const owner = lead.ownerName || store.currentUser.value.name
  ensureFirstContactTask(lead, owner, '补充首联安排')
}

// 快捷录入今日新线索（便于现场验证“今日入库 -> 认领/主管指派 -> 自动生任务”闭环）
const showAddModal = ref(false)
const addForm = reactive({
  name: '',
  companyName: '',
  title: 'Purchasing Manager',
  country: '美国',
  interestedMaterial: '废紫铜 / Millberry',
  source: '官网' as SharedLeadSummary['source'],
  assignMode: 'pool' as 'pool' | 'self',
})

function submitNewLead() {
  if (!addForm.name.trim() || !addForm.companyName.trim()) {
    notifyToast('请填写联系人姓名与公司名称', 'warning')
    return
  }
  const assignedOwner = addForm.assignMode === 'self' ? store.currentUser.value.name : null
  const newLead: SharedLeadSummary = {
    id: `lead-${Date.now()}`,
    leadCode: `LD-2026-${Math.floor(500 + Math.random() * 400)}`,
    name: addForm.name.trim(),
    companyName: addForm.companyName.trim(),
    title: addForm.title.trim() || 'Buyer',
    country: addForm.country.trim() || '美国',
    interestedMaterial: addForm.interestedMaterial.trim() || '废金属',
    registerStatus: '未注册',
    source: addForm.source,
    ownerName: assignedOwner,
    mailStatus: '可发送',
    createdAt: todayISO,
  }
  store.state.leads.unshift(newLead)
  if (assignedOwner) {
    ensureFirstContactTask(newLead, assignedOwner, '新入库直分')
  } else {
    store.pushBusEvent(
      '01 My工作台',
      '05 线索库',
      store.currentUser.value.name,
      `录入今日新线索「${newLead.name} / ${newLead.companyName}」（未分配，留给主管指派或销售认领）`
    )
    notifyToast(`已入库今日新线索「${newLead.name}」，当前未分配，可由主管指派或销售认领！`)
  }
  showAddModal.value = false
  addForm.name = ''
  addForm.companyName = ''
}
</script>

<template>
  <section class="leads-panel">
    <!-- 顶部规则与操作条 -->
    <div class="lp-toolbar crm-card">
      <div class="lpt-left">
        <div class="seg-tabs">
          <button
            type="button"
            class="seg-btn"
            :class="{ active: scopeFilter === 'recent' }"
            @click="scopeFilter = 'recent'"
          >
            今日/最新入库 <strong class="tabular-nums">{{ recentLeadsCount }}</strong>
          </button>
          <button
            type="button"
            class="seg-btn"
            :class="{ active: scopeFilter === 'unassigned' }"
            @click="scopeFilter = 'unassigned'"
          >
            未分配待指派 <strong class="tabular-nums">{{ unassignedCount }}</strong>
          </button>
          <button
            type="button"
            class="seg-btn"
            :class="{ active: scopeFilter === 'mine' }"
            @click="scopeFilter = 'mine'"
          >
            我的线索 <strong class="tabular-nums">{{ myLeadsCount }}</strong>
          </button>
          <button
            type="button"
            class="seg-btn"
            :class="{ active: scopeFilter === 'all' }"
            @click="scopeFilter = 'all'"
          >
            全部线索 <strong class="tabular-nums">{{ store.state.leads.length }}</strong>
          </button>
        </div>

        <select v-model="sourceFilter" class="crm-select compact-sel">
          <option value="all">全部首次来源</option>
          <option value="展会">展会</option>
          <option value="官网">官网</option>
          <option value="社媒">社媒</option>
          <option value="公开名录">公开名录</option>
        </select>

        <div class="search-box">
          <Search :size="14" class="sb-ico" />
          <input v-model="keyword" type="text" class="crm-input sb-input" placeholder="搜联系人 / 公司 / 品类..." />
        </div>
      </div>

      <div class="lpt-right">
        <button
          type="button"
          class="crm-btn crm-btn-primary crm-btn-sm"
          :disabled="isAuditor"
          @click="showAddModal = true"
        >
          <Plus :size="14" /> 录入今日新线索
        </button>
        <button type="button" class="crm-btn crm-btn-outline crm-btn-sm" @click="store.navigateToModule('05-leads')">
          进入 05 线索库 <ExternalLink :size="13" />
        </button>
      </div>
    </div>

    <!-- 双计数规则 + 指派规则提示条 -->
    <div class="rule-strip">
      <span>
        <strong>双计数铁律：</strong>线索严格按<strong>人</strong>去重计数（当前共 {{ store.state.leads.length }} 人），绝不与 06 公司客户家数相加。
      </span>
      <span>
        <strong>首联闭环：</strong>认领或主管指派后自动在「我的日程」生成首次联系任务；未分配线索保留在待指派池由主管分派。
      </span>
    </div>

    <!-- 明细表 -->
    <div class="crm-card">
      <div v-if="filteredLeads.length === 0">
        <CrmEmptyState
          title="当前筛选条件下暂无新增线索"
          description="可切换至「全部线索」查看历史入库明细，或点击右上角录入今日新线索验证首联任务联动。"
        />
      </div>

      <div v-else class="crm-table-wrap">
        <table class="crm-table">
          <thead>
            <tr>
              <th>入库时间</th>
              <th>联系人与职位</th>
              <th>所属企业与意向品类</th>
              <th>首次来源</th>
              <th>当前负责人</th>
              <th>首联任务状态</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="lead in filteredLeads" :key="lead.id">
              <td class="tabular-nums">
                <div class="cell-strong">{{ lead.createdAt }}</div>
                <div class="cell-sub"><Clock :size="11" /> {{ getIntakeMeta(lead).intakeTime }}</div>
              </td>
              <td>
                <div class="cell-strong">
                  {{ lead.name }}
                  <span class="code-tag tabular-nums">{{ lead.leadCode }}</span>
                </div>
                <div class="cell-sub">{{ lead.title }} · {{ lead.country }}</div>
                <div v-if="lead.mailStatus !== '可发送'" class="warn-mini">
                  <span class="crm-badge crm-badge-warning">邮件{{ lead.mailStatus }}</span>
                </div>
              </td>
              <td>
                <div class="cell-strong">
                  <button
                    v-if="lead.convertedCompanyId"
                    type="button"
                    class="link-inline"
                    @click="store.openCompanyDrawer(lead.convertedCompanyId)"
                  >
                    {{ lead.companyName }} <ExternalLink :size="12" />
                  </button>
                  <span v-else>{{ lead.companyName }}</span>
                </div>
                <div class="cell-sub">
                  意向：{{ lead.interestedMaterial }} ·
                  <span :class="lead.registerStatus === '已注册' ? 'text-teal' : 'text-muted'">
                    {{ lead.registerStatus }}
                  </span>
                </div>
              </td>
              <td>
                <span class="crm-badge crm-badge-info">{{ lead.source }}</span>
                <div class="cell-sub">{{ getIntakeMeta(lead).channelDetail }}</div>
              </td>
              <td>
                <template v-if="lead.ownerName">
                  <span class="crm-badge crm-badge-teal">
                    <UserCheck :size="12" /> {{ lead.ownerName }}
                  </span>
                </template>
                <template v-else>
                  <span class="crm-badge crm-badge-warning">未分配 · 留待主管指派</span>
                  <div v-if="isTeamRole" class="assign-inline">
                    <select v-model="assignDraftMap[lead.id]" class="crm-select mini-sel">
                      <option v-for="s in assignableStaff" :key="s.id" :value="s.name">{{ s.name }}</option>
                    </select>
                  </div>
                </template>
              </td>
              <td>
                <template v-if="findFirstContactTask(lead)">
                  <button
                    type="button"
                    class="task-jump-pill"
                    :class="findFirstContactTask(lead)!.status"
                    @click="emit('open-schedule', findFirstContactTask(lead)!.dueDate)"
                  >
                    <CheckCircle2 v-if="findFirstContactTask(lead)!.status === 'completed'" :size="12" />
                    <Clock v-else :size="12" />
                    {{
                      findFirstContactTask(lead)!.status === 'completed'
                        ? '首联已办结'
                        : `已排期 ${findFirstContactTask(lead)!.dueDate}`
                    }}
                  </button>
                </template>
                <span v-else class="cell-sub">尚未安排首联</span>
              </td>
              <td>
                <div class="act-group">
                  <template v-if="lead.ownerName === null">
                    <button
                      v-if="isTeamRole"
                      type="button"
                      class="crm-btn crm-btn-primary crm-btn-sm"
                      @click="assignLeadByManager(lead)"
                    >
                      <UserPlus :size="13" /> 指派并建首联
                    </button>
                    <button
                      type="button"
                      class="crm-btn crm-btn-soft crm-btn-sm"
                      :disabled="isAuditor"
                      @click="claimLead(lead)"
                    >
                      <UserCheck :size="13" /> 认领并首联
                    </button>
                  </template>
                  <template v-else-if="!findFirstContactTask(lead)">
                    <button
                      type="button"
                      class="crm-btn crm-btn-teal crm-btn-sm"
                      :disabled="isAuditor || (!isTeamRole && lead.ownerName !== store.currentUser.value.name)"
                      @click="createFirstContactNow(lead)"
                    >
                      <CalendarPlus :size="13" /> 生成首联任务
                    </button>
                  </template>
                  <button
                    v-else
                    type="button"
                    class="crm-btn crm-btn-outline crm-btn-sm"
                    @click="emit('open-schedule', findFirstContactTask(lead)!.dueDate)"
                  >
                    查看日程
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- 录入今日新线索弹窗 -->
    <div v-if="showAddModal" class="modal-backdrop" @click.self="showAddModal = false">
      <div class="modal-card crm-card">
        <div class="modal-head">
          <div>
            <h3>录入今日新增线索</h3>
            <p>实时写入共享线索池（05 线索库同步可见），选“未分配”将留给主管指派</p>
          </div>
          <button type="button" class="icon-close" @click="showAddModal = false"><X :size="16" /></button>
        </div>

        <div class="modal-body">
          <div class="form-row-2">
            <label class="field">
              <span>联系人姓名 *</span>
              <input v-model="addForm.name" type="text" class="crm-input" placeholder="如：David Ross" />
            </label>
            <label class="field">
              <span>职位</span>
              <input v-model="addForm.title" type="text" class="crm-input" />
            </label>
          </div>

          <div class="form-row-2">
            <label class="field">
              <span>所属公司名称 *</span>
              <input v-model="addForm.companyName" type="text" class="crm-input" placeholder="如：Atlantic Scrap Inc." />
            </label>
            <label class="field">
              <span>国家/地区</span>
              <input v-model="addForm.country" type="text" class="crm-input" />
            </label>
          </div>

          <div class="form-row-2">
            <label class="field">
              <span>首次来源</span>
              <select v-model="addForm.source" class="crm-select">
                <option value="官网">官网</option>
                <option value="展会">展会</option>
                <option value="社媒">社媒</option>
                <option value="公开名录">公开名录</option>
              </select>
            </label>
            <label class="field">
              <span>意向品类</span>
              <input v-model="addForm.interestedMaterial" type="text" class="crm-input" />
            </label>
          </div>

          <div class="field">
            <span>入库分配方式</span>
            <div class="assign-radio">
              <label>
                <input v-model="addForm.assignMode" type="radio" value="pool" />
                保留未分配（留给主管指派或公海认领）
              </label>
              <label>
                <input v-model="addForm.assignMode" type="radio" value="self" />
                归入本人名下并自动生成首联日程
              </label>
            </div>
          </div>
        </div>

        <div class="modal-foot">
          <button type="button" class="crm-btn crm-btn-outline" @click="showAddModal = false">取消</button>
          <button type="button" class="crm-btn crm-btn-primary" @click="submitNewLead">确认入库</button>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.leads-panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.lp-toolbar {
  padding: 12px 16px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.lpt-left,
.lpt-right {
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

.search-box {
  position: relative;
  display: flex;
  align-items: center;
}

.sb-ico {
  position: absolute;
  left: 10px;
  color: var(--crm-text-subtle);
  pointer-events: none;
}

.sb-input {
  height: 32px;
  padding-left: 30px;
  width: 210px;
  font-size: 12px;
}

.rule-strip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
  padding: 10px 14px;
  border-radius: 10px;
  background: var(--crm-teal-soft);
  border: 1px solid var(--crm-teal-border);
  font-size: 12px;
  color: var(--crm-teal);
}

.cell-strong {
  font-weight: 600;
  color: var(--crm-ink);
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.cell-sub {
  margin-top: 3px;
  font-size: 12px;
  color: var(--crm-text-muted);
  display: flex;
  align-items: center;
  gap: 4px;
}

.code-tag {
  font-family: var(--crm-font-mono);
  font-size: 11px;
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--crm-bg-hover);
  color: var(--crm-text-secondary);
}

.warn-mini {
  margin-top: 4px;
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

.text-teal {
  color: var(--crm-teal);
  font-weight: 600;
}

.text-muted {
  color: var(--crm-text-muted);
}

.assign-inline {
  margin-top: 6px;
}

.mini-sel {
  height: 28px;
  font-size: 12px;
  padding: 0 8px;
}

.task-jump-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  border: 1px solid var(--crm-brand-border);
  background: var(--crm-brand-soft);
  color: var(--crm-brand-active);
  padding: 4px 8px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 500;
}

.task-jump-pill.completed {
  border-color: var(--crm-teal-border);
  background: var(--crm-teal-soft);
  color: var(--crm-teal);
}

.act-group {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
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
  width: min(520px, 100%);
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

.form-row-2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.assign-radio {
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: 13px;
  color: var(--crm-ink);
}

.assign-radio label {
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
}
</style>
