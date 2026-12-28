<script setup lang="ts">
import { ref } from 'vue'
import { BookOpen, Sliders, X } from 'lucide-vue-next'
import type { ObservationConfig } from '../dashboardTypes'

defineProps<{
  open: boolean
  observation: ObservationConfig
}>()

const emit = defineEmits<{
  close: []
}>()

const tab = ref<'p15' | 'p21' | 'window'>('p15')
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="modal-backdrop glossary-backdrop" @click.self="emit('close')">
      <div class="modal-card glossary-modal crm-card" role="dialog" aria-modal="true" aria-label="数据看板指标口径与观察期设置">
        <header class="mc-head">
          <div class="mch-title">
            <BookOpen :size="18" class="mch-icon" />
            <div>
              <h2>数据看板指标口径说明 & 观察窗口试算</h2>
              <p>严格依据《SUNSHINE CRM 平台功能树》第 15、20、21 页及线下会议手写修订</p>
            </div>
          </div>
          <button type="button" class="close-btn" aria-label="关闭弹窗" @click="emit('close')">
            <X :size="17" />
          </button>
        </header>

        <nav class="mc-tabs">
          <button type="button" :class="{ active: tab === 'p15' }" @click="tab = 'p15'">
            总览六指标口径（PDF P15）
          </button>
          <button type="button" :class="{ active: tab === 'p21' }" @click="tab = 'p21'">
            主管周报六大经营指标（PDF P21）
          </button>
          <button type="button" :class="{ active: tab === 'window' }" @click="tab = 'window'">
            <Sliders :size="13" /> 观察窗口试算参数
          </button>
        </nav>

        <div class="mc-body">
          <!-- Tab 1: PDF P15 -->
          <template v-if="tab === 'p15'">
            <div class="rule-callout">
              <strong>双计数与时点核心铁律：</strong>
              总量按统计截止时点计算，新增量按首次建档时间计算。同一家公司有 <strong>3 位独立线索联系人、4 条逾期任务且阶段为跟进中</strong>，该公司贡献
              <strong>3 人线索、1 家客户、1 家在跟进客户、1 家逾期客户</strong>；线索人数绝不能与客户家数相加。
            </div>
            <div class="crm-table-wrap">
              <table class="crm-table">
                <thead>
                  <tr>
                    <th>看板指标</th>
                    <th>权威计算方式</th>
                    <th>点击后显示明细</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td><strong>总线索量（人）</strong></td>
                    <td>线索库按个人主档去重。保留已转化记录，剔除已删除和被合并副本。</td>
                    <td>姓名、公司、来源、入库时间、负责人、转化状态</td>
                  </tr>
                  <tr>
                    <td><strong>客户总量（家）</strong></td>
                    <td>按公司主档去重，含公海。剔除已删除和被合并副本，禁联黑名单单列。</td>
                    <td>公司、国家、类型、跟进阶段、负责人和禁联标记</td>
                  </tr>
                  <tr>
                    <td><strong>在跟进客户量（家）</strong></td>
                    <td>当前阶段为「跟进中」的公司数。待首联、暂停、已结束和公海不计入。</td>
                    <td>最近有效沟通、负责人、下次安排及缺失项</td>
                  </tr>
                  <tr>
                    <td><strong>在跟进客户占比</strong></td>
                    <td>在跟进客户量 ÷ 同范围客户总量。分母为零时显示「暂无数据」。</td>
                    <td>分子打开跟进中公司，分母打开全部可见公司</td>
                  </tr>
                  <tr>
                    <td><strong>逾期跟进客户量（家）</strong></td>
                    <td>至少一条跟进任务已过截止时间且尚未办结的公司数，同公司只计一次。</td>
                    <td>关联逾期任务、逾期时长、负责人和原定日期</td>
                  </tr>
                  <tr>
                    <td><strong>未来 30 天到期（家）</strong></td>
                    <td>在期付费会员中，到期日在统计日及后 29 天内、尚未续签的公司数。</td>
                    <td>会员等级、到期日、最近沟通、续签进度及联系人</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </template>

          <!-- Tab 2: PDF P21 -->
          <template v-else-if="tab === 'p21'">
            <div class="rule-callout">
              <strong>防失真护栏：</strong>
              ① 销售单向发信只更新「最近联系时间」，客户实质回复才更新「最近有效沟通时间」；
              ② 同步异常（<code>syncStatus = anomaly</code>）绝不当成从未登录、未发布或未联系；
              ③ 再次赠送/延长赠送单列，绝不计入体验转付费率与年费续费率。
            </div>
            <div class="crm-table-wrap">
              <table class="crm-table">
                <thead>
                  <tr>
                    <th>周报经营指标</th>
                    <th>计算公式</th>
                    <th>主管重点核查</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td><strong>首次响应及时率</strong></td>
                    <td>按时首次人工回复的任务数 ÷ 已到期的首次响应任务数</td>
                    <td>等待分配，还是分配后迟迟未回复？</td>
                  </tr>
                  <tr>
                    <td><strong>无下一步客户占比</strong></td>
                    <td>既无待办也无复查日的跟进中公司数 ÷ 全部跟进中公司数</td>
                    <td>哪些公司仍有意向，却无人安排回访？</td>
                  </tr>
                  <tr>
                    <td><strong>驳回后补件率</strong></td>
                    <td>约定期内重新提交的申请数 ÷ 已满观察期的驳回申请数</td>
                    <td>销售是否说明缺项，客户是否完成补件？</td>
                  </tr>
                  <tr>
                    <td><strong>体验激活率</strong></td>
                    <td>观察期内完成约定关键动作的体验公司数 ÷ 已满观察期的体验公司数</td>
                    <td>买家是否找到货源，卖家是否有效发布（过审展示）？</td>
                  </tr>
                  <tr>
                    <td><strong>体验转付费率</strong></td>
                    <td>同批在约定期内首次付费的公司数 ÷ 该批符合条件的体验到期公司数</td>
                    <td>哪些渠道和辅导方式值得继续投入？</td>
                  </tr>
                  <tr>
                    <td><strong>年费续费率</strong></td>
                    <td>同批已续签且新付费周期生效的公司数 ÷ 该批到期付费公司数</td>
                    <td>提前续费一并统计，纯赠送不计入续费。</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </template>

          <!-- Tab 3: Interactive Observation Window Tuning (PDF P20 & P21 bottom notes) -->
          <template v-else>
            <div class="rule-callout">
              依据 PDF 第 20、21 页底注：<em>“体验激活可先观察 7 天，年费可试行提前 90、60、30 天提醒，评审时需确定工作时段与观察窗口。”</em>
              调节下方参数后，看板总览与主管周报指标将实时联动重算：
            </div>

            <div class="window-grid">
              <div class="win-box">
                <strong>1. 付费会员续费预警窗口</strong>
                <p>控制总览第 5 张卡「未来 N 天到期」以及待处理胶囊的统计区间</p>
                <div class="radio-row">
                  <label :class="{ selected: observation.renewalWindowDays === 30 }">
                    <input v-model.number="observation.renewalWindowDays" type="radio" :value="30" />
                    提前 30 天（默认 · PDF P3）
                  </label>
                  <label :class="{ selected: observation.renewalWindowDays === 60 }">
                    <input v-model.number="observation.renewalWindowDays" type="radio" :value="60" />
                    提前 60 天（中度介入）
                  </label>
                  <label :class="{ selected: observation.renewalWindowDays === 90 }">
                    <input v-model.number="observation.renewalWindowDays" type="radio" :value="90" />
                    提前 90 天（成果复盘）
                  </label>
                </div>
              </div>

              <div class="win-box">
                <strong>2. 体验会员激活观察窗口</strong>
                <p>体验开通后观察多少天内完成有效供应发布（卖家）或有效货源解锁/回复（买家）</p>
                <div class="radio-row">
                  <label :class="{ selected: observation.activationWindowDays === 7 }">
                    <input v-model.number="observation.activationWindowDays" type="radio" :value="7" />
                    7 天（PDF P20 推荐试行）
                  </label>
                  <label :class="{ selected: observation.activationWindowDays === 14 }">
                    <input v-model.number="observation.activationWindowDays" type="radio" :value="14" />
                    14 天（两周观察窗）
                  </label>
                  <label :class="{ selected: observation.activationWindowDays === 30 }">
                    <input v-model.number="observation.activationWindowDays" type="radio" :value="30" />
                    30 天（首月激活）
                  </label>
                </div>
              </div>

              <div class="win-box">
                <strong>3. 首次响应达标时限（工作时段）</strong>
                <p>衡量公海主动回信或新分配客户首次人工回复的及时性标准</p>
                <div class="radio-row">
                  <label :class="{ selected: observation.firstResponseSlaHours === 4 }">
                    <input v-model.number="observation.firstResponseSlaHours" type="radio" :value="4" />
                    4 小时（严格高标）
                  </label>
                  <label :class="{ selected: observation.firstResponseSlaHours === 12 }">
                    <input v-model.number="observation.firstResponseSlaHours" type="radio" :value="12" />
                    12 小时（跨时区常规）
                  </label>
                  <label :class="{ selected: observation.firstResponseSlaHours === 24 }">
                    <input v-model.number="observation.firstResponseSlaHours" type="radio" :value="24" />
                    24 小时（工作日兜底）
                  </label>
                </div>
              </div>
            </div>
          </template>
        </div>

        <footer class="mc-foot">
          <span class="foot-hint">参数更改已实时应用到当前数据看板视图</span>
          <button type="button" class="crm-btn crm-btn-primary" @click="emit('close')">完成并返回看板</button>
        </footer>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.glossary-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(20, 30, 44, 0.45);
  z-index: 100;
  display: grid;
  place-items: center;
  padding: 20px;
}

.glossary-modal {
  width: min(820px, 95vw);
  max-height: 88vh;
  background: #ffffff !important;
  opacity: 1;
  box-shadow: var(--crm-shadow-md);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.mc-head {
  padding: 18px 22px;
  border-bottom: 1px solid var(--crm-border);
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.mch-title {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.mch-icon {
  color: var(--crm-brand);
  margin-top: 3px;
  flex: none;
}

.mch-title h2 {
  font-size: 17px;
  color: var(--crm-ink);
}

.mch-title p {
  margin-top: 3px;
  font-size: 12px;
  color: var(--crm-text-muted);
}

.close-btn {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  border: 1px solid var(--crm-border);
  background: #fff;
  color: var(--crm-text-secondary);
  display: grid;
  place-items: center;
}

.mc-tabs {
  padding: 0 22px;
  border-bottom: 1px solid var(--crm-divider);
  display: flex;
  gap: 18px;
  background: var(--crm-bg-subtle);
}

.mc-tabs button {
  height: 44px;
  border: 0;
  border-bottom: 2px solid transparent;
  background: transparent;
  font-size: 13px;
  font-weight: 500;
  color: var(--crm-text-secondary);
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.mc-tabs button.active {
  color: var(--crm-brand-active);
  border-bottom-color: var(--crm-brand);
  font-weight: 600;
}

.mc-body {
  flex: 1;
  overflow-y: auto;
  padding: 18px 22px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.rule-callout {
  padding: 12px 14px;
  border-radius: 9px;
  background: #FFF9F3;
  border: 1px solid var(--crm-brand-border);
  font-size: 12.5px;
  line-height: 1.65;
  color: var(--crm-text);
}

.window-grid {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.win-box {
  padding: 14px 16px;
  border-radius: 10px;
  border: 1px solid var(--crm-border);
  background: var(--crm-bg-subtle);
}

.win-box strong {
  font-size: 13.5px;
  color: var(--crm-ink);
}

.win-box p {
  font-size: 12px;
  color: var(--crm-text-muted);
  margin: 4px 0 10px;
}

.radio-row {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.radio-row label {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 9px 11px;
  border-radius: 8px;
  background: #fff;
  border: 1px solid var(--crm-border);
  font-size: 12.5px;
  cursor: pointer;
}

.radio-row label.selected {
  border-color: var(--crm-brand);
  background: var(--crm-brand-soft);
  color: var(--crm-brand-active);
  font-weight: 600;
}

.mc-foot {
  padding: 12px 22px;
  border-top: 1px solid var(--crm-border);
  background: var(--crm-bg-subtle);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.foot-hint {
  font-size: 12px;
  color: var(--crm-text-muted);
}

@media (max-width: 720px) {
  .radio-row {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
