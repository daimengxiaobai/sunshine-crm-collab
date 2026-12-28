<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import {
  Activity,
  ArrowRightLeft,
  Building2,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Globe,
  Mail,
  MessageSquare,
  Phone,
  Plus,
  ShieldAlert,
  Tag,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-vue-next'
import type { SharedLeadSummary } from '../../../shared/types'
import { maskSensitiveText, useCrmStore } from '../../../shared/crmSharedStore'
import { useLeadsModuleStore } from '../leadLocalStore'
import type { LeadTimelineItem } from '../leadTypes'

const props = defineProps<{
  lead: SharedLeadSummary
}>()

const emit = defineEmits<{
  close: []
  openConvert: [lead: SharedLeadSummary]
}>()

const crm = useCrmStore()
const leadsStore = useLeadsModuleStore()

const activeTab = ref<'profile' | 'timeline' | 'platform'>('profile')
const timelineFilter = ref<'all' | 'follow_up' | 'email' | 'chat'>('all')
const newTag = ref('')
const showTransferBox = ref(false)
const transferTarget = ref(crm.staffList.find((s) => s.role === 'sales')?.name || '肖楠')
const transferReason = ref('')

const followForm = reactive({
  category: 'follow_up' as LeadTimelineItem['category'],
  direction: 'inbound_effective' as 'outbound_only' | 'inbound_effective',
  title: '',
  summary: '',
  createNextTask: true,
  nextTaskTitle: '',
  nextTaskDate: '2026-12-29',
  nextTaskTime: '10:30',
})

const profile = computed(() => leadsStore.getLeadProfile(props.lead))
const isMasked = computed(() => leadsStore.shouldMaskLeadForUser(props.lead, crm.currentUser.value))
const canEdit = computed(() => leadsStore.canEditLeadForUser(props.lead, crm.currentUser.value))
const isAuditor = computed(() => crm.currentUser.value.role === 'auditor')
const isBlacklisted = computed(() => leadsStore.isCompanyBlacklisted(props.lead.companyName))

const linkedCompany = computed(() =>
  props.lead.convertedCompanyId
    ? crm.state.companies.find((c) => c.id === props.lead.convertedCompanyId)
    : undefined
)

const leadTasks = computed(() =>
  crm.state.tasks.filter((t) => t.targetType === 'lead' && t.targetId === props.lead.id)
)

const filteredTimelines = computed(() => {
  if (timelineFilter.value === 'all') return profile.value.timelines
  return profile.value.timelines.filter((t) => t.category === timelineFilter.value)
})

function handleAddTag() {
  if (!newTag.value.trim()) return
  leadsStore.addLeadTag(props.lead.id, newTag.value)
  newTag.value = ''
}

function handleTransfer() {
  leadsStore.assignOrTransferLead(props.lead.id, transferTarget.value, transferReason.value || '手工分配/转交')
  showTransferBox.value = false
  transferReason.value = ''
}

function handleSubmitFollowUp() {
  if (!followForm.title.trim() || !followForm.summary.trim()) return
  leadsStore.recordLeadFollowUp({
    leadId: props.lead.id,
    category: followForm.category,
    direction: followForm.direction,
    title: followForm.title.trim(),
    summary: followForm.summary.trim(),
    nextTaskTitle: followForm.createNextTask ? followForm.nextTaskTitle.trim() || `跟进 ${props.lead.name}` : undefined,
    nextTaskDate: followForm.createNextTask ? followForm.nextTaskDate : undefined,
    nextTaskTime: followForm.createNextTask ? followForm.nextTaskTime : undefined,
  })
  followForm.title = ''
  followForm.summary = ''
  followForm.nextTaskTitle = ''
}
</script>

<template>
  <div class="ldd-backdrop" @click.self="emit('close')">
    <aside class="ldd-drawer">
      <!-- 顶部头部 -->
      <header class="ldd-header">
        <div class="ldd-head-main">
          <div class="ldd-title-row">
            <h2>{{ lead.name }}</h2>
            <span class="ldd-code">{{ lead.leadCode }}</span>
            <span
              class="crm-badge"
              :class="lead.registerStatus === '已注册' ? 'crm-badge-teal' : 'crm-badge-neutral'"
            >
              {{ lead.registerStatus }}
            </span>
            <span
              v-if="lead.convertedCompanyId"
              class="crm-badge crm-badge-info"
            >
              已转公司客户
            </span>
            <span
              v-else-if="lead.ownerName === crm.currentUser.value.name"
              class="crm-badge crm-badge-brand"
            >
              我的线索
            </span>
            <span
              v-else-if="lead.ownerName === null"
              class="crm-badge crm-badge-warning"
            >
              线索公海
            </span>
            <span v-else class="crm-badge crm-badge-neutral">
              归属：{{ lead.ownerName }}
            </span>
          </div>
          <p class="ldd-sub">
            {{ lead.title }} · {{ lead.companyName }} · {{ lead.country }}（{{ profile.city }}）· 关注：{{ lead.interestedMaterial }}
          </p>
          <div class="ldd-head-actions">
            <button
              v-if="lead.ownerName === null && !isAuditor && !lead.convertedCompanyId"
              class="crm-btn crm-btn-primary crm-btn-sm"
              @click="leadsStore.claimLeadFromPool(lead.id)"
            >
              <UserPlus :size="14" />
              认领到「我的线索」
            </button>
            <button
              v-if="!isAuditor && !lead.convertedCompanyId"
              class="crm-btn crm-btn-outline crm-btn-sm"
              @click="showTransferBox = !showTransferBox"
            >
              <UserCheck :size="14" />
              分配 / 转交
            </button>
            <button
              v-if="lead.ownerName === null && !isAuditor && !lead.convertedCompanyId"
              class="crm-btn crm-btn-soft crm-btn-sm"
              @click="leadsStore.autoAssignLeadByRule(lead.id)"
            >
              按区域规则分配
            </button>
            <button
              v-if="!lead.convertedCompanyId && !isAuditor"
              class="crm-btn crm-btn-teal crm-btn-sm"
              @click="emit('openConvert', lead)"
            >
              <ArrowRightLeft :size="14" />
              转为公司客户
            </button>
            <button
              v-if="linkedCompany"
              class="crm-btn crm-btn-soft crm-btn-sm"
              @click="crm.openCompanyDrawer(linkedCompany.id)"
            >
              <Building2 :size="14" />
              查看所属公司 360 档案
            </button>
          </div>

          <!-- 分配 / 转交面板 -->
          <div v-if="showTransferBox" class="ldd-transfer-box">
            <select v-model="transferTarget" class="crm-select">
              <option
                v-for="s in crm.staffList.filter((m) => m.role !== 'auditor')"
                :key="s.id"
                :value="s.name"
              >
                {{ s.name }}（{{ s.roleLabel }}）
              </option>
            </select>
            <input
              v-model="transferReason"
              class="crm-input"
              placeholder="分配或转交原因（保留原承诺待办）"
            />
            <button class="crm-btn crm-btn-primary crm-btn-sm" @click="handleTransfer">确认</button>
          </div>
        </div>
        <button class="crm-btn crm-btn-outline crm-btn-sm" @click="emit('close')">
          <X :size="16" />
        </button>
      </header>

      <!-- 黑名单警示 -->
      <div v-if="isBlacklisted" class="ldd-alert-danger">
        <ShieldAlert :size="15" />
        <span>关联企业「{{ lead.companyName }}」处于整企禁联黑名单状态，不可认领或发起营销发信。</span>
      </div>

      <!-- 同步异常保护警示 -->
      <div v-if="profile.platform.syncStatus === 'anomaly'" class="ldd-alert-warn">
        <Clock :size="15" />
        <span>同步异常保护：该账号平台行为流延迟同步中（syncStatus=anomaly），系统不会将其误判为“从未浏览/未活跃”。</span>
      </div>

      <!-- 页签导航 -->
      <nav class="ldd-tabs">
        <button :class="{ active: activeTab === 'profile' }" @click="activeTab = 'profile'">
          个人档案与归因标签
        </button>
        <button :class="{ active: activeTab === 'timeline' }" @click="activeTab = 'timeline'">
          跟进动态与日程同步 ({{ profile.timelines.length }})
        </button>
        <button :class="{ active: activeTab === 'platform' }" @click="activeTab = 'platform'">
          个人平台动态 & 审计日志
        </button>
      </nav>

      <!-- 内容区 -->
      <div class="ldd-body">
        <!-- Tab 1: 个人档案与归因标签 -->
        <div v-if="activeTab === 'profile'" class="ldd-section-stack">
          <div class="ldd-card">
            <div class="ldd-card-head">
              <h4>联系方式与资料完整度</h4>
              <span class="ldd-completeness">完整度 {{ profile.profileCompleteness }}%</span>
            </div>
            <div class="ldd-progress-bar">
              <div class="ldd-progress-fill" :style="{ width: profile.profileCompleteness + '%' }" />
            </div>
            <div class="ldd-kv-grid">
              <div>
                <span class="ldd-k">工作邮箱</span>
                <strong class="ldd-v">
                  <Mail :size="13" />
                  {{ maskSensitiveText(profile.email, isMasked) }}
                  <span
                    class="crm-badge"
                    :class="lead.mailStatus === '可发送' ? 'crm-badge-teal' : 'crm-badge-danger'"
                  >
                    {{ lead.mailStatus }}
                  </span>
                </strong>
              </div>
              <div>
                <span class="ldd-k">联系电话</span>
                <strong class="ldd-v">
                  <Phone :size="13" />
                  {{ maskSensitiveText(profile.phone, isMasked) }}
                </strong>
              </div>
              <div>
                <span class="ldd-k">WhatsApp / 社媒</span>
                <strong class="ldd-v">
                  <MessageSquare :size="13" />
                  {{ profile.whatsapp ? maskSensitiveText(profile.whatsapp, isMasked) : '未登记' }}
                  <template v-if="profile.linkedin"> · {{ profile.linkedin }}</template>
                </strong>
              </div>
              <div>
                <span class="ldd-k">新闻订阅偏好</span>
                <strong class="ldd-v">
                  <Globe :size="13" />
                  {{ profile.newsSubscribed ? '已订阅行业行情与政策新闻' : '未订阅' }}
                </strong>
              </div>
            </div>
            <p v-if="isMasked" class="ldd-mask-tip">
              公海或他人私海线索联系方式已按权限脱敏；认领至「我的线索」后自动解锁完整联系方式。
            </p>
          </div>

          <!-- 05-1 多渠道归因 -->
          <div class="ldd-card">
            <h4>多渠道采集与归因记录</h4>
            <div class="ldd-kv-grid">
              <div>
                <span class="ldd-k">首次来源</span>
                <strong class="ldd-v">{{ profile.attribution.firstSource }}</strong>
              </div>
              <div>
                <span class="ldd-k">具体场次 / 渠道明细</span>
                <strong class="ldd-v">{{ profile.attribution.campaignOrSession }}</strong>
              </div>
              <div>
                <span class="ldd-k">邀请人及部门</span>
                <strong class="ldd-v">{{ profile.attribution.inviterName }}（{{ profile.attribution.inviterDept }}）</strong>
              </div>
              <div>
                <span class="ldd-k">邀请 / 采集时间</span>
                <strong class="ldd-v">{{ profile.attribution.invitedAt }}</strong>
              </div>
            </div>
          </div>

          <!-- 自定义标签 -->
          <div class="ldd-card">
            <h4>个人标签与 ISRI 关注规格</h4>
            <p v-if="profile.isriInterest" class="ldd-isri">ISRI 关注：{{ profile.isriInterest }}</p>
            <div class="ldd-tags-wrap">
              <span v-for="tag in profile.tags" :key="tag" class="ldd-tag-chip">
                <Tag :size="12" />
                {{ tag }}
                <button v-if="canEdit" class="ldd-tag-del" @click="leadsStore.removeLeadTag(lead.id, tag)">×</button>
              </span>
            </div>
            <div v-if="canEdit" class="ldd-tag-add">
              <input
                v-model="newTag"
                class="crm-input"
                placeholder="输入新标签（如：高意向买家、需中文沟通）"
                @keyup.enter="handleAddTag"
              />
              <button class="crm-btn crm-btn-outline crm-btn-sm" @click="handleAddTag">
                <Plus :size="13" />
                添加标签
              </button>
            </div>
          </div>
        </div>

        <!-- Tab 2: 跟进动态与日程同步 -->
        <div v-else-if="activeTab === 'timeline'" class="ldd-section-stack">
          <!-- 快速登记跟进 & 同步日程 -->
          <div v-if="canEdit" class="ldd-card">
            <h4>登记跟进结论 & 同步下次日程至「01 My工作台」</h4>
            <div class="ldd-follow-form">
              <div class="ldd-form-row">
                <select v-model="followForm.category" class="crm-select">
                  <option value="follow_up">跟进记录（电话/拜访）</option>
                  <option value="email">往来邮件</option>
                  <option value="chat">即时聊天（WhatsApp/站内）</option>
                </select>
                <select v-model="followForm.direction" class="crm-select">
                  <option value="inbound_effective">客户实质回复（更新有效沟通时间）</option>
                  <option value="outbound_only">单向触达/发信（仅更新最近联系时间）</option>
                </select>
              </div>
              <input
                v-model="followForm.title"
                class="crm-input"
                placeholder="沟通主题（如：电话沟通废铜报价并邀请官网注册）"
              />
              <textarea
                v-model="followForm.summary"
                class="crm-textarea"
                rows="2"
                placeholder="记录关键沟通结论、采购需求量或当前卡点..."
              />
              <label class="ldd-check">
                <input v-model="followForm.createNextTask" type="checkbox" />
                <span>同步安排下一步日程至「01 My工作台 → 我的日程」（同一事项自动沿用防重）</span>
              </label>
              <div v-if="followForm.createNextTask" class="ldd-form-row-3">
                <input
                  v-model="followForm.nextTaskTitle"
                  class="crm-input"
                  placeholder="下一步待办标题（可选）"
                />
                <input v-model="followForm.nextTaskDate" type="date" class="crm-input" />
                <input v-model="followForm.nextTaskTime" type="time" class="crm-input" />
              </div>
              <div class="ldd-form-actions">
                <button
                  class="crm-btn crm-btn-primary crm-btn-sm"
                  :disabled="!followForm.title.trim() || !followForm.summary.trim()"
                  @click="handleSubmitFollowUp"
                >
                  <CalendarPlus :size="14" />
                  保存跟进并同步日程
                </button>
              </div>
            </div>
          </div>

          <!-- 关联的共享任务 -->
          <div class="ldd-card">
            <h4>关联工作台日程（共 {{ leadTasks.length }} 条）</h4>
            <div v-if="leadTasks.length === 0" class="ldd-empty-inline">暂无关联日程任务</div>
            <div v-else class="ldd-task-list">
              <div v-for="t in leadTasks" :key="t.id" class="ldd-task-row">
                <div>
                  <strong>{{ t.title }}</strong>
                  <p>{{ t.dueDate }} {{ t.dueTime }} · 负责人：{{ t.ownerName }} · {{ t.note }}</p>
                </div>
                <span
                  class="crm-badge"
                  :class="t.status === 'completed' ? 'crm-badge-teal' : t.status === 'overdue' ? 'crm-badge-danger' : 'crm-badge-brand'"
                >
                  {{ t.status === 'completed' ? '已办结' : t.status === 'overdue' ? '已逾期' : '待跟进' }}
                </span>
              </div>
            </div>
          </div>

          <!-- 时间线分类筛选 -->
          <div class="ldd-card">
            <div class="ldd-tl-head">
              <h4>互动时间线</h4>
              <div class="ldd-tl-filters">
                <button :class="{ active: timelineFilter === 'all' }" @click="timelineFilter = 'all'">全部</button>
                <button :class="{ active: timelineFilter === 'follow_up' }" @click="timelineFilter = 'follow_up'">跟进记录</button>
                <button :class="{ active: timelineFilter === 'email' }" @click="timelineFilter = 'email'">往来邮件</button>
                <button :class="{ active: timelineFilter === 'chat' }" @click="timelineFilter = 'chat'">即时聊天</button>
              </div>
            </div>
            <div class="ldd-dual-time">
              <span>最近联系：<strong>{{ profile.lastContactAt || '暂无' }}</strong></span>
              <span>最近有效沟通：<strong>{{ profile.lastEffectiveCommAt || '暂无实质回复' }}</strong></span>
            </div>
            <div v-if="filteredTimelines.length === 0" class="ldd-empty-inline">暂无该分类互动记录</div>
            <div v-else class="ldd-timeline">
              <div v-for="item in filteredTimelines" :key="item.id" class="ldd-tl-item">
                <div class="ldd-tl-meta">
                  <span class="crm-badge crm-badge-neutral">{{ item.category === 'follow_up' ? '跟进' : item.category === 'email' ? '邮件' : item.category === 'chat' ? '聊天' : '系统' }}</span>
                  <span class="ldd-tl-time">{{ item.occurredAt }} · {{ item.actor }}</span>
                </div>
                <strong>{{ item.title }}</strong>
                <p>{{ item.summary }}</p>
                <span v-if="item.nextPlan" class="ldd-tl-next">下一步：{{ item.nextPlan }}</span>
              </div>
            </div>
          </div>
        </div>

        <!-- Tab 3: 个人平台动态 & 审计日志 -->
        <div v-else class="ldd-section-stack">
          <div class="ldd-card">
            <h4>SUNSHINE 个人平台账号与行为</h4>
            <div class="ldd-kv-grid">
              <div>
                <span class="ldd-k">平台注册账号</span>
                <strong class="ldd-v">{{ profile.platform.platformAccount || '尚未注册官网账号' }}</strong>
              </div>
              <div>
                <span class="ldd-k">注册时间</span>
                <strong class="ldd-v">{{ profile.platform.registeredAt || '-' }}</strong>
              </div>
            </div>

            <div class="ldd-sub-block">
              <h5><Activity :size="14" /> SUNSHINE Leads 发布记录 ({{ profile.platform.leadsPosts.length }})</h5>
              <div v-if="!profile.platform.leadsPosts.length" class="ldd-empty-inline">暂未发布供求快讯</div>
              <div v-for="post in profile.platform.leadsPosts" :key="post.postCode" class="ldd-mini-row">
                <span class="crm-badge crm-badge-brand">{{ post.direction }}</span>
                <strong>{{ post.postCode }}</strong>
                <span>{{ post.material }} · {{ post.quantity }}</span>
                <span class="crm-badge crm-badge-teal">{{ post.status }}</span>
              </div>
            </div>

            <div class="ldd-sub-block">
              <h5>每日废料价格浏览 (Daily Prices)</h5>
              <div v-if="!profile.platform.priceViews.length" class="ldd-empty-inline">暂无价格浏览记录</div>
              <div v-for="(pv, idx) in profile.platform.priceViews" :key="idx" class="ldd-mini-row">
                <strong>{{ pv.commodity }}</strong>
                <span>{{ pv.market }} · {{ pv.viewedAt }}</span>
              </div>
            </div>

            <div class="ldd-sub-block">
              <h5>政策新闻订阅与阅读 (Industry News)</h5>
              <div v-if="profile.platform.newsSubscriptions.length" class="ldd-tags-wrap" style="margin-bottom: 8px;">
                <span v-for="sub in profile.platform.newsSubscriptions" :key="sub" class="crm-badge crm-badge-info">
                  {{ sub }}
                </span>
              </div>
              <div v-if="!profile.platform.recentNewsReads.length" class="ldd-empty-inline">暂无近期政策新闻阅读记录</div>
              <div v-for="(nr, idx) in profile.platform.recentNewsReads" :key="idx" class="ldd-mini-row">
                <CheckCircle2 :size="13" />
                <strong>{{ nr.title }}</strong>
                <span>{{ nr.topic }} · {{ nr.readAt }}</span>
              </div>
            </div>
          </div>

          <div class="ldd-card">
            <h4>线索操作审计日志</h4>
            <div class="ldd-audit-list">
              <div v-for="log in profile.auditLogs" :key="log.id" class="ldd-audit-row">
                <span class="ldd-tl-time">{{ log.occurredAt }}</span>
                <strong>{{ log.actor }} · {{ log.action }}</strong>
                <span>{{ log.detail }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </aside>
  </div>
</template>

<style scoped>
.ldd-backdrop {
  position: fixed;
  inset: 0;
  z-index: 85;
  background: rgba(15, 23, 42, 0.42);
  display: flex;
  justify-content: flex-end;
}

.ldd-drawer {
  width: min(740px, 100vw);
  height: 100%;
  background: var(--crm-bg-canvas);
  box-shadow: -8px 0 32px rgba(15, 23, 42, 0.16);
  display: flex;
  flex-direction: column;
}

.ldd-header {
  background: #fff;
  padding: 18px 22px;
  border-bottom: 1px solid var(--crm-border);
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
}

.ldd-head-main {
  flex: 1;
  min-width: 0;
}

.ldd-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.ldd-title-row h2 {
  font-size: 19px;
  font-weight: 650;
  color: var(--crm-ink);
}

.ldd-code {
  font-family: var(--crm-font-mono);
  font-size: 12px;
  padding: 2px 7px;
  border-radius: 5px;
  background: var(--crm-bg-hover);
  color: var(--crm-text-secondary);
}

.ldd-sub {
  margin-top: 6px;
  font-size: 13px;
  color: var(--crm-text-secondary);
}

.ldd-head-actions {
  margin-top: 12px;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.ldd-transfer-box {
  margin-top: 10px;
  padding: 10px;
  background: var(--crm-bg-subtle);
  border: 1px solid var(--crm-border);
  border-radius: var(--crm-radius-md);
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.ldd-transfer-box .crm-input {
  flex: 1;
  min-width: 180px;
}

.ldd-alert-danger, .ldd-alert-warn {
  padding: 10px 22px;
  font-size: 12.5px;
  display: flex;
  align-items: center;
  gap: 8px;
}

.ldd-alert-danger {
  background: var(--crm-danger-soft);
  color: var(--crm-danger);
  border-bottom: 1px solid #FECACA;
}

.ldd-alert-warn {
  background: var(--crm-warning-soft);
  color: #92400E;
  border-bottom: 1px solid #FDE68A;
}

.ldd-tabs {
  background: #fff;
  padding: 0 22px;
  border-bottom: 1px solid var(--crm-border);
  display: flex;
  gap: 18px;
}

.ldd-tabs button {
  border: none;
  background: transparent;
  padding: 12px 2px;
  font-size: 13px;
  font-weight: 500;
  color: var(--crm-text-secondary);
  border-bottom: 2px solid transparent;
}

.ldd-tabs button.active {
  color: var(--crm-brand-active);
  border-bottom-color: var(--crm-brand);
  font-weight: 600;
}

.ldd-body {
  flex: 1;
  overflow-y: auto;
  padding: 18px 22px;
}

.ldd-section-stack {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.ldd-card {
  background: #fff;
  border: 1px solid var(--crm-border);
  border-radius: var(--crm-radius-lg);
  padding: 16px 18px;
}

.ldd-card h4 {
  font-size: 14px;
  font-weight: 600;
  color: var(--crm-ink);
  margin-bottom: 10px;
}

.ldd-card-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
}

.ldd-card-head h4 {
  margin-bottom: 0;
}

.ldd-completeness {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--crm-brand);
}

.ldd-progress-bar {
  height: 6px;
  border-radius: 999px;
  background: var(--crm-bg-hover);
  overflow: hidden;
  margin-bottom: 14px;
}

.ldd-progress-fill {
  height: 100%;
  background: var(--crm-brand);
  border-radius: 999px;
}

.ldd-kv-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.ldd-k {
  display: block;
  font-size: 12px;
  color: var(--crm-text-muted);
  margin-bottom: 3px;
}

.ldd-v {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  font-size: 13px;
  font-weight: 500;
  color: var(--crm-text);
}

.ldd-mask-tip {
  margin-top: 10px;
  font-size: 12px;
  color: var(--crm-warning);
}

.ldd-isri {
  font-size: 12.5px;
  color: var(--crm-text-secondary);
  margin-bottom: 10px;
}

.ldd-tags-wrap {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.ldd-tag-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  border-radius: 999px;
  background: var(--crm-bg-subtle);
  border: 1px solid var(--crm-border);
  font-size: 12px;
  color: var(--crm-text-secondary);
}

.ldd-tag-del {
  border: none;
  background: transparent;
  padding: 0 2px;
  color: var(--crm-text-muted);
}

.ldd-tag-add {
  margin-top: 10px;
  display: flex;
  gap: 8px;
}

.ldd-tag-add .crm-input {
  flex: 1;
}

.ldd-follow-form {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.ldd-form-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

.ldd-form-row-3 {
  display: grid;
  grid-template-columns: 1.5fr 1fr 0.8fr;
  gap: 8px;
}

.ldd-check {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12.5px;
  color: var(--crm-text-secondary);
}

.ldd-form-actions {
  display: flex;
  justify-content: flex-end;
}

.ldd-task-list, .ldd-audit-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.ldd-task-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  background: var(--crm-bg-subtle);
  border-radius: var(--crm-radius-md);
}

.ldd-task-row strong {
  font-size: 13px;
  color: var(--crm-ink);
}

.ldd-task-row p {
  font-size: 12px;
  color: var(--crm-text-muted);
  margin-top: 2px;
}

.ldd-tl-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 10px;
}

.ldd-tl-head h4 {
  margin-bottom: 0;
}

.ldd-tl-filters {
  display: flex;
  gap: 6px;
}

.ldd-tl-filters button {
  border: 1px solid var(--crm-border);
  background: #fff;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 12px;
  color: var(--crm-text-secondary);
}

.ldd-tl-filters button.active {
  background: var(--crm-brand-soft);
  border-color: var(--crm-brand-border);
  color: var(--crm-brand-active);
  font-weight: 600;
}

.ldd-dual-time {
  display: flex;
  gap: 18px;
  flex-wrap: wrap;
  padding: 8px 12px;
  background: var(--crm-bg-subtle);
  border-radius: var(--crm-radius-sm);
  font-size: 12px;
  color: var(--crm-text-secondary);
  margin-bottom: 12px;
}

.ldd-timeline {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.ldd-tl-item {
  padding: 10px 12px;
  border-left: 3px solid var(--crm-brand-border);
  background: var(--crm-bg-subtle);
  border-radius: 0 var(--crm-radius-md) var(--crm-radius-md) 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.ldd-tl-meta {
  display: flex;
  align-items: center;
  gap: 8px;
}

.ldd-tl-time {
  font-size: 12px;
  color: var(--crm-text-muted);
}

.ldd-tl-item strong {
  font-size: 13px;
  color: var(--crm-ink);
}

.ldd-tl-item p {
  font-size: 12.5px;
  color: var(--crm-text-secondary);
}

.ldd-tl-next {
  font-size: 12px;
  color: var(--crm-brand-active);
}

.ldd-sub-block {
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid var(--crm-divider);
}

.ldd-sub-block h5 {
  margin: 0 0 8px 0;
  font-size: 13px;
  font-weight: 600;
  color: var(--crm-ink);
  display: flex;
  align-items: center;
  gap: 6px;
}

.ldd-mini-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding: 7px 10px;
  background: var(--crm-bg-subtle);
  border-radius: var(--crm-radius-sm);
  font-size: 12.5px;
  margin-bottom: 6px;
}

.ldd-audit-row {
  display: grid;
  grid-template-columns: 125px 150px 1fr;
  gap: 8px;
  font-size: 12.5px;
  padding: 7px 0;
  border-bottom: 1px solid var(--crm-divider);
}

.ldd-empty-inline {
  font-size: 12.5px;
  color: var(--crm-text-muted);
  padding: 8px 0;
}
</style>
