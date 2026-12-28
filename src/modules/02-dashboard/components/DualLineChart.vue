<script setup lang="ts">
import { computed, ref } from 'vue'
import type { TrendPoint } from '../dashboardTypes'

const props = withDefaults(
  defineProps<{
    points: TrendPoint[]
    height?: number
    showPrevComparison?: boolean
  }>(),
  {
    height: 224,
    showPrevComparison: true,
  }
)

const emit = defineEmits<{
  selectPoint: [point: TrendPoint]
}>()

const hoveredIdx = ref<number | null>(null)

const SVG_W = 580
const PAD_L = 42
const PAD_R = 22
const PAD_T = 26
const PAD_B = 30

const svgH = computed(() => props.height)
const plotW = SVG_W - PAD_L - PAD_R
const plotH = computed(() => svgH.value - PAD_T - PAD_B)

const yMax = computed(() => {
  const vals = props.points.flatMap((p) => [p.leads, p.companies])
  const rawMax = Math.max(4, ...vals)
  if (rawMax <= 10) return Math.ceil(rawMax / 2) * 2
  if (rawMax <= 100) return Math.ceil(rawMax / 25) * 25
  if (rawMax <= 500) return Math.ceil(rawMax / 100) * 100
  return Math.ceil(rawMax / 500) * 500
})

const yTicks = computed(() => {
  const max = yMax.value
  return [0, Math.round(max * 0.25), Math.round(max * 0.5), Math.round(max * 0.75), max]
})

function xPos(idx: number): number {
  const n = props.points.length
  if (n <= 1) return PAD_L + plotW / 2
  return PAD_L + (idx / (n - 1)) * plotW
}

function yPos(val: number): number {
  return PAD_T + plotH.value - (val / yMax.value) * plotH.value
}

const leadsPolyline = computed(() =>
  props.points.map((p, idx) => `${xPos(idx).toFixed(1)},${yPos(p.leads).toFixed(1)}`).join(' ')
)

const companiesPolyline = computed(() =>
  props.points.map((p, idx) => `${xPos(idx).toFixed(1)},${yPos(p.companies).toFixed(1)}`).join(' ')
)

const leadsAreaPath = computed(() => {
  if (!props.points.length) return ''
  const firstX = xPos(0).toFixed(1)
  const lastX = xPos(props.points.length - 1).toFixed(1)
  const baseY = (PAD_T + plotH.value).toFixed(1)
  const line = props.points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${xPos(i).toFixed(1)} ${yPos(p.leads).toFixed(1)}`).join(' ')
  return `${line} L ${lastX} ${baseY} L ${firstX} ${baseY} Z`
})

const hoveredPoint = computed(() =>
  hoveredIdx.value !== null ? props.points[hoveredIdx.value] || null : null
)

function deltaLabel(cur: number, prev: number): string {
  if (!prev) return cur > 0 ? '+100%' : '0%'
  const pct = ((cur - prev) / prev) * 100
  return `${pct > 0 ? '+' : ''}${pct.toFixed(1)}%`
}
</script>

<template>
  <div class="dual-chart-wrap" @mouseleave="hoveredIdx = null">
    <svg
      :viewBox="`0 0 ${SVG_W} ${svgH}`"
      class="dual-svg"
      role="img"
      aria-label="新增线索人数与新增公司家数双折线趋势图"
    >
      <defs>
        <linearGradient id="sunshineLeadsGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#ED6D1E" stop-opacity="0.14" />
          <stop offset="100%" stop-color="#ED6D1E" stop-opacity="0" />
        </linearGradient>
      </defs>

      <!-- 水平网格线与 Y 轴刻度 -->
      <g v-for="tick in yTicks" :key="tick">
        <line
          :x1="PAD_L"
          :x2="SVG_W - PAD_R"
          :y1="yPos(tick)"
          :y2="yPos(tick)"
          :stroke="tick === 0 ? '#D9DFE7' : '#EDF0F4'"
          stroke-width="1"
        />
        <text
          :x="PAD_L - 8"
          :y="yPos(tick) + 4"
          text-anchor="end"
          class="axis-text"
        >
          {{ tick.toLocaleString() }}
        </text>
      </g>

      <!-- 悬停竖向引导线 -->
      <line
        v-if="hoveredIdx !== null"
        :x1="xPos(hoveredIdx)"
        :x2="xPos(hoveredIdx)"
        :y1="PAD_T"
        :y2="PAD_T + plotH"
        stroke="#CBD5E1"
        stroke-dasharray="3 3"
        stroke-width="1"
      />

      <!-- 柔和面积底衬（线索） -->
      <path v-if="leadsAreaPath" :d="leadsAreaPath" fill="url(#sunshineLeadsGrad)" />

      <!-- 双折线（暖阳橙：线索人；深青绿：公司家） -->
      <polyline
        v-if="points.length > 1"
        :points="leadsPolyline"
        fill="none"
        stroke="#ED6D1E"
        stroke-width="2.4"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
      <polyline
        v-if="points.length > 1"
        :points="companiesPolyline"
        fill="none"
        stroke="#0F766E"
        stroke-width="2.2"
        stroke-linecap="round"
        stroke-linejoin="round"
      />

      <!-- 数据节点与数值标签（对齐 PDF 第 3 页风格） -->
      <g v-for="(pt, idx) in points" :key="pt.key">
        <!-- 交互透明热区 -->
        <rect
          :x="xPos(idx) - 24"
          :y="PAD_T - 8"
          width="48"
          :height="plotH + 34"
          fill="transparent"
          class="point-hit"
          @mouseenter="hoveredIdx = idx"
          @click="emit('selectPoint', pt)"
        />

        <!-- 线索节点 -->
        <circle
          :cx="xPos(idx)"
          :cy="yPos(pt.leads)"
          :r="hoveredIdx === idx ? 5.2 : 3.8"
          fill="#FFFFFF"
          stroke="#ED6D1E"
          stroke-width="2.2"
          class="point-dot"
          @mouseenter="hoveredIdx = idx"
          @click="emit('selectPoint', pt)"
        />
        <text
          :x="xPos(idx)"
          :y="yPos(pt.leads) - 9"
          text-anchor="middle"
          class="val-label leads"
        >
          {{ pt.leads }}
        </text>

        <!-- 公司节点 -->
        <circle
          :cx="xPos(idx)"
          :cy="yPos(pt.companies)"
          :r="hoveredIdx === idx ? 5 : 3.6"
          fill="#FFFFFF"
          stroke="#0F766E"
          stroke-width="2.1"
          class="point-dot"
          @mouseenter="hoveredIdx = idx"
          @click="emit('selectPoint', pt)"
        />
        <text
          :x="xPos(idx)"
          :y="yPos(pt.companies) - 8"
          text-anchor="middle"
          class="val-label companies"
        >
          {{ pt.companies }}
        </text>

        <!-- X 轴日期标签 -->
        <text
          :x="xPos(idx)"
          :y="svgH - 8"
          text-anchor="middle"
          class="axis-text"
          :class="{ active: hoveredIdx === idx }"
        >
          {{ pt.label }}
        </text>
      </g>
    </svg>

    <!-- 悬停浮窗（支持查看环比上周期，点击节点穿透明细） -->
    <div v-if="hoveredPoint" class="hover-tooltip tabular-nums">
      <div class="ht-head">
        <strong>{{ hoveredPoint.label }}</strong>
        <span>点击查明细</span>
      </div>
      <div class="ht-row">
        <span class="dot orange" />
        <span>新增线索</span>
        <strong>{{ hoveredPoint.leads.toLocaleString() }} 人</strong>
        <em v-if="showPrevComparison" class="ht-delta">较上周期 {{ deltaLabel(hoveredPoint.leads, hoveredPoint.prevLeads) }}</em>
      </div>
      <div class="ht-row">
        <span class="dot teal" />
        <span>新增公司</span>
        <strong>{{ hoveredPoint.companies.toLocaleString() }} 家</strong>
        <em v-if="showPrevComparison" class="ht-delta">较上周期 {{ deltaLabel(hoveredPoint.companies, hoveredPoint.prevCompanies) }}</em>
      </div>
    </div>
  </div>
</template>

<style scoped>
.dual-chart-wrap {
  position: relative;
  width: 100%;
  min-width: 0;
}

.dual-svg {
  width: 100%;
  height: auto;
  display: block;
  overflow: visible;
}

.axis-text {
  font-size: 11px;
  fill: #7B899B;
  font-variant-numeric: tabular-nums;
}

.axis-text.active {
  fill: #202D40;
  font-weight: 600;
}

.val-label {
  font-size: 11px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  pointer-events: none;
}

.val-label.leads {
  fill: #B94A0C;
}

.val-label.companies {
  fill: #0F766E;
}

.point-hit,
.point-dot {
  cursor: pointer;
}

.hover-tooltip {
  position: absolute;
  top: 6px;
  right: 8px;
  background: rgba(255, 255, 255, 0.96);
  border: 1px solid var(--crm-border-strong);
  border-radius: 10px;
  padding: 9px 12px;
  box-shadow: var(--crm-shadow-sm);
  font-size: 12px;
  display: flex;
  flex-direction: column;
  gap: 5px;
  pointer-events: none;
  z-index: 3;
}

.ht-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  color: var(--crm-ink);
  border-bottom: 1px solid var(--crm-divider);
  padding-bottom: 4px;
}

.ht-head span {
  font-size: 11px;
  color: var(--crm-brand-active);
}

.ht-row {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--crm-text-secondary);
}

.ht-row strong {
  color: var(--crm-ink);
}

.ht-delta {
  font-style: normal;
  font-size: 11px;
  color: var(--crm-text-muted);
  margin-left: auto;
}

.dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  flex: none;
}

.dot.orange {
  background: #ED6D1E;
}

.dot.teal {
  background: #0F766E;
}
</style>
