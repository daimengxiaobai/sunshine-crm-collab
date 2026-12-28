import { computed, reactive, ref, watch } from 'vue'
import type {
  CompanyAccount,
  CompanyType,
  FollowUpStage,
  MembershipTier,
  SharedLeadSummary,
} from '../../shared/types'
import {
  evaluateSegmentCompanies,
  notifyToast,
  useCrmStore,
} from '../../shared/crmSharedStore'
import {
  INITIAL_COMPANIES,
  INITIAL_SHARED_LEADS,
  INITIAL_SHARED_TASKS,
} from '../../shared/mockSeedData'
import {
  PANORAMA_AUDIT_BOTTLENECKS,
  PANORAMA_BASELINE,
  PANORAMA_COMPANY_TYPE_DISTRIBUTION,
  PANORAMA_COUNTRY_DISTRIBUTION,
  PANORAMA_DAILY_TREND_7D,
  PANORAMA_DEAL_PIPELINE,
  PANORAMA_EXHIBITION_ROI,
  PANORAMA_LOST_REASONS,
  PANORAMA_MATERIAL_DISTRIBUTION,
  PANORAMA_MONTHLY_TREND,
  PANORAMA_RENEWAL_BUCKETS,
  PANORAMA_SOURCE_DISTRIBUTION,
  PANORAMA_STAFF_COMPARE,
  PANORAMA_STAGES,
  PANORAMA_TIER_BREAKDOWN,
  PANORAMA_WEEKLY_TREND,
} from './dashboardPanoramaSeed'
import type {
  AuditBottleneckItem,
  DashboardDataMode,
  DashboardFilterState,
  DashboardSubTab,
  DealPipelineStageRow,
  DistributionItem,
  DrilldownMetricKey,
  DrilldownPayload,
  ExhibitionRoiRow,
  FilterOptionsCatalog,
  FollowUpStageItem,
  FullChainNode,
  HighValueRiskItem,
  LostReasonItem,
  ObservationConfig,
  PendingExceptionItem,
  RegisterMembershipMetric,
  RenewalHorizonBucket,
  SourceDimension,
  StaffComparisonRow,
  TierBreakdownRow,
  TrendGranularity,
  TrendPoint,
  WeeklyKpiItem,
} from './dashboardTypes'

const STAGE_META: Record<FollowUpStage, { label: string; color: string; desc: string }> = {
  following: { label: '跟进中', color: '#ED6D1E', desc: '计入在跟进客户量，须有明确下一步' },
  pending_first: { label: '待首联', color: '#46688F', desc: '已分配或认领但尚未完成首次联系' },
  paused: { label: '暂停', color: '#94A3B8', desc: '客户暂无档期，按复查日唤醒' },
  closed: { label: '已结束', color: '#0F766E', desc: '本周期已闭环（不含禁联黑名单）' },
  public_pool: { label: '公海', color: '#64748B', desc: '未分配归属，销售可按权限认领' },
}

const TIER_ORDER: MembershipTier[] = ['Diamond', 'Gold', 'Silver', 'Bronze', 'Basic']
const TIER_LABEL: Record<MembershipTier, { label: string; badgeClass: string }> = {
  Diamond: { label: 'Diamond 钻石（邀约授牌）', badgeClass: 'tier-diamond' },
  Gold: { label: 'Gold 金牌会员', badgeClass: 'tier-gold' },
  Silver: { label: 'Silver 银牌会员', badgeClass: 'tier-silver' },
  Bronze: { label: 'Bronze 铜牌会员', badgeClass: 'tier-bronze' },
  Basic: { label: 'Basic 免费注册', badgeClass: 'tier-basic' },
  None: { label: '未注册/无会员', badgeClass: 'tier-none' },
}

function formatRatio(numerator: number, denominator: number): string {
  if (!denominator || denominator <= 0) return '暂无数据'
  return `${((numerator / denominator) * 100).toFixed(1)}%`
}

function formatDeltaPct(current: number, previous: number): { text: string; positive: boolean } {
  if (!previous) {
    return { text: current > 0 ? '+100.0%' : '持平 0.0%', positive: current >= 0 }
  }
  const pct = ((current - previous) / previous) * 100
  const sign = pct > 0 ? '+' : ''
  return { text: `${sign}${pct.toFixed(1)}%`, positive: pct >= 0 }
}

function computeOverdueDays(dueDate: string, refDateStr = '2026-12-28'): number {
  const due = Date.parse(dueDate)
  const ref = Date.parse(refDateStr)
  if (Number.isNaN(due) || Number.isNaN(ref)) return 1
  return Math.max(1, Math.round((ref - due) / 86400000))
}

function normalizeMaterialBucket(materials: string[]): string {
  const joined = materials.join(' ').toLowerCase()
  if (joined.includes('铜') || joined.includes('copper')) return '废铜'
  if (joined.includes('塑') || joined.includes('hdpe') || joined.includes('pet') || joined.includes('pp')) return '再生塑料'
  if (joined.includes('铝') || joined.includes('alum')) return '废铝'
  if (joined.includes('钢') || joined.includes('steel') || joined.includes('alloy')) return '不锈钢/废钢'
  return '电子废料及其他'
}

export function useDashboardEngine() {
  const store = useCrmStore()

  const dataMode = ref<DashboardDataMode>('panorama')
  const activeTab = ref<DashboardSubTab>('overview')
  const trendGranularity = ref<TrendGranularity>('day')
  const sourceDimension = ref<SourceDimension>('source')
  const salesPersonalOnly = ref<boolean>(false)

  const filters = reactive<DashboardFilterState>({
    dateRange: '7d',
    cutoffDate: '2026-12-19',
    department: 'all',
    ownerName: 'all',
    country: 'all',
    source: 'all',
    exhibition: 'all',
    material: 'all',
    companyType: 'all',
    segmentId: 'all',
  })

  const observation = reactive<ObservationConfig>({
    activationWindowDays: 7,
    renewalWindowDays: 30,
    firstResponseSlaHours: 12,
  })

  const showGlossaryModal = ref(false)
  const drilldown = ref<DrilldownPayload | null>(null)
  const drilldownZeroCommOnly = ref(false)
  const drilldownRatioScope = ref<'numerator' | 'denominator'>('numerator')

  const isManagerView = computed(
    () => store.currentUser.value.role === 'manager' || store.currentUser.value.role === 'admin'
  )
  const isSalesView = computed(() => store.currentUser.value.role === 'sales')
  const isAuditorView = computed(() => store.currentUser.value.role === 'auditor')

  // 切换顶部角色视角时自动清理当前打开的下钻抽屉
  watch(
    () => store.currentUser.value.id,
    () => {
      salesPersonalOnly.value = false
      if (drilldown.value) {
        drilldown.value = null
      }
    }
  )

  // 9 维筛选下拉选项目录
  const filterOptions = computed<FilterOptionsCatalog>(() => {
    const depts = new Set<string>(['国际业务一部'])
    const owners = new Set<string>()
    const countries = new Set<string>(['美国', '德国', '加拿大', '墨西哥', '波兰', '阿联酋', '印度'])
    const sources = new Set<string>(['展会', '官网', '社媒', '公开名录'])
    const exhibitions = new Set<string>(PANORAMA_EXHIBITION_ROI.map((e) => e.exhibition))
    const materials = new Set<string>(['废铜', '再生塑料', '废铝', '不锈钢/废钢', '电子废料及其他'])
    const companyTypes: CompanyType[] = [
      '采购商 (Buyer)',
      '供应商 (Supplier)',
      '贸易商 (Trader)',
      '拆解加工厂 (Yard)',
    ]

    store.staffList.forEach((s) => {
      if (s.role !== 'auditor') {
        depts.add(s.department)
        owners.add(s.name)
      }
    })
    store.state.companies.forEach((c) => {
      if (c.country) countries.add(c.country)
      if (c.department) depts.add(c.department)
      if (c.ownerName) owners.add(c.ownerName)
      c.exhibitionHistory.forEach((ex) => {
        const clean = ex.replace(/（.*?）/g, '').trim()
        if (clean) exhibitions.add(clean)
      })
    })

    return {
      departments: Array.from(depts),
      owners: Array.from(owners),
      countries: Array.from(countries),
      sources: Array.from(sources),
      exhibitions: Array.from(exhibitions),
      materials: Array.from(materials),
      companyTypes,
    }
  })

  const activeFilterCount = computed(() => {
    let count = 0
    if (filters.department !== 'all') count += 1
    if (filters.ownerName !== 'all') count += 1
    if (filters.country !== 'all') count += 1
    if (filters.source !== 'all') count += 1
    if (filters.exhibition !== 'all') count += 1
    if (filters.material !== 'all') count += 1
    if (filters.companyType !== 'all') count += 1
    if (filters.segmentId !== 'all') count += 1
    return count
  })

  function resetAllFilters() {
    filters.dateRange = '7d'
    filters.cutoffDate = dataMode.value === 'panorama' ? '2026-12-19' : '2026-12-28'
    filters.department = 'all'
    filters.ownerName = 'all'
    filters.country = 'all'
    filters.source = 'all'
    filters.exhibition = 'all'
    filters.material = 'all'
    filters.companyType = 'all'
    filters.segmentId = 'all'
    notifyToast('已重置全部数据看板筛选条件', 'info')
  }

  // 解析已选「已有客群」命中的公司 ID 集合（落实 PDF P9 筛选维度：已有客群）
  const selectedSegmentCompanyIds = computed<Set<string> | null>(() => {
    if (filters.segmentId === 'all') return null
    const seg = store.state.companySegments.find((s) => s.id === filters.segmentId)
    if (!seg) return null
    if (seg.segmentType === 'static') {
      return new Set(seg.staticCompanyIds)
    }
    const matched = evaluateSegmentCompanies(
      store.state.companies.filter((c) => !c.isBlacklisted),
      seg.conditions,
      seg.matchLogic
    )
    return new Set(matched.map((c) => c.id))
  })

  // 当前角色可见的真实沙盒公司（未剔除黑名单前）
  const roleScopedAllCompanies = computed<CompanyAccount[]>(() => {
    const user = store.currentUser.value
    const list = store.state.companies
    if (user.role === 'sales' && salesPersonalOnly.value) {
      return list.filter((c) => c.ownerName === user.name || c.ownerName === null || c.isBlacklisted)
    }
    return list
  })

  // 经过 9 维筛选的真实沙盒公司（分为非黑名单有效公司 & 黑名单单列公司）
  const filteredSandboxCompaniesAll = computed<CompanyAccount[]>(() => {
    return roleScopedAllCompanies.value.filter((c) => {
      if (filters.department !== 'all' && c.department !== filters.department) return false
      if (filters.ownerName !== 'all') {
        if (filters.ownerName === '__public_pool__') {
          if (c.ownerName !== null) return false
        } else if (c.ownerName !== filters.ownerName) {
          return false
        }
      }
      if (filters.country !== 'all' && c.country !== filters.country) return false
      if (filters.source !== 'all' && c.firstSource !== filters.source) return false
      if (
        filters.exhibition !== 'all' &&
        !c.exhibitionHistory.some((h) => h.includes(filters.exhibition) || filters.exhibition.includes(h.replace(/（.*?）/g, '').trim()))
      ) {
        return false
      }
      if (
        filters.material !== 'all' &&
        normalizeMaterialBucket(c.mainMaterials) !== filters.material &&
        !c.mainMaterials.some((m) => m.includes(filters.material))
      ) {
        return false
      }
      if (filters.companyType !== 'all' && c.companyType !== filters.companyType) return false
      if (selectedSegmentCompanyIds.value && !selectedSegmentCompanyIds.value.has(c.id)) return false
      return true
    })
  })

  const filteredSandboxActiveCompanies = computed(() =>
    filteredSandboxCompaniesAll.value.filter((c) => !c.isBlacklisted)
  )

  const filteredSandboxBlacklisted = computed(() =>
    filteredSandboxCompaniesAll.value.filter((c) => c.isBlacklisted)
  )

  const filteredSandboxSyncAnomalies = computed(() =>
    filteredSandboxActiveCompanies.value.filter((c) => c.syncStatus === 'anomaly')
  )

  // 经过角色与 9 维筛选的真实沙盒线索（按人去重，保留已转化记录用于溯源 — PDF P15）
  const filteredSandboxLeads = computed<SharedLeadSummary[]>(() => {
    const user = store.currentUser.value
    return store.state.leads.filter((lead) => {
      if (user.role === 'sales' && salesPersonalOnly.value && lead.ownerName !== user.name && lead.ownerName !== null) {
        return false
      }
      if (filters.ownerName !== 'all') {
        if (filters.ownerName === '__public_pool__') {
          if (lead.ownerName !== null) return false
        } else if (lead.ownerName !== filters.ownerName) {
          return false
        }
      }
      if (filters.country !== 'all' && lead.country !== filters.country) return false
      if (filters.source !== 'all' && lead.source !== filters.source) return false
      if (
        filters.material !== 'all' &&
        !lead.interestedMaterial.includes(filters.material) &&
        normalizeMaterialBucket([lead.interestedMaterial]) !== filters.material
      ) {
        return false
      }
      if (selectedSegmentCompanyIds.value) {
        if (!lead.convertedCompanyId || !selectedSegmentCompanyIds.value.has(lead.convertedCompanyId)) {
          return false
        }
      }
      return true
    })
  })

  // 沙盒任务集合（按公司去重算逾期客户）
  const filteredSandboxCompanyIds = computed(() => new Set(filteredSandboxActiveCompanies.value.map((c) => c.id)))

  const sandboxOverdueTasks = computed(() => {
    const compMap = new Map(store.state.companies.map((c) => [c.id, c]))
    return store.state.tasks
      .filter((t) => {
        if (t.targetType !== 'company' || t.status !== 'overdue') return false
        if (!filteredSandboxCompanyIds.value.has(t.targetId)) return false
        if (filters.ownerName !== 'all' && filters.ownerName !== '__public_pool__' && t.ownerName !== filters.ownerName) {
          return false
        }
        return true
      })
      .map((t) => ({
        ...t,
        overdueDays: computeOverdueDays(t.dueDate),
        company: compMap.get(t.targetId),
      }))
  })

  const sandboxOverdueCompanyIds = computed(() => new Set(sandboxOverdueTasks.value.map((t) => t.targetId)))

  // 计算跟进中却既无未结待办也无复查日的公司（PDF P21：无下一步客户）
  const sandboxOpenTaskCompanyIds = computed(
    () => new Set(store.state.tasks.filter((t) => t.targetType === 'company' && t.status !== 'completed').map((t) => t.targetId))
  )

  const sandboxNoNextStepCompanies = computed(() =>
    filteredSandboxActiveCompanies.value.filter(
      (c) =>
        c.followUpStage === 'following' &&
        !sandboxOpenTaskCompanyIds.value.has(c.id) &&
        !c.deals.some((d) => Boolean(d.recheckDate))
    )
  )

  const sandboxPendingReplyCompanies = computed(() =>
    filteredSandboxActiveCompanies.value.filter(
      (c) =>
        c.syncStatus !== 'anomaly' &&
        ((c.ownerName === null && c.effectiveCommCount30d > 0) ||
          c.marketInteractions.some((m) => m.hasReply && c.effectiveCommCount30d === 0))
    )
  )

  // 未来 N 天到期尚未续签付费会员（受 observation.renewalWindowDays 动态控制）
  const sandboxExpiringPaidCompanies = computed(() =>
    filteredSandboxActiveCompanies.value.filter(
      (c) =>
        c.membershipState === '付费在期·尚未续签' &&
        c.daysToExpire !== null &&
        c.daysToExpire >= 0 &&
        c.daysToExpire <= observation.renewalWindowDays
    )
  )

  // 同步异常保护（PDF P16/P18：syncStatus === 'anomaly' 绝不计入近30天0有效沟通）
  const sandboxZeroComm30dCompanies = computed(() =>
    filteredSandboxActiveCompanies.value.filter(
      (c) => c.syncStatus !== 'anomaly' && c.effectiveCommCount30d === 0 && c.followUpStage !== 'closed'
    )
  )

  const zeroComm30dCount = computed(() =>
    dataMode.value === 'sandbox'
      ? sandboxZeroComm30dCompanies.value.length
      : scaleNum(PANORAMA_BASELINE.longNoCommCompanies)
  )

  // 计算全景模式下：筛选器与实时沙盒增量缩放因子（保证筛选真实联动，且无筛选时 100% 精确还原 PDF P3 数字）
  const liveSandboxDelta = computed(() => {
    const initialActive = INITIAL_COMPANIES.filter((c) => !c.isBlacklisted).length
    const curActive = store.state.companies.filter((c) => !c.isBlacklisted).length
    const initialFollowing = INITIAL_COMPANIES.filter((c) => !c.isBlacklisted && c.followUpStage === 'following').length
    const curFollowing = store.state.companies.filter((c) => !c.isBlacklisted && c.followUpStage === 'following').length
    const initialOverdue = new Set(
      INITIAL_SHARED_TASKS.filter((t) => t.targetType === 'company' && t.status === 'overdue').map((t) => t.targetId)
    ).size
    const curOverdue = new Set(
      store.state.tasks.filter((t) => t.targetType === 'company' && t.status === 'overdue').map((t) => t.targetId)
    ).size
    const initialBlacklist = INITIAL_COMPANIES.filter((c) => c.isBlacklisted).length
    const curBlacklist = store.state.companies.filter((c) => c.isBlacklisted).length
    const initialVerified = INITIAL_COMPANIES.filter((c) => !c.isBlacklisted && c.verificationStatus === 'verified').length
    const curVerified = store.state.companies.filter((c) => !c.isBlacklisted && c.verificationStatus === 'verified').length
    const initialPaid = INITIAL_COMPANIES.filter(
      (c) => !c.isBlacklisted && (c.membershipState === '付费在期·尚未续签' || c.membershipState === '付费在期·已续签')
    ).length
    const curPaid = store.state.companies.filter(
      (c) => !c.isBlacklisted && (c.membershipState === '付费在期·尚未续签' || c.membershipState === '付费在期·已续签')
    ).length

    return {
      leads: store.state.leads.length - INITIAL_SHARED_LEADS.length,
      companies: curActive - initialActive,
      following: curFollowing - initialFollowing,
      overdue: curOverdue - initialOverdue,
      blacklist: curBlacklist - initialBlacklist,
      verified: curVerified - initialVerified,
      paid: curPaid - initialPaid,
    }
  })

  const panoramaScaleFactor = computed(() => {
    let factor = 1
    if (isSalesView.value && salesPersonalOnly.value) {
      factor *= 0.165
    }
    if (filters.ownerName !== 'all') {
      if (filters.ownerName === '__public_pool__') {
        factor *= 360 / 3260
      } else {
        const staffRow = PANORAMA_STAFF_COMPARE.find((s) => s.staffName === filters.ownerName)
        factor *= staffRow ? staffRow.activeCompanies / 3260 : 0.14
      }
    }
    if (filters.country !== 'all') {
      const hit = PANORAMA_COUNTRY_DISTRIBUTION.find((d) => d.key === filters.country)
      factor *= hit ? hit.companiesCount / 3260 : 0.06
    }
    if (filters.source !== 'all') {
      const hit = PANORAMA_SOURCE_DISTRIBUTION.find((d) => d.key === filters.source)
      factor *= hit ? hit.companiesCount / 3260 : 0.15
    }
    if (filters.material !== 'all') {
      const hit = PANORAMA_MATERIAL_DISTRIBUTION.find((d) => d.key === filters.material)
      factor *= hit ? hit.companiesCount / 3260 : 0.12
    }
    if (filters.companyType !== 'all') {
      const hit = PANORAMA_COMPANY_TYPE_DISTRIBUTION.find((d) => d.key === filters.companyType)
      factor *= hit ? hit.companiesCount / 3260 : 0.2
    }
    if (filters.exhibition !== 'all') {
      const hit = PANORAMA_EXHIBITION_ROI.find(
        (e) => e.exhibition.includes(filters.exhibition) || filters.exhibition.includes(e.exhibition)
      )
      factor *= hit ? hit.totalCompaniesTouched / 3260 : 0.08
    }
    if (filters.segmentId !== 'all') {
      const seg = store.state.companySegments.find((s) => s.id === filters.segmentId)
      const batchSnap = seg?.batches[0]?.snapshotCount
      if (batchSnap) {
        factor *= Math.min(1, batchSnap / 3260)
      } else {
        factor *= 0.03
      }
    }
    return factor
  })

  const isUnfilteredPanorama = computed(
    () =>
      dataMode.value === 'panorama' &&
      activeFilterCount.value === 0 &&
      !(isSalesView.value && salesPersonalOnly.value)
  )

  function scaleNum(base: number, delta = 0): number {
    if (isUnfilteredPanorama.value) {
      return Math.max(0, base + delta)
    }
    return Math.max(0, Math.round(base * panoramaScaleFactor.value) + delta)
  }

  // ==================== 1. 核心五卡 & 数据质量豁免指标 ====================
  const overviewMetrics = computed(() => {
    const winDays = observation.renewalWindowDays
    if (dataMode.value === 'sandbox') {
      const activeList = filteredSandboxActiveCompanies.value
      const totalCompanies = activeList.length
      const followingCount = activeList.filter((c) => c.followUpStage === 'following').length
      const overdueCount = sandboxOverdueCompanyIds.value.size
      const expiringList = sandboxExpiringPaidCompanies.value
      const expiringZeroComm = expiringList.filter((c) => c.syncStatus !== 'anomaly' && c.effectiveCommCount30d === 0).length
      const expiringUsd = expiringList.reduce((sum, c) => sum + (c.membershipPeriods[0]?.amountUsd || 0), 0)
      const newLeadsInPeriod = filteredSandboxLeads.value.length
      const newCompaniesInPeriod = activeList.length

      return {
        totalLeadsPersons: filteredSandboxLeads.value.length,
        newLeadsHint: `沙盒实时筛选命中 ${newLeadsInPeriod} 人（含已转化）`,
        totalCompanies,
        newCompaniesHint: `含公海 ${activeList.filter((c) => c.ownerName === null).length} 家 · 期间入库 ${newCompaniesInPeriod} 家`,
        followingCount,
        followingRatioText: formatRatio(followingCount, totalCompanies),
        overdueCompanies: overdueCount,
        overdueTasksCount: sandboxOverdueTasks.value.length,
        expiringCount: expiringList.length,
        expiringZeroCommCount: expiringZeroComm,
        expiringUsd,
        expiringLabel: `未来 ${winDays} 天到期`,
        blacklistedCount: filteredSandboxBlacklisted.value.length,
        syncAnomalyCount: filteredSandboxSyncAnomalies.value.length,
      }
    }

    // 全景经营演示模式（无筛选时严格对齐 PDF P3：12,480 / 3,260 / 1,286(39.4%) / 94 / 74）
    const d = liveSandboxDelta.value
    const totalLeadsPersons = scaleNum(PANORAMA_BASELINE.totalLeadsPersons, d.leads)
    const periodNewLeadsBase =
      filters.dateRange === '7d'
        ? PANORAMA_BASELINE.newLeads7d
        : filters.dateRange === '30d'
          ? PANORAMA_BASELINE.newLeads30d
          : PANORAMA_BASELINE.newLeads90d
    const periodNewCompBase =
      filters.dateRange === '7d'
        ? PANORAMA_BASELINE.newCompanies7d
        : filters.dateRange === '30d'
          ? PANORAMA_BASELINE.newCompanies30d
          : PANORAMA_BASELINE.newCompanies90d
    const periodTag = filters.dateRange === '7d' ? '近 7 天' : filters.dateRange === '30d' ? '近 30 天' : '近 90 天'

    const newLeadsPeriod = scaleNum(periodNewLeadsBase, Math.max(0, d.leads))
    const totalCompanies = scaleNum(PANORAMA_BASELINE.totalCustomerCompanies, d.companies)
    const newCompPeriod = scaleNum(periodNewCompBase, Math.max(0, d.companies))
    const followingCount = Math.min(totalCompanies, scaleNum(PANORAMA_BASELINE.followingCompanies, d.following))
    const overdueCompanies = Math.min(totalCompanies, scaleNum(PANORAMA_BASELINE.overdueCompanies, d.overdue))
    const overdueTasksCount = Math.max(overdueCompanies, scaleNum(PANORAMA_BASELINE.overdueTasksTotal, d.overdue))

    // 续费预警窗口支持 30 / 60 / 90 天动态试算
    const expiringBase =
      winDays === 30
        ? PANORAMA_BASELINE.expiring30dCompanies
        : winDays === 60
          ? PANORAMA_BASELINE.expiring30dCompanies + 62
          : PANORAMA_BASELINE.expiring30dCompanies + 62 + 58
    const expiringZeroBase =
      winDays === 30
        ? PANORAMA_BASELINE.expiring30dZeroCommCompanies
        : winDays === 60
          ? 18 + 14
          : 18 + 14 + 11
    const expiringUsdBase =
      winDays === 30 ? 86400 : winDays === 60 ? 86400 + 71200 : 86400 + 71200 + 64800

    const expiringCount = scaleNum(expiringBase)
    const expiringZeroCommCount = Math.min(expiringCount, scaleNum(expiringZeroBase))
    const expiringUsd = Math.round(expiringUsdBase * (isUnfilteredPanorama.value ? 1 : panoramaScaleFactor.value))

    return {
      totalLeadsPersons,
      newLeadsHint: `${periodTag}新增 ${newLeadsPeriod.toLocaleString()} 人`,
      totalCompanies,
      newCompaniesHint: `${periodTag}新增 ${newCompPeriod.toLocaleString()} 家`,
      followingCount,
      followingRatioText: formatRatio(followingCount, totalCompanies),
      overdueCompanies,
      overdueTasksCount,
      expiringCount,
      expiringZeroCommCount,
      expiringUsd,
      expiringLabel: `未来 ${winDays} 天到期`,
      blacklistedCount: scaleNum(PANORAMA_BASELINE.blacklistedCompanies, d.blacklist),
      syncAnomalyCount: Math.max(filteredSandboxSyncAnomalies.value.length, scaleNum(PANORAMA_BASELINE.syncAnomalyCompanies)),
    }
  })

  // ==================== 2. PDF P9 待处理客户五项速查 ====================
  const pendingExceptions = computed<PendingExceptionItem[]>(() => {
    if (dataMode.value === 'sandbox') {
      const pendingFirst = filteredSandboxActiveCompanies.value.filter((c) => c.followUpStage === 'pending_first').length
      return [
        { key: 'pending_first', label: '待首联', count: pendingFirst, tone: 'default', hint: '已分配未完成首次联系' },
        { key: 'overdue', label: '逾期未跟进', count: sandboxOverdueCompanyIds.value.size, tone: 'danger', hint: '按公司去重' },
        { key: 'no_next_step', label: '跟进中无下一步', count: sandboxNoNextStepCompanies.value.length, tone: 'warning', hint: '无未结待办且无复查日' },
        { key: 'pending_reply', label: '客户待回复', count: sandboxPendingReplyCompanies.value.length, tone: 'brand', hint: '含公海主动回信' },
        {
          key: 'expiring_soon',
          label: `${observation.renewalWindowDays}天内到期`,
          count: sandboxExpiringPaidCompanies.value.length,
          tone: 'teal',
          hint: '付费在期尚未续签',
        },
      ]
    }
    return [
      { key: 'pending_first', label: '待首联', count: scaleNum(PANORAMA_BASELINE.pendingFirstCompanies), tone: 'default', hint: '已分配尚未首联' },
      { key: 'overdue', label: '逾期未跟进', count: overviewMetrics.value.overdueCompanies, tone: 'danger', hint: '按公司去重' },
      { key: 'no_next_step', label: '跟进中无下一步', count: scaleNum(PANORAMA_BASELINE.noNextStepCompanies), tone: 'warning', hint: '既无待办也无复查日' },
      { key: 'pending_reply', label: '客户待回复', count: scaleNum(PANORAMA_BASELINE.pendingReplyCompanies), tone: 'brand', hint: '含公海主动回信优先提醒' },
      {
        key: 'expiring_soon',
        label: `${observation.renewalWindowDays}天内到期`,
        count: overviewMetrics.value.expiringCount,
        tone: 'teal',
        hint: `其中 ${overviewMetrics.value.expiringZeroCommCount} 家近30天0有效沟通`,
      },
    ]
  })

  // ==================== 3. 新增双折线趋势（日 / 周 / 月 + 环比） ====================
  const trendSeries = computed<TrendPoint[]>(() => {
    if (dataMode.value === 'sandbox') {
      const buckets: TrendPoint[] =
        trendGranularity.value === 'day'
          ? [
              { key: '2026-12-17', label: '12/17', leads: 0, companies: 0, prevLeads: 0, prevCompanies: 0 },
              { key: '2026-12-18', label: '12/18', leads: 0, companies: 0, prevLeads: 1, prevCompanies: 0 },
              { key: '2026-12-19', label: '12/19', leads: 0, companies: 0, prevLeads: 1, prevCompanies: 1 },
              { key: '2026-12-20', label: '12/20', leads: 0, companies: 0, prevLeads: 0, prevCompanies: 0 },
              { key: '2026-12-21', label: '12/21', leads: 0, companies: 0, prevLeads: 0, prevCompanies: 1 },
              { key: '2026-12-22', label: '12/22', leads: 0, companies: 0, prevLeads: 1, prevCompanies: 0 },
              { key: '2026-12-23', label: '12/23', leads: 0, companies: 0, prevLeads: 1, prevCompanies: 1 },
            ]
          : trendGranularity.value === 'week'
            ? [
                { key: 'W48', label: '11/23周', leads: 0, companies: 0, prevLeads: 1, prevCompanies: 1 },
                { key: 'W49', label: '11/30周', leads: 0, companies: 0, prevLeads: 1, prevCompanies: 1 },
                { key: 'W50', label: '12/07周', leads: 0, companies: 0, prevLeads: 0, prevCompanies: 1 },
                { key: 'W51', label: '12/14周', leads: 0, companies: 0, prevLeads: 1, prevCompanies: 1 },
                { key: 'W52', label: '12/21周', leads: 0, companies: 0, prevLeads: 2, prevCompanies: 1 },
              ]
            : [
                { key: '2026-09', label: '2026/09', leads: 0, companies: 0, prevLeads: 0, prevCompanies: 1 },
                { key: '2026-10', label: '2026/10', leads: 0, companies: 0, prevLeads: 1, prevCompanies: 1 },
                { key: '2026-11', label: '2026/11', leads: 0, companies: 0, prevLeads: 1, prevCompanies: 2 },
                { key: '2026-12', label: '2026/12', leads: 0, companies: 0, prevLeads: 2, prevCompanies: 2 },
              ]

      filteredSandboxLeads.value.forEach((l) => {
        if (trendGranularity.value === 'day') {
          const hit = buckets.find((b) => b.key === l.createdAt) || buckets[buckets.length - 1]
          hit.leads += 1
        } else if (trendGranularity.value === 'month') {
          const ym = l.createdAt.slice(0, 7)
          const hit = buckets.find((b) => b.key === ym) || buckets[buckets.length - 1]
          hit.leads += 1
        } else {
          const hit = l.createdAt >= '2026-12-21' ? buckets[4] : l.createdAt >= '2026-12-14' ? buckets[3] : buckets[0]
          hit.leads += 1
        }
      })

      filteredSandboxActiveCompanies.value.forEach((c) => {
        if (trendGranularity.value === 'day') {
          const hit = buckets.find((b) => b.key === c.createdAt) || buckets[buckets.length - 1]
          hit.companies += 1
        } else if (trendGranularity.value === 'month') {
          const ym = c.createdAt.slice(0, 7)
          const hit = buckets.find((b) => b.key === ym) || buckets[buckets.length - 1]
          hit.companies += 1
        } else {
          const hit = c.createdAt >= '2026-12-21' ? buckets[4] : c.createdAt >= '2026-12-14' ? buckets[3] : buckets[1]
          hit.companies += 1
        }
      })
      return buckets
    }

    const base =
      trendGranularity.value === 'day'
        ? PANORAMA_DAILY_TREND_7D
        : trendGranularity.value === 'week'
          ? PANORAMA_WEEKLY_TREND
          : PANORAMA_MONTHLY_TREND

    return base.map((pt, idx) => {
      const isLast = idx === base.length - 1
      const deltaLeads = isLast ? Math.max(0, liveSandboxDelta.value.leads) : 0
      const deltaComp = isLast ? Math.max(0, liveSandboxDelta.value.companies) : 0
      return {
        ...pt,
        leads: scaleNum(pt.leads, deltaLeads),
        companies: scaleNum(pt.companies, deltaComp),
        prevLeads: scaleNum(pt.prevLeads),
        prevCompanies: scaleNum(pt.prevCompanies),
      }
    })
  })

  const trendSummary = computed(() => {
    const pts = trendSeries.value
    const leadsTotal = pts.reduce((s, p) => s + p.leads, 0)
    const prevLeadsTotal = pts.reduce((s, p) => s + p.prevLeads, 0)
    const companiesTotal = pts.reduce((s, p) => s + p.companies, 0)
    const prevCompaniesTotal = pts.reduce((s, p) => s + p.prevCompanies, 0)
    return {
      leadsTotal,
      prevLeadsTotal,
      leadsDelta: formatDeltaPct(leadsTotal, prevLeadsTotal),
      companiesTotal,
      prevCompaniesTotal,
      companiesDelta: formatDeltaPct(companiesTotal, prevCompaniesTotal),
    }
  })

  // ==================== 4. 来源 / 国家 / 品类 / 客户类型分布 ====================
  const leadFirstSources = computed<DistributionItem[]>(() => {
    if (dataMode.value === 'sandbox') {
      const defs = [
        { key: '展会', label: '展会', color: '#0F766E' },
        { key: '官网', label: '官网', color: '#46688F' },
        { key: '社媒', label: '社媒', color: '#ED6D1E' },
        { key: '公开名录', label: '其他 / 公开名录', color: '#94A3B8' },
      ]
      const totalL = filteredSandboxLeads.value.length
      const totalC = filteredSandboxActiveCompanies.value.length
      return defs.map((d) => {
        const lc = filteredSandboxLeads.value.filter((l) => l.source === d.key).length
        const cc = filteredSandboxActiveCompanies.value.filter((c) => c.firstSource === d.key).length
        return {
          ...d,
          leadsCount: lc,
          companiesCount: cc,
          leadsShare: formatRatio(lc, totalL),
          companiesShare: formatRatio(cc, totalC),
        }
      })
    }

    const scaled = PANORAMA_SOURCE_DISTRIBUTION.map((item) => ({
      ...item,
      leadsCount: scaleNum(item.leadsCount),
      companiesCount: scaleNum(item.companiesCount),
    }))
    const totalL = scaled.reduce((s, i) => s + i.leadsCount, 0)
    const totalC = scaled.reduce((s, i) => s + i.companiesCount, 0)
    return scaled.map((item) => ({
      ...item,
      leadsShare: formatRatio(item.leadsCount, totalL),
      companiesShare: formatRatio(item.companiesCount, totalC),
    }))
  })

  const activeDistributionItems = computed<DistributionItem[]>(() => {
    if (sourceDimension.value === 'source') return leadFirstSources.value

    if (dataMode.value === 'sandbox') {
      const palette = ['#0F766E', '#46688F', '#ED6D1E', '#D97706', '#0E7490', '#6366F1', '#94A3B8']
      const totalL = filteredSandboxLeads.value.length
      const totalC = filteredSandboxActiveCompanies.value.length
      const map = new Map<string, { leads: number; companies: number }>()

      if (sourceDimension.value === 'country') {
        filteredSandboxLeads.value.forEach((l) => {
          const cur = map.get(l.country) || { leads: 0, companies: 0 }
          cur.leads += 1
          map.set(l.country, cur)
        })
        filteredSandboxActiveCompanies.value.forEach((c) => {
          const cur = map.get(c.country) || { leads: 0, companies: 0 }
          cur.companies += 1
          map.set(c.country, cur)
        })
      } else if (sourceDimension.value === 'material') {
        filteredSandboxLeads.value.forEach((l) => {
          const b = normalizeMaterialBucket([l.interestedMaterial])
          const cur = map.get(b) || { leads: 0, companies: 0 }
          cur.leads += 1
          map.set(b, cur)
        })
        filteredSandboxActiveCompanies.value.forEach((c) => {
          const b = normalizeMaterialBucket(c.mainMaterials)
          const cur = map.get(b) || { leads: 0, companies: 0 }
          cur.companies += 1
          map.set(b, cur)
        })
      } else {
        filteredSandboxActiveCompanies.value.forEach((c) => {
          const cur = map.get(c.companyType) || { leads: 0, companies: 0 }
          cur.companies += 1
          map.set(c.companyType, cur)
        })
      }

      return Array.from(map.entries())
        .sort((a, b) => b[1].companies + b[1].leads - (a[1].companies + a[1].leads))
        .map(([key, val], idx) => ({
          key,
          label: key,
          leadsCount: val.leads,
          companiesCount: val.companies,
          leadsShare: formatRatio(val.leads, totalL),
          companiesShare: formatRatio(val.companies, totalC),
          color: palette[idx % palette.length],
        }))
    }

    const sourceList =
      sourceDimension.value === 'country'
        ? PANORAMA_COUNTRY_DISTRIBUTION
        : sourceDimension.value === 'material'
          ? PANORAMA_MATERIAL_DISTRIBUTION
          : PANORAMA_COMPANY_TYPE_DISTRIBUTION
    const scaled = sourceList.map((item) => ({
      ...item,
      leadsCount: scaleNum(item.leadsCount),
      companiesCount: scaleNum(item.companiesCount),
    }))
    const totalL = scaled.reduce((s, i) => s + i.leadsCount, 0)
    const totalC = scaled.reduce((s, i) => s + i.companiesCount, 0)
    return scaled.map((item) => ({
      ...item,
      leadsShare: formatRatio(item.leadsCount, totalL),
      companiesShare: formatRatio(item.companiesCount, totalC),
    }))
  })

  // ==================== 5. 展会 ROI 与跨展会重复接触拆解（PDF P11） ====================
  const exhibitionRoiRows = computed<ExhibitionRoiRow[]>(() => {
    if (dataMode.value === 'sandbox') {
      const map = new Map<
        string,
        {
          cards: number
          totalComp: Set<string>
          netNew: Set<string>
          repeat: Set<string>
          reg: Set<string>
          paid: Set<string>
        }
      >()
      filteredSandboxActiveCompanies.value.forEach((c) => {
        c.exhibitionHistory.forEach((entry, idx) => {
          const name = entry.replace(/（.*?）/g, '').trim()
          if (!map.has(name)) {
            map.set(name, {
              cards: 0,
              totalComp: new Set(),
              netNew: new Set(),
              repeat: new Set(),
              reg: new Set(),
              paid: new Set(),
            })
          }
          const rec = map.get(name)!
          rec.totalComp.add(c.id)
          rec.cards += Math.max(1, c.contacts.length)
          if (idx === 0 && !entry.includes('重复')) rec.netNew.add(c.id)
          else rec.repeat.add(c.id)
          if (c.isRegistered) rec.reg.add(c.id)
          if (c.membershipState.startsWith('付费在期')) rec.paid.add(c.id)
        })
      })
      return Array.from(map.entries()).map(([exhibition, v]) => ({
        exhibition,
        period: '2025~2026',
        location: '国际再生资源展',
        cardsCollectedPersons: v.cards,
        totalCompaniesTouched: v.totalComp.size,
        netNewCompanies: v.netNew.size,
        repeatContactCompanies: v.repeat.size,
        registeredCompanies: v.reg.size,
        paidConvertedCompanies: v.paid.size,
        conversionRate: formatRatio(v.paid.size, v.netNew.size || v.totalComp.size),
      }))
    }

    return PANORAMA_EXHIBITION_ROI.filter(
      (r) => filters.exhibition === 'all' || r.exhibition.includes(filters.exhibition)
    ).map((r) => {
      const netNew = scaleNum(r.netNewCompanies)
      const repeat = scaleNum(r.repeatContactCompanies)
      const paid = Math.min(netNew + repeat, scaleNum(r.paidConvertedCompanies))
      return {
        ...r,
        cardsCollectedPersons: scaleNum(r.cardsCollectedPersons),
        totalCompaniesTouched: netNew + repeat,
        netNewCompanies: netNew,
        repeatContactCompanies: repeat,
        registeredCompanies: Math.min(netNew + repeat, scaleNum(r.registeredCompanies)),
        paidConvertedCompanies: paid,
        conversionRate: formatRatio(paid, netNew),
      }
    })
  })

  // ==================== 6. 跟进五阶段分布（PDF P3 & P9） ====================
  const stageBreakdown = computed<FollowUpStageItem[]>(() => {
    const stagesOrder: FollowUpStage[] = ['following', 'pending_first', 'paused', 'closed', 'public_pool']
    if (dataMode.value === 'sandbox') {
      const total = filteredSandboxActiveCompanies.value.length
      return stagesOrder.map((st) => {
        const count = filteredSandboxActiveCompanies.value.filter((c) => c.followUpStage === st).length
        return {
          stage: st,
          label: STAGE_META[st].label,
          count,
          shareText: formatRatio(count, total),
          ratioPercent: total ? (count / total) * 100 : 0,
          color: STAGE_META[st].color,
          desc: STAGE_META[st].desc,
        }
      })
    }

    const total = overviewMetrics.value.totalCompanies
    return PANORAMA_STAGES.map((item) => {
      const delta = item.stage === 'following' ? liveSandboxDelta.value.following : 0
      const count = item.stage === 'following' ? overviewMetrics.value.followingCount : scaleNum(item.count, delta)
      return {
        ...item,
        count,
        shareText: formatRatio(count, total),
        ratioPercent: total ? (count / total) * 100 : 0,
      }
    })
  })

  // ==================== 7. 注册与会员四并列 + 全链路 + 审核卡点 + 五档等级 ====================
  const registerMembershipMetrics = computed<RegisterMembershipMetric[]>(() => {
    if (dataMode.value === 'sandbox') {
      const list = filteredSandboxActiveCompanies.value
      return [
        {
          key: 'registered',
          label: '平台注册',
          count: list.filter((c) => c.isRegistered).length,
          subHint: '已建平台企业账号',
          tone: 'teal',
        },
        {
          key: 'verified',
          label: '认证通过',
          count: list.filter((c) => c.verificationStatus === 'verified').length,
          subHint: '资质在原平台复审通过',
          tone: 'teal',
        },
        {
          key: 'trial_active',
          label: '在期体验',
          count: list.filter((c) => c.membershipState === '体验在期').length,
          subHint: '3M/6M 活动或特批体验',
          tone: 'teal',
        },
        {
          key: 'paid_active',
          label: '在期付费',
          count: list.filter((c) => c.membershipState.startsWith('付费在期')).length,
          subHint: '实付年费有效期内',
          tone: 'teal',
        },
      ]
    }
    const d = liveSandboxDelta.value
    return [
      {
        key: 'registered',
        label: '平台注册',
        count: scaleNum(PANORAMA_BASELINE.registeredCompanies),
        subHint: '已建 SUNSHINE 账号',
        tone: 'teal',
      },
      {
        key: 'verified',
        label: '认证通过',
        count: scaleNum(PANORAMA_BASELINE.verifiedCompanies, d.verified),
        subHint: '原平台资质审结',
        tone: 'teal',
      },
      {
        key: 'trial_active',
        label: '在期体验',
        count: scaleNum(PANORAMA_BASELINE.trialActiveCompanies),
        subHint: '3M / 6M 体验期',
        tone: 'teal',
      },
      {
        key: 'paid_active',
        label: '在期付费',
        count: scaleNum(PANORAMA_BASELINE.paidActiveCompanies, d.paid),
        subHint: `另再次赠送 ${scaleNum(PANORAMA_BASELINE.secondGiftCompanies)} 家单列`,
        tone: 'teal',
      },
    ]
  })

  // 呼应 PDF P22“黄家宝 · 客户全链路”：并列查看注册、资料、审核、会员、店铺、供求和解锁状态
  const fullChainNodes = computed<FullChainNode[]>(() => {
    const reg = registerMembershipMetrics.value
    if (dataMode.value === 'sandbox') {
      const list = filteredSandboxActiveCompanies.value
      const storeOnline = list.filter((c) => c.storeStatus === 'online').length
      const hasPosts = list.filter((c) => c.sunshineLeadsPosts.some((p) => p.status === 'published')).length
      const hasUnlock = list.filter((c) => c.marketInteractions.length > 0).length
      return [
        { key: 'fc_total', label: '建档公司', count: list.length, subText: '未认证可先建档', tone: 'neutral', drillKey: 'total_companies' },
        { key: 'fc_reg', label: '平台注册', count: reg[0].count, subText: formatRatio(reg[0].count, list.length), tone: 'teal', drillKey: 'registered_companies' },
        { key: 'fc_ver', label: '企业认证通过', count: reg[1].count, subText: formatRatio(reg[1].count, reg[0].count), tone: 'teal', drillKey: 'verified_companies' },
        { key: 'fc_mem', label: '在期体验/付费', count: reg[2].count + reg[3].count, subText: `付费 ${reg[3].count} · 体验 ${reg[2].count}`, tone: 'brand', drillKey: 'paid_active_companies' },
        { key: 'fc_store', label: '店铺审核上线', count: storeOnline, subText: `另有 ${list.filter((c) => c.storeStatus === 'pending_audit').length} 家待审`, tone: 'warning', drillKey: 'store_pending_audit' },
        { key: 'fc_active', label: '有效供求 / 解锁', count: Math.max(hasPosts, hasUnlock), subText: `有效发帖 ${hasPosts} · 双市场互动 ${hasUnlock}`, tone: 'teal', drillKey: 'paid_active_companies' },
      ]
    }
    const total = overviewMetrics.value.totalCompanies
    const storeOnline = scaleNum(492)
    const activePostOrUnlock = scaleNum(614)
    return [
      { key: 'fc_total', label: '建档公司', count: total, subText: '未认证可先建档', tone: 'neutral', drillKey: 'total_companies' },
      { key: 'fc_reg', label: '平台注册', count: reg[0].count, subText: `占建档 ${formatRatio(reg[0].count, total)}`, tone: 'teal', drillKey: 'registered_companies' },
      { key: 'fc_ver', label: '企业认证通过', count: reg[1].count, subText: `占注册 ${formatRatio(reg[1].count, reg[0].count)}`, tone: 'teal', drillKey: 'verified_companies' },
      { key: 'fc_mem', label: '在期体验 + 付费', count: reg[2].count + reg[3].count, subText: `体验 ${reg[2].count} / 付费 ${reg[3].count}`, tone: 'brand', drillKey: 'paid_active_companies' },
      { key: 'fc_store', label: '店铺已上线', count: storeOnline, subText: `待审卡点 ${scaleNum(37)} 家`, tone: 'warning', drillKey: 'store_pending_audit' },
      { key: 'fc_active', label: '双市场活跃/解锁', count: activePostOrUnlock, subText: '草稿不计有效发布', tone: 'teal', drillKey: 'weekly_trial_activation' },
    ]
  })

  const auditBottlenecks = computed<AuditBottleneckItem[]>(() => {
    if (dataMode.value === 'sandbox') {
      const list = filteredSandboxActiveCompanies.value
      return [
        {
          key: 'cert_rejected_notified',
          category: '企业认证',
          label: '驳回 · 销售已提醒补件',
          count: list.filter((c) => c.verificationStatus === 'rejected_notified').length,
          responsibility: '销售催办',
          tone: 'danger',
          drillKey: 'audit_rejected_notified',
        },
        {
          key: 'cert_resubmitted',
          category: '企业认证',
          label: '客户已重交 · 待平台复审',
          count: list.filter((c) => c.verificationStatus === 'resubmitted_pending').length,
          responsibility: '平台审核岗',
          tone: 'warning',
          drillKey: 'audit_resubmitted_pending',
        },
        {
          key: 'store_pending',
          category: '店铺上线',
          label: '已开会员 · 店铺待审核上线',
          count: list.filter((c) => c.storeStatus === 'pending_audit' || c.storeStatus === 'rejected').length,
          responsibility: '平台审核岗',
          tone: 'warning',
          drillKey: 'store_pending_audit',
        },
        {
          key: 'cert_verified',
          category: '企业认证',
          label: '企业资质认证已通过',
          count: list.filter((c) => c.verificationStatus === 'verified').length,
          responsibility: '已完成',
          tone: 'teal',
          drillKey: 'verified_companies',
        },
      ]
    }
    return PANORAMA_AUDIT_BOTTLENECKS.map((item) => ({
      ...item,
      count: scaleNum(item.count),
    }))
  })

  const tierBreakdown = computed<TierBreakdownRow[]>(() => {
    if (dataMode.value === 'sandbox') {
      const list = filteredSandboxActiveCompanies.value
      return TIER_ORDER.map((tier) => {
        const subset = list.filter((c) => c.currentTier === tier)
        const paidAnnual = subset.filter((c) =>
          c.membershipPeriods.some((p) => p.grantType === 'paid_annual' || p.grantType === 'upgrade_diff')
        ).length
        const trialGift = subset.filter((c) =>
          c.membershipPeriods.some((p) => p.grantType === 'gift_3m' || p.grantType === 'special_trial_6m')
        ).length
        const secondGift = subset.filter((c) =>
          c.membershipPeriods.some((p) => p.grantType === 'second_gift')
        ).length
        const repliesTotal = subset.reduce((s, c) => s + (c.membershipPeriods[0]?.outcomes.effectiveReplies || 0), 0)
        const renewed = subset.filter((c) => c.membershipState === '付费在期·已续签').length
        return {
          tier,
          tierLabel: TIER_LABEL[tier].label,
          companiesCount: subset.length,
          paidAnnualCount: paidAnnual,
          trialOrGiftCount: trialGift,
          secondGiftCount: secondGift,
          avgQuotaUsageText: subset.length
            ? `均查看 ${Math.round(subset.reduce((s, c) => s + (c.membershipPeriods[0]?.quotas.marketViewsUsed || 0), 0) / subset.length)} 次`
            : '暂无数据',
          effectiveRepliesAvg: subset.length ? `${(repliesTotal / subset.length).toFixed(1)} 次/期` : '暂无数据',
          renewedOrConvertedRate: formatRatio(renewed, subset.length),
          badgeClass: TIER_LABEL[tier].badgeClass,
        }
      })
    }

    return PANORAMA_TIER_BREAKDOWN.map((row) => ({
      ...row,
      companiesCount: scaleNum(row.companiesCount),
      paidAnnualCount: scaleNum(row.paidAnnualCount),
      trialOrGiftCount: scaleNum(row.trialOrGiftCount),
      secondGiftCount: scaleNum(row.secondGiftCount),
    }))
  })

  // 90 / 60 / 30 天续费梯队 + 高价值流失预警（PDF P19/P20 + 手写 S/A 信用评估）
  const renewalBuckets = computed<RenewalHorizonBucket[]>(() => {
    if (dataMode.value === 'sandbox') {
      const list = filteredSandboxActiveCompanies.value
      const d30 = list.filter((c) => c.membershipState === '付费在期·尚未续签' && c.daysToExpire !== null && c.daysToExpire >= 0 && c.daysToExpire <= 30)
      const d60 = list.filter((c) => c.membershipState === '付费在期·尚未续签' && c.daysToExpire !== null && c.daysToExpire > 30 && c.daysToExpire <= 60)
      const d90 = list.filter((c) => c.membershipState === '付费在期·尚未续签' && c.daysToExpire !== null && c.daysToExpire > 60 && c.daysToExpire <= 90)
      const exp = list.filter((c) => c.membershipState === '已过期未续')
      const sumUsd = (arr: CompanyAccount[]) => arr.reduce((s, c) => s + (c.membershipPeriods[0]?.amountUsd || 0), 0)
      const zeroC = (arr: CompanyAccount[]) => arr.filter((c) => c.syncStatus !== 'anomaly' && c.effectiveCommCount30d === 0).length
      return [
        { key: 'd30', label: '未来 30 天到期（紧急）', companiesCount: d30.length, zeroCommCount: zeroC(d30), estimatedUsd: sumUsd(d30), tone: 'danger', drillKey: 'expiring_paid' },
        { key: 'd60', label: '31 ~ 60 天到期（提前介入）', companiesCount: d60.length, zeroCommCount: zeroC(d60), estimatedUsd: sumUsd(d60), tone: 'warning', drillKey: 'expiring_paid' },
        { key: 'd90', label: '61 ~ 90 天到期（成果复盘）', companiesCount: d90.length, zeroCommCount: zeroC(d90), estimatedUsd: sumUsd(d90), tone: 'info', drillKey: 'expiring_paid' },
        { key: 'expired', label: '已过期未续（核查未续原因）', companiesCount: exp.length, zeroCommCount: zeroC(exp), estimatedUsd: sumUsd(exp), tone: 'neutral', drillKey: 'weekly_annual_renewal' },
      ]
    }
    return PANORAMA_RENEWAL_BUCKETS.map((b) => ({
      ...b,
      companiesCount: scaleNum(b.companiesCount),
      zeroCommCount: scaleNum(b.zeroCommCount),
      estimatedUsd: Math.round(b.estimatedUsd * (isUnfilteredPanorama.value ? 1 : panoramaScaleFactor.value)),
    }))
  })

  // 高价值流失/沉默预警名单（始终结合真实沙盒企业，点击直接打开 360 档案抽屉！）
  const highValueRisks = computed<HighValueRiskItem[]>(() => {
    const items: HighValueRiskItem[] = []
    filteredSandboxActiveCompanies.value.forEach((c) => {
      if (c.syncStatus === 'anomaly') return // 严格豁免同步异常企业
      const tags: string[] = []
      const isHighTier = c.currentTier === 'Diamond' || c.currentTier === 'Gold' || c.currentTier === 'Silver'
      const isHighCredit = c.aiCredit.confirmedGrade === 'S' || c.aiCredit.confirmedGrade === 'A'

      if (c.membershipState === '付费在期·尚未续签' && c.daysToExpire !== null && c.daysToExpire <= observation.renewalWindowDays) {
        tags.push(`剩 ${c.daysToExpire} 天到期未续`)
      }
      if (c.effectiveCommCount30d === 0 && (isHighTier || isHighCredit)) {
        tags.push('近30天0有效沟通')
      }
      if (c.aiCredit.platformActivityLevel === '近期下滑' || c.aiCredit.platformActivityLevel === '低活跃') {
        tags.push(`平台活跃度：${c.aiCredit.platformActivityLevel}`)
      }
      if (c.storeStatus === 'pending_audit' && c.membershipState.startsWith('付费在期')) {
        tags.push('已付费但店铺待审未上线')
      }
      if (c.verificationStatus === 'rejected_notified') {
        tags.push('认证驳回待催补件')
      }

      if (tags.length > 0 && (isHighTier || isHighCredit || c.membershipState === '付费在期·尚未续签' || c.membershipState === '体验在期')) {
        items.push({
          companyId: c.id,
          companyName: c.name,
          country: c.country,
          ownerName: c.ownerName || '公海未分配',
          tier: c.currentTier,
          creditGrade: c.aiCredit.confirmedGrade,
          daysToExpire: c.daysToExpire,
          riskTags: tags,
          activityLevel: c.aiCredit.platformActivityLevel,
          lastEffectiveCommAt: c.lastEffectiveCommAt,
          actionHint:
            c.storeStatus === 'pending_audit'
              ? '通知平台审核岗加急店铺审核，避免影响续费体感'
              : c.effectiveCommCount30d === 0
                ? '前往 06 客户档案核对使用成果并纳入续费回访客群'
                : '紧盯 PI 审批与复查承诺日期',
        })
      }
    })
    return items.sort((a, b) => (a.daysToExpire ?? 999) - (b.daysToExpire ?? 999))
  })

  // ==================== 8. 主管周报六大经营指标（PDF P21） ====================
  const weeklyOpsKpis = computed<WeeklyKpiItem[]>(() => {
    const actWin = observation.activationWindowDays
    const slaH = observation.firstResponseSlaHours
    const renWin = observation.renewalWindowDays

    if (dataMode.value === 'sandbox') {
      const active = filteredSandboxActiveCompanies.value
      const following = active.filter((c) => c.followUpStage === 'following')
      const noNext = sandboxNoNextStepCompanies.value.length

      const rejectedTotal = active.filter(
        (c) =>
          c.verificationStatus === 'rejected_notified' ||
          c.verificationStatus === 'resubmitted_pending'
      ).length
      const resubmitted = active.filter((c) => c.verificationStatus === 'resubmitted_pending').length

      const trials = active.filter((c) => c.membershipState === '体验在期')
      const trialsActivated = trials.filter(
        (c) =>
          c.sunshineLeadsPosts.some((p) => p.status === 'published') ||
          c.marketInteractions.some((m) => m.hasReply)
      ).length

      const paidRenewed = active.filter((c) => c.membershipState === '付费在期·已续签').length
      const paidDuePool = active.filter(
        (c) => c.membershipState.startsWith('付费在期') || c.membershipState === '已过期未续'
      ).length

      const totalRespTasks = store.state.tasks.filter((t) => t.targetType === 'company' && filteredSandboxCompanyIds.value.has(t.targetId)).length
      const onTimeRespTasks = store.state.tasks.filter(
        (t) => t.targetType === 'company' && filteredSandboxCompanyIds.value.has(t.targetId) && t.status !== 'overdue'
      ).length

      const convertedFromTrial = active.filter((c) =>
        c.membershipPeriods.some((p) => p.renewalStatus === 'converted_to_paid')
      ).length

      return [
        {
          key: 'first_response',
          group: '销售执行',
          title: '首次响应及时率',
          rateText: formatRatio(onTimeRespTasks, totalRespTasks),
          numerator: onTimeRespTasks,
          denominator: totalRespTasks,
          numeratorUnit: '项按时',
          denominatorUnit: '项到期响应',
          deltaText: '沙盒实时口径',
          deltaPositive: true,
          observationText: `工作时段 ${slaH}h 响应标准`,
          formulaText: '按时首次人工回复的任务数 ÷ 已到期的首次响应任务数',
          managerQuestion: '等待分配，还是分配后迟迟未回复？',
          drillKey: 'weekly_first_response',
        },
        {
          key: 'no_next_step',
          group: '销售执行',
          title: '无下一步客户占比',
          rateText: formatRatio(noNext, following.length),
          numerator: noNext,
          denominator: following.length,
          numeratorUnit: '家无计划',
          denominatorUnit: '家跟进中',
          deltaText: '越低越健康',
          deltaPositive: noNext === 0,
          isLowerBetter: true,
          observationText: '实时扫描跟进中公司',
          formulaText: '既无待办也无复查日的跟进中公司数 ÷ 全部跟进中公司数',
          managerQuestion: '哪些公司仍有意向，却无人安排回访？',
          drillKey: 'no_next_step',
        },
        {
          key: 'resubmit_rate',
          group: '销售执行',
          title: '驳回后补件率',
          rateText: formatRatio(resubmitted, rejectedTotal),
          numerator: resubmitted,
          denominator: rejectedTotal,
          numeratorUnit: '家已重交',
          denominatorUnit: '家驳回样本',
          deltaText: '三态严格分离',
          deltaPositive: true,
          observationText: '驳回后 14 天观察期',
          formulaText: '约定期内重新提交的申请数 ÷ 已满观察期的驳回申请数',
          managerQuestion: '销售是否说明缺项，客户是否完成补件？',
          drillKey: 'weekly_resubmit',
        },
        {
          key: 'trial_activation',
          group: '客户使用',
          title: '体验激活率',
          rateText: formatRatio(trialsActivated, trials.length),
          numerator: trialsActivated,
          denominator: trials.length,
          numeratorUnit: '家已激活',
          denominatorUnit: '家体验期',
          deltaText: '草稿不计激活',
          deltaPositive: true,
          observationText: `体验开通后观察 ${actWin} 天`,
          formulaText: '观察期内完成约定关键动作的体验公司数 ÷ 已满观察期的体验公司数',
          managerQuestion: '买家是否找到货源，卖家是否有效发布（过审展示）？',
          drillKey: 'weekly_trial_activation',
        },
        {
          key: 'trial_to_paid',
          group: '付费结果',
          title: '体验转付费率',
          rateText: formatRatio(convertedFromTrial, trials.length + convertedFromTrial),
          numerator: convertedFromTrial,
          denominator: trials.length + convertedFromTrial,
          numeratorUnit: '家首次实付',
          denominatorUnit: '家到期体验',
          deltaText: '首次到账计转正',
          deltaPositive: true,
          observationText: '体验到期后 15 天内实付',
          formulaText: '同批在约定期内首次付费的公司数 ÷ 该批符合条件的体验到期公司数',
          managerQuestion: '哪些渠道和辅导方式值得继续投入？',
          extraNote: '延长赠送期单独记录，不计转正',
          drillKey: 'weekly_trial_to_paid',
        },
        {
          key: 'annual_renewal',
          group: '付费结果',
          title: '年费续费率',
          rateText: formatRatio(paidRenewed, paidDuePool),
          numerator: paidRenewed,
          denominator: paidDuePool,
          numeratorUnit: '家新期生效',
          denominatorUnit: '家到期付费',
          deltaText: '纯赠送不计续费',
          deltaPositive: true,
          observationText: `含提前续费 · 预警窗 ${renWin} 天`,
          formulaText: '同批已续签且新付费周期生效的公司数 ÷ 该批到期付费公司数',
          managerQuestion: '提前续费一并统计，纯赠送不计入续费。',
          drillKey: 'weekly_annual_renewal',
        },
      ]
    }

    // 全景经营演示模式：随观察窗口（7/14/30天 & 4/12/24h）实时动态重算！
    const slaFactor = slaH === 4 ? 0.91 : slaH === 12 ? 1 : 1.05
    const actFactor = actWin === 7 ? 1 : actWin === 14 ? 1.09 : 1.16

    const respDen = scaleNum(412)
    const respNum = Math.min(respDen, Math.round(scaleNum(364) * slaFactor))

    const followDen = overviewMetrics.value.followingCount
    const noNextNum = Math.min(followDen, scaleNum(PANORAMA_BASELINE.noNextStepCompanies))

    const rejDen = scaleNum(110)
    const rejNum = Math.min(rejDen, scaleNum(81))

    const actDen = scaleNum(168)
    const actNum = Math.min(actDen, Math.round(scaleNum(116) * actFactor))

    const t2pDen = scaleNum(142)
    const t2pNum = Math.min(t2pDen, scaleNum(54))

    const renDen = scaleNum(218)
    const renNum = Math.min(renDen, scaleNum(166))
    const secondGiftCount = scaleNum(PANORAMA_BASELINE.secondGiftCompanies)

    return [
      {
        key: 'first_response',
        group: '销售执行',
        title: '首次响应及时率',
        rateText: formatRatio(respNum, respDen),
        numerator: respNum,
        denominator: respDen,
        numeratorUnit: '项按时',
        denominatorUnit: '项到期响应',
        deltaText: '+2.4% 较上周',
        deltaPositive: true,
        observationText: `工作时段 ${slaH}h 响应标准`,
        formulaText: '按时首次人工回复的任务数 ÷ 已到期的首次响应任务数',
        managerQuestion: '等待分配，还是分配后迟迟未回复？',
        drillKey: 'weekly_first_response',
      },
      {
        key: 'no_next_step',
        group: '销售执行',
        title: '无下一步客户占比',
        rateText: formatRatio(noNextNum, followDen),
        numerator: noNextNum,
        denominator: followDen,
        numeratorUnit: '家无计划',
        denominatorUnit: '家跟进中',
        deltaText: '-1.8% 较上周（改善）',
        deltaPositive: true,
        isLowerBetter: true,
        observationText: '统计截止时点跟进中客户',
        formulaText: '既无待办也无复查日的跟进中公司数 ÷ 全部跟进中公司数',
        managerQuestion: '哪些公司仍有意向，却无人安排回访？',
        drillKey: 'no_next_step',
      },
      {
        key: 'resubmit_rate',
        group: '销售执行',
        title: '驳回后补件率',
        rateText: formatRatio(rejNum, rejDen),
        numerator: rejNum,
        denominator: rejDen,
        numeratorUnit: '家已重交',
        denominatorUnit: '家满期驳回',
        deltaText: '+3.1% 较上周',
        deltaPositive: true,
        observationText: '驳回后满 14 天观察期',
        formulaText: '约定期内重新提交的申请数 ÷ 已满观察期的驳回申请数',
        managerQuestion: '销售是否说明缺项，客户是否完成补件？',
        extraNote: '提醒补件 / 客户重交 / 审核通过三态独立记录',
        drillKey: 'weekly_resubmit',
      },
      {
        key: 'trial_activation',
        group: '客户使用',
        title: '体验激活率',
        rateText: formatRatio(actNum, actDen),
        numerator: actNum,
        denominator: actDen,
        numeratorUnit: '家已激活',
        denominatorUnit: '家满期体验',
        deltaText: '+4.2% 较上周',
        deltaPositive: true,
        observationText: `开通后观察 ${actWin} 天（可在口径面板调节）`,
        formulaText: '观察期内完成约定关键动作的体验公司数 ÷ 已满观察期的体验公司数',
        managerQuestion: '买家是否找到货源，卖家是否有效发布（过审展示，草稿不计）？',
        drillKey: 'weekly_trial_activation',
      },
      {
        key: 'trial_to_paid',
        group: '付费结果',
        title: '体验转付费率',
        rateText: formatRatio(t2pNum, t2pDen),
        numerator: t2pNum,
        denominator: t2pDen,
        numeratorUnit: '家首次实付',
        denominatorUnit: '家到期体验',
        deltaText: '+1.9% 较上周',
        deltaPositive: true,
        observationText: '体验到期后 15 天内实付到账',
        formulaText: '同批在约定期内首次付费的公司数 ÷ 该批符合条件的体验到期公司数',
        managerQuestion: '哪些渠道和辅导方式值得继续投入？',
        extraNote: '延长赠送期单独记录，不计入转正',
        drillKey: 'weekly_trial_to_paid',
      },
      {
        key: 'annual_renewal',
        group: '付费结果',
        title: '年费续费率',
        rateText: formatRatio(renNum, renDen),
        numerator: renNum,
        denominator: renDen,
        numeratorUnit: '家新期生效',
        denominatorUnit: '家到期付费',
        deltaText: '+2.6% 较上月',
        deltaPositive: true,
        observationText: `含提前续费 · 预警窗 ${renWin} 天`,
        formulaText: '同批已续签且新付费周期生效的公司数 ÷ 该批到期付费公司数',
        managerQuestion: '提前续费一并统计，纯赠送不计入续费。',
        extraNote: `另有 ${secondGiftCount} 家再次赠送已单列剔除`,
        drillKey: 'weekly_annual_renewal',
      },
    ]
  })

  // ==================== 9. 团队与销售横向对比表 & 商机金额管道 ====================
  const staffComparisonRows = computed<StaffComparisonRow[]>(() => {
    if (dataMode.value === 'sandbox') {
      const salesStaff = store.staffList.filter((s) => s.role !== 'auditor')
      return salesStaff
        .filter(
          (s) =>
            (filters.ownerName === 'all' || filters.ownerName === '__public_pool__' || s.name === filters.ownerName) &&
            (!isSalesView.value || s.name === store.currentUser.value.name)
        )
        .map((s) => {
          const owned = filteredSandboxActiveCompanies.value.filter((c) => c.ownerName === s.name)
          const following = owned.filter((c) => c.followUpStage === 'following')
          const overdue = owned.filter((c) => sandboxOverdueCompanyIds.value.has(c.id)).length
          const noNext = following.filter((c) => !sandboxOpenTaskCompanyIds.value.has(c.id)).length
          const tasks = store.state.tasks.filter((t) => t.targetType === 'company' && t.ownerName === s.name)
          const onTime = tasks.filter((t) => t.status !== 'overdue').length
          const pipelineUsd = owned.reduce(
            (sum, c) => sum + c.deals.filter((d) => d.stage !== '未成交').reduce((ds, d) => ds + d.estimatedUsd, 0),
            0
          )
          const renewed = owned.filter((c) => c.membershipState === '付费在期·已续签').length
          const paidPool = owned.filter((c) => c.membershipState.startsWith('付费在期') || c.membershipState === '已过期未续').length
          return {
            staffName: s.name,
            department: s.department,
            roleLabel: s.roleLabel,
            activeCompanies: owned.length,
            followingCompanies: following.length,
            overdueCompanies: overdue,
            firstResponseRate: formatRatio(onTime, tasks.length),
            noNextStepRate: formatRatio(noNext, following.length),
            resubmitRate: '暂无数据',
            trialActivationRate: formatRatio(
              owned.filter((c) => c.membershipState === '体验在期' && c.marketInteractions.length > 0).length,
              owned.filter((c) => c.membershipState === '体验在期').length
            ),
            trialToPaidRate: '暂无数据',
            annualRenewalRate: formatRatio(renewed, paidPool),
            pipelineUsd,
          }
        })
    }

    return PANORAMA_STAFF_COMPARE.filter(
      (r) =>
        (filters.ownerName === 'all' || filters.ownerName === '__public_pool__' || r.staffName === filters.ownerName) &&
        (!isSalesView.value || r.staffName === store.currentUser.value.name)
    )
  })

  const dealPipelineRows = computed<DealPipelineStageRow[]>(() => {
    if (dataMode.value === 'sandbox') {
      const stages = ['初步接洽', '意向与体验', '报价及形式发票(PI)', '收款核验', '赢单开通']
      const colors = ['#94A3B8', '#46688F', '#ED6D1E', '#D97706', '#0F766E']
      const rows = stages.map((st, idx) => {
        let dealsCount = 0
        const compIds = new Set<string>()
        let usd = 0
        filteredSandboxActiveCompanies.value.forEach((c) => {
          c.deals.forEach((d) => {
            if (d.stage === st) {
              dealsCount += 1
              compIds.add(c.id)
              usd += d.estimatedUsd
            }
          })
        })
        return { stage: st, dealsCount, companiesCount: compIds.size, estimatedUsd: usd, sharePercent: 0, color: colors[idx] }
      })
      const maxUsd = Math.max(1, ...rows.map((r) => r.estimatedUsd))
      return rows.map((r) => ({ ...r, sharePercent: Math.round((r.estimatedUsd / maxUsd) * 100) }))
    }

    return PANORAMA_DEAL_PIPELINE.map((r) => ({
      ...r,
      dealsCount: scaleNum(r.dealsCount),
      companiesCount: scaleNum(r.companiesCount),
      estimatedUsd: Math.round(r.estimatedUsd * (isUnfilteredPanorama.value ? 1 : panoramaScaleFactor.value)),
    }))
  })

  const lostReasons = computed<LostReasonItem[]>(() => {
    if (dataMode.value === 'sandbox') {
      const map = new Map<string, number>()
      filteredSandboxActiveCompanies.value.forEach((c) => {
        c.deals.forEach((d) => {
          if (d.stage === '未成交' && d.lostReason) {
            map.set(d.lostReason, (map.get(d.lostReason) || 0) + 1)
          }
        })
        c.membershipPeriods.forEach((p) => {
          if (p.nonRenewalReason) {
            map.set(p.nonRenewalReason, (map.get(p.nonRenewalReason) || 0) + 1)
          }
        })
      })
      const total = Array.from(map.values()).reduce((s, n) => s + n, 0)
      if (!total) return []
      return Array.from(map.entries()).map(([reason, count]) => ({
        reason,
        count,
        shareText: formatRatio(count, total),
      }))
    }
    const scaled = PANORAMA_LOST_REASONS.map((r) => ({ ...r, count: scaleNum(r.count) }))
    const total = scaled.reduce((s, i) => s + i.count, 0)
    return scaled.map((r) => ({ ...r, shareText: formatRatio(r.count, total) }))
  })

  // ==================== 10. 精准口径下钻抽屉构造器（PDF P15 & P21） ====================
  function openDrilldown(
    key: DrilldownMetricKey,
    options?: {
      customTitle?: string
      customSubtitle?: string
      filterValue?: string
      defaultZeroComm?: boolean
      overrideCount?: number
    }
  ) {
    drilldownZeroCommOnly.value = Boolean(options?.defaultZeroComm)
    drilldownRatioScope.value = 'numerator'

    const activeComps = filteredSandboxActiveCompanies.value
    const leads = filteredSandboxLeads.value

    const buildCompanyPayload = (
      title: string,
      subtitle: string,
      formula: string,
      companies: CompanyAccount[],
      scaleCount: number,
      extra?: Partial<DrilldownPayload>
    ): DrilldownPayload => ({
      key,
      title: options?.customTitle || title,
      subtitle: options?.customSubtitle || subtitle,
      entityType: 'company',
      formula,
      scaleDisplayCount: options?.overrideCount ?? scaleCount,
      unitLabel: '家',
      leads: [],
      companies,
      overdueTasks: [],
      targetModule: '06-customers',
      targetSubView: 'directory',
      targetCtaLabel: '前往 06 公司客户进一步筛选',
      ...extra,
    })

    switch (key) {
      case 'total_leads':
        drilldown.value = {
          key,
          title: options?.customTitle || '总线索量明细（按个人主档去重）',
          subtitle: '保留已转化记录用于归因溯源，剔除已删除和被合并副本；绝不与公司客户家数相加。',
          entityType: 'lead',
          formula: '线索库按个人主档去重（单位：人）',
          scaleDisplayCount: options?.overrideCount ?? overviewMetrics.value.totalLeadsPersons,
          unitLabel: '人',
          leads,
          companies: [],
          overdueTasks: [],
          targetModule: '05-leads',
          targetCtaLabel: '前往 05 线索库管理与建群',
        }
        return

      case 'total_companies':
        drilldown.value = buildCompanyPayload(
          '客户总量明细（按公司主档去重 · 含公海）',
          '按公司主档去重（同一公司多位联系人仅计 1 家），整企禁联黑名单已单列剔除。',
          '按公司主档去重，含公海，剔除已删除/合并副本，禁联单列（单位：家）',
          activeComps,
          overviewMetrics.value.totalCompanies
        )
        return

      case 'blacklisted_companies':
        drilldown.value = buildCompanyPayload(
          '整企禁联黑名单（已单列剔除）',
          '涉及平台欺诈或风控禁联的企业，批量营销、导入与公海认领全链路强制拦截。',
          'isBlacklisted === true 的公司主档（单列统计，不纳入正常客户与营销候选）',
          filteredSandboxBlacklisted.value,
          overviewMetrics.value.blacklistedCount,
          { highlightNote: '禁联企业不得安排对外联系，解除限制须经授权管理员复核。' }
        )
        return

      case 'sync_anomaly_companies':
        drilldown.value = buildCompanyPayload(
          '平台同步异常待核实名单（已豁免未活跃误判）',
          '数据同步延迟或身份归属冲突的记录标为未知/待核实，绝不当成从未登录、未发布或未联系（PDF P16/P18）。',
          'syncStatus === "anomaly" 的公司主档',
          filteredSandboxSyncAnomalies.value,
          overviewMetrics.value.syncAnomalyCount,
          { highlightNote: '此类公司在「近 30 天 0 有效沟通」与「低活跃预警」统计中已自动豁免保护。' }
        )
        return

      case 'following_companies':
        drilldown.value = buildCompanyPayload(
          '在跟进客户明细（含占比分子/分母切换）',
          '当前跟进阶段为「跟进中」的公司数；待首联、暂停、已结束与公海不计入分子。',
          '在跟进客户占比 = 跟进中公司数 ÷ 同范围客户总量（分母为 0 显示暂无数据）',
          activeComps.filter((c) => c.followUpStage === 'following'),
          overviewMetrics.value.followingCount,
          {
            supportsRatioSwitch: true,
            ratioNumeratorLabel: `分子：跟进中 (${overviewMetrics.value.followingCount.toLocaleString()} 家)`,
            ratioDenominatorLabel: `分母：全部可见客户 (${overviewMetrics.value.totalCompanies.toLocaleString()} 家)`,
          }
        )
        return

      case 'overdue_companies':
        drilldown.value = {
          key,
          title: '逾期跟进客户与关联逾期任务（按公司去重）',
          subtitle: '至少一条跟进任务已过截止时间且尚未办结的公司数；同一公司多条逾期只计 1 家（PDF P15）。',
          entityType: 'overdue_task',
          formula: `按公司主档去重：${overviewMetrics.value.overdueCompanies} 家（关联 ${overviewMetrics.value.overdueTasksCount} 条未结逾期任务）`,
          scaleDisplayCount: overviewMetrics.value.overdueCompanies,
          unitLabel: '家',
          leads: [],
          companies: activeComps.filter((c) => sandboxOverdueCompanyIds.value.has(c.id)),
          overdueTasks: sandboxOverdueTasks.value,
          targetModule: '01-workbench',
          targetCtaLabel: '前往 01 My工作台异常督办',
        }
        return

      case 'expiring_paid':
      case 'expiring_zero_comm': {
        const expList = sandboxExpiringPaidCompanies.value
        drilldown.value = buildCompanyPayload(
          `未来 ${observation.renewalWindowDays} 天到期付费会员（尚未续签）`,
          `遵循 PDF P3 & P5 经典路径：可一键在下方勾选「仅看近 30 天 0 有效沟通」定位沉默待续签名单，并前往 06 公司客户创建客群。`,
          `在期付费会员中，到期日在统计日及后 ${observation.renewalWindowDays - 1} 天内且尚未续签的公司数`,
          expList,
          overviewMetrics.value.expiringCount,
          {
            supportsZeroCommSubFilter: true,
            targetSubView: 'segment_builder',
            targetCtaLabel: '前往 06 创建「到期且久未沟通」公司客群',
            highlightNote: `当前口径下共 ${overviewMetrics.value.expiringCount} 家待续签（涉及约 $${overviewMetrics.value.expiringUsd.toLocaleString()}），其中 ${overviewMetrics.value.expiringZeroCommCount} 家近 30 天 0 有效沟通。`,
          }
        )
        if (key === 'expiring_zero_comm') {
          drilldownZeroCommOnly.value = true
        }
        return
      }

      case 'pending_first':
      case 'paused_companies':
      case 'closed_companies':
      case 'public_pool_companies': {
        const stageMap: Record<string, FollowUpStage> = {
          pending_first: 'pending_first',
          paused_companies: 'paused',
          closed_companies: 'closed',
          public_pool_companies: 'public_pool',
        }
        const st = stageMap[key]
        const stageObj = stageBreakdown.value.find((s) => s.stage === st)
        drilldown.value = buildCompanyPayload(
          `跟进阶段明细：${STAGE_META[st].label}`,
          STAGE_META[st].desc,
          `当前阶段为「${STAGE_META[st].label}」的公司主档（占客户总量 ${stageObj?.shareText || '暂无数据'}）`,
          activeComps.filter((c) => c.followUpStage === st),
          stageObj?.count ?? 0
        )
        return
      }

      case 'no_next_step':
        drilldown.value = buildCompanyPayload(
          '跟进中无下一步计划客户（主管重点核查）',
          '既无未结日程待办、也无复查日的跟进中公司，容易出现意向客户断联遗漏（PDF P21）。',
          '既无待办也无复查日的跟进中公司数 ÷ 全部跟进中公司数',
          sandboxNoNextStepCompanies.value,
          pendingExceptions.value.find((p) => p.key === 'no_next_step')?.count ?? 0,
          { targetModule: '01-workbench', targetCtaLabel: '前往 01 工作台督办安排下一步' }
        )
        return

      case 'pending_reply':
        drilldown.value = buildCompanyPayload(
          '客户主动回信 / 待回复名单',
          '含公海客户主动回信优先提醒与站内询盘待核实记录。',
          '最近有客户主动回信或站内互动待响应的公司主档',
          sandboxPendingReplyCompanies.value,
          pendingExceptions.value.find((p) => p.key === 'pending_reply')?.count ?? 0,
          { targetModule: '01-workbench', targetCtaLabel: '前往 01 工作台处理回信提醒' }
        )
        return

      case 'zero_comm_30d':
        drilldown.value = buildCompanyPayload(
          '近 30 天无有效沟通客户（已排除同步异常）',
          '严格依据「最近有效沟通时间」判定（单向群发邮件不刷新有效沟通），且已自动豁免 syncStatus=anomaly 记录。',
          'effectiveCommCount30d === 0 且 syncStatus === "normal" 的活跃公司',
          sandboxZeroComm30dCompanies.value,
          dataMode.value === 'sandbox' ? sandboxZeroComm30dCompanies.value.length : scaleNum(PANORAMA_BASELINE.longNoCommCompanies),
          { targetSubView: 'segment_builder', targetCtaLabel: '前往 06 建群发起激活回访' }
        )
        return

      case 'registered_companies':
      case 'verified_companies':
      case 'trial_active_companies':
      case 'paid_active_companies': {
        const regMap = {
          registered_companies: {
            label: '平台已注册公司',
            fn: (c: CompanyAccount) => c.isRegistered,
            count: registerMembershipMetrics.value[0].count,
          },
          verified_companies: {
            label: '企业认证通过公司',
            fn: (c: CompanyAccount) => c.verificationStatus === 'verified',
            count: registerMembershipMetrics.value[1].count,
          },
          trial_active_companies: {
            label: '在期体验会员公司',
            fn: (c: CompanyAccount) => c.membershipState === '体验在期',
            count: registerMembershipMetrics.value[2].count,
          },
          paid_active_companies: {
            label: '在期付费会员公司',
            fn: (c: CompanyAccount) => c.membershipState.startsWith('付费在期'),
            count: registerMembershipMetrics.value[3].count,
          },
        }[key]
        drilldown.value = buildCompanyPayload(
          `${regMap.label}明细`,
          '提示：同一家公司可同时符合平台注册、认证通过与在期会员多项状态，各项独立统计。',
          `符合「${regMap.label}」条件的非禁联公司主档`,
          activeComps.filter(regMap.fn),
          regMap.count
        )
        return
      }

      case 'audit_rejected_notified':
      case 'audit_resubmitted_pending':
      case 'store_pending_audit': {
        const auditDefs = {
          audit_rejected_notified: {
            title: '企业认证驳回 · 销售已提醒补件名单',
            sub: '责任归属【销售催办】：请核查是否已把缺项清单同步客户并约定复查日期。',
            fn: (c: CompanyAccount) => c.verificationStatus === 'rejected_notified',
            cnt: auditBottlenecks.value[0]?.count ?? 0,
          },
          audit_resubmitted_pending: {
            title: '企业认证 · 客户已重交待平台复审名单',
            sub: '责任归属【平台审核岗】：销售补件任务已自动结案，需跳转现有 SUNSHINE 平台后台复审。',
            fn: (c: CompanyAccount) => c.verificationStatus === 'resubmitted_pending',
            cnt: auditBottlenecks.value[1]?.count ?? 0,
          },
          store_pending_audit: {
            title: '会员店铺待审核 / 审核驳回卡点名单',
            sub: '企业认证与店铺上线各自独立记录，开通付费会员后若店铺未过审将直接影响曝光与续费体验。',
            fn: (c: CompanyAccount) => c.storeStatus === 'pending_audit' || c.storeStatus === 'rejected',
            cnt: auditBottlenecks.value[2]?.count ?? 0,
          },
        }[key]
        drilldown.value = buildCompanyPayload(
          auditDefs.title,
          auditDefs.sub,
          '企业认证三态分离 & 店铺独立审核状态（审核审批流留在现有平台后台，点公司档案可直达审核链接）',
          activeComps.filter(auditDefs.fn),
          auditDefs.cnt
        )
        return
      }

      case 'tier_filter': {
        const tierVal = (options?.filterValue || 'Gold') as MembershipTier
        const row = tierBreakdown.value.find((t) => t.tier === tierVal)
        drilldown.value = buildCompanyPayload(
          `${TIER_LABEL[tierVal]?.label || tierVal} 客户明细`,
          '展示该等级企业的会员周期、权益使用余量、有效询盘/回复与到期状态。',
          `currentTier === "${tierVal}" 的公司主档`,
          activeComps.filter((c) => c.currentTier === tierVal),
          row?.companiesCount ?? 0
        )
        return
      }

      case 'source_filter': {
        const val = options?.filterValue || '展会'
        const matchedLeads = leads.filter(
          (l) =>
            l.source === val ||
            l.country === val ||
            l.interestedMaterial.includes(val) ||
            normalizeMaterialBucket([l.interestedMaterial]) === val
        )
        drilldown.value = {
          key,
          title: `来源/维度下钻：${val}（按个人线索）`,
          subtitle: '按首次来源统计线索人数，可点击下方按钮前往 05 线索库进一步建群邀约。',
          entityType: 'lead',
          formula: `首次来源/维度命中「${val}」的个人主档（单位：人）`,
          scaleDisplayCount: options?.overrideCount ?? matchedLeads.length,
          unitLabel: '人',
          leads: matchedLeads.length ? matchedLeads : leads,
          companies: [],
          overdueTasks: [],
          targetModule: '05-leads',
          targetCtaLabel: '前往 05 线索库按来源筛查',
        }
        return
      }

      case 'exhibition_filter': {
        const ex = options?.filterValue || ''
        const matched = activeComps.filter((c) =>
          c.exhibitionHistory.some((h) => h.includes(ex) || ex.includes(h.replace(/（.*?）/g, '').trim()))
        )
        drilldown.value = buildCompanyPayload(
          `展会专项明细：${ex || '展会来源企业'}`,
          '同一公司参加多场展会均保留历史记录；只有首次建档场次计入净新增公司数（PDF P11）。',
          '按展会接触历史匹配的非禁联公司主档',
          matched.length ? matched : activeComps.filter((c) => c.firstSource === '展会'),
          options?.overrideCount ?? matched.length
        )
        return
      }

      case 'trend_point': {
        drilldown.value = buildCompanyPayload(
          options?.customTitle || '期间新增企业与线索抽样明细',
          '总量取统计截止时点，新增量取所选期间首次建档时间（线索按人、公司按家分别计数）。',
          '所选周期节点内首次建档的客户主档',
          activeComps,
          options?.overrideCount ?? activeComps.length
        )
        return
      }

      default: {
        // 周报六率 & 商机管道统一穿透
        const kpi = weeklyOpsKpis.value.find((k) => k.drillKey === key)
        drilldown.value = buildCompanyPayload(
          options?.customTitle || (kpi ? `经营指标核查：${kpi.title}` : '商机管道与经营明细'),
          kpi
            ? `主管核查重点：${kpi.managerQuestion}（当前口径：${kpi.numerator} ${kpi.numeratorUnit} / ${kpi.denominator} ${kpi.denominatorUnit} = ${kpi.rateText}）`
            : '查看在途商机阶段、预估美金金额与待推进客户。',
          kpi?.formulaText || '公司名下活跃商机与会员周期实付口径',
          key === 'weekly_trial_activation' || key === 'weekly_trial_to_paid'
            ? activeComps.filter((c) => c.membershipState === '体验在期' || c.membershipPeriods.some((p) => p.grantType === 'gift_3m' || p.grantType === 'special_trial_6m'))
            : key === 'weekly_resubmit'
              ? activeComps.filter((c) => c.verificationStatus === 'rejected_notified' || c.verificationStatus === 'resubmitted_pending')
              : key === 'weekly_annual_renewal'
                ? activeComps.filter((c) => c.membershipState.startsWith('付费在期') || c.membershipState === '已过期未续')
                : activeComps,
          options?.overrideCount ?? (kpi ? kpi.denominator : activeComps.length),
          {
            highlightNote: kpi?.extraNote || kpi?.observationText,
          }
        )
      }
    }
  }

  function closeDrilldown() {
    drilldown.value = null
  }

  function jumpToTargetModule(payload: DrilldownPayload) {
    store.pushBusEvent(
      '02 数据看板',
      payload.targetModule === '06-customers'
        ? '06 公司客户'
        : payload.targetModule === '05-leads'
          ? '05 线索库'
          : '01 My工作台',
      store.currentUser.value.name,
      `从看板穿透「${payload.title}」进入业务库继续筛选/建群`
    )
    closeDrilldown()
    store.navigateToModule(payload.targetModule, undefined, payload.targetSubView)
    notifyToast(`已携带「${payload.title}」分析上下文跳转至目标模块！`, 'info')
  }

  function openCompanyProfileFromDashboard(companyId: string, sourceLabel?: string) {
    const comp = store.state.companies.find((c) => c.id === companyId)
    if (comp) {
      store.pushBusEvent(
        '02 数据看板',
        '06 公司客户',
        store.currentUser.value.name,
        `从看板${sourceLabel ? `「${sourceLabel}」` : ''}穿透查看「${comp.name}」360 档案`
      )
    }
    store.openCompanyDrawer(companyId)
  }

  // 当下钻抽屉切换「仅看近 30 天 0 有效沟通」或「占比分子/分母」时动态计算展示列表
  const displayedDrilldownCompanies = computed(() => {
    const p = drilldown.value
    if (!p) return []
    let list = p.companies
    if (p.supportsRatioSwitch && drilldownRatioScope.value === 'denominator') {
      list = filteredSandboxActiveCompanies.value
    }
    if (p.supportsZeroCommSubFilter && drilldownZeroCommOnly.value) {
      list = list.filter((c) => c.syncStatus !== 'anomaly' && c.effectiveCommCount30d === 0)
    }
    return list
  })

  return {
    store,
    dataMode,
    activeTab,
    trendGranularity,
    sourceDimension,
    salesPersonalOnly,
    filters,
    observation,
    showGlossaryModal,
    drilldown,
    drilldownZeroCommOnly,
    drilldownRatioScope,
    displayedDrilldownCompanies,
    isManagerView,
    isSalesView,
    isAuditorView,
    filterOptions,
    activeFilterCount,
    resetAllFilters,
    overviewMetrics,
    zeroComm30dCount,
    pendingExceptions,
    trendSeries,
    trendSummary,
    leadFirstSources,
    activeDistributionItems,
    exhibitionRoiRows,
    stageBreakdown,
    registerMembershipMetrics,
    fullChainNodes,
    auditBottlenecks,
    tierBreakdown,
    renewalBuckets,
    highValueRisks,
    weeklyOpsKpis,
    staffComparisonRows,
    dealPipelineRows,
    lostReasons,
    openDrilldown,
    closeDrilldown,
    jumpToTargetModule,
    openCompanyProfileFromDashboard,
  }
}
