<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import {
  BellRing,
  CalendarPlus,
  CheckCircle2,
  ExternalLink,
  Filter,
  Flame,
  Mail,
  Reply,
  ShieldAlert,
  UserCheck,
  X,
} from 'lucide-vue-next'
import { CrmEmptyState } from '../../../shared/ui'
import type { CompanyAccount } from '../../../shared/types'
import {
  canEditCompanyForUser,
  maskSensitiveText,
  notifyToast,
  shouldMaskCompanyForUser,
  useCrmStore,
} from '../../../shared/crmSharedStore'
import type { WorkbenchEmailAlert } from '../workbenchTypes'
import { getTodayISO } from '../workbenchLocalData'

const props = defineProps<{
  emails: WorkbenchEmailAlert[]
}>()

const emit = defineEmits<{
  (e: 'mark-processed', emailId: string): void
  (e: 'open-schedule', dateStr: string): void
}>()

const store = useCrmStore()
const todayISO = getTodayISO()

const isTeamRole = computed(() => store.currentUser.value.role === 'manager' || store.currentUser.value.role === 'admin')
const isAuditor = computed(() => store.currentUser.value.role === 'auditor')

const mailBucket = ref<'valid' | 'filtered'>('valid')
const scopeMode = ref<'mine_and_pool' | 'all'>('mine_and_pool')

function getLiveCompany(mail: WorkbenchEmailAlert): CompanyAccount | undefined {
  if (!mail.companyId) return undefined
  return store.state.companies.find((c) => c.id === mail.companyId)
}

function getLiveOwner(mail: WorkbenchEmailAlert): string | null {
  const comp = getLiveCompany(mail)
  if (comp) return comp.ownerName
  if (mail.leadId) {
    const lead = store.state.leads.find((l) => l.id === mail.leadId)
    if (lead) return lead.ownerName
  }
  return mail.ownerName
}

function isLivePoolReply(mail: WorkbenchEmailAlert): boolean {
  if (mail.noiseType !== 'none') return false
  return getLiveOwner(mail) === null
}

function isMaskedMail(mail: WorkbenchEmailAlert): boolean {
  const comp = getLiveCompany(mail)
  if (comp) return shouldMaskCompanyForUser(comp, store.currentUser.value)
  if (isTeamRole.value || isAuditor.value) return false
  return getLiveOwner(mail) !== store.currentUser.value.name
}

const validEmails = computed(() => {
  const myName = store.currentUser.value.name
  return props.emails
    .filter((m) => m.noiseType === 'none')
    .filter((m) => {
      if (isTeamRole.value || isAuditor.value || scopeMode.value === 'all') return true
      const owner = getLiveOwner(m)
      return owner === null || owner === myName
    })
    .sort((a, b) => {
      // 1. 未处理优先；2. 公海主动回信最高优置顶；3. 按收信时间倒序
      if (a.isProcessed !== b.isProcessed) return a.isProcessed ? 1 : -1
      const aPool = isLivePoolReply(a) ? 0 : 1
      const bPool = isLivePoolReply(b) ? 0 : 1
      if (aPool !== bPool) return aPool - bPool
      return b.receivedAt.localeCompare(a.receivedAt)
    })
})

const filteredNoiseEmails = computed(() => props.emails.filter((m) => m.noiseType !== 'none'))

const unreadValidCount = computed(() => validEmails.value.filter((m) => m.isUnread && !m.isProcessed).length)
const poolPriorityCount = computed(() => validEmails.value.filter((m) => isLivePoolReply(m) && !m.isProcessed).length)

function noiseLabel(type: WorkbenchEmailAlert['noiseType']): string {
  if (type === 'bounce') return '退信拦截 (Bounce)'
  if (type === 'unsubscribe') return '退订拦截 (Unsubscribe)'
  if (type === 'auto_reply') return '自动回复拦截 (OOO)'
  return '有效回信'
}

// 认领公海客户（认领后联系方式自动解除脱敏，且自动建首联日程）
function claimFromMailAlert(mail: WorkbenchEmailAlert) {
  if (isAuditor.value) {
    notifyToast('审核岗不可认领公海客户', 'warning')
    return
  }
  if (mail.companyId) {
    store.claimCompanyFromPool(mail.companyId)
    store.pushBusEvent(
      '01 My工作台',
      '06 公司客户 / 03 邮件',
      store.currentUser.value.name,
      `从新邮件提醒优先认领公海回信客户「${mail.companyName}」`
    )
  }
}

// 标记为客户实质回复并转日程（更新最近有效沟通时间！）
function confirmEffectiveReplyAndSchedule(mail: WorkbenchEmailAlert) {
  if (isAuditor.value) {
    notifyToast('审核岗不可执行销售跟进写操作', 'warning')
    return
  }
  const comp = getLiveCompany(mail)
  if (comp && comp.ownerName === null) {
    notifyToast('该客户仍在公海，请先点击「优先认领公海客户」后再登记跟进', 'warning')
    return
  }
  if (comp && !canEditCompanyForUser(comp, store.currentUser.value)) {
    notifyToast('仅本人客户或主管视角可登记有效沟通回写', 'warning')
    return
  }

  if (comp) {
    store.recordCompanyFollowUp({
      companyId: comp.id,
      contactName: mail.senderName,
      communicationMode: 'inbound_effective',
      channel: 'email',
      title: `客户实质回信：${mail.subject}`,
      summary: mail.snippet,
      nextPlan: '今日跟进回复并推进报价/资料',
    })
  }

  const res = store.upsertSharedTask({
    targetType: comp ? 'company' : 'lead',
    targetId: comp ? comp.id : mail.leadId || mail.id,
    targetName: mail.companyName,
    contactName: mail.senderName,
    taskCategory: '客户回信',
    title: `优先回复客户邮件：${mail.subject.slice(0, 36)}`,
    dueDate: todayISO,
    dueTime: '15:00',
    ownerName: getLiveOwner(mail) || store.currentUser.value.name,
    note: `来自 01 工作台新邮件提醒（客户实质回信），发件人：${mail.senderName}`,
  })

  emit('mark-processed', mail.id)
  store.pushBusEvent(
    '01 My工作台',
    '03 邮件 / 06 公司客户',
    store.currentUser.value.name,
    `确认「${mail.companyName}」客户实质回信（更新最近有效沟通时间）并${res.created ? '生成回信日程' : '沿用已有回信日程'}`
  )
  notifyToast('已更新「最近有效沟通时间」并同步回信日程至我的日程！')
}

// 弹窗：快捷发信回复（严格落实会议手写修订：销售发出邮件只更新「最近联系时间」）
const replyTarget = ref<WorkbenchEmailAlert | null>(null)
const replyForm = reactive({
  subject: '',
  body: '',
})

function openQuickReply(mail: WorkbenchEmailAlert) {
  if (isAuditor.value) {
    notifyToast('审核岗不可对外发送邮件', 'warning')
    return
  }
  const comp = getLiveCompany(mail)
  if (comp && comp.ownerName === null) {
    notifyToast('公海客户须先点击「优先认领」解除邮箱脱敏后再回信', 'warning')
    return
  }
  if (comp && !canEditCompanyForUser(comp, store.currentUser.value)) {
    notifyToast('非本人客户处于保护状态，不可直接回信', 'warning')
    return
  }
  replyTarget.value = mail
  replyForm.subject = mail.subject.startsWith('Re:') ? mail.subject : `Re: ${mail.subject}`
  replyForm.body = `Hi ${mail.senderName},\n\nThank you for your email regarding ${mail.companyName}. We have prepared the updated details and supplier shortlist for your review.\n\nBest regards,\n${store.currentUser.value.name} | SUNSHINE Global Scrap`
}

function submitQuickReply() {
  if (!replyTarget.value || !replyForm.body.trim()) {
    notifyToast('请输入邮件回复正文', 'warning')
    return
  }
  const mail = replyTarget.value
  const comp = getLiveCompany(mail)
  if (comp) {
    // 严格遵守：销售发出邮件仅更新「最近联系时间」(outbound_only)，不改动最近有效沟通时间！
    store.recordCompanyFollowUp({
      companyId: comp.id,
      contactName: mail.senderName,
      communicationMode: 'outbound_only',
      channel: 'email',
      title: `销售发出回复邮件：${replyForm.subject}`,
      summary: replyForm.body.trim().slice(0, 140),
    })
  }
  emit('mark-processed', mail.id)
  store.pushBusEvent(
    '01 My工作台',
    '03 邮件 / 06 公司客户',
    store.currentUser.value.name,
    `向「${mail.companyName}」发出回信（仅更新最近联系时间，待客户实质回复后再更新最近有效沟通时间）`
  )
  notifyToast('邮件已发出！按双时间戳规则：仅更新「最近联系时间」，未改动「最近有效沟通时间」。')
  replyTarget.value = null
}
</script>

<template>
  <section class="mail-panel">
    <!-- 顶部工具栏 -->
    <div class="mp-toolbar crm-card">
      <div class="mpt-left">
        <div class="seg-tabs">
          <button
            type="button"
            class="seg-btn"
            :class="{ active: mailBucket === 'valid' }"
            @click="mailBucket = 'valid'"
          >
            <BellRing :size="13" /> 有效客户回信
            <strong class="tabular-nums">{{ unreadValidCount }} 未读</strong>
          </button>
          <button
            type="button"
            class="seg-btn"
            :class="{ active: mailBucket === 'filtered' }"
            @click="mailBucket = 'filtered'"
          >
            <Filter :size="13" /> 已自动过滤噪音
            <strong class="tabular-nums">{{ filteredNoiseEmails.length }}</strong>
          </button>
        </div>

        <div v-if="mailBucket === 'valid' && !isTeamRole && !isAuditor" class="seg-tabs">
          <button
            type="button"
            class="seg-btn"
            :class="{ active: scopeMode === 'mine_and_pool' }"
            @click="scopeMode = 'mine_and_pool'"
          >
            我的 + 公海回信
          </button>
          <button
            type="button"
            class="seg-btn"
            :class="{ active: scopeMode === 'all' }"
            @click="scopeMode = 'all'"
          >
            全部提醒（非本人脱敏）
          </button>
        </div>
      </div>

      <div class="mpt-right">
        <span v-if="poolPriorityCount > 0" class="crm-badge crm-badge-brand">
          <Flame :size="12" /> 公海主动回信 {{ poolPriorityCount }} 封 · 已置顶高亮
        </span>
        <button type="button" class="crm-btn crm-btn-outline crm-btn-sm" @click="store.navigateToModule('03-email')">
          打开 03 邮件中心 <ExternalLink :size="13" />
        </button>
      </div>
    </div>

    <!-- 双时间戳与防噪音说明条 -->
    <div class="rule-strip">
      <span>
        <strong>自动降噪机制：</strong>系统已自动过滤退信、退订与假期自动回复（共 {{ filteredNoiseEmails.length }} 封），不占未读待办名额。
      </span>
      <span>
        <strong>双时间戳拍板：</strong>销售发信只更新「最近联系时间」；确认客户实质回复后才更新「最近有效沟通时间」。
      </span>
    </div>

    <!-- 有效客户回信列表 -->
    <div v-if="mailBucket === 'valid'" class="mail-list">
      <div v-if="validEmails.length === 0" class="crm-card">
        <CrmEmptyState
          title="暂无未处理的客户回信"
          description="所有有效客户回信均已跟进或转为日程，系统将持续自动拦截退信、退订与自动回复。"
        />
      </div>

      <article
        v-for="mail in validEmails"
        :key="mail.id"
        class="mail-card crm-card"
        :class="{
          'pool-priority': isLivePoolReply(mail) && !mail.isProcessed,
          processed: mail.isProcessed,
        }"
      >
        <div class="mc-top">
          <div class="mc-badges">
            <span v-if="isLivePoolReply(mail)" class="crm-badge crm-badge-danger">
              <Flame :size="12" /> 公海客户主动回信 · 优先抢单提醒
            </span>
            <span v-else-if="!mail.isProcessed" class="crm-badge crm-badge-brand">
              <Mail :size="12" /> 未读客户回信
            </span>
            <span v-else class="crm-badge crm-badge-success">
              <CheckCircle2 :size="12" /> 已响应处理
            </span>

            <span class="crm-badge crm-badge-neutral">
              归属：{{ getLiveOwner(mail) || '公海（待认领）' }}
            </span>
            <span class="mc-time tabular-nums">收信：{{ mail.receivedAt }}</span>
          </div>

          <button
            v-if="mail.companyId"
            type="button"
            class="company-link"
            @click="store.openCompanyDrawer(mail.companyId)"
          >
            🏢 {{ mail.companyName }} <ExternalLink :size="12" />
          </button>
          <button
            v-else
            type="button"
            class="company-link lead"
            @click="store.navigateToModule('05-leads')"
          >
            👤 [线索] {{ mail.companyName }} <ExternalLink :size="12" />
          </button>
        </div>

        <div class="mc-sender-row">
          <strong>{{ mail.senderName }}</strong>
          <span class="sender-email tabular-nums">
            &lt;{{ maskSensitiveText(mail.senderEmail, isMaskedMail(mail)) }}&gt;
          </span>
          <span v-if="isMaskedMail(mail)" class="crm-badge crm-badge-warning">未认领/非本人 · 邮箱脱敏保护</span>
        </div>

        <h4 class="mc-subject">{{ mail.subject }}</h4>
        <p class="mc-snippet">{{ mail.snippet }}</p>

        <div class="mc-history">
          <span class="mh-note">最近往来：{{ mail.recentHistorySummary }}</span>
          <span v-if="getLiveCompany(mail)" class="mh-ts tabular-nums">
            最近联系：{{ getLiveCompany(mail)!.lastContactAt || '暂无' }} ·
            最近有效沟通：<strong>{{ getLiveCompany(mail)!.lastEffectiveCommAt || '暂无' }}</strong>
          </span>
        </div>

        <div class="mc-actions">
          <template v-if="isLivePoolReply(mail)">
            <button
              type="button"
              class="crm-btn crm-btn-primary crm-btn-sm"
              :disabled="isAuditor"
              @click="claimFromMailAlert(mail)"
            >
              <UserCheck :size="13" /> 优先认领公海客户（解锁邮箱并建首联）
            </button>
          </template>
          <template v-else>
            <button
              type="button"
              class="crm-btn crm-btn-teal crm-btn-sm"
              :disabled="isAuditor || mail.isProcessed"
              @click="confirmEffectiveReplyAndSchedule(mail)"
            >
              <CalendarPlus :size="13" /> 确认实质回复并转日程
            </button>
            <button
              type="button"
              class="crm-btn crm-btn-soft crm-btn-sm"
              :disabled="isAuditor"
              @click="openQuickReply(mail)"
            >
              <Reply :size="13" /> 快捷回信（仅更新最近联系时间）
            </button>
          </template>

          <button
            v-if="mail.companyId"
            type="button"
            class="crm-btn crm-btn-outline crm-btn-sm"
            @click="store.openCompanyDrawer(mail.companyId)"
          >
            打开 360 档案
          </button>
        </div>
      </article>
    </div>

    <!-- 已自动过滤噪音邮件审阅区 -->
    <div v-else class="crm-card">
      <div class="filtered-head">
        <ShieldAlert :size="16" class="fh-ico" />
        <div>
          <strong>已自动拦截的退信、退订与自动回复（共 {{ filteredNoiseEmails.length }} 封）</strong>
          <p>此类系统通知或自动回复不会点亮工作台新邮件提醒红点，也不会误更新「最近有效沟通时间」。</p>
        </div>
      </div>

      <div class="crm-table-wrap">
        <table class="crm-table">
          <thead>
            <tr>
              <th>过滤类型</th>
              <th>发件人与主题</th>
              <th>关联客户与归属</th>
              <th>收信时间</th>
              <th>系统自动处理说明</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="mail in filteredNoiseEmails" :key="mail.id">
              <td>
                <span
                  class="crm-badge"
                  :class="
                    mail.noiseType === 'bounce'
                      ? 'crm-badge-danger'
                      : mail.noiseType === 'unsubscribe'
                        ? 'crm-badge-warning'
                        : 'crm-badge-neutral'
                  "
                >
                  {{ noiseLabel(mail.noiseType) }}
                </span>
              </td>
              <td>
                <div class="cell-strong">{{ mail.subject }}</div>
                <div class="cell-sub">{{ mail.senderName }} &lt;{{ mail.senderEmail }}&gt;</div>
              </td>
              <td>
                <button
                  v-if="mail.companyId"
                  type="button"
                  class="company-link"
                  @click="store.openCompanyDrawer(mail.companyId)"
                >
                  {{ mail.companyName }}
                </button>
                <div class="cell-sub">负责人：{{ mail.ownerName || '公海' }}</div>
              </td>
              <td class="tabular-nums">{{ mail.receivedAt }}</td>
              <td>
                <span class="noise-reason">{{ mail.noiseFilterReason }}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- 快捷回信弹窗 -->
    <div v-if="replyTarget" class="modal-backdrop" @click.self="replyTarget = null">
      <div class="modal-card crm-card">
        <div class="modal-head">
          <div>
            <h3>快捷回复客户邮件</h3>
            <p>收件人：{{ replyTarget.senderName }} &lt;{{ replyTarget.senderEmail }}&gt; · {{ replyTarget.companyName }}</p>
          </div>
          <button type="button" class="icon-close" @click="replyTarget = null"><X :size="16" /></button>
        </div>
        <div class="modal-body">
          <div class="rule-callout">
            双时间戳规则提示：本封回复由销售单向发出，提交后系统<strong>仅更新「最近联系时间」</strong>；待客户作出实质回复后再更新「最近有效沟通时间」。
          </div>
          <label class="field">
            <span>邮件主题</span>
            <input v-model="replyForm.subject" type="text" class="crm-input" />
          </label>
          <label class="field">
            <span>回复正文</span>
            <textarea v-model="replyForm.body" rows="6" class="crm-textarea" />
          </label>
        </div>
        <div class="modal-foot">
          <button type="button" class="crm-btn crm-btn-outline" @click="replyTarget = null">取消</button>
          <button type="button" class="crm-btn crm-btn-primary" @click="submitQuickReply">发送邮件并同步记录</button>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.mail-panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.mp-toolbar {
  padding: 12px 16px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.mpt-left,
.mpt-right {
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

.rule-strip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
  padding: 10px 14px;
  border-radius: 10px;
  background: var(--crm-brand-soft);
  border: 1px solid var(--crm-brand-border);
  font-size: 12px;
  color: var(--crm-brand-active);
}

.mail-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.mail-card {
  padding: 16px 18px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  border-left: 3px solid var(--crm-border-strong);
}

.mail-card.pool-priority {
  border-color: var(--crm-brand-border);
  border-left: 4px solid var(--crm-brand);
  background: linear-gradient(90deg, #fff8f2 0%, #ffffff 36%);
  box-shadow: var(--crm-shadow-sm);
}

.mail-card.processed {
  opacity: 0.78;
  border-left-color: var(--crm-teal);
  background: var(--crm-bg-subtle);
}

.mc-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.mc-badges {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.mc-time {
  font-size: 12px;
  color: var(--crm-text-muted);
}

.company-link {
  border: none;
  background: transparent;
  padding: 0;
  color: var(--crm-brand-active);
  font-weight: 600;
  font-size: 13px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.company-link:hover {
  text-decoration: underline;
}

.company-link.lead {
  color: var(--crm-teal);
}

.mc-sender-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 13px;
  color: var(--crm-ink);
}

.sender-email {
  color: var(--crm-text-muted);
  font-family: var(--crm-font-mono);
  font-size: 12px;
}

.mc-subject {
  font-size: 14px;
  font-weight: 650;
  color: var(--crm-ink);
}

.mc-snippet {
  font-size: 13px;
  color: var(--crm-text-secondary);
  line-height: 1.6;
  background: var(--crm-bg-subtle);
  padding: 10px 12px;
  border-radius: 8px;
  border: 1px solid var(--crm-divider);
}

.mc-history {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  font-size: 12px;
  color: var(--crm-text-muted);
}

.mh-ts strong {
  color: var(--crm-teal);
}

.mc-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding-top: 8px;
  border-top: 1px solid var(--crm-divider);
}

.filtered-head {
  padding: 14px 16px;
  border-bottom: 1px solid var(--crm-border);
  display: flex;
  align-items: flex-start;
  gap: 10px;
  background: var(--crm-bg-subtle);
}

.fh-ico {
  color: var(--crm-warning);
  margin-top: 2px;
  flex: none;
}

.filtered-head strong {
  font-size: 14px;
  color: var(--crm-ink);
}

.filtered-head p {
  margin-top: 3px;
  font-size: 12px;
  color: var(--crm-text-muted);
}

.cell-strong {
  font-weight: 600;
  color: var(--crm-ink);
}

.cell-sub {
  margin-top: 3px;
  font-size: 12px;
  color: var(--crm-text-muted);
}

.noise-reason {
  font-size: 12px;
  color: var(--crm-text-secondary);
  line-height: 1.5;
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
  width: min(560px, 100%);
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
  gap: 12px;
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
