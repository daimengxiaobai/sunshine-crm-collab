<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  GitMerge,
  History,
  Lock,
  ShieldCheck,
  Tag,
} from 'lucide-vue-next'
import { CrmEmptyState } from '../../../shared/ui'
import { useDedupStore } from '../useDedupStore'

const props = defineProps<{
  focusMergeId?: string | null
}>()

const { crm, dedupState, isAuditor, executeMergeCase } = useDedupStore()

const selectedCaseId = ref<string>(
  props.focusMergeId ||
    dedupState.pendingMergeCases.find((c) => c.status === 'pending')?.id ||
    dedupState.pendingMergeCases[0]?.id ||
    ''
)
const mergeNote = ref('')

watch(
  () => props.focusMergeId,
  (id) => {
    if (id) selectedCaseId.value = id
  }
)

const activeCase = computed(() =>
  dedupState.pendingMergeCases.find((c) => c.id === selectedCaseId.value)
)

const pendingCount = computed(
  () => dedupState.pendingMergeCases.filter((c) => c.status === 'pending').length
)

function confirmMerge() {
  if (!activeCase.value) return
  executeMergeCase(activeCase.value.id, mergeNote.value)
  mergeNote.value = ''
}
</script>

<template>
  <section class="merge-wrap">
    <!-- 上半区：主档合并与冲突字段逐项核实工作台 -->
    <div class="merge-workbench">
      <!-- 左侧：待合并队列列表 -->
      <aside class="crm-card case-list-panel">
        <div class="clp-head">
          <h3>待合并 / 纠错队列</h3>
          <span class="crm-badge crm-badge-brand tabular-nums">{{ pendingCount }} 待处理</span>
        </div>

        <div class="case-items">
          <button
            v-for="mc in dedupState.pendingMergeCases"
            :key="mc.id"
            type="button"
            class="case-item"
            :class="{ active: selectedCaseId === mc.id }"
            @click="selectedCaseId = mc.id"
          >
            <div class="ci-top">
              <span
                class="crm-badge"
                :class="mc.targetKind === 'company' ? 'crm-badge-brand' : 'crm-badge-teal'"
              >
                {{ mc.targetKind === 'company' ? '公司主档合并' : '线索主档合并' }}
              </span>
              <span
                class="crm-badge"
                :class="mc.status === 'merged' ? 'crm-badge-success' : 'crm-badge-warning'"
              >
                {{ mc.status === 'merged' ? '已合并' : '待核实' }}
              </span>
            </div>
            <strong>{{ mc.title }}</strong>
            <div class="ci-codes tabular-nums">
              <span>主档 {{ mc.masterCode }}</span>
              <ArrowRight :size="11" />
              <span>吸收副本 {{ mc.duplicateCode }}</span>
            </div>
            <span class="ci-time tabular-nums">{{ mc.createdAt }}</span>
          </button>
        </div>
      </aside>

      <!-- 右侧：冲突字段核实与历史迁移控制台 -->
      <div class="crm-card merge-detail-panel">
        <template v-if="activeCase">
          <div class="mdp-header">
            <div>
              <div class="mdp-title-row">
                <GitMerge :size="17" class="brand-icon" />
                <h3>{{ activeCase.title }}</h3>
              </div>
              <p>
                核实保留主档与每个冲突字段后执行合并：原沟通记录、未结日程任务与历史来源将完整迁移至主档，保留被合并副本原编号（看板总量计数自动剔除副本）。
              </p>
            </div>
            <button
              v-if="activeCase.targetKind === 'company'"
              type="button"
              class="crm-btn crm-btn-sm crm-btn-outline"
              @click="crm.openCompanyDrawer(activeCase.masterId)"
            >
              打开主档 360 档案
              <ExternalLink :size="12" />
            </button>
          </div>

          <!-- 主档 vs 副本双卡总览 -->
          <div class="pair-banner">
            <div class="pb-box master">
              <span class="crm-badge crm-badge-teal">保留主档 (Master)</span>
              <strong>{{ activeCase.masterName }}</strong>
              <code class="tabular-nums">{{ activeCase.masterCode }}</code>
            </div>
            <div class="pb-arrow">
              <ArrowRight :size="18" />
              <span>历史完整迁入</span>
            </div>
            <div class="pb-box duplicate">
              <span class="crm-badge crm-badge-warning">被合并副本 (吸收后剔除看板计数)</span>
              <strong>{{ activeCase.duplicateName }}</strong>
              <code class="tabular-nums">{{ activeCase.duplicateCode }}（原编号永久保留溯源）</code>
            </div>
          </div>

          <!-- 迁移资产预览条 -->
          <div class="migrate-strip tabular-nums">
            <div class="ms-item">
              <span>迁移沟通/时间线</span>
              <strong>{{ activeCase.migratePreview.timelineCount }} 条</strong>
            </div>
            <div class="ms-item">
              <span>迁移未结日程任务</span>
              <strong>{{ activeCase.migratePreview.openTaskCount }} 项</strong>
            </div>
            <div class="ms-item">
              <span>迁移联系人资料</span>
              <strong>{{ activeCase.migratePreview.contactCount }} 人</strong>
            </div>
            <div class="ms-item">
              <span>合并后看板副本剔除</span>
              <strong class="ok">自动剔除 -1</strong>
            </div>
          </div>

          <!-- 冲突字段逐项核实表 -->
          <div class="crm-table-wrap field-table-wrap">
            <table class="crm-table">
              <thead>
                <tr>
                  <th>冲突字段</th>
                  <th>保留主档值 ({{ activeCase.masterCode }})</th>
                  <th>被合并副本值 ({{ activeCase.duplicateCode }})</th>
                  <th>核实决策</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="f in activeCase.fields" :key="f.fieldKey">
                  <td>
                    <div class="field-lbl">
                      <strong>{{ f.fieldLabel }}</strong>
                      <span v-if="f.lockReason" class="lock-hint">
                        <Lock :size="11" /> {{ f.lockReason }}
                      </span>
                    </div>
                  </td>
                  <td>
                    <label
                      class="radio-choice"
                      :class="{ picked: f.selected === 'master' }"
                    >
                      <input
                        v-model="f.selected"
                        type="radio"
                        :name="`${activeCase.id}-${f.fieldKey}`"
                        value="master"
                        :disabled="activeCase.status === 'merged'"
                      />
                      <span>{{ f.masterValue }}</span>
                    </label>
                  </td>
                  <td>
                    <label
                      class="radio-choice"
                      :class="{ picked: f.selected === 'duplicate', disabled: f.lockedToMaster }"
                    >
                      <input
                        v-model="f.selected"
                        type="radio"
                        :name="`${activeCase.id}-${f.fieldKey}`"
                        value="duplicate"
                        :disabled="activeCase.status === 'merged' || f.lockedToMaster"
                      />
                      <span>{{ f.duplicateValue }}</span>
                    </label>
                  </td>
                  <td>
                    <span
                      class="crm-badge"
                      :class="
                        f.lockedToMaster
                          ? 'crm-badge-info'
                          : f.selected === 'master'
                            ? 'crm-badge-teal'
                            : 'crm-badge-brand'
                      "
                    >
                      {{ f.lockedToMaster ? '锁死保留主档' : f.selected === 'master' ? '保留主档值' : '采纳副本值' }}
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <!-- 执行合并确认栏 -->
          <div v-if="activeCase.status === 'pending'" class="execute-bar">
            <input
              v-model="mergeNote"
              class="crm-input eb-input"
              placeholder="选填本次合并纠错审计备注（将同步写入主档时间线与审计日志）..."
            />
            <button
              type="button"
              class="crm-btn crm-btn-primary"
              :disabled="isAuditor"
              @click="confirmMerge"
            >
              <ShieldCheck :size="15" />
              确认合并主档并迁移全部历史
            </button>
          </div>

          <div v-else class="merged-done-bar">
            <CheckCircle2 :size="16" />
            <span>
              <strong>已完成合并：</strong>{{ activeCase.mergedSummary }}（操作人：{{ activeCase.mergedBy }} · {{ activeCase.mergedAt }}）
            </span>
          </div>
        </template>

        <CrmEmptyState
          v-else
          title="请选择左侧合并工单"
          description="从待合并队列中选择记录，逐项核实冲突字段并迁移历史。"
        />
      </div>
    </div>

    <!-- 下半区：被合并副本原编号溯源表 & 合并操作审计日志 -->
    <div class="bottom-audit-grid">
      <div class="crm-card audit-card">
        <div class="ac-head">
          <div class="ac-title">
            <Tag :size="15" class="brand-icon" />
            <h3>被合并副本原编号保留映射（支持七类查询反查）</h3>
          </div>
          <span class="crm-badge crm-badge-info tabular-nums">
            {{ dedupState.shadowCodeMappings.length }} 个旧编号已归档
          </span>
        </div>
        <div class="crm-table-wrap">
          <table class="crm-table">
            <thead>
              <tr>
                <th>被合并副本原编号</th>
                <th>原档案名称</th>
                <th>归入主档</th>
                <th>合并时间 / 操作人</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="m in dedupState.shadowCodeMappings" :key="m.oldCode">
                <td><code class="code-pill">{{ m.oldCode }}</code></td>
                <td>{{ m.oldName }}</td>
                <td>
                  <button
                    v-if="m.targetKind === 'company'"
                    type="button"
                    class="comp-link"
                    @click="crm.openCompanyDrawer(m.masterId)"
                  >
                    {{ m.masterCode }} · {{ m.masterName }}
                    <ExternalLink :size="11" />
                  </button>
                  <span v-else>{{ m.masterCode }} · {{ m.masterName }}</span>
                </td>
                <td class="dim tabular-nums">{{ m.mergedAt }} · {{ m.operator }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div class="crm-card audit-card">
        <div class="ac-head">
          <div class="ac-title">
            <History :size="15" class="brand-icon" />
            <h3>合并与纠错操作审计轨迹</h3>
          </div>
          <span class="crm-badge crm-badge-neutral tabular-nums">
            {{ dedupState.mergeAuditLogs.length }} 条日志
          </span>
        </div>

        <div class="audit-timeline">
          <div v-for="log in dedupState.mergeAuditLogs" :key="log.id" class="audit-log-item">
            <div class="ali-top">
              <strong>{{ log.duplicateCode }} → {{ log.masterCode }}（{{ log.masterName }}）</strong>
              <span class="dim tabular-nums">{{ log.mergedAt }} · {{ log.operator }}</span>
            </div>
            <div class="ali-badges tabular-nums">
              <span class="crm-badge crm-badge-teal">迁移沟通 {{ log.migratedTimelineCount }} 条</span>
              <span class="crm-badge crm-badge-info">迁移未结任务 {{ log.migratedTaskCount }} 项</span>
              <span class="crm-badge crm-badge-neutral">看板已剔除副本计数</span>
            </div>
            <ul class="ali-rules">
              <li v-for="(r, idx) in log.fieldResolutions" :key="idx">{{ r }}</li>
            </ul>
            <p class="ali-note">{{ log.note }}</p>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.merge-wrap {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.merge-workbench {
  display: grid;
  grid-template-columns: 300px minmax(0, 1fr);
  gap: 16px;
  align-items: start;
}

@media (max-width: 1080px) {
  .merge-workbench {
    grid-template-columns: 1fr;
  }
}

.case-list-panel {
  overflow: hidden;
}

.clp-head {
  padding: 14px 16px;
  border-bottom: 1px solid var(--crm-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.clp-head h3 {
  font-size: 14px;
  font-weight: 600;
  color: var(--crm-ink);
}

.case-items {
  display: flex;
  flex-direction: column;
  padding: 10px;
  gap: 8px;
}

.case-item {
  width: 100%;
  text-align: left;
  padding: 12px;
  border-radius: var(--crm-radius-md);
  border: 1px solid var(--crm-border);
  background: #fff;
  display: flex;
  flex-direction: column;
  gap: 6px;
  transition: all 0.15s ease;
}

.case-item:hover {
  border-color: var(--crm-brand-border);
}

.case-item.active {
  border-color: var(--crm-brand);
  background: var(--crm-brand-soft);
}

.ci-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.case-item strong {
  font-size: 13px;
  color: var(--crm-ink);
  line-height: 1.4;
}

.ci-codes {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  font-family: var(--crm-font-mono);
  color: var(--crm-text-secondary);
}

.ci-time {
  font-size: 11px;
  color: var(--crm-text-muted);
}

.merge-detail-panel {
  padding: 18px 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.mdp-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.mdp-title-row {
  display: flex;
  align-items: center;
  gap: 7px;
}

.mdp-title-row h3 {
  font-size: 15px;
  font-weight: 650;
  color: var(--crm-ink);
}

.mdp-header p {
  margin-top: 4px;
  font-size: 12px;
  color: var(--crm-text-muted);
}

.brand-icon {
  color: var(--crm-brand);
  flex: none;
}

.pair-banner {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  gap: 12px;
  align-items: center;
}

@media (max-width: 820px) {
  .pair-banner {
    grid-template-columns: 1fr;
  }
}

.pb-box {
  padding: 12px 14px;
  border-radius: var(--crm-radius-md);
  border: 1px solid var(--crm-border);
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 5px;
}

.pb-box.master {
  background: #F6FBF9;
  border-color: var(--crm-teal-border);
}

.pb-box.duplicate {
  background: #FFFBF4;
  border-color: #F4DFBA;
}

.pb-box strong {
  font-size: 14px;
  color: var(--crm-ink);
}

.pb-box code {
  font-family: var(--crm-font-mono);
  font-size: 11px;
  color: var(--crm-text-secondary);
}

.pb-arrow {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  color: var(--crm-brand);
  font-size: 11px;
  font-weight: 500;
}

.migrate-strip {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
}

@media (max-width: 820px) {
  .migrate-strip {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.ms-item {
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--crm-bg-subtle);
  border: 1px solid var(--crm-border);
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.ms-item span {
  font-size: 11px;
  color: var(--crm-text-muted);
}

.ms-item strong {
  font-size: 14px;
  color: var(--crm-ink);
}

.ms-item strong.ok {
  color: var(--crm-teal);
}

.field-table-wrap {
  border: 1px solid var(--crm-border);
  border-radius: var(--crm-radius-md);
}

.field-lbl {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.lock-hint {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  color: var(--crm-info);
}

.radio-choice {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 7px 10px;
  border-radius: 7px;
  border: 1px solid transparent;
  font-size: 12px;
  cursor: pointer;
}

.radio-choice.picked {
  background: var(--crm-bg-subtle);
  border-color: var(--crm-brand-border);
  font-weight: 500;
  color: var(--crm-ink);
}

.radio-choice.disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.execute-bar {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  padding-top: 8px;
  border-top: 1px solid var(--crm-divider);
}

.eb-input {
  flex: 1 1 280px;
}

.merged-done-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 14px;
  border-radius: 8px;
  background: var(--crm-teal-soft);
  color: var(--crm-teal);
  font-size: 13px;
}

.bottom-audit-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}

@media (max-width: 1080px) {
  .bottom-audit-grid {
    grid-template-columns: 1fr;
  }
}

.audit-card {
  overflow: hidden;
}

.ac-head {
  padding: 14px 18px;
  border-bottom: 1px solid var(--crm-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.ac-title {
  display: flex;
  align-items: center;
  gap: 7px;
}

.ac-title h3 {
  font-size: 14px;
  font-weight: 600;
  color: var(--crm-ink);
}

.code-pill {
  font-family: var(--crm-font-mono);
  font-size: 12px;
  padding: 2px 7px;
  border-radius: 5px;
  background: var(--crm-bg-hover);
  color: var(--crm-ink);
}

.comp-link {
  border: none;
  background: none;
  padding: 0;
  color: var(--crm-ink);
  font-weight: 600;
  font-size: 12px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.comp-link:hover {
  color: var(--crm-brand);
  text-decoration: underline;
}

.dim {
  font-size: 12px;
  color: var(--crm-text-muted);
}

.audit-timeline {
  padding: 14px 18px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.audit-log-item {
  padding: 12px 14px;
  border-radius: var(--crm-radius-md);
  background: var(--crm-bg-subtle);
  border: 1px solid var(--crm-border);
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.ali-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 13px;
  color: var(--crm-ink);
}

.ali-badges {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.ali-rules {
  margin: 0;
  padding-left: 18px;
  font-size: 12px;
  color: var(--crm-text-secondary);
  line-height: 1.55;
}

.ali-note {
  font-size: 12px;
  color: var(--crm-text-muted);
}
</style>
