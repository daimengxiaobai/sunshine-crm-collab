<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import {
  Building2,
  CalendarDays,
  ExternalLink,
  Lock,
  Plus,
  Repeat,
  Sparkles,
  UserPlus,
} from 'lucide-vue-next'
import { notifyToast } from '../../../shared/crmSharedStore'
import { useDedupStore } from '../useDedupStore'

const {
  crm,
  dedupState,
  exhibitionStats,
  isAuditor,
  recordCrossExhibitionTouch,
} = useDedupStore()

const selectedSessionId = ref<string>('all')

const activeCompanies = computed(() =>
  crm.state.companies.filter((c) => !c.isBlacklisted)
)

const filteredTouches = computed(() => {
  if (selectedSessionId.value === 'all') return dedupState.exhibitionTouches
  return dedupState.exhibitionTouches.filter((t) => t.sessionId === selectedSessionId.value)
})

const totalMetrics = computed(() => {
  const all = exhibitionStats.value
  return {
    totalCards: all.reduce((s, x) => s + x.totalCards, 0),
    totalRepeat: all.reduce((s, x) => s + x.repeatTouchCount, 0),
    totalNetNew: all.reduce((s, x) => s + x.netNewCompanies, 0),
    totalNewContacts: all.reduce((s, x) => s + x.newContactsAdded, 0),
  }
})

// 跨展会补录老客户接触表单
const showRecordForm = ref(false)
const touchForm = reactive({
  sessionId: dedupState.exhibitionSessions[2]?.id || '',
  touchedDate: '2026-12-28 14:30',
  receptionist: crm.currentUser.value.name,
  companyId: 'comp-meridian',
  cardContactName: '',
  cardContactTitle: 'Sourcing Specialist',
  cardContactEmail: '',
  cardContactPhone: '',
  appendAsNewContact: true,
  note: '',
})

const pickedCompany = computed(() =>
  crm.state.companies.find((c) => c.id === touchForm.companyId)
)

function submitCrossExhibition() {
  if (!touchForm.sessionId || !touchForm.companyId || !touchForm.cardContactName.trim()) {
    notifyToast('请选择展会场次、识别的老客户公司并填写名片联系人姓名', 'warning')
    return
  }
  recordCrossExhibitionTouch({
    sessionId: touchForm.sessionId,
    touchedDate: touchForm.touchedDate,
    receptionist: touchForm.receptionist,
    companyId: touchForm.companyId,
    cardContactName: touchForm.cardContactName,
    cardContactTitle: touchForm.cardContactTitle,
    cardContactEmail: touchForm.cardContactEmail,
    cardContactPhone: touchForm.cardContactPhone,
    appendAsNewContact: touchForm.appendAsNewContact,
    note: touchForm.note,
  })
  touchForm.cardContactName = ''
  touchForm.cardContactEmail = ''
  touchForm.cardContactPhone = ''
  touchForm.note = ''
  showRecordForm.value = false
}
</script>

<template>
  <section class="ex-wrap">
    <!-- 会议手写最新拍板规则提示（PDF P11） -->
    <div class="crm-card meeting-rule-banner">
      <div class="mrb-left">
        <span class="crm-badge crm-badge-brand">会议手写拍板 · PDF P11</span>
        <div>
          <strong>同一家公司参加两场展会，必须保留两次接触记录，但只有「首次建档」的场次计入净新增公司数！</strong>
          <p>
            识别出老客户后，系统将<strong>锁死其首次建档来源不变</strong>，仅在公司档案下补充新展会场次、时间、现场接待人及新增名片联系人。
          </p>
        </div>
      </div>
      <button
        type="button"
        class="crm-btn crm-btn-primary"
        :disabled="isAuditor"
        @click="showRecordForm = !showRecordForm"
      >
        <Plus :size="15" />
        {{ showRecordForm ? '收起跨展会补录' : '跨展会识别与老客补录' }}
      </button>
    </div>

    <!-- 老客户跨展会补录面板 -->
    <div v-if="showRecordForm" class="crm-card record-form-card">
      <div class="rf-head">
        <h4>
          <Sparkles :size="15" class="rf-icon" />
          跨展会老客户复访补录（锁死原首次来源 · 追加接触历史）
        </h4>
        <span v-if="pickedCompany" class="crm-badge crm-badge-info">
          <Lock :size="12" />
          首次建档来源已锁死：{{ pickedCompany.firstSource }}
          {{ pickedCompany.exhibitionHistory[0] ? `（${pickedCompany.exhibitionHistory[0]}）` : '' }}
        </span>
      </div>

      <div class="rf-grid">
        <label class="rf-field">
          <span>本次新参展场次 *</span>
          <select v-model="touchForm.sessionId" class="crm-select">
            <option v-for="s in dedupState.exhibitionSessions" :key="s.id" :value="s.id">
              {{ s.name }}（{{ s.city }}）
            </option>
          </select>
        </label>

        <label class="rf-field">
          <span>识别命中的老客户公司 *</span>
          <select v-model="touchForm.companyId" class="crm-select">
            <option v-for="c in activeCompanies" :key="c.id" :value="c.id">
              {{ c.name }} ({{ c.companyCode }}) · 首次来源：{{ c.firstSource }}
            </option>
          </select>
        </label>

        <label class="rf-field">
          <span>现场接待人</span>
          <select v-model="touchForm.receptionist" class="crm-select">
            <option v-for="st in crm.staffList" :key="st.id" :value="st.name">
              {{ st.name }}（{{ st.roleLabel }}）
            </option>
          </select>
        </label>

        <label class="rf-field">
          <span>接触时间</span>
          <input v-model="touchForm.touchedDate" class="crm-input" placeholder="2026-12-28 14:30" />
        </label>

        <label class="rf-field">
          <span>新增名片联系人姓名 *</span>
          <input v-model="touchForm.cardContactName" class="crm-input" placeholder="例如：David Brooks" />
        </label>

        <label class="rf-field">
          <span>联系人职位</span>
          <input v-model="touchForm.cardContactTitle" class="crm-input" placeholder="如 Regional Buyer" />
        </label>

        <label class="rf-field">
          <span>名片邮箱</span>
          <input v-model="touchForm.cardContactEmail" class="crm-input" placeholder="david.brooks@company.com" />
        </label>

        <label class="rf-field">
          <span>名片电话 / WhatsApp</span>
          <input v-model="touchForm.cardContactPhone" class="crm-input" placeholder="+1-713-555-0199" />
        </label>
      </div>

      <div class="rf-footer">
        <label class="rf-check">
          <input v-model="touchForm.appendAsNewContact" type="checkbox" />
          <span>若该名片不在原联系人列表中，同步追加至 06 公司档案联系人表（不改变主联系人）</span>
        </label>
        <div class="rf-btns">
          <button type="button" class="crm-btn crm-btn-outline" @click="showRecordForm = false">
            取消
          </button>
          <button type="button" class="crm-btn crm-btn-primary" @click="submitCrossExhibition">
            确认追加参展历史（本场净新增 +0）
          </button>
        </div>
      </div>
    </div>

    <!-- 按场次统计汇总表 -->
    <div class="crm-card stats-table-card">
      <div class="stc-header">
        <div>
          <h3>各展会场次名片总量、重复接触与净新增公司统计</h3>
          <p>点击任意场次行，即可在下方筛选查看该场次全部首次建档与老客户重复参展明细。</p>
        </div>
        <div class="stc-totals tabular-nums">
          <span>累计名片 <b>{{ totalMetrics.totalCards }}</b> 张</span>
          <span>·</span>
          <span>老客重复接触 <b>{{ totalMetrics.totalRepeat }}</b> 次</span>
          <span>·</span>
          <span class="hl-teal">净新增公司 <b>{{ totalMetrics.totalNetNew }}</b> 家</span>
        </div>
      </div>

      <div class="crm-table-wrap">
        <table class="crm-table">
          <thead>
            <tr>
              <th>展会场次名称</th>
              <th>城市 / 举办时间</th>
              <th>名片总量（人）</th>
              <th>涉及公司（家）</th>
              <th>老客重复接触（次）</th>
              <th>净新增公司数（仅首次建档）</th>
              <th>新增名片联系人</th>
              <th>筛选明细</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="row in exhibitionStats"
              :key="row.session.id"
              :class="{ 'row-selected': selectedSessionId === row.session.id }"
            >
              <td>
                <div class="session-name">
                  <CalendarDays :size="14" class="rf-icon" />
                  <strong>{{ row.session.name }}</strong>
                </div>
              </td>
              <td>
                <div class="sub-col">
                  <span>{{ row.session.city }}</span>
                  <span class="dim tabular-nums">{{ row.session.dateRange }}</span>
                </div>
              </td>
              <td class="tabular-nums"><strong>{{ row.totalCards }}</strong></td>
              <td class="tabular-nums">{{ row.uniqueCompanies }} 家</td>
              <td class="tabular-nums">
                <span v-if="row.repeatTouchCount > 0" class="crm-badge crm-badge-warning">
                  <Repeat :size="11" />
                  {{ row.repeatTouchCount }} 次重复接触
                </span>
                <span v-else class="dim">0</span>
              </td>
              <td class="tabular-nums">
                <span class="crm-badge crm-badge-teal">
                  净新增 {{ row.netNewCompanies }} 家
                </span>
              </td>
              <td class="tabular-nums">
                <span class="inline-num">
                  <UserPlus :size="12" />
                  {{ row.newContactsAdded }} 人
                </span>
              </td>
              <td>
                <button
                  type="button"
                  class="crm-btn crm-btn-sm"
                  :class="selectedSessionId === row.session.id ? 'crm-btn-primary' : 'crm-btn-outline'"
                  @click="selectedSessionId = selectedSessionId === row.session.id ? 'all' : row.session.id"
                >
                  {{ selectedSessionId === row.session.id ? '已选中（查看全部）' : '查看本场明细' }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- 参展接触历史明细表 -->
    <div class="crm-card stats-table-card">
      <div class="stc-header">
        <div class="detail-head-row">
          <h3>参展接触历史明细与首次来源锁定核验</h3>
          <span class="crm-badge crm-badge-neutral tabular-nums">{{ filteredTouches.length }} 条接触记录</span>
        </div>
        <button
          v-if="selectedSessionId !== 'all'"
          type="button"
          class="crm-btn crm-btn-sm crm-btn-outline"
          @click="selectedSessionId = 'all'"
        >
          显示全部场次
        </button>
      </div>

      <div class="crm-table-wrap">
        <table class="crm-table">
          <thead>
            <tr>
              <th>展会场次 / 时间</th>
              <th>企业主体（点击查看 360 档案）</th>
              <th>现场名片联系人</th>
              <th>现场接待人</th>
              <th>净新增口径判定</th>
              <th>首次建档来源（锁死不变）</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="t in filteredTouches" :key="t.id">
              <td>
                <div class="sub-col">
                  <strong>{{ t.sessionName }}</strong>
                  <span class="dim tabular-nums">{{ t.touchedAt }}</span>
                </div>
              </td>
              <td>
                <button
                  type="button"
                  class="comp-link"
                  @click="crm.openCompanyDrawer(t.companyId)"
                >
                  <Building2 :size="13" />
                  {{ t.companyName }}
                  <ExternalLink :size="11" />
                </button>
                <div class="dim tabular-nums">{{ t.companyCode }} · {{ t.country }}</div>
              </td>
              <td>
                <div class="sub-col">
                  <strong>{{ t.cardContactName }}</strong>
                  <span class="dim">{{ t.cardContactTitle }}</span>
                  <span v-if="t.isNewContactAdded" class="crm-badge crm-badge-info mini-badge">新名片已入联系人</span>
                </div>
              </td>
              <td>{{ t.receptionist }}</td>
              <td>
                <span v-if="t.isFirstArchiveSession" class="crm-badge crm-badge-teal">
                  首次建档 · 计入净新增 (+1 家)
                </span>
                <span v-else class="crm-badge crm-badge-warning">
                  重复接触 · 保留记录（净新增 +0）
                </span>
              </td>
              <td>
                <div class="locked-source">
                  <Lock :size="12" />
                  <span>{{ t.lockedFirstSource }}</span>
                </div>
                <p class="touch-note">{{ t.note }}</p>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </section>
</template>

<style scoped>
.ex-wrap {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.meeting-rule-banner {
  padding: 16px 20px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  background: linear-gradient(135deg, #FFF8F2 0%, #FFFFFF 65%);
  border-color: var(--crm-brand-border);
}

.mrb-left {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  flex: 1 1 420px;
}

.mrb-left strong {
  font-size: 14px;
  color: var(--crm-ink);
}

.mrb-left p {
  margin-top: 4px;
  font-size: 12px;
  color: var(--crm-text-secondary);
}

.record-form-card {
  padding: 18px 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  border-color: var(--crm-brand-border);
}

.rf-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.rf-head h4 {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
  color: var(--crm-ink);
}

.rf-icon {
  color: var(--crm-brand);
  flex: none;
}

.rf-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}

@media (max-width: 1120px) {
  .rf-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.rf-field {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.rf-field span {
  font-size: 12px;
  font-weight: 500;
  color: var(--crm-text-secondary);
}

.rf-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding-top: 10px;
  border-top: 1px solid var(--crm-divider);
}

.rf-check {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--crm-text);
  cursor: pointer;
}

.rf-btns {
  display: flex;
  align-items: center;
  gap: 8px;
}

.stats-table-card {
  overflow: hidden;
}

.stc-header {
  padding: 14px 18px;
  border-bottom: 1px solid var(--crm-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.stc-header h3 {
  font-size: 15px;
  font-weight: 600;
  color: var(--crm-ink);
}

.stc-header p {
  margin-top: 2px;
  font-size: 12px;
  color: var(--crm-text-muted);
}

.detail-head-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.stc-totals {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: var(--crm-text-secondary);
}

.stc-totals .hl-teal b {
  color: var(--crm-teal);
}

.row-selected {
  background: var(--crm-brand-soft) !important;
}

.session-name {
  display: flex;
  align-items: center;
  gap: 7px;
  color: var(--crm-ink);
}

.sub-col {
  display: flex;
  flex-direction: column;
  gap: 3px;
  font-size: 12px;
}

.dim {
  font-size: 12px;
  color: var(--crm-text-muted);
}

.inline-num {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: var(--crm-text-secondary);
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
  gap: 5px;
}

.comp-link:hover {
  color: var(--crm-brand);
  text-decoration: underline;
}

.mini-badge {
  width: fit-content;
  font-size: 11px;
  padding: 2px 6px;
}

.locked-source {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  font-weight: 500;
  color: var(--crm-ink);
}

.touch-note {
  margin-top: 3px;
  font-size: 11px;
  color: var(--crm-text-muted);
  max-width: 280px;
}
</style>
