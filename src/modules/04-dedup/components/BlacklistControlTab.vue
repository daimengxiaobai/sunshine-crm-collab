<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Lock,
  MailX,
  Plus,
  ShieldAlert,
  ShieldBan,
  ShieldCheck,
  Unlock,
  Zap,
} from 'lucide-vue-next'
import type { BlacklistRiskTicket, InterceptAuditEvent } from '../dedupTypes'
import { useDedupStore } from '../useDedupStore'

const {
  crm,
  dedupState,
  canSupervisorReview,
  canAdminLiftBlacklist,
  isAuditor,
  addPersonalUnsubscribe,
  submitEnterpriseBlacklistTicket,
  reviewBlacklistTicket,
  liftEnterpriseBlacklist,
  runPreflightInterceptCheck,
} = useDedupStore()

const blacklistedCompanies = computed(() =>
  crm.state.companies.filter((c) => c.isBlacklisted)
)
const nonBlacklistedCompanies = computed(() =>
  crm.state.companies.filter((c) => !c.isBlacklisted)
)

// 1. 提交欺诈/整企禁联申请表单
const showApplyForm = ref(false)
const applyForm = reactive<{
  companyId: string
  riskCategory: BlacklistRiskTicket['riskCategory']
  evidenceRef: string
  evidenceDetail: string
}>({
  companyId: nonBlacklistedCompanies.value[0]?.id || '',
  riskCategory: '平台欺诈/虚假单证',
  evidenceRef: '',
  evidenceDetail: '',
})

function handleApplyBlacklist() {
  submitEnterpriseBlacklistTicket({
    companyId: applyForm.companyId,
    riskCategory: applyForm.riskCategory,
    evidenceRef: applyForm.evidenceRef,
    evidenceDetail: applyForm.evidenceDetail,
  })
  if (applyForm.evidenceRef.trim() && applyForm.evidenceDetail.trim()) {
    applyForm.evidenceRef = ''
    applyForm.evidenceDetail = ''
    showApplyForm.value = false
  }
}

// 解除整企禁联弹窗状态（仅限授权管理员）
const liftTargetId = ref<string | null>(null)
const liftReason = ref('')

function confirmLift() {
  if (!liftTargetId.value) return
  liftEnterpriseBlacklist(liftTargetId.value, liftReason.value)
  if (liftReason.value.trim() && canAdminLiftBlacklist.value) {
    liftTargetId.value = null
    liftReason.value = ''
  }
}

// 2. 新增个人级退订表单
const showUnsubForm = ref(false)
const unsubForm = reactive({
  channel: 'email' as 'email' | 'phone_whatsapp',
  value: '',
  contactName: '',
  companyId: '',
  reason: '客户邮件或口头申请退订营销推送',
})

function handleAddUnsub() {
  addPersonalUnsubscribe({
    channel: unsubForm.channel,
    value: unsubForm.value,
    contactName: unsubForm.contactName,
    companyId: unsubForm.companyId || undefined,
    reason: unsubForm.reason,
  })
  if (unsubForm.value.trim()) {
    unsubForm.value = ''
    unsubForm.contactName = ''
    showUnsubForm.value = false
  }
}

// 3. 三场景前置拦截实时自检器
const checkForm = reactive<{
  scenario: InterceptAuditEvent['scenario']
  companyId: string
  contactEmail: string
}>({
  scenario: '客群营销发送',
  companyId: 'comp-blacklist',
  contactEmail: 'vikram@shadowalloys.in',
})

const latestCheckResult = ref<InterceptAuditEvent | null>(null)

function onPickCheckCompany() {
  const comp = crm.state.companies.find((c) => c.id === checkForm.companyId)
  const unsubCt = comp?.contacts.find((ct) => ct.mailStatus === 'unsubscribed')
  const ct = unsubCt || comp?.contacts[0]
  checkForm.contactEmail = ct?.email || ''
}

function executePreflightCheck() {
  latestCheckResult.value = runPreflightInterceptCheck(
    checkForm.scenario,
    checkForm.companyId,
    checkForm.contactEmail
  )
}
</script>

<template>
  <section class="bl-wrap">
    <!-- 会议手写拍板双层隔离警示栏 -->
    <div class="crm-card dual-layer-banner">
      <div class="dlb-head">
        <span class="crm-badge crm-badge-danger">会议手写拍板 · 风控红线</span>
        <h3>严格区分「个人级退订」与「整企禁联黑名单」</h3>
      </div>
      <div class="dlb-grid">
        <div class="dlb-box personal">
          <div class="dlb-box-title">
            <MailX :size="15" />
            <strong>个人级退订（单个邮箱 / 电话号码）</strong>
          </div>
          <p>
            仅排除该单个邮箱或号码的批量营销发送，<strong>绝不牵连同公司其他正常联系人</strong>，该企业仍可正常推进商务跟进与续费。
          </p>
        </div>
        <div class="dlb-box enterprise">
          <div class="dlb-box-title">
            <ShieldBan :size="15" />
            <strong>企业级整企禁联黑名单（欺诈 / 合规风控）</strong>
          </div>
          <p>
            在<strong>批量导入、客群营销发送、公海认领流转</strong>前全链路强制拦截；欺诈禁联须保留凭证并由<strong>主管复核</strong>生效，<strong>解除限制仅限授权管理员（总经理/平台管理负责人）操作</strong>。
          </p>
        </div>
      </div>
    </div>

    <!-- 一、整企禁联黑名单 & 主管复核工单 -->
    <div class="crm-card section-card">
      <div class="sc-header">
        <div class="sc-title">
          <ShieldAlert :size="16" class="danger-icon" />
          <div>
            <h3>整企禁联黑名单与欺诈风控审批队列</h3>
            <p>
              当前账号：<b>{{ crm.currentUser.value.name }}（{{ crm.currentUser.value.roleLabel }}）</b>
              · 主管复核权限：<b>{{ canSupervisorReview ? '已授权' : '无（需切换组长/总经理/审核岗）' }}</b>
              · 解除禁联权限：<b>{{ canAdminLiftBlacklist ? '授权管理员可执行' : '仅限授权管理员（刘刚）' }}</b>
            </p>
          </div>
        </div>
        <button
          type="button"
          class="crm-btn crm-btn-danger"
          @click="showApplyForm = !showApplyForm"
        >
          <Plus :size="14" />
          {{ showApplyForm ? '收起禁联申请' : '提交欺诈/整企禁联申请' }}
        </button>
      </div>

      <!-- 提交欺诈禁联申请表单 -->
      <div v-if="showApplyForm" class="inline-form">
        <div class="if-grid">
          <label class="if-field">
            <span>拟禁联企业 *</span>
            <select v-model="applyForm.companyId" class="crm-select">
              <option v-for="c in nonBlacklistedCompanies" :key="c.id" :value="c.id">
                {{ c.name }} ({{ c.companyCode }}) · {{ c.country }}
              </option>
            </select>
          </label>
          <label class="if-field">
            <span>风控处置类型 *</span>
            <select v-model="applyForm.riskCategory" class="crm-select">
              <option value="平台欺诈/虚假单证">平台欺诈/虚假单证</option>
              <option value="恶意违约/收款不发货">恶意违约/收款不发货</option>
              <option value="合规制裁/高危禁联">合规制裁/高危禁联</option>
            </select>
          </label>
          <label class="if-field">
            <span>风控证据凭证编号 / 附件索引 *</span>
            <input
              v-model="applyForm.evidenceRef"
              class="crm-input"
              placeholder="如 EVID-RISK-20261228-01（提单核验/聊天截图）"
            />
          </label>
        </div>
        <label class="if-field">
          <span>欺诈事实与核查说明（提交后进入主管复核队列，审批通过后生效）*</span>
          <textarea
            v-model="applyForm.evidenceDetail"
            rows="2"
            class="crm-textarea"
            placeholder="请写明触发禁联的具体证据、涉及订单或买家投诉详情..."
          />
        </label>
        <div class="if-actions">
          <button type="button" class="crm-btn crm-btn-outline" @click="showApplyForm = false">取消</button>
          <button type="button" class="crm-btn crm-btn-primary" @click="handleApplyBlacklist">
            保留凭证并提交主管复核
          </button>
        </div>
      </div>

      <!-- 已生效整企禁联名单 -->
      <div class="sub-block-title">
        <span>已生效整企禁联企业</span>
        <span class="crm-badge crm-badge-danger tabular-nums">{{ blacklistedCompanies.length }} 家</span>
      </div>

      <div class="crm-table-wrap">
        <table class="crm-table">
          <thead>
            <tr>
              <th>禁联企业主体</th>
              <th>禁联原因与凭证说明</th>
              <th>风控审批复核人</th>
              <th>全链路拦截范围</th>
              <th>解除限制（仅授权管理员）</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="comp in blacklistedCompanies" :key="comp.id" class="danger-row">
              <td>
                <button type="button" class="comp-link" @click="crm.openCompanyDrawer(comp.id)">
                  {{ comp.name }}
                  <ExternalLink :size="11" />
                </button>
                <div class="dim tabular-nums">{{ comp.companyCode }} · {{ comp.country }}</div>
              </td>
              <td>
                <p class="reason-p">{{ comp.blacklistReason }}</p>
              </td>
              <td>
                <span class="crm-badge crm-badge-info">{{ comp.blacklistApprovedBy || '风控审批通过' }}</span>
              </td>
              <td>
                <div class="scope-chips">
                  <span class="crm-badge crm-badge-danger">批量导入拦截</span>
                  <span class="crm-badge crm-badge-danger">客群营销拦截</span>
                  <span class="crm-badge crm-badge-danger">公海认领禁止</span>
                </div>
              </td>
              <td>
                <div v-if="liftTargetId === comp.id" class="lift-box">
                  <input
                    v-model="liftReason"
                    class="crm-input"
                    placeholder="填写管理员解除禁联依据..."
                  />
                  <div class="lift-btns">
                    <button type="button" class="crm-btn crm-btn-sm crm-btn-primary" @click="confirmLift">
                      确认解除
                    </button>
                    <button type="button" class="crm-btn crm-btn-sm crm-btn-outline" @click="liftTargetId = null">
                      取消
                    </button>
                  </div>
                </div>
                <button
                  v-else
                  type="button"
                  class="crm-btn crm-btn-sm"
                  :class="canAdminLiftBlacklist ? 'crm-btn-outline' : 'crm-btn-outline locked-btn'"
                  :title="canAdminLiftBlacklist ? '点击解除整企禁联' : '仅限授权管理员（刘刚）解除'"
                  @click="canAdminLiftBlacklist ? (liftTargetId = comp.id) : liftEnterpriseBlacklist(comp.id, '')"
                >
                  <Unlock v-if="canAdminLiftBlacklist" :size="12" />
                  <Lock v-else :size="12" />
                  {{ canAdminLiftBlacklist ? '管理员解除限制' : '仅授权管理员可解' }}
                </button>
              </td>
            </tr>
            <tr v-if="blacklistedCompanies.length === 0">
              <td colspan="5" class="empty-td">当前无生效中的整企禁联企业</td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- 主管风控复核工单队列 -->
      <div class="sub-block-title with-top-border">
        <span>风控审批与解除审计工单</span>
        <span class="crm-badge crm-badge-warning tabular-nums">
          {{ dedupState.blacklistTickets.filter((t) => t.status === 'pending_supervisor').length }} 条待主管复核
        </span>
      </div>

      <div class="ticket-list">
        <div v-for="tk in dedupState.blacklistTickets" :key="tk.id" class="ticket-item">
          <div class="ti-main">
            <div class="ti-head">
              <code class="code-pill">{{ tk.id }}</code>
              <span
                class="crm-badge"
                :class="
                  tk.status === 'pending_supervisor'
                    ? 'crm-badge-warning'
                    : tk.actionType === 'lift_blacklist'
                      ? 'crm-badge-info'
                      : tk.status === 'approved'
                        ? 'crm-badge-danger'
                        : 'crm-badge-neutral'
                "
              >
                {{
                  tk.status === 'pending_supervisor'
                    ? '待主管复核'
                    : tk.actionType === 'lift_blacklist'
                      ? '管理员已解除'
                      : tk.status === 'approved'
                        ? '已复核生效'
                        : '主管已驳回'
                }}
              </span>
              <strong>{{ tk.companyName }} ({{ tk.companyCode }})</strong>
              <span class="dim">{{ tk.riskCategory }}</span>
            </div>
            <p class="ti-evidence">
              <b>保留凭证：</b>{{ tk.evidenceRef }} — {{ tk.evidenceDetail }}
            </p>
            <div class="ti-meta tabular-nums">
              <span>提交人：{{ tk.submittedBy }}（{{ tk.submittedAt }}）</span>
              <span v-if="tk.reviewedBy">· 复核人：{{ tk.reviewedBy }}（{{ tk.reviewedAt }}）· {{ tk.reviewComment }}</span>
            </div>
          </div>

          <div v-if="tk.status === 'pending_supervisor'" class="ti-actions">
            <button
              type="button"
              class="crm-btn crm-btn-sm crm-btn-danger"
              @click="reviewBlacklistTicket(tk.id, true, '主管核验凭证属实，批准执行整企禁联')"
            >
              <ShieldCheck :size="13" />
              主管批准禁联
            </button>
            <button
              type="button"
              class="crm-btn crm-btn-sm crm-btn-outline"
              @click="reviewBlacklistTicket(tk.id, false, '经复核属一般质量争议而非欺诈，驳回禁联')"
            >
              驳回申请
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- 二、个人级退订管控 & 三、三场景前置拦截自检 -->
    <div class="bottom-two-col">
      <!-- 个人级退订名单 -->
      <div class="crm-card section-card">
        <div class="sc-header">
          <div class="sc-title">
            <MailX :size="16" class="warn-icon" />
            <div>
              <h3>个人级退订名单（单个邮箱 / 号码）</h3>
              <p>仅排除对应联系通道的营销发信，同公司其他正常联系人不受影响。</p>
            </div>
          </div>
          <button
            type="button"
            class="crm-btn crm-btn-sm crm-btn-soft"
            :disabled="isAuditor"
            @click="showUnsubForm = !showUnsubForm"
          >
            <Plus :size="13" />
            登记退订
          </button>
        </div>

        <div v-if="showUnsubForm" class="inline-form compact">
          <div class="if-grid-2">
            <label class="if-field">
              <span>退订通道</span>
              <select v-model="unsubForm.channel" class="crm-select">
                <option value="email">个人邮箱</option>
                <option value="phone_whatsapp">电话 / WhatsApp 号码</option>
              </select>
            </label>
            <label class="if-field">
              <span>退订邮箱或号码 *</span>
              <input v-model="unsubForm.value" class="crm-input" placeholder="如 name@company.com 或 +1-..." />
            </label>
            <label class="if-field">
              <span>联系人姓名</span>
              <input v-model="unsubForm.contactName" class="crm-input" placeholder="联系人姓名" />
            </label>
            <label class="if-field">
              <span>关联公司（选填）</span>
              <select v-model="unsubForm.companyId" class="crm-select">
                <option value="">自动按邮箱/号码匹配</option>
                <option v-for="c in crm.state.companies" :key="c.id" :value="c.id">
                  {{ c.name }}
                </option>
              </select>
            </label>
          </div>
          <div class="if-actions">
            <button type="button" class="crm-btn crm-btn-sm crm-btn-outline" @click="showUnsubForm = false">取消</button>
            <button type="button" class="crm-btn crm-btn-sm crm-btn-primary" @click="handleAddUnsub">
              保存个人退订
            </button>
          </div>
        </div>

        <div class="unsub-list">
          <div v-for="u in dedupState.personalUnsubscribes" :key="u.id" class="unsub-item">
            <div class="ui-top">
              <span class="crm-badge crm-badge-warning">
                {{ u.channel === 'email' ? '邮箱退订' : '电话/WA退订' }}
              </span>
              <code class="mono-val">{{ u.value }}</code>
              <span class="dim">{{ u.contactName }}</span>
            </div>
            <div class="ui-comp">
              <span>所属公司：</span>
              <button
                v-if="u.companyId"
                type="button"
                class="comp-link"
                @click="crm.openCompanyDrawer(u.companyId)"
              >
                {{ u.companyName }}
                <ExternalLink :size="11" />
              </button>
              <span v-else>{{ u.companyName }}</span>
            </div>
            <p class="ui-scope">{{ u.scopeNote }}</p>
            <div class="dim tabular-nums">原因：{{ u.reason }} · {{ u.recordedAt }} ({{ u.recordedBy }})</div>
          </div>
        </div>
      </div>

      <!-- 三场景前置自动拦截核查 -->
      <div class="crm-card section-card">
        <div class="sc-header">
          <div class="sc-title">
            <Zap :size="16" class="brand-icon" />
            <div>
              <h3>三大前置自动拦截核查 & 审计日志</h3>
              <p>模拟验证批量导入、客群营销发送、公海认领流转前的自动风控拦截结果。</p>
            </div>
          </div>
        </div>

        <div class="preflight-box">
          <div class="pf-row">
            <label class="if-field">
              <span>业务触发场景</span>
              <select v-model="checkForm.scenario" class="crm-select">
                <option value="批量导入">批量导入</option>
                <option value="客群营销发送">客群营销发送</option>
                <option value="公海认领流转">公海认领流转</option>
              </select>
            </label>
            <label class="if-field">
              <span>核查目标公司</span>
              <select v-model="checkForm.companyId" class="crm-select" @change="onPickCheckCompany">
                <option v-for="c in crm.state.companies" :key="c.id" :value="c.id">
                  {{ c.name }} {{ c.isBlacklisted ? '【整企禁联】' : '' }}
                </option>
              </select>
            </label>
          </div>
          <div class="pf-row-2">
            <input
              v-model="checkForm.contactEmail"
              class="crm-input pf-email"
              placeholder="目标联系人邮箱（测试如 ava.kim@cedarmetals.com 或 evan.lee@cedarmetals.com）"
            />
            <button type="button" class="crm-btn crm-btn-primary" @click="executePreflightCheck">
              执行前置拦截核查
            </button>
          </div>

          <div
            v-if="latestCheckResult"
            class="pf-result"
            :class="latestCheckResult.result"
          >
            <ShieldBan v-if="latestCheckResult.result === 'blocked_enterprise'" :size="15" />
            <AlertTriangle v-else-if="latestCheckResult.result === 'excluded_personal_unsub'" :size="15" />
            <CheckCircle2 v-else :size="15" />
            <span>{{ latestCheckResult.detail }}</span>
          </div>
        </div>

        <div class="intercept-logs">
          <div v-for="log in dedupState.interceptLogs.slice(0, 6)" :key="log.id" class="il-item">
            <div class="il-top">
              <span class="crm-badge crm-badge-neutral">{{ log.scenario }}</span>
              <span
                class="crm-badge"
                :class="
                  log.result === 'blocked_enterprise'
                    ? 'crm-badge-danger'
                    : log.result === 'excluded_personal_unsub'
                      ? 'crm-badge-warning'
                      : 'crm-badge-success'
                "
              >
                {{
                  log.result === 'blocked_enterprise'
                    ? '整企强拦截'
                    : log.result === 'excluded_personal_unsub'
                      ? '排除个人退订'
                      : '放行通过'
                }}
              </span>
              <span class="dim tabular-nums">{{ log.checkedAt }}</span>
            </div>
            <p class="il-detail">{{ log.detail }}</p>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.bl-wrap {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.dual-layer-banner {
  padding: 16px 20px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.dlb-head {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.dlb-head h3 {
  font-size: 15px;
  font-weight: 650;
  color: var(--crm-ink);
}

.dlb-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

@media (max-width: 900px) {
  .dlb-grid {
    grid-template-columns: 1fr;
  }
}

.dlb-box {
  padding: 12px 14px;
  border-radius: var(--crm-radius-md);
  border: 1px solid var(--crm-border);
}

.dlb-box.personal {
  background: #FFFBF2;
  border-color: #F3DFB5;
}

.dlb-box.enterprise {
  background: #FFF7F6;
  border-color: #F7CAC5;
}

.dlb-box-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  color: var(--crm-ink);
  margin-bottom: 4px;
}

.dlb-box p {
  font-size: 12px;
  color: var(--crm-text-secondary);
  line-height: 1.55;
}

.section-card {
  overflow: hidden;
}

.sc-header {
  padding: 14px 18px;
  border-bottom: 1px solid var(--crm-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.sc-title {
  display: flex;
  align-items: flex-start;
  gap: 9px;
}

.sc-title h3 {
  font-size: 15px;
  font-weight: 600;
  color: var(--crm-ink);
}

.sc-title p {
  margin-top: 2px;
  font-size: 12px;
  color: var(--crm-text-muted);
}

.danger-icon { color: var(--crm-danger); flex: none; margin-top: 2px; }
.warn-icon { color: var(--crm-warning); flex: none; margin-top: 2px; }
.brand-icon { color: var(--crm-brand); flex: none; margin-top: 2px; }

.inline-form {
  padding: 14px 18px;
  background: var(--crm-bg-subtle);
  border-bottom: 1px solid var(--crm-border);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.if-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.if-grid-2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

@media (max-width: 900px) {
  .if-grid,
  .if-grid-2 {
    grid-template-columns: 1fr;
  }
}

.if-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.if-field span {
  font-size: 12px;
  font-weight: 500;
  color: var(--crm-text-secondary);
}

.if-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.sub-block-title {
  padding: 10px 18px;
  background: var(--crm-bg-subtle);
  border-bottom: 1px solid var(--crm-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 13px;
  font-weight: 600;
  color: var(--crm-ink);
}

.sub-block-title.with-top-border {
  border-top: 1px solid var(--crm-border);
}

.danger-row {
  background: #FFF9F8;
}

.comp-link {
  border: none;
  background: none;
  padding: 0;
  color: var(--crm-ink);
  font-weight: 600;
  font-size: 13px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.comp-link:hover {
  color: var(--crm-brand);
  text-decoration: underline;
}

.reason-p {
  font-size: 12px;
  color: var(--crm-text);
  max-width: 340px;
  line-height: 1.5;
}

.scope-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.lift-box {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 210px;
}

.lift-btns {
  display: flex;
  gap: 6px;
}

.locked-btn {
  opacity: 0.72;
}

.empty-td {
  text-align: center;
  color: var(--crm-text-muted);
  padding: 24px;
}

.ticket-list {
  padding: 14px 18px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.ticket-item {
  padding: 12px 14px;
  border-radius: var(--crm-radius-md);
  border: 1px solid var(--crm-border);
  background: #fff;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.ti-main {
  flex: 1 1 420px;
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.ti-head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 13px;
}

.code-pill {
  font-family: var(--crm-font-mono);
  font-size: 11px;
  padding: 2px 6px;
  border-radius: 5px;
  background: var(--crm-bg-hover);
  color: var(--crm-ink);
}

.ti-evidence {
  font-size: 12px;
  color: var(--crm-text-secondary);
  line-height: 1.5;
}

.ti-meta {
  font-size: 11px;
  color: var(--crm-text-muted);
}

.ti-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}

.bottom-two-col {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
  align-items: start;
}

@media (max-width: 1080px) {
  .bottom-two-col {
    grid-template-columns: 1fr;
  }
}

.unsub-list {
  padding: 14px 18px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.unsub-item {
  padding: 12px 14px;
  border-radius: var(--crm-radius-md);
  background: var(--crm-bg-subtle);
  border: 1px solid var(--crm-border);
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-size: 12px;
}

.ui-top {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.mono-val {
  font-family: var(--crm-font-mono);
  font-weight: 600;
  color: var(--crm-ink);
}

.ui-comp {
  display: flex;
  align-items: center;
  gap: 5px;
  color: var(--crm-text-secondary);
}

.ui-scope {
  color: var(--crm-teal);
  font-size: 12px;
}

.preflight-box {
  padding: 14px 18px;
  border-bottom: 1px solid var(--crm-border);
  background: var(--crm-bg-subtle);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.pf-row {
  display: grid;
  grid-template-columns: 160px minmax(0, 1fr);
  gap: 10px;
}

@media (max-width: 680px) {
  .pf-row {
    grid-template-columns: 1fr;
  }
}

.pf-row-2 {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.pf-email {
  flex: 1 1 220px;
}

.pf-result {
  padding: 10px 12px;
  border-radius: 8px;
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font-size: 12px;
  line-height: 1.5;
}

.pf-result.blocked_enterprise {
  background: var(--crm-danger-soft);
  color: var(--crm-danger);
}

.pf-result.excluded_personal_unsub {
  background: var(--crm-warning-soft);
  color: var(--crm-warning);
}

.pf-result.allowed {
  background: var(--crm-teal-soft);
  color: var(--crm-teal);
}

.intercept-logs {
  padding: 14px 18px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.il-item {
  padding: 10px 12px;
  border-radius: 8px;
  border: 1px solid var(--crm-border);
  background: #fff;
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.il-top {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.il-detail {
  font-size: 12px;
  color: var(--crm-text-secondary);
  line-height: 1.45;
}

.dim {
  font-size: 12px;
  color: var(--crm-text-muted);
}
</style>
