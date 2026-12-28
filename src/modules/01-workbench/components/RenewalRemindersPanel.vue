<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import {
  AlertCircle,
  CalendarPlus,
  Crown,
  ExternalLink,
  FileWarning,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-vue-next'
import { CrmEmptyState } from '../../../shared/ui'
import type { CompanyAccount, MembershipGrantType } from '../../../shared/types'
import {
  canEditCompanyForUser,
  formatNowTimestamp,
  notifyToast,
  useCrmStore,
} from '../../../shared/crmSharedStore'
import { getTodayISO } from '../workbenchLocalData'

const emit = defineEmits<{
  (e: 'open-schedule', dateStr: string): void
}>()

const store = useCrmStore()
const todayISO = getTodayISO()

const isTeamRole = computed(() => store.currentUser.value.role === 'manager' || store.currentUser.value.role === 'admin')
const isAuditor = computed(() => store.currentUser.value.role === 'auditor')

const typeFilter = ref<'all_split' | 'trial' | 'paid' | 'expired'>('all_split')
const windowDays = ref<number>(30)
const ownerFilter = ref<string>('all')

const staffOptions = computed(() => store.staffList.filter((s) => s.role !== 'auditor'))

const baseActiveCompanies = computed(() => {
  const myName = store.currentUser.value.name
  return store.state.companies.filter((c) => {
    if (c.isBlacklisted) return false
    if (!isTeamRole.value && !isAuditor.value) {
      if (ownerFilter.value === 'mine' && c.ownerName !== myName) return false
    } else if (ownerFilter.value === 'mine') {
      if (c.ownerName !== myName) return false
    } else if (ownerFilter.value !== 'all') {
      if (c.ownerName !== ownerFilter.value) return false
    }
    return true
  })
})

function withinWindow(days: number | null): boolean {
  if (days === null) return false
  if (windowDays.value === 999) return days >= 0
  return days >= 0 && days <= windowDays.value
}

// 1. 体验在期·待首次付费转正（未来 N 天内到期）
const trialExpiringList = computed(() =>
  baseActiveCompanies.value
    .filter((c) => c.membershipState === '体验在期' && withinWindow(c.daysToExpire))
    .sort((a, b) => (a.daysToExpire ?? 999) - (b.daysToExpire ?? 999))
)

// 2. 付费在期·待年费续签（未来 N 天内到期，尚未续签）
const paidExpiringList = computed(() =>
  baseActiveCompanies.value
    .filter((c) => c.membershipState === '付费在期·尚未续签' && withinWindow(c.daysToExpire))
    .sort((a, b) => (a.daysToExpire ?? 999) - (b.daysToExpire ?? 999))
)

// 3. 已过期未续（含超过到期日未续签的会员，支持登记未续原因）
const expiredUnrenewedList = computed(() =>
  baseActiveCompanies.value
    .filter(
      (c) =>
        c.membershipState === '已过期未续' ||
        ((c.membershipState === '付费在期·尚未续签' || c.membershipState === '体验在期') &&
          c.daysToExpire !== null &&
          c.daysToExpire < 0)
    )
    .sort((a, b) => (a.daysToExpire ?? 0) - (b.daysToExpire ?? 0))
)

function grantLabel(gt?: MembershipGrantType): string {
  const map: Record<string, string> = {
    paid_annual: '实付年费',
    gift_3m: '3个月活动赠送',
    special_trial_6m: '6个月特批体验',
    upgrade_diff: '升级补差',
    second_gift: '再次赠送（单列）',
    free_register: '免费注册',
  }
  return (gt && map[gt]) || '标准周期'
}

function latestPeriod(comp: CompanyAccount) {
  return comp.membershipPeriods[0] || null
}

function scheduleRenewalFollowUp(comp: CompanyAccount, mode: 'trial' | 'paid' | 'expired') {
  if (isAuditor.value) {
    notifyToast('审核岗不可安排销售续签日程', 'warning')
    return
  }
  const primary = comp.contacts.find((ct) => ct.isPrimary) || comp.contacts[0]
  const titleMap = {
    trial: `体验期转正跟进：核对 ${comp.name} 询盘成果并促成首次实付`,
    paid: `年费续签回访：核对 ${comp.name} 年度成果报告并确认续签 PI`,
    expired: `已过期客户挽回/核实未续原因：${comp.name}`,
  }
  const res = store.upsertSharedTask({
    targetType: 'company',
    targetId: comp.id,
    targetName: comp.name,
    contactName: primary?.name || '主联系人',
    taskCategory: '续费回访',
    title: titleMap[mode],
    dueDate: todayISO,
    dueTime: '14:30',
    ownerName: comp.ownerName || store.currentUser.value.name,
    note: `来自 01 工作台续签到期提醒（${comp.membershipState} · 到期日 ${comp.membershipExpireDate || '已过期'}）`,
  })

  store.pushBusEvent(
    '01 My工作台',
    '06 公司客户',
    store.currentUser.value.name,
    `为「${comp.name}」${res.created ? '新建' : '沿用'}续费回访日程`
  )
  notifyToast(
    res.created
      ? `已为「${comp.name}」安排续费回访日程并同步至我的日程！`
      : `「${comp.name}」已有未结续费回访日程（${res.task.dueDate}），已沿用原任务！`,
    res.created ? 'success' : 'info'
  )
  emit('open-schedule', res.task.dueDate)
}

// 弹窗：已过期客户登记未续原因
const nonRenewalTarget = ref<CompanyAccount | null>(null)
const nonRenewalForm = reactive({
  reasonCategory: '预算收紧/暂缓投入',
  detail: '',
  planRecheckDate: '',
})
const reasonOptions = [
  '预算收紧/暂缓投入',
  '站内有效询盘/撮合未达预期',
  '对接采购负责人离职或调整',
  '竞品平台替代/转向线下熟客',
  '等待下季度重启（预约复查）',
]

function openNonRenewalModal(comp: CompanyAccount) {
  if (isAuditor.value) {
    notifyToast('审核岗不可登记未续原因', 'warning')
    return
  }
  if (!canEditCompanyForUser(comp, store.currentUser.value)) {
    notifyToast('仅客户负责人或主管可登记未续原因', 'warning')
    return
  }
  nonRenewalTarget.value = comp
  nonRenewalForm.reasonCategory = '预算收紧/暂缓投入'
  nonRenewalForm.detail = latestPeriod(comp)?.nonRenewalReason || ''
  nonRenewalForm.planRecheckDate = ''
}

function submitNonRenewalReason() {
  if (!nonRenewalTarget.value) return
  if (!nonRenewalForm.detail.trim()) {
    notifyToast('请补充具体未续原因说明，便于后续复盘与二次激活', 'warning')
    return
  }
  const comp = nonRenewalTarget.value
  const fullReason = `${nonRenewalForm.reasonCategory}：${nonRenewalForm.detail.trim()}`
  comp.membershipState = '已过期未续'
  const period = latestPeriod(comp)
  if (period) {
    period.renewalStatus = 'expired_unrenewed'
    period.nonRenewalReason = fullReason
  }
  comp.currentObstacle = `未续原因登记：${fullReason}`

  store.state.timelineEvents.unshift({
    id: `tl-nonrenew-${Date.now()}`,
    companyId: comp.id,
    occurredAt: formatNowTimestamp(),
    category: 'sales_comm',
    direction: 'system',
    actor: store.currentUser.value.name,
    title: `登记已过期未续原因（${nonRenewalForm.reasonCategory}）`,
    summary: fullReason,
    nextPlan: nonRenewalForm.planRecheckDate ? `预约 ${nonRenewalForm.planRecheckDate} 再次激活复查` : undefined,
  })

  if (nonRenewalForm.planRecheckDate) {
    const primary = comp.contacts.find((ct) => ct.isPrimary) || comp.contacts[0]
    store.upsertSharedTask({
      targetType: 'company',
      targetId: comp.id,
      targetName: comp.name,
      contactName: primary?.name || '主联系人',
      taskCategory: '续费回访',
      title: `未续客户复查激活：${comp.name}`,
      dueDate: nonRenewalForm.planRecheckDate,
      dueTime: '10:30',
      ownerName: comp.ownerName || store.currentUser.value.name,
      note: `原未续原因：${fullReason}`,
    })
  }

  store.pushBusEvent(
    '01 My工作台',
    '06 公司客户 / 02 数据看板',
    store.currentUser.value.name,
    `登记「${comp.name}」未续原因（${nonRenewalForm.reasonCategory}）${nonRenewalForm.planRecheckDate ? `并预约 ${nonRenewalForm.planRecheckDate} 复查` : ''}`
  )
  notifyToast(`已保存「${comp.name}」未续原因并同步写入 06 公司客户档案！`)
  nonRenewalTarget.value = null
}
</script>

<template>
  <section class="renew-panel">
    <!-- 顶部筛选条 -->
    <div class="rp-toolbar crm-card">
      <div class="rpt-left">
        <div class="seg-tabs">
          <button
            type="button"
            class="seg-btn"
            :class="{ active: typeFilter === 'all_split' }"
            @click="typeFilter = 'all_split'"
          >
            体验 & 付费分列总览
          </button>
          <button
            type="button"
            class="seg-btn"
            :class="{ active: typeFilter === 'trial' }"
            @click="typeFilter = 'trial'"
          >
            体验在期·待转正 <strong class="tabular-nums">{{ trialExpiringList.length }}</strong>
          </button>
          <button
            type="button"
            class="seg-btn"
            :class="{ active: typeFilter === 'paid' }"
            @click="typeFilter = 'paid'"
          >
            付费在期·待续签 <strong class="tabular-nums">{{ paidExpiringList.length }}</strong>
          </button>
          <button
            type="button"
            class="seg-btn"
            :class="{ active: typeFilter === 'expired' }"
            @click="typeFilter = 'expired'"
          >
            已过期未续 <strong class="tabular-nums">{{ expiredUnrenewedList.length }}</strong>
          </button>
        </div>

        <select v-model.number="windowDays" class="crm-select compact-sel">
          <option :value="7">未来 7 天到期</option>
          <option :value="15">未来 15 天到期</option>
          <option :value="30">未来 30 天到期（默认）</option>
          <option :value="999">全部在期未续</option>
        </select>

        <select v-model="ownerFilter" class="crm-select compact-sel">
          <option value="all">全部负责人</option>
          <option value="mine">仅看我的客户（{{ store.currentUser.value.name }}）</option>
          <option v-for="s in staffOptions" :key="s.id" :value="s.name">{{ s.name }}（{{ s.roleLabel }}）</option>
        </select>
      </div>

      <div class="rpt-right">
        <button
          type="button"
          class="crm-btn crm-btn-outline crm-btn-sm"
          @click="store.navigateToModule('06-customers', undefined, 'my_segments')"
        >
          查看续费公司客群 <ExternalLink :size="13" />
        </button>
      </div>
    </div>

    <!-- 业务口径说明条 -->
    <div class="rule-strip">
      <span>
        <strong>体验期 vs 付费期分列：</strong>体验会员重点跟进<strong>首次实付转正</strong>（再次赠送单列不计转正率）；年费会员核对年度询盘成果跟进<strong>续签</strong>；已过期客户须登记<strong>未续原因</strong>。
      </span>
    </div>

    <!-- 双栏分列：体验期转正 + 付费期续签 -->
    <div v-if="typeFilter === 'all_split' || typeFilter === 'trial' || typeFilter === 'paid'" class="split-grid" :class="{ single: typeFilter !== 'all_split' }">
      <!-- 左栏：体验在期（待转正） -->
      <div v-if="typeFilter === 'all_split' || typeFilter === 'trial'" class="bucket-card crm-card">
        <div class="bc-head trial">
          <div>
            <h3><Sparkles :size="15" /> 体验在期 · 跟进首次付费转正</h3>
            <p>未来 {{ windowDays === 999 ? '全部' : `${windowDays} 天` }} 内到期 · 共 {{ trialExpiringList.length }} 家（点击公司核对站内使用成果）</p>
          </div>
          <span class="crm-badge crm-badge-teal tabular-nums">{{ trialExpiringList.length }} 家</span>
        </div>

        <div v-if="trialExpiringList.length === 0" class="bc-empty">
          <CrmEmptyState title="当前筛选窗口内无即将到期的体验会员" description="可切换负责人或放宽到期时间窗口查看。" />
        </div>

        <div v-else class="bc-list">
          <article v-for="comp in trialExpiringList" :key="comp.id" class="renew-item">
            <div class="ri-top">
              <button type="button" class="ri-name" @click="store.openCompanyDrawer(comp.id)">
                {{ comp.name }} <ExternalLink :size="12" />
              </button>
              <span class="crm-badge crm-badge-brand tabular-nums">剩 {{ comp.daysToExpire }} 天到期</span>
            </div>

            <div class="ri-meta tabular-nums">
              <span class="crm-badge crm-badge-teal">{{ comp.currentTier }} · {{ grantLabel(latestPeriod(comp)?.grantType) }}</span>
              <span>到期日：{{ comp.membershipExpireDate }}</span>
              <span>负责人：{{ comp.ownerName || '公海' }}</span>
            </div>

            <div v-if="latestPeriod(comp)" class="ri-outcomes tabular-nums">
              <span>有效供求 <strong>{{ latestPeriod(comp)!.outcomes.validSupplyDemandPosts }}</strong></span>
              <span>解锁伙伴 <strong>{{ latestPeriod(comp)!.outcomes.unlockedPartners }}</strong></span>
              <span>收到询盘 <strong>{{ latestPeriod(comp)!.outcomes.inquiriesReceived }}</strong></span>
              <span>有效回复 <strong>{{ latestPeriod(comp)!.outcomes.effectiveReplies }}</strong></span>
            </div>

            <p v-if="comp.currentObstacle" class="ri-note">{{ comp.currentObstacle }}</p>

            <div class="ri-actions">
              <button type="button" class="crm-btn crm-btn-teal crm-btn-sm" @click="store.openCompanyDrawer(comp.id)">
                <TrendingUp :size="13" /> 核对使用成果（06 档案）
              </button>
              <button
                type="button"
                class="crm-btn crm-btn-outline crm-btn-sm"
                :disabled="isAuditor"
                @click="scheduleRenewalFollowUp(comp, 'trial')"
              >
                <CalendarPlus :size="13" /> 安排转正日程
              </button>
            </div>
          </article>
        </div>
      </div>

      <!-- 右栏：付费在期（待续签） -->
      <div v-if="typeFilter === 'all_split' || typeFilter === 'paid'" class="bucket-card crm-card">
        <div class="bc-head paid">
          <div>
            <h3><Crown :size="15" /> 付费在期 · 跟进年费续签</h3>
            <p>未来 {{ windowDays === 999 ? '全部' : `${windowDays} 天` }} 内到期且尚未续签 · 共 {{ paidExpiringList.length }} 家</p>
          </div>
          <span class="crm-badge crm-badge-brand tabular-nums">{{ paidExpiringList.length }} 家</span>
        </div>

        <div v-if="paidExpiringList.length === 0" class="bc-empty">
          <CrmEmptyState title="当前筛选窗口内无即将到期的付费年费会员" description="可检查下方「已过期未续」分区，或放宽到期时间窗口。" />
        </div>

        <div v-else class="bc-list">
          <article v-for="comp in paidExpiringList" :key="comp.id" class="renew-item">
            <div class="ri-top">
              <button type="button" class="ri-name" @click="store.openCompanyDrawer(comp.id)">
                {{ comp.name }} <ExternalLink :size="12" />
              </button>
              <span
                class="crm-badge tabular-nums"
                :class="(comp.daysToExpire ?? 99) <= 7 ? 'crm-badge-danger' : 'crm-badge-warning'"
              >
                剩 {{ comp.daysToExpire }} 天到期
              </span>
            </div>

            <div class="ri-meta tabular-nums">
              <span class="crm-badge crm-badge-brand">{{ comp.currentTier }} · {{ grantLabel(latestPeriod(comp)?.grantType) }}</span>
              <span>到期日：{{ comp.membershipExpireDate }}</span>
              <span>负责人：{{ comp.ownerName || '公海' }}</span>
              <span>
                近30天有效沟通：
                <strong v-if="comp.syncStatus === 'anomaly'">同步异常待核实</strong>
                <strong v-else>{{ comp.effectiveCommCount30d }} 次</strong>
              </span>
            </div>

            <div v-if="latestPeriod(comp)" class="ri-outcomes tabular-nums">
              <span>有效供求 <strong>{{ latestPeriod(comp)!.outcomes.validSupplyDemandPosts }}</strong></span>
              <span>解锁伙伴 <strong>{{ latestPeriod(comp)!.outcomes.unlockedPartners }}</strong></span>
              <span>收到询盘 <strong>{{ latestPeriod(comp)!.outcomes.inquiriesReceived }}</strong></span>
              <span>有效回复 <strong>{{ latestPeriod(comp)!.outcomes.effectiveReplies }}</strong></span>
            </div>

            <p v-if="comp.currentObstacle" class="ri-note">{{ comp.currentObstacle }}</p>

            <div class="ri-actions">
              <button type="button" class="crm-btn crm-btn-soft crm-btn-sm" @click="store.openCompanyDrawer(comp.id)">
                <TrendingUp :size="13" /> 核对使用成果（06 档案）
              </button>
              <button
                type="button"
                class="crm-btn crm-btn-outline crm-btn-sm"
                :disabled="isAuditor"
                @click="scheduleRenewalFollowUp(comp, 'paid')"
              >
                <CalendarPlus :size="13" /> 安排续签回访
              </button>
            </div>
          </article>
        </div>
      </div>
    </div>

    <!-- 已过期未续客户分区（支持登记未续原因与二次复查） -->
    <div v-if="typeFilter === 'all_split' || typeFilter === 'expired'" class="crm-card expired-card">
      <div class="bc-head expired">
        <div>
          <h3><AlertCircle :size="15" /> 已过期未续客户 · 紧急挽回与未续原因登记</h3>
          <p>到期日已过尚未续签的会员企业（含近期刚过期客户），须及时核对成果挽回或登记真实未续原因</p>
        </div>
        <span class="crm-badge crm-badge-danger tabular-nums">{{ expiredUnrenewedList.length }} 家</span>
      </div>

      <div v-if="expiredUnrenewedList.length === 0" class="bc-empty">
        <CrmEmptyState title="当前无已过期未续客户" description="所有到期客户均已续签或尚未超过到期日。" />
      </div>

      <div v-else class="crm-table-wrap">
        <table class="crm-table">
          <thead>
            <tr>
              <th>公司客户</th>
              <th>原会员档位与到期日</th>
              <th>使用成果摘要</th>
              <th>负责人</th>
              <th>未续原因记录</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="comp in expiredUnrenewedList" :key="comp.id">
              <td>
                <button type="button" class="ri-name" @click="store.openCompanyDrawer(comp.id)">
                  {{ comp.name }} <ExternalLink :size="12" />
                </button>
                <div class="cell-sub">{{ comp.country }} · {{ comp.companyType }}</div>
              </td>
              <td class="tabular-nums">
                <span class="crm-badge crm-badge-danger">
                  {{ comp.currentTier }} ·
                  {{
                    comp.daysToExpire !== null && comp.daysToExpire < 0
                      ? `已过期 ${Math.abs(comp.daysToExpire)} 天`
                      : '已过期未续'
                  }}
                </span>
                <div class="cell-sub">到期日：{{ comp.membershipExpireDate || '-' }}</div>
              </td>
              <td class="tabular-nums">
                <template v-if="latestPeriod(comp)">
                  <div class="cell-strong">
                    询盘 {{ latestPeriod(comp)!.outcomes.inquiriesReceived }} / 有效回复 {{ latestPeriod(comp)!.outcomes.effectiveReplies }}
                  </div>
                  <div class="cell-sub">解锁伙伴 {{ latestPeriod(comp)!.outcomes.unlockedPartners }} 家</div>
                </template>
                <span v-else class="cell-sub">暂无周期记录</span>
              </td>
              <td>{{ comp.ownerName || '公海' }}</td>
              <td>
                <span v-if="latestPeriod(comp)?.nonRenewalReason" class="reason-recorded">
                  {{ latestPeriod(comp)!.nonRenewalReason }}
                </span>
                <span v-else class="crm-badge crm-badge-warning">待登记未续原因</span>
              </td>
              <td>
                <div class="act-group">
                  <button
                    type="button"
                    class="crm-btn crm-btn-danger crm-btn-sm"
                    :disabled="isAuditor"
                    @click="openNonRenewalModal(comp)"
                  >
                    <FileWarning :size="13" /> 登记未续原因
                  </button>
                  <button
                    type="button"
                    class="crm-btn crm-btn-outline crm-btn-sm"
                    @click="store.openCompanyDrawer(comp.id)"
                  >
                    核对成果
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- 登记未续原因弹窗 -->
    <div v-if="nonRenewalTarget" class="modal-backdrop" @click.self="nonRenewalTarget = null">
      <div class="modal-card crm-card">
        <div class="modal-head">
          <div>
            <h3>登记已过期未续原因</h3>
            <p>{{ nonRenewalTarget.name }} · 原档位 {{ nonRenewalTarget.currentTier }}（到期日 {{ nonRenewalTarget.membershipExpireDate }}）</p>
          </div>
          <button type="button" class="icon-close" @click="nonRenewalTarget = null"><X :size="16" /></button>
        </div>

        <div class="modal-body">
          <label class="field">
            <span>未续原因分类 *</span>
            <select v-model="nonRenewalForm.reasonCategory" class="crm-select">
              <option v-for="r in reasonOptions" :key="r" :value="r">{{ r }}</option>
            </select>
          </label>

          <label class="field">
            <span>详细原因与客户反馈 *</span>
            <textarea
              v-model="nonRenewalForm.detail"
              rows="3"
              class="crm-textarea"
              placeholder="请填写客户未续签的具体背景、异议点或重新激活条件..."
            />
          </label>

          <label class="field">
            <span>可选：预约后续复查激活日期（填写后自动生成日程）</span>
            <input v-model="nonRenewalForm.planRecheckDate" type="date" class="crm-input" />
          </label>
        </div>

        <div class="modal-foot">
          <button type="button" class="crm-btn crm-btn-outline" @click="nonRenewalTarget = null">取消</button>
          <button type="button" class="crm-btn crm-btn-primary" @click="submitNonRenewalReason">保存未续原因</button>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.renew-panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.rp-toolbar {
  padding: 12px 16px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.rpt-left,
.rpt-right {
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

.rule-strip {
  padding: 10px 14px;
  border-radius: 10px;
  background: var(--crm-info-soft);
  border: 1px solid #d4e0ef;
  font-size: 12px;
  color: var(--crm-info);
}

.split-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
  align-items: start;
}

.split-grid.single {
  grid-template-columns: 1fr;
}

@media (max-width: 1080px) {
  .split-grid {
    grid-template-columns: 1fr;
  }
}

.bucket-card,
.expired-card {
  overflow: hidden;
}

.bc-head {
  padding: 14px 16px;
  border-bottom: 1px solid var(--crm-border);
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.bc-head.trial {
  background: linear-gradient(90deg, var(--crm-teal-soft), #fff 70%);
}

.bc-head.paid {
  background: linear-gradient(90deg, var(--crm-brand-soft), #fff 70%);
}

.bc-head.expired {
  background: linear-gradient(90deg, var(--crm-danger-soft), #fff 70%);
}

.bc-head h3 {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 15px;
  color: var(--crm-ink);
}

.bc-head p {
  margin-top: 4px;
  font-size: 12px;
  color: var(--crm-text-muted);
}

.bc-list {
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.renew-item {
  border: 1px solid var(--crm-border);
  border-radius: 10px;
  padding: 13px 14px;
  background: #fff;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.renew-item:hover {
  border-color: var(--crm-brand-border);
  box-shadow: var(--crm-shadow-xs);
}

.ri-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.ri-name {
  border: none;
  background: transparent;
  padding: 0;
  color: var(--crm-ink);
  font-weight: 650;
  font-size: 14px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.ri-name:hover {
  color: var(--crm-brand-active);
  text-decoration: underline;
}

.ri-meta {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  font-size: 12px;
  color: var(--crm-text-secondary);
}

.ri-outcomes {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--crm-bg-subtle);
  font-size: 12px;
  color: var(--crm-text-secondary);
}

.ri-outcomes strong {
  color: var(--crm-ink);
  margin-left: 3px;
}

.ri-note {
  font-size: 12px;
  color: var(--crm-text-muted);
  line-height: 1.55;
}

.ri-actions,
.act-group {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding-top: 6px;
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

.reason-recorded {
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
</style>
