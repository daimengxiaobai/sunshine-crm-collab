<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import {
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileSpreadsheet,
  PlusCircle,
  ShieldBan,
  Sparkles,
  Upload,
} from 'lucide-vue-next'
import type { ImportVerdictStatus, RawImportRow } from '../dedupTypes'
import { evaluateImportRow, normalizeImportRow } from '../dedupUtils'
import { useDedupStore } from '../useDedupStore'

const emit = defineEmits<{
  (e: 'go-tab', tab: 'verify' | 'blacklist'): void
}>()

const {
  crm,
  dedupState,
  isAuditor,
  runNewImportBatch,
  importCleanRowToLead,
  sendImportRowToVerifyQueue,
} = useDedupStore()

// 1. 实时单条录入标准化清洗与预查重沙盒
const singleForm = reactive<RawImportRow>({
  rowNo: 1,
  rawCompanyName: 'Meridian Plastics, Inc.',
  rawWebsite: 'https://www.meridianplastics.example.com/en/about',
  rawContactName: 'Rachel Green',
  rawTitle: 'Global Procurement Specialist',
  rawEmail: '  R.GREEN@meridianplastics.com ',
  rawPhone: '(713) 555-0211',
  rawWhatsapp: '1 713-555-0211',
  rawSocial: 'https://www.linkedin.com/in/rachel-green-plastics',
  rawCountry: '美国',
  rawSource: '展会',
  exhibitionName: '2026 塑料回收北美峰会',
})

const singleNormalized = computed(() => normalizeImportRow(singleForm))
const singleEval = computed(() =>
  evaluateImportRow(
    singleForm,
    crm.state.companies,
    crm.state.leads,
    dedupState.leadContactExtra,
    dedupState.personalUnsubscribes,
    'LIVE'
  )
)

function fillSinglePreset(kind: 'clean' | 'duplicate' | 'blacklist' | 'unsub' | 'invalid') {
  if (kind === 'clean') {
    Object.assign(singleForm, {
      rawCompanyName: 'Kansai Eco Metals Co., Ltd.',
      rawWebsite: 'https://www.kansaiecometals.jp/en/',
      rawContactName: 'Hiroshi Tanaka',
      rawTitle: 'Import Manager',
      rawEmail: 'h.tanaka@kansaiecometals.jp',
      rawPhone: '0081-6-5555-0321',
      rawWhatsapp: '+81 90 5555 0321',
      rawSocial: 'LinkedIn: /in/hiroshi-tanaka-kem',
      rawCountry: '日本',
      rawSource: '展会',
    })
  } else if (kind === 'duplicate') {
    Object.assign(singleForm, {
      rawCompanyName: 'MERIDIAN PLASTICS INC',
      rawWebsite: 'www.meridianplastics.example.com',
      rawContactName: 'Rachel Green',
      rawTitle: 'Procurement Specialist',
      rawEmail: 'r.green@meridianplastics.com',
      rawPhone: '(713) 555-0211',
      rawWhatsapp: '1-713-555-0211',
      rawSocial: 'LinkedIn: /in/rachel-green',
      rawCountry: '美国',
      rawSource: '展会',
    })
  } else if (kind === 'blacklist') {
    Object.assign(singleForm, {
      rawCompanyName: 'Shadow Alloys Trading Co.',
      rawWebsite: 'http://shadowalloys.example.in',
      rawContactName: 'Vikram S.',
      rawTitle: 'Director',
      rawEmail: 'vikram@shadowalloys.in',
      rawPhone: '+91 22 5555 0000',
      rawWhatsapp: '',
      rawSocial: '',
      rawCountry: '印度',
      rawSource: '公开名录',
    })
  } else if (kind === 'unsub') {
    Object.assign(singleForm, {
      rawCompanyName: 'Cedar Metals Corp.',
      rawWebsite: 'cedarmetals.example.com',
      rawContactName: 'Ava Kim',
      rawTitle: 'Operations Supervisor',
      rawEmail: 'ava.kim@cedarmetals.com',
      rawPhone: '404-555-0162',
      rawWhatsapp: '+1-404-555-0162',
      rawSocial: '',
      rawCountry: '美国',
      rawSource: '展会',
    })
  } else {
    Object.assign(singleForm, {
      rawCompanyName: 'Broken Format Scrap Ltd',
      rawWebsite: '',
      rawContactName: 'Unknown Buyer',
      rawTitle: 'Buyer',
      rawEmail: 'bad-email-no-domain',
      rawPhone: '',
      rawWhatsapp: '',
      rawSocial: '',
      rawCountry: '英国',
      rawSource: '官网',
    })
  }
}

function submitSingleAsBatch() {
  const report = runNewImportBatch(
    `单条录入即时查重 · ${singleForm.rawCompanyName || '未命名'}`,
    '业务员手工录入预检',
    [{ ...singleForm, rowNo: 1 }]
  )
  selectedBatchId.value = report.batchId
  verdictFilter.value = 'all'
}

// 2. 分批导入报告看板
const selectedBatchId = ref<string>(dedupState.importBatches[0]?.batchId || '')
const verdictFilter = ref<'all' | ImportVerdictStatus>('all')

const activeBatch = computed(
  () =>
    dedupState.importBatches.find((b) => b.batchId === selectedBatchId.value) ||
    dedupState.importBatches[0]
)

const batchCounts = computed(() => {
  const rows = activeBatch.value?.rows || []
  return {
    total: rows.length,
    new_clean: rows.filter((r) => r.verdict === 'new_clean').length,
    suspected_duplicate: rows.filter((r) => r.verdict === 'suspected_duplicate').length,
    blacklist_blocked: rows.filter((r) => r.verdict === 'blacklist_blocked').length,
    invalid_row: rows.filter((r) => r.verdict === 'invalid_row').length,
  }
})

const filteredRows = computed(() => {
  const rows = activeBatch.value?.rows || []
  if (verdictFilter.value === 'all') return rows
  return rows.filter((r) => r.verdict === verdictFilter.value)
})

function simulateNewExhibitionBatch() {
  const sampleRows: RawImportRow[] = [
    {
      rowNo: 1,
      rawCompanyName: 'WESTLOOP METALS, L.L.C.',
      rawWebsite: 'https://www.westloopmetals.example.com/contact',
      rawContactName: 'Sam Carter',
      rawTitle: 'Copper Logistics Manager',
      rawEmail: 's.carter@westloopmetals.com',
      rawPhone: '(312) 555-0194',
      rawWhatsapp: '+1 312 555 0194',
      rawSocial: 'LinkedIn: /in/sam-carter-wl',
      rawCountry: '美国',
      rawSource: '展会',
      exhibitionName: '2026 亚特兰大金属回收展',
    },
    {
      rowNo: 2,
      rawCompanyName: 'Busan Non-Ferrous Refinery Corp.',
      rawWebsite: 'www.busannonferrous.kr',
      rawContactName: 'Min-Jae Park',
      rawTitle: 'Senior Scrap Importer',
      rawEmail: 'mj.park@busannonferrous.kr',
      rawPhone: '0082-51-555-0180',
      rawWhatsapp: '+82 10 5555 0180',
      rawSocial: 'LinkedIn: /company/busan-nonferrous',
      rawCountry: '韩国',
      rawSource: '展会',
      exhibitionName: '2026 亚特兰大金属回收展',
    },
    {
      rowNo: 3,
      rawCompanyName: 'Shadow Alloys Trading Co.',
      rawWebsite: 'shadowalloys.example.in',
      rawContactName: 'Vikram S.',
      rawTitle: 'Director',
      rawEmail: 'vikram@shadowalloys.in',
      rawPhone: '+91-22-5555-0000',
      rawWhatsapp: '',
      rawSocial: '',
      rawCountry: '印度',
      rawSource: '公开名录',
    },
    {
      rowNo: 4,
      rawCompanyName: 'Invalid Entry Metals',
      rawWebsite: '',
      rawContactName: 'No Contact',
      rawTitle: '',
      rawEmail: '',
      rawPhone: '',
      rawWhatsapp: '',
      rawSocial: '',
      rawCountry: '未知',
      rawSource: '公开名录',
    },
  ]
  const report = runNewImportBatch(
    `2026 亚特兰大金属回收展 · 新批次导入验证 (${new Date().toTimeString().slice(0, 5)})`,
    'CSV 批量导入清洗',
    sampleRows
  )
  selectedBatchId.value = report.batchId
  verdictFilter.value = 'all'
}

const verdictMeta: Record<ImportVerdictStatus, { label: string; badge: string }> = {
  new_clean: { label: '新增可入库', badge: 'crm-badge-success' },
  suspected_duplicate: { label: '疑似重复', badge: 'crm-badge-warning' },
  blacklist_blocked: { label: '禁联拦截', badge: 'crm-badge-danger' },
  invalid_row: { label: '无效行', badge: 'crm-badge-neutral' },
}
</script>

<template>
  <section class="import-dedup-wrap">
    <!-- 模块 A：录入标准化清洗与即时查重校验器 -->
    <div class="crm-card live-cleaner-card">
      <div class="lc-header">
        <div>
          <h3>
            <Sparkles :size="16" class="lc-icon" />
            录入前标准化清洗 & 实时查重引擎
          </h3>
          <p>
            自动清洗公司英文名（去 Ltd / Inc / Corp / LLC / GmbH / S.A. de C.V. 尾缀）、官网主域名、邮箱、电话与 WhatsApp 格式，入库前实时校验重复与黑名单。
          </p>
        </div>
        <div class="lc-presets">
          <span class="lc-preset-lbl">一键填充测试：</span>
          <button type="button" class="crm-btn crm-btn-sm crm-btn-outline" @click="fillSinglePreset('clean')">
            新客户
          </button>
          <button type="button" class="crm-btn crm-btn-sm crm-btn-outline" @click="fillSinglePreset('duplicate')">
            去尾缀重名
          </button>
          <button type="button" class="crm-btn crm-btn-sm crm-btn-outline" @click="fillSinglePreset('blacklist')">
            整企禁联
          </button>
          <button type="button" class="crm-btn crm-btn-sm crm-btn-outline" @click="fillSinglePreset('unsub')">
            个人退订
          </button>
          <button type="button" class="crm-btn crm-btn-sm crm-btn-outline" @click="fillSinglePreset('invalid')">
            无效行
          </button>
        </div>
      </div>

      <div class="lc-body">
        <!-- 左：原始录入表单 -->
        <div class="lc-form-grid">
          <label class="field-item">
            <span>原始公司名</span>
            <input v-model="singleForm.rawCompanyName" class="crm-input" placeholder="如 Meridian Plastics, Inc." />
          </label>
          <label class="field-item">
            <span>官网 URL</span>
            <input v-model="singleForm.rawWebsite" class="crm-input" placeholder="https://www.example.com/en" />
          </label>
          <label class="field-item">
            <span>联系人姓名</span>
            <input v-model="singleForm.rawContactName" class="crm-input" placeholder="联系人姓名" />
          </label>
          <label class="field-item">
            <span>原始邮箱</span>
            <input v-model="singleForm.rawEmail" class="crm-input" placeholder="name@company.com" />
          </label>
          <label class="field-item">
            <span>原始电话</span>
            <input v-model="singleForm.rawPhone" class="crm-input" placeholder="(713) 555-0211 或 0081-..." />
          </label>
          <label class="field-item">
            <span>WhatsApp / 社媒</span>
            <input v-model="singleForm.rawWhatsapp" class="crm-input" placeholder="+1 713 555 0211" />
          </label>
        </div>

        <!-- 右：实时标准化清洗预览 & 预判结果 -->
        <div class="lc-preview-box">
          <div class="lcp-head">
            <span class="lcp-title">实时清洗标准化输出</span>
            <span class="crm-badge" :class="verdictMeta[singleEval.verdict].badge">
              {{ verdictMeta[singleEval.verdict].label }}
            </span>
          </div>

          <div class="norm-pairs">
            <div class="np-row">
              <span class="np-k">去尾缀核心名</span>
              <code class="np-v">{{ singleNormalized.companyCoreName || '—' }}</code>
            </div>
            <div class="np-row">
              <span class="np-k">官网主域名</span>
              <code class="np-v">{{ singleNormalized.rootDomain || '—' }}</code>
            </div>
            <div class="np-row">
              <span class="np-k">标准化邮箱</span>
              <code class="np-v">
                {{ singleNormalized.email || '—' }}
                <em v-if="singleNormalized.isGenericSharedMail" class="flag-warn">共用邮箱</em>
                <em v-if="singleNormalized.isPublicMail" class="flag-muted">公共邮箱后缀</em>
              </code>
            </div>
            <div class="np-row">
              <span class="np-k">标准电话 / WA</span>
              <code class="np-v tabular-nums">
                {{ singleNormalized.phone || '—' }} / {{ singleNormalized.whatsapp || '—' }}
              </code>
            </div>
          </div>

          <div class="verdict-reasons" :class="singleEval.verdict">
            <div v-for="(r, idx) in singleEval.reasons" :key="idx" class="vr-line">
              • {{ r }}
            </div>
          </div>

          <div class="lcp-actions">
            <button
              type="button"
              class="crm-btn crm-btn-sm crm-btn-primary"
              :disabled="isAuditor"
              @click="submitSingleAsBatch"
            >
              <PlusCircle :size="14" />
              生成查重记录并写入下方批次报告
            </button>
            <button
              v-if="singleEval.matchedCompanyId"
              type="button"
              class="crm-btn crm-btn-sm crm-btn-outline"
              @click="crm.openCompanyDrawer(singleEval.matchedCompanyId)"
            >
              查看命中公司 360 档案
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- 模块 B：分批导入查重报告看板 -->
    <div class="crm-card batch-card">
      <div class="bc-header">
        <div class="bc-title-group">
          <FileSpreadsheet :size="18" class="lc-icon" />
          <div>
            <h3>分批导入查重报告（四分类明细）</h3>
            <p>按导入批次清晰分列「新增可入库」「疑似重复」「禁联拦截」与「无效行」，支持一键入库或转入重复核实。</p>
          </div>
        </div>
        <div class="bc-controls">
          <select v-model="selectedBatchId" class="crm-select batch-select">
            <option
              v-for="b in dedupState.importBatches"
              :key="b.batchId"
              :value="b.batchId"
            >
              {{ b.batchId }} · {{ b.batchName }} ({{ b.rows.length }}行)
            </option>
          </select>
          <button
            type="button"
            class="crm-btn crm-btn-soft"
            :disabled="isAuditor"
            @click="simulateNewExhibitionBatch"
          >
            <Upload :size="14" />
            模拟导入新批次 CSV
          </button>
        </div>
      </div>

      <!-- 四分类批次汇总条（可点击过滤） -->
      <div v-if="activeBatch" class="batch-summary-grid">
        <button
          type="button"
          class="bs-pill"
          :class="{ active: verdictFilter === 'all' }"
          @click="verdictFilter = 'all'"
        >
          <span>批次总行数</span>
          <strong class="tabular-nums">{{ batchCounts.total }}</strong>
        </button>
        <button
          type="button"
          class="bs-pill success"
          :class="{ active: verdictFilter === 'new_clean' }"
          @click="verdictFilter = 'new_clean'"
        >
          <span><CheckCircle2 :size="13" /> 新增可入库</span>
          <strong class="tabular-nums">{{ batchCounts.new_clean }}</strong>
        </button>
        <button
          type="button"
          class="bs-pill warning"
          :class="{ active: verdictFilter === 'suspected_duplicate' }"
          @click="verdictFilter = 'suspected_duplicate'"
        >
          <span><AlertTriangle :size="13" /> 疑似重复</span>
          <strong class="tabular-nums">{{ batchCounts.suspected_duplicate }}</strong>
        </button>
        <button
          type="button"
          class="bs-pill danger"
          :class="{ active: verdictFilter === 'blacklist_blocked' }"
          @click="verdictFilter = 'blacklist_blocked'"
        >
          <span><ShieldBan :size="13" /> 禁联拦截</span>
          <strong class="tabular-nums">{{ batchCounts.blacklist_blocked }}</strong>
        </button>
        <button
          type="button"
          class="bs-pill neutral"
          :class="{ active: verdictFilter === 'invalid_row' }"
          @click="verdictFilter = 'invalid_row'"
        >
          <span><AlertOctagon :size="13" /> 无效行</span>
          <strong class="tabular-nums">{{ batchCounts.invalid_row }}</strong>
        </button>
      </div>

      <div v-if="activeBatch" class="batch-meta-strip">
        <span>批次编号：<b>{{ activeBatch.batchId }}</b></span>
        <span>导入时间：{{ activeBatch.importedAt }}</span>
        <span>操作人：{{ activeBatch.operator }}</span>
        <span>来源通道：{{ activeBatch.sourceChannel }}</span>
      </div>

      <!-- 批次明细表 -->
      <div class="crm-table-wrap">
        <table class="crm-table">
          <thead>
            <tr>
              <th>行号</th>
              <th>原始录入值</th>
              <th>标准化清洗结果</th>
              <th>查重判定</th>
              <th>命中说明 / 拦截依据</th>
              <th>处置动作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in filteredRows" :key="row.id">
              <td class="tabular-nums">#{{ row.raw.rowNo }}</td>
              <td>
                <div class="cell-stack">
                  <strong>{{ row.raw.rawCompanyName || '（公司名空）' }}</strong>
                  <span>{{ row.raw.rawContactName || '（姓名空）' }} · {{ row.raw.rawCountry || '未知' }}</span>
                  <span class="mono-dim">{{ row.raw.rawEmail || '无邮箱' }}</span>
                  <span class="mono-dim">{{ row.raw.rawPhone || '无电话' }}</span>
                </div>
              </td>
              <td>
                <div class="cell-stack">
                  <span class="clean-tag">核心名：<code>{{ row.normalized.companyCoreName || '—' }}</code></span>
                  <span class="clean-tag">主域名：<code>{{ row.normalized.rootDomain || '—' }}</code></span>
                  <span class="clean-tag">邮箱：<code>{{ row.normalized.email || '—' }}</code></span>
                  <span class="clean-tag tabular-nums">
                    电话/WA：<code>{{ row.normalized.phone || '—' }}</code>
                  </span>
                </div>
              </td>
              <td>
                <div class="verdict-col">
                  <span class="crm-badge" :class="verdictMeta[row.verdict].badge">
                    {{ verdictMeta[row.verdict].label }}
                  </span>
                  <span v-if="row.hasPersonalUnsubscribeWarning" class="crm-badge crm-badge-warning">
                    含个人退订邮箱
                  </span>
                  <span v-if="row.normalized.isGenericSharedMail" class="crm-badge crm-badge-info">
                    共用邮箱提示
                  </span>
                </div>
              </td>
              <td>
                <div class="reason-list">
                  <p v-for="(reason, i) in row.reasons" :key="i">{{ reason }}</p>
                </div>
              </td>
              <td>
                <div class="row-actions">
                  <template v-if="row.verdict === 'new_clean'">
                    <button
                      v-if="!row.importedAsNew"
                      type="button"
                      class="crm-btn crm-btn-sm crm-btn-teal"
                      :disabled="isAuditor"
                      @click="importCleanRowToLead(activeBatch.batchId, row.id)"
                    >
                      入库至 05 线索库
                    </button>
                    <span v-else class="crm-badge crm-badge-success">已入库</span>
                  </template>

                  <template v-else-if="row.verdict === 'suspected_duplicate'">
                    <button
                      v-if="!row.sentToVerifyQueue"
                      type="button"
                      class="crm-btn crm-btn-sm crm-btn-soft"
                      @click="sendImportRowToVerifyQueue(activeBatch.batchId, row.id)"
                    >
                      转入重复核实
                      <ArrowRight :size="12" />
                    </button>
                    <button
                      v-else
                      type="button"
                      class="crm-btn crm-btn-sm crm-btn-outline"
                      @click="emit('go-tab', 'verify')"
                    >
                      已在核实队列 · 去处理
                    </button>
                    <button
                      v-if="row.matchedCompanyId"
                      type="button"
                      class="crm-btn crm-btn-sm crm-btn-outline"
                      @click="crm.openCompanyDrawer(row.matchedCompanyId)"
                    >
                      原档案
                    </button>
                  </template>

                  <template v-else-if="row.verdict === 'blacklist_blocked'">
                    <button
                      type="button"
                      class="crm-btn crm-btn-sm crm-btn-danger"
                      @click="emit('go-tab', 'blacklist')"
                    >
                      查看黑名单风控
                    </button>
                  </template>

                  <template v-else>
                    <span class="invalid-hint">需补全必填或修正格式后重导</span>
                  </template>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </section>
</template>

<style scoped>
.import-dedup-wrap {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.live-cleaner-card {
  padding: 18px 20px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.lc-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
}

.lc-header h3 {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 15px;
  font-weight: 600;
  color: var(--crm-ink);
}

.lc-header p {
  margin-top: 4px;
  font-size: 12px;
  color: var(--crm-text-muted);
}

.lc-icon {
  color: var(--crm-brand);
  flex: none;
}

.lc-presets {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.lc-preset-lbl {
  font-size: 12px;
  color: var(--crm-text-muted);
}

.lc-body {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
  gap: 16px;
}

@media (max-width: 1080px) {
  .lc-body {
    grid-template-columns: 1fr;
  }
}

.lc-form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 12px;
}

.field-item {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.field-item span {
  font-size: 12px;
  font-weight: 500;
  color: var(--crm-text-secondary);
}

.lc-preview-box {
  background: var(--crm-bg-subtle);
  border: 1px solid var(--crm-border);
  border-radius: var(--crm-radius-md);
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.lcp-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.lcp-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--crm-ink);
}

.norm-pairs {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.np-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 12px;
  border-bottom: 1px dashed var(--crm-border);
  padding-bottom: 5px;
}

.np-k {
  color: var(--crm-text-muted);
  flex: none;
}

.np-v {
  font-family: var(--crm-font-mono);
  color: var(--crm-ink);
  text-align: right;
  word-break: break-all;
}

.flag-warn {
  font-style: normal;
  margin-left: 6px;
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--crm-warning-soft);
  color: var(--crm-warning);
  font-family: var(--crm-font-sans);
}

.flag-muted {
  font-style: normal;
  margin-left: 6px;
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--crm-bg-hover);
  color: var(--crm-text-secondary);
  font-family: var(--crm-font-sans);
}

.verdict-reasons {
  padding: 10px 12px;
  border-radius: 8px;
  font-size: 12px;
  line-height: 1.55;
}

.verdict-reasons.new_clean {
  background: var(--crm-teal-soft);
  color: var(--crm-teal);
}

.verdict-reasons.suspected_duplicate {
  background: var(--crm-warning-soft);
  color: var(--crm-warning);
}

.verdict-reasons.blacklist_blocked {
  background: var(--crm-danger-soft);
  color: var(--crm-danger);
}

.verdict-reasons.invalid_row {
  background: var(--crm-bg-hover);
  color: var(--crm-text-secondary);
}

.lcp-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.batch-card {
  overflow: hidden;
}

.bc-header {
  padding: 16px 20px;
  border-bottom: 1px solid var(--crm-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
}

.bc-title-group {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.bc-title-group h3 {
  font-size: 15px;
  font-weight: 600;
  color: var(--crm-ink);
}

.bc-title-group p {
  margin-top: 2px;
  font-size: 12px;
  color: var(--crm-text-muted);
}

.bc-controls {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.batch-select {
  max-width: 340px;
}

.batch-summary-grid {
  padding: 14px 20px 10px;
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 10px;
}

@media (max-width: 960px) {
  .batch-summary-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.bs-pill {
  padding: 10px 14px;
  border-radius: var(--crm-radius-md);
  border: 1px solid var(--crm-border);
  background: var(--crm-bg-subtle);
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  color: var(--crm-text-secondary);
  transition: all 0.15s ease;
}

.bs-pill span {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.bs-pill strong {
  font-size: 18px;
  color: var(--crm-ink);
}

.bs-pill.success strong { color: var(--crm-teal); }
.bs-pill.warning strong { color: var(--crm-warning); }
.bs-pill.danger strong { color: var(--crm-danger); }

.bs-pill.active {
  border-color: var(--crm-brand);
  background: var(--crm-brand-soft);
}

.batch-meta-strip {
  padding: 6px 20px 12px;
  display: flex;
  align-items: center;
  gap: 18px;
  flex-wrap: wrap;
  font-size: 12px;
  color: var(--crm-text-muted);
  border-bottom: 1px solid var(--crm-border);
}

.cell-stack {
  display: flex;
  flex-direction: column;
  gap: 3px;
  font-size: 12px;
}

.mono-dim {
  font-family: var(--crm-font-mono);
  color: var(--crm-text-muted);
  font-size: 11px;
}

.clean-tag {
  font-size: 11px;
  color: var(--crm-text-secondary);
}

.clean-tag code {
  font-family: var(--crm-font-mono);
  color: var(--crm-ink);
}

.verdict-col {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 5px;
}

.reason-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-width: 290px;
  font-size: 12px;
  color: var(--crm-text-secondary);
  line-height: 1.5;
}

.row-actions {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
}

.invalid-hint {
  font-size: 12px;
  color: var(--crm-text-muted);
}
</style>
