/* ==========================================================================
   04 客户查重模块 — 局部业务类型定义
   严格隔离于 src/modules/04-dedup/ 目录内，不修改共享契约 src/shared/types.ts
   ========================================================================== */

export type DedupTabKey =
  | 'search'
  | 'import'
  | 'verify'
  | 'exhibition'
  | 'merge'
  | 'blacklist'

// 04-1 七类查询类型
export type QueryFieldType =
  | 'all'
  | 'company'
  | 'email'
  | 'email_domain'
  | 'name'
  | 'phone'
  | 'social'

export interface MatchedFieldTag {
  field: Exclude<QueryFieldType, 'all'> | 'code' | 'shadow_code'
  label: string
  snippet: string
}

export interface DedupSearchHit {
  uid: string
  recordType: 'company' | 'lead'
  recordId: string
  code: string
  companyId?: string
  companyName: string
  contactName: string
  contactTitle?: string
  email: string
  emailDomain: string
  phone: string
  whatsapp: string
  socialMedia: string
  website: string
  country: string
  firstSource: '展会' | '官网' | '社媒' | '公开名录'
  firstExhibitionLabel?: string
  ownerName: string | null
  isMasked: boolean
  isBlacklisted: boolean
  mailStatus: 'deliverable' | 'unsubscribed' | 'bounced' | 'missing'
  matchedFields: MatchedFieldTag[]
  shadowMergedNote?: string
}

// 04-2 录入与导入查重
export interface RawImportRow {
  rowNo: number
  rawCompanyName: string
  rawWebsite: string
  rawContactName: string
  rawTitle: string
  rawEmail: string
  rawPhone: string
  rawWhatsapp: string
  rawSocial: string
  rawCountry: string
  rawSource: '展会' | '官网' | '社媒' | '公开名录'
  exhibitionName?: string
}

export interface NormalizedImportFields {
  companyCoreName: string
  rootDomain: string
  email: string
  emailDomain: string
  phone: string
  whatsapp: string
  social: string
  isPublicMail: boolean
  isGenericSharedMail: boolean
}

export type ImportVerdictStatus =
  | 'new_clean'
  | 'suspected_duplicate'
  | 'blacklist_blocked'
  | 'invalid_row'

export interface ImportEvaluatedRow {
  id: string
  raw: RawImportRow
  normalized: NormalizedImportFields
  verdict: ImportVerdictStatus
  reasons: string[]
  matchedCompanyId?: string
  matchedCompanyName?: string
  matchedLeadId?: string
  matchedLeadCode?: string
  hasPersonalUnsubscribeWarning?: boolean
  sentToVerifyQueue?: boolean
  importedAsNew?: boolean
}

export interface ImportBatchReport {
  batchId: string
  batchName: string
  importedAt: string
  operator: string
  sourceChannel: string
  rows: ImportEvaluatedRow[]
}

// 04-3 重复记录核实
export type DuplicateRelationSignal =
  | 'exact_email_or_phone'
  | 'shared_mailbox_or_domain_only'
  | 'normalized_company_match'
  | 'parent_subsidiary_hint'

export type DuplicateResolutionType =
  | 'pending'
  | 'merge_same_person'
  | 'append_company_contact'
  | 'separate_group_entity'
  | 'confirmed_not_duplicate'

export interface DuplicateVerifyCandidate {
  id: string
  createdAt: string
  sourceBatchLabel: string
  signalType: DuplicateRelationSignal
  signalBadge: string
  cautionNotice: string
  incoming: {
    recordKind: 'lead' | 'business_card' | 'import_row'
    tempCode: string
    personName: string
    title: string
    companyName: string
    country: string
    email: string
    phone: string
    whatsapp?: string
    website?: string
    source: '展会' | '官网' | '社媒' | '公开名录'
    exhibitionName?: string
    note: string
  }
  existing: {
    recordType: 'company' | 'lead'
    companyId?: string
    leadId?: string
    code: string
    companyName: string
    contactName: string
    email: string
    phone: string
    ownerName: string | null
    firstSource: '展会' | '官网' | '社媒' | '公开名录'
  }
  resolution: DuplicateResolutionType
  resolvedBy?: string
  resolvedAt?: string
  resolutionSummary?: string
  linkedMergeCaseId?: string
}

// 04-4 跨展会识别
export interface ExhibitionSession {
  id: string
  name: string
  city: string
  dateRange: string
  year: number
  ownerTeam: string
}

export interface ExhibitionTouchRecord {
  id: string
  sessionId: string
  sessionName: string
  touchedAt: string
  receptionist: string
  companyId: string
  companyCode: string
  companyName: string
  country: string
  cardContactName: string
  cardContactTitle: string
  cardContactEmail: string
  isNewContactAdded: boolean
  isFirstArchiveSession: boolean // true = 首次建档场次（计入净新增公司数）；false = 老客户重复参展（保留接触记录，不重复计入净新增）
  lockedFirstSource: string
  note: string
}

// 04-5 合并与纠错
export interface MergeFieldOption {
  fieldKey: string
  fieldLabel: string
  masterValue: string
  duplicateValue: string
  lockedToMaster?: boolean
  selected: 'master' | 'duplicate'
  lockReason?: string
}

export interface PendingMergeCase {
  id: string
  targetKind: 'company' | 'lead'
  title: string
  createdAt: string
  status: 'pending' | 'merged'
  masterId: string
  masterCode: string
  masterName: string
  duplicateId: string
  duplicateCode: string
  duplicateName: string
  duplicateOwnerName: string | null
  duplicateFirstSource: '展会' | '官网' | '社媒' | '公开名录'
  migratePreview: {
    timelineCount: number
    openTaskCount: number
    contactCount: number
    exhibitionCount: number
  }
  fields: MergeFieldOption[]
  mergedAt?: string
  mergedBy?: string
  mergedSummary?: string
}

export interface MergeAuditLog {
  id: string
  mergedAt: string
  operator: string
  targetKind: 'company' | 'lead'
  masterId: string
  masterCode: string
  masterName: string
  duplicateCode: string
  duplicateName: string
  migratedTimelineCount: number
  migratedTaskCount: number
  migratedContactsCount: number
  fieldResolutions: string[]
  note: string
}

export interface ShadowCodeMapping {
  oldCode: string
  oldName: string
  targetKind: 'company' | 'lead'
  masterId: string
  masterCode: string
  masterName: string
  mergedAt: string
  operator: string
}

// 04-6 黑名单拦截与风控审批
export interface PersonalUnsubscribeRecord {
  id: string
  channel: 'email' | 'phone_whatsapp'
  value: string
  contactName: string
  companyId?: string
  companyName: string
  reason: string
  recordedAt: string
  recordedBy: string
  scopeNote: string
}

export interface BlacklistRiskTicket {
  id: string
  companyId: string
  companyCode: string
  companyName: string
  country: string
  actionType: 'apply_blacklist' | 'lift_blacklist'
  riskCategory: '平台欺诈/虚假单证' | '恶意违约/收款不发货' | '合规制裁/高危禁联' | '风控核实误判解除'
  evidenceRef: string
  evidenceDetail: string
  submittedBy: string
  submittedAt: string
  status: 'pending_supervisor' | 'approved' | 'rejected'
  reviewedBy?: string
  reviewedAt?: string
  reviewComment?: string
}

export interface InterceptAuditEvent {
  id: string
  checkedAt: string
  scenario: '批量导入' | '客群营销发送' | '公海认领流转'
  targetLabel: string
  targetEmail?: string
  result: 'blocked_enterprise' | 'excluded_personal_unsub' | 'allowed'
  detail: string
  operator: string
}
