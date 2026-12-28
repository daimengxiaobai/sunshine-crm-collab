import type {
  CompanyAccount,
  CompanyType,
  CreditGrade,
  FollowUpStage,
  MembershipTier,
  SharedCrmTask,
  SharedLeadSummary,
} from '../../shared/types'

export type DashboardDataMode = 'panorama' | 'sandbox'

export type DashboardSubTab = 'overview' | 'growth' | 'follow_convert' | 'weekly_ops'

export type TrendGranularity = 'day' | 'week' | 'month'

export type SourceDimension = 'source' | 'country' | 'material' | 'companyType'

export type DateRangePreset = '7d' | '30d' | '90d' | 'custom'

export interface DashboardFilterState {
  dateRange: DateRangePreset
  cutoffDate: string
  department: string
  ownerName: string
  country: string
  source: string
  exhibition: string
  material: string
  companyType: string
  segmentId: string
}

export interface ObservationConfig {
  activationWindowDays: 7 | 14 | 30
  renewalWindowDays: 30 | 60 | 90
  firstResponseSlaHours: 4 | 12 | 24
}

export interface TrendPoint {
  key: string
  label: string
  leads: number
  companies: number
  prevLeads: number
  prevCompanies: number
}

export interface DistributionItem {
  key: string
  label: string
  leadsCount: number
  companiesCount: number
  leadsShare: string
  companiesShare: string
  color: string
  extraHint?: string
}

export interface ExhibitionRoiRow {
  exhibition: string
  period: string
  location: string
  cardsCollectedPersons: number
  totalCompaniesTouched: number
  netNewCompanies: number
  repeatContactCompanies: number
  registeredCompanies: number
  paidConvertedCompanies: number
  conversionRate: string
}

export interface FollowUpStageItem {
  stage: FollowUpStage
  label: string
  count: number
  shareText: string
  ratioPercent: number
  color: string
  desc: string
}

export interface PendingExceptionItem {
  key: 'pending_first' | 'overdue' | 'no_next_step' | 'pending_reply' | 'expiring_soon'
  label: string
  count: number
  tone: 'default' | 'brand' | 'warning' | 'danger' | 'teal'
  hint: string
}

export interface RegisterMembershipMetric {
  key: 'registered' | 'verified' | 'trial_active' | 'paid_active'
  label: string
  count: number
  subHint: string
  tone: 'teal' | 'brand' | 'info'
}

export interface TierBreakdownRow {
  tier: MembershipTier
  tierLabel: string
  companiesCount: number
  paidAnnualCount: number
  trialOrGiftCount: number
  secondGiftCount: number
  avgQuotaUsageText: string
  effectiveRepliesAvg: string
  renewedOrConvertedRate: string
  badgeClass: string
}

export interface FullChainNode {
  key: string
  label: string
  count: number
  subText: string
  tone: 'teal' | 'brand' | 'warning' | 'danger' | 'neutral'
  drillKey: DrilldownMetricKey
}

export interface AuditBottleneckItem {
  key: string
  category: '企业认证' | '店铺上线'
  label: string
  count: number
  responsibility: '销售催办' | '平台审核岗' | '客户待建' | '已完成'
  tone: 'danger' | 'warning' | 'teal' | 'neutral'
  drillKey: DrilldownMetricKey
}

export interface WeeklyKpiItem {
  key:
    | 'first_response'
    | 'no_next_step'
    | 'resubmit_rate'
    | 'trial_activation'
    | 'trial_to_paid'
    | 'annual_renewal'
  group: '销售执行' | '客户使用' | '付费结果'
  title: string
  rateText: string
  numerator: number
  denominator: number
  numeratorUnit: string
  denominatorUnit: string
  deltaText: string
  deltaPositive: boolean
  isLowerBetter?: boolean
  observationText: string
  formulaText: string
  managerQuestion: string
  extraNote?: string
  drillKey: DrilldownMetricKey
}

export interface StaffComparisonRow {
  staffName: string
  department: string
  roleLabel: string
  activeCompanies: number
  followingCompanies: number
  overdueCompanies: number
  firstResponseRate: string
  noNextStepRate: string
  resubmitRate: string
  trialActivationRate: string
  trialToPaidRate: string
  annualRenewalRate: string
  pipelineUsd: number
}

export interface DealPipelineStageRow {
  stage: string
  dealsCount: number
  companiesCount: number
  estimatedUsd: number
  sharePercent: number
  color: string
}

export interface LostReasonItem {
  reason: string
  count: number
  shareText: string
}

export interface HighValueRiskItem {
  companyId: string
  companyName: string
  country: string
  ownerName: string
  tier: MembershipTier
  creditGrade: CreditGrade
  daysToExpire: number | null
  riskTags: string[]
  activityLevel: string
  lastEffectiveCommAt: string | null
  actionHint: string
}

export interface RenewalHorizonBucket {
  key: 'd30' | 'd60' | 'd90' | 'expired'
  label: string
  companiesCount: number
  zeroCommCount: number
  estimatedUsd: number
  tone: 'danger' | 'warning' | 'info' | 'neutral'
  drillKey: DrilldownMetricKey
}

export type DrilldownMetricKey =
  | 'total_leads'
  | 'total_companies'
  | 'blacklisted_companies'
  | 'sync_anomaly_companies'
  | 'following_companies'
  | 'overdue_companies'
  | 'expiring_paid'
  | 'expiring_zero_comm'
  | 'pending_first'
  | 'paused_companies'
  | 'closed_companies'
  | 'public_pool_companies'
  | 'no_next_step'
  | 'pending_reply'
  | 'zero_comm_30d'
  | 'registered_companies'
  | 'verified_companies'
  | 'trial_active_companies'
  | 'paid_active_companies'
  | 'audit_rejected_notified'
  | 'audit_resubmitted_pending'
  | 'store_pending_audit'
  | 'weekly_first_response'
  | 'weekly_resubmit'
  | 'weekly_trial_activation'
  | 'weekly_trial_to_paid'
  | 'weekly_annual_renewal'
  | 'deal_pipeline'
  | 'source_filter'
  | 'tier_filter'
  | 'exhibition_filter'
  | 'trend_point'

export interface DrilldownPayload {
  key: DrilldownMetricKey
  title: string
  subtitle: string
  entityType: 'lead' | 'company' | 'overdue_task'
  formula: string
  scaleDisplayCount: number
  unitLabel: '人' | '家' | '项'
  supportsZeroCommSubFilter?: boolean
  supportsRatioSwitch?: boolean
  ratioNumeratorLabel?: string
  ratioDenominatorLabel?: string
  leads: SharedLeadSummary[]
  companies: CompanyAccount[]
  overdueTasks: (SharedCrmTask & { overdueDays: number; company?: CompanyAccount })[]
  targetModule: '05-leads' | '06-customers' | '01-workbench'
  targetSubView?: 'directory' | 'segment_builder' | 'my_segments'
  targetCtaLabel: string
  highlightNote?: string
}

export interface FilterOptionsCatalog {
  departments: string[]
  owners: string[]
  countries: string[]
  sources: string[]
  exhibitions: string[]
  materials: string[]
  companyTypes: CompanyType[]
}
