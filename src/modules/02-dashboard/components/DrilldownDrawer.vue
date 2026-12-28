<script setup lang="ts">
import { ArrowUpRight, Filter, Info, Lock, X } from 'lucide-vue-next'
import type { CompanyAccount, StaffMember } from '../../../shared/types'
import { maskSensitiveText, shouldMaskCompanyForUser } from '../../../shared/crmSharedStore'
import { CrmEmptyState } from '../../../shared/ui'
import type { DashboardDataMode, DrilldownPayload } from '../dashboardTypes'

const props = defineProps<{
  payload: DrilldownPayload | null
  displayedCompanies: CompanyAccount[]
  zeroCommOnly: boolean
  ratioScope: 'numerator' | 'denominator'
  currentUser: StaffMember
  dataMode: DashboardDataMode
}>()

const emit = defineEmits<{
  close: []
  'update:zeroCommOnly': [val: boolean]
  'update:ratioScope': [val: 'numerator' | 'denominator']
  openCompany: [companyId: string, sourceLabel?: string]
  jumpModule: [payload: DrilldownPayload]
}>()

const stageLabels: Record<string, string> = {
  following: '跟进中',
  pending_first: '待首联',
  paused: '暂停',
  closed: '已结束',
  public_pool: '公海',
}

function primaryContactText(comp: CompanyAccount): string {
  const ct = comp.contacts.find((c) => c.isPrimary) || comp.contacts[0]
  if (!ct) return '-'
  const masked = shouldMaskCompanyForUser(comp, props.currentUser)
  return `${ct.name} (${maskSensitiveText(ct.email || ct.phone, masked)})`
}
</script>

<template>
  <Teleport to="body">
    <div v-if="payload" class="drawer-backdrop" @click.self="emit('close')">
      <aside class="drawer-panel" role="dialog" aria-modal="true" :aria-label="payload.title">
        <header class="dp-head">
          <div class="dp-title-box">
            <div class="dp-badges">
              <span class="crm-badge crm-badge-brand">口径穿透查明细</span>
              <span class="crm-badge crm-badge-neutral tabular-nums">
                当前统计规模：{{ payload.scaleDisplayCount.toLocaleString() }} {{ payload.unitLabel }}
              </span>
              <span v-if="dataMode === 'panorama'" class="crm-badge crm-badge-info">
                下方展示共享沙盒实操代表样本
              </span>
            </div>
            <h2>{{ payload.title }}</h2>
            <p>{{ payload.subtitle }}</p>
          </div>
          <button type="button" class="close-btn" aria-label="关闭明细抽屉" @click="emit('close')">
            <X :size="18" />
          </button>
        </header>

        <div class="dp-formula-bar">
          <Info :size="14" />
          <span><strong>统计口径：</strong>{{ payload.formula }}</span>
        </div>

        <div v-if="payload.highlightNote" class="dp-note-bar">
          {{ payload.highlightNote }}
        </div>

        <!-- 专属交互控制条：分子/分母切换（PDF P15） 或 74家待续签二次筛出近30天0有效沟通（PDF P3/P5） -->
        <div
          v-if="payload.supportsZeroCommSubFilter || payload.supportsRatioSwitch"
          class="dp-control-bar"
        >
          <label v-if="payload.supportsZeroCommSubFilter" class="zero-comm-toggle">
            <input
              type="checkbox"
              :checked="zeroCommOnly"
              @change="emit('update:zeroCommOnly', ($event.target as HTMLInputElement).checked)"
            />
            <Filter :size="13" />
            <span>仅筛出「近 30 天有效沟通 = 0 次」沉默待续签公司（自动豁免同步异常）</span>
          </label>

          <div v-if="payload.supportsRatioSwitch" class="ratio-switch">
            <button
              type="button"
              :class="{ active: ratioScope === 'numerator' }"
              @click="emit('update:ratioScope', 'numerator')"
            >
              {{ payload.ratioNumeratorLabel }}
            </button>
            <button
              type="button"
              :class="{ active: ratioScope === 'denominator' }"
              @click="emit('update:ratioScope', 'denominator')"
            >
              {{ payload.ratioDenominatorLabel }}
            </button>
          </div>
        </div>

        <!-- 列表正文区域 -->
        <div class="dp-body">
          <!-- 类型 1：线索明细（PDF P15：姓名、公司、来源、入库时间、负责人、转化状态） -->
          <template v-if="payload.entityType === 'lead'">
            <div v-if="payload.leads.length" class="crm-table-wrap">
              <table class="crm-table">
                <thead>
                  <tr>
                    <th>线索姓名 / 职位</th>
                    <th>所属公司</th>
                    <th>首次来源</th>
                    <th>入库时间</th>
                    <th>负责人</th>
                    <th>注册 / 转化状态</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="lead in payload.leads" :key="lead.id">
                    <td>
                      <strong>{{ lead.name }}</strong>
                      <div class="sub-txt">{{ lead.title }} · {{ lead.country }}</div>
                    </td>
                    <td>
                      <button
                        v-if="lead.convertedCompanyId"
                        type="button"
                        class="link-comp"
                        @click="emit('openCompany', lead.convertedCompanyId, payload.title)"
                      >
                        {{ lead.companyName }}
                      </button>
                      <span v-else>{{ lead.companyName }}</span>
                    </td>
                    <td><span class="crm-badge crm-badge-neutral">{{ lead.source }}</span></td>
                    <td class="tabular-nums sub-txt">{{ lead.createdAt }}</td>
                    <td>{{ lead.ownerName || '线索公海' }}</td>
                    <td>
                      <span
                        class="crm-badge"
                        :class="lead.convertedCompanyId ? 'crm-badge-teal' : 'crm-badge-warning'"
                      >
                        {{ lead.registerStatus }} · {{ lead.convertedCompanyId ? '已转公司联系人' : '未转化' }}
                      </span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <CrmEmptyState v-else title="当前筛选条件下暂无匹配的线索记录" />
          </template>

          <!-- 类型 2：逾期跟进客户关联任务（PDF P15：关联逾期任务、逾期时长、负责人和原定日期） -->
          <template v-else-if="payload.entityType === 'overdue_task'">
            <div v-if="payload.overdueTasks.length" class="crm-table-wrap">
              <table class="crm-table">
                <thead>
                  <tr>
                    <th>公司名称（点名开 360 档案）</th>
                    <th>关联逾期任务</th>
                    <th>原定截止日期</th>
                    <th>逾期时长</th>
                    <th>负责人</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="task in payload.overdueTasks" :key="task.id">
                    <td>
                      <button
                        type="button"
                        class="link-comp"
                        @click="emit('openCompany', task.targetId, '逾期任务下钻')"
                      >
                        {{ task.targetName }}
                      </button>
                      <div class="sub-txt">联系人：{{ task.contactName }}</div>
                    </td>
                    <td>
                      <strong>{{ task.title }}</strong>
                      <div class="sub-txt">{{ task.taskCategory }} · {{ task.note }}</div>
                    </td>
                    <td class="tabular-nums">{{ task.dueDate }} {{ task.dueTime }}</td>
                    <td>
                      <span class="crm-badge crm-badge-danger tabular-nums">已逾期 {{ task.overdueDays }} 天</span>
                    </td>
                    <td>{{ task.ownerName }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <CrmEmptyState
              v-else
              title="当前筛选范围内暂无逾期未结任务"
              description="所有跟进任务均按期推进中。"
            />
          </template>

          <!-- 类型 3：公司客户明细（PDF P15：公司、国家/类型、阶段/会员/到期日、最近有效沟通、主联系人[脱敏保护]、负责人） -->
          <template v-else>
            <div v-if="displayedCompanies.length" class="crm-table-wrap">
              <table class="crm-table">
                <thead>
                  <tr>
                    <th>公司名称（点击滑出 360 档案）</th>
                    <th>阶段 / 会员与到期日</th>
                    <th>最近有效沟通 / 障碍</th>
                    <th>主联系人</th>
                    <th>负责人</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="comp in displayedCompanies" :key="comp.id">
                    <td>
                      <button
                        type="button"
                        class="link-comp"
                        @click="emit('openCompany', comp.id, payload.title)"
                      >
                        {{ comp.name }}
                      </button>
                      <div class="sub-txt">
                        {{ comp.country }} · {{ comp.companyType }}
                        <span v-if="comp.isBlacklisted" class="crm-badge crm-badge-danger">整企禁联</span>
                        <span v-if="comp.syncStatus === 'anomaly'" class="crm-badge crm-badge-warning">同步异常</span>
                      </div>
                    </td>
                    <td>
                      <div>
                        <span class="crm-badge crm-badge-neutral">{{ stageLabels[comp.followUpStage] || comp.followUpStage }}</span>
                        <span class="crm-badge crm-badge-teal ml-4">{{ comp.currentTier }}</span>
                      </div>
                      <div class="sub-txt tabular-nums">
                        {{ comp.membershipState }}
                        <template v-if="comp.membershipExpireDate">
                          · 到期 {{ comp.membershipExpireDate }}
                          <strong v-if="comp.daysToExpire !== null && comp.daysToExpire <= 30 && comp.daysToExpire >= 0" class="warn-txt">
                            (剩 {{ comp.daysToExpire }} 天)
                          </strong>
                        </template>
                      </div>
                    </td>
                    <td>
                      <div class="tabular-nums">
                        <strong>{{ comp.lastEffectiveCommAt || '尚无实质回复' }}</strong>
                        <span class="sub-txt ml-4">近30天 {{ comp.effectiveCommCount30d }} 次</span>
                      </div>
                      <div class="sub-txt obstacle-line">{{ comp.currentObstacle || '暂无登记阻碍' }}</div>
                    </td>
                    <td class="contact-col">
                      <span>{{ primaryContactText(comp) }}</span>
                      <span v-if="shouldMaskCompanyForUser(comp, currentUser)" class="mask-note">
                        <Lock :size="11" /> 已按销售权限脱敏
                      </span>
                    </td>
                    <td>{{ comp.ownerName || '公海' }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <CrmEmptyState
              v-else
              title="当前口径与子筛选下暂无匹配沙盒公司"
              description="可取消勾选子筛选或点击下方按钮前往对应业务库查看更多记录。"
            />
          </template>
        </div>

        <footer class="dp-foot">
          <span class="foot-rule">
            看板职责边界（PDF P9/P22）：在此查明口径与异常名单，建群营销与批量回访请在对应业务库完成。
          </span>
          <div class="foot-actions">
            <button type="button" class="crm-btn crm-btn-outline" @click="emit('close')">关闭</button>
            <button type="button" class="crm-btn crm-btn-primary" @click="emit('jumpModule', payload)">
              {{ payload.targetCtaLabel }}
              <ArrowUpRight :size="15" />
            </button>
          </div>
        </footer>
      </aside>
    </div>
  </Teleport>
</template>

<style scoped>
.drawer-backdrop {
  position: fixed;
  inset: 0;
  background: var(--crm-overlay);
  z-index: 75;
  display: flex;
  justify-content: flex-end;
}

.drawer-panel {
  width: min(860px, 94vw);
  height: 100vh;
  background: #fff;
  box-shadow: var(--crm-shadow-drawer);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.dp-head {
  padding: 20px 24px 16px;
  border-bottom: 1px solid var(--crm-border);
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
}

.dp-badges {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  margin-bottom: 7px;
}

.dp-title-box h2 {
  font-size: 18px;
  font-weight: 650;
  color: var(--crm-ink);
}

.dp-title-box p {
  margin-top: 4px;
  font-size: 12.5px;
  color: var(--crm-text-muted);
  line-height: 1.55;
}

.close-btn {
  width: 34px;
  height: 34px;
  border-radius: 8px;
  border: 1px solid var(--crm-border);
  background: #fff;
  color: var(--crm-text-secondary);
  display: grid;
  place-items: center;
  flex: none;
}

.close-btn:hover {
  background: var(--crm-bg-hover);
  color: var(--crm-ink);
}

.dp-formula-bar {
  padding: 10px 24px;
  background: var(--crm-bg-subtle);
  border-bottom: 1px solid var(--crm-divider);
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 12px;
  color: var(--crm-text-secondary);
}

.dp-note-bar {
  padding: 9px 24px;
  background: #FFF9F3;
  border-bottom: 1px solid var(--crm-brand-border);
  font-size: 12px;
  color: var(--crm-brand-active);
}

.dp-control-bar {
  padding: 11px 24px;
  border-bottom: 1px solid var(--crm-divider);
  background: #fff;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.zero-comm-toggle {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 12.5px;
  font-weight: 550;
  color: var(--crm-ink);
  cursor: pointer;
}

.ratio-switch {
  display: inline-flex;
  background: var(--crm-bg-hover);
  padding: 3px;
  border-radius: 8px;
  gap: 3px;
}

.ratio-switch button {
  border: 0;
  background: transparent;
  padding: 5px 12px;
  border-radius: 6px;
  font-size: 12px;
  color: var(--crm-text-secondary);
}

.ratio-switch button.active {
  background: #fff;
  color: var(--crm-ink);
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(23, 36, 52, 0.14);
}

.dp-body {
  flex: 1;
  overflow-y: auto;
  padding: 14px 24px 20px;
}

.link-comp {
  border: 0;
  background: transparent;
  padding: 0;
  text-align: left;
  font-weight: 650;
  color: var(--crm-ink);
  font-size: 13.5px;
}

.link-comp:hover {
  color: var(--crm-brand-active);
  text-decoration: underline;
}

.sub-txt {
  font-size: 11.5px;
  color: var(--crm-text-muted);
  margin-top: 3px;
}

.obstacle-line {
  max-width: 240px;
  line-height: 1.45;
}

.warn-txt {
  color: var(--crm-danger);
}

.ml-4 {
  margin-left: 5px;
}

.contact-col {
  font-size: 12.5px;
}

.mask-note {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  margin-top: 3px;
  font-size: 11px;
  color: var(--crm-warning);
}

.dp-foot {
  padding: 14px 24px;
  border-top: 1px solid var(--crm-border);
  background: var(--crm-bg-subtle);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.foot-rule {
  font-size: 12px;
  color: var(--crm-text-muted);
}

.foot-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
</style>
