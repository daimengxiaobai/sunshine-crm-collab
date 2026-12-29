import type {
  CompanyAccount,
  CompanyContact,
  CompanySegment,
  SharedCrmTask,
  SharedLeadSummary,
} from '../types'

function formatIsoShort(iso?: string | null): string | null {
  if (!iso) return null
  return iso.replace('T', ' ').slice(0, 16)
}

export function mapLeadDtoToSummary(dto: any): SharedLeadSummary {
  return {
    id: dto.id,
    leadCode: dto.leadCode,
    name: dto.name,
    companyName: dto.companyName,
    title: dto.title || '采购负责人',
    country: dto.country || '',
    interestedMaterial: dto.interestedMaterial || '',
    registerStatus: dto.registerStatus === '已注册' ? '已注册' : '未注册',
    source: (dto.source as SharedLeadSummary['source']) || '展会',
    ownerName: dto.ownerName ?? null,
    mailStatus: (dto.mailStatus as SharedLeadSummary['mailStatus']) || '可发送',
    convertedCompanyId: dto.convertedCompanyId ?? undefined,
    createdAt: (dto.createTime || '').slice(0, 10) || '2026-12-29',
  }
}

export function mapTaskDtoToShared(dto: any): SharedCrmTask {
  return {
    id: dto.id,
    targetType: dto.targetType === 'lead' ? 'lead' : 'company',
    targetId: dto.targetId,
    targetName: dto.targetName || '',
    contactName: dto.contactName || '',
    taskCategory: (dto.taskCategory as SharedCrmTask['taskCategory']) || '常规跟进',
    title: dto.title || '',
    dueDate: dto.dueDate || '',
    dueTime: dto.dueTime || '10:00',
    ownerName: dto.ownerName || '',
    status: dto.status === 'completed' ? 'completed' : dto.status === 'overdue' ? 'overdue' : 'pending',
    sourceSegmentId: dto.sourceSegmentId ?? undefined,
    note: dto.note || '',
    rescheduleHistory: Array.isArray(dto.rescheduleHistory) ? dto.rescheduleHistory : undefined,
  }
}

export function mapContactDto(ct: any): CompanyContact {
  return {
    id: ct.id,
    leadCode: ct.leadCode ?? undefined,
    name: ct.name,
    title: ct.title || '',
    isPrimary: Boolean(ct.isPrimary),
    email: ct.email || '',
    phone: ct.phone || '',
    whatsapp: ct.whatsapp ?? undefined,
    platformAccount: ct.platformAccount ?? undefined,
    mailStatus: (ct.mailStatus as CompanyContact['mailStatus']) || 'deliverable',
    employmentStatus: ct.employmentStatus === 'left' ? 'left' : 'active',
    tenureStart: ct.tenureStart || '2026-01',
    tenureEnd: ct.tenureEnd ?? undefined,
  }
}

export function mapCompanyDtoToAccount(dto: any, existing?: CompanyAccount): CompanyAccount {
  const primaryList = dto.primaryContact ? [mapContactDto(dto.primaryContact)] : []
  const contacts = existing?.contacts?.length ? existing.contacts : primaryList

  return {
    id: dto.id,
    companyCode: dto.companyCode,
    name: dto.name,
    country: dto.country || '',
    city: dto.city || '-',
    companyType: dto.companyType || '采购商 (Buyer)',
    mainMaterials: Array.isArray(dto.mainMaterials) ? dto.mainMaterials : ['废铜'],
    website: dto.website || '-',
    address: existing?.address || `${dto.city || ''} ${dto.country || ''}`.trim(),
    firstSource: dto.firstSource || '展会',
    exhibitionHistory: existing?.exhibitionHistory || [],
    createdAt: (dto.createTime || '').slice(0, 10) || '2026-12-29',
    ownerName: dto.ownerName ?? null,
    department: dto.department || '国际业务一部',
    followUpStage: dto.followUpStage || 'pending_first',
    isBlacklisted: Boolean(dto.isBlacklisted),
    blacklistReason: dto.blacklistReason ?? undefined,
    followUpCount: dto.followUpCount ?? 0,
    lastContactAt: formatIsoShort(dto.lastContactAt),
    lastEffectiveCommAt: formatIsoShort(dto.lastEffectiveCommAt),
    effectiveCommCount30d: dto.effectiveCommCount30d ?? 0,
    currentObstacle: dto.currentObstacle ?? undefined,
    isRegistered: Boolean(dto.isRegistered),
    profileCompleteness: dto.profileCompleteness ?? 60,
    verificationStatus: dto.verificationStatus || 'unsubmitted',
    verificationVersionNote: existing?.verificationVersionNote || '已同步后端认证状态',
    platformAuditUrl: existing?.platformAuditUrl || `https://admin.sunshinescrap.com/audit/enterprise/${dto.companyCode}`,
    storeStatus: dto.storeStatus || 'not_created',
    storeAuditNote: existing?.storeAuditNote || '店铺状态由后端同步',
    currentTier: dto.currentTier || 'None',
    membershipState: dto.membershipState || '未注册',
    membershipExpireDate: dto.membershipExpireDate ? String(dto.membershipExpireDate).slice(0, 10) : null,
    daysToExpire: dto.daysToExpire ?? null,
    syncStatus: dto.syncStatus === 'anomaly' ? 'anomaly' : 'normal',
    contacts,
    relatedCompanies: existing?.relatedCompanies || [],
    sunshineLeadsPosts: existing?.sunshineLeadsPosts || [],
    marketInteractions: existing?.marketInteractions || [],
    browsingInterests: existing?.browsingInterests || {
      searchKeywords: [],
      priceSubscriptions: [],
      newsTopics: [],
      lastActiveAt: null,
    },
    membershipPeriods: existing?.membershipPeriods || [],
    deals: existing?.deals || [],
    aiCredit: existing?.aiCredit || {
      suggestedGrade: dto.confirmedCreditGrade || 'Unrated',
      confirmedGrade: dto.confirmedCreditGrade || 'Unrated',
      platformActivityLevel: dto.syncStatus === 'anomaly' ? '同步异常待核实' : '中度活跃',
      paymentIntentLevel: '观望比价',
      companyScale: '已连接后端数据库档案',
      importExportRecords: '-',
      newsAndCompliance: dto.isBlacklisted ? '命中黑名单禁联' : '正常',
      evidenceSources: ['MySQL 8 后端档案'],
      currentObstacleAnalysis: dto.currentObstacle || '暂无障碍记录',
      suggestedTopics: ['发送 SUNSHINE 每日废料行情'],
      englishReplyDraft: `Hi team at ${dto.name}, following up from SUNSHINE CRM.`,
    },
  }
}

export function mapSegmentDtoToCompanySegment(dto: any): CompanySegment {
  return {
    id: dto.id,
    name: dto.name,
    segmentType: dto.segmentType === 'static' ? 'static' : 'dynamic',
    matchLogic: dto.matchLogic === 'any' ? 'any' : 'all',
    conditions: (dto.conditions || []).map((c: any, idx: number) => ({
      id: `sc-${idx}`,
      field: c.field,
      operator: c.operator,
      value: c.value,
    })),
    staticCompanyIds: Array.isArray(dto.staticTargetIds) ? dto.staticTargetIds : [],
    visibility: dto.visibility === '本人可见' ? '本人可见' : '授权团队',
    ownerName: dto.ownerName || '',
    recipientRule: '默认主联系人',
    createdAt: formatIsoShort(dto.createTime) || '',
    updatedAt: formatIsoShort(dto.updateTime) || '',
    batches: (dto.batches || []).map((b: any) => ({
      batchId: b.batchId,
      executedAt: formatIsoShort(b.executedAt) || '',
      actionType: b.actionType,
      snapshotCount: b.snapshotCount ?? 0,
      deliverableMailCount: b.deliverableMailCount ?? 0,
      sentMailCount: b.sentMailCount ?? 0,
      deliveredCount: b.deliveredCount ?? 0,
      bouncedCount: b.bouncedCount ?? 0,
      repliedCount: b.repliedCount ?? 0,
      newTasksCreated: b.newTasksCreated ?? 0,
      existingTasksReused: b.existingTasksReused ?? 0,
      completedFollowUps: 0,
      overdueFollowUps: 0,
      renewedOrConvertedCount: b.convertedCount ?? 0,
      nextStepAdvice: b.nextStepAdvice || '',
      snapshotCompanyIds: [],
    })),
  }
}
