/* ==========================================================================
   04 客户查重模块 — 局部业务状态与跨模块联动引擎
   通过 useCrmStore() 真实读写共享公司档案、线索库、时间线、任务池与跨模块总线
   ========================================================================== */

import { computed, reactive, ref } from 'vue'
import {
  formatNowTimestamp,
  notifyToast,
  shouldMaskCompanyForUser,
  useCrmStore,
} from '../../shared/crmSharedStore'
import type { CompanyAccount } from '../../shared/types'
import type {
  BlacklistRiskTicket,
  DedupSearchHit,
  DuplicateVerifyCandidate,
  ExhibitionSession,
  ExhibitionTouchRecord,
  ImportBatchReport,
  InterceptAuditEvent,
  MatchedFieldTag,
  MergeAuditLog,
  PendingMergeCase,
  PersonalUnsubscribeRecord,
  QueryFieldType,
  RawImportRow,
  ShadowCodeMapping,
} from './dedupTypes'
import {
  evaluateImportRow,
  extractEmailDomain,
  normalizeCompanyName,
  normalizeDomain,
  normalizeEmail,
  normalizePhoneOrWa,
  normalizeSocialHandle,
  shouldMaskLeadForUser,
} from './dedupUtils'
import {
  INITIAL_BLACKLIST_TICKETS,
  INITIAL_DUPLICATE_CANDIDATES,
  INITIAL_EXHIBITION_SESSIONS,
  INITIAL_EXHIBITION_TOUCHES,
  INITIAL_IMPORT_BATCH_SPECS,
  INITIAL_INTERCEPT_LOGS,
  INITIAL_MERGE_AUDIT_LOGS,
  INITIAL_PENDING_MERGE_CASES,
  INITIAL_PERSONAL_UNSUBSCRIBES,
  INITIAL_SHADOW_CODE_MAPPINGS,
  LEAD_CONTACT_EXTRA,
} from './localMock'

function deepClone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T
}

const initialized = ref(false)

const dedupState = reactive<{
  leadContactExtra: Record<string, { email: string; phone: string; whatsapp: string; social: string; website: string }>
  importBatches: ImportBatchReport[]
  verifyCandidates: DuplicateVerifyCandidate[]
  exhibitionSessions: ExhibitionSession[]
  exhibitionTouches: ExhibitionTouchRecord[]
  pendingMergeCases: PendingMergeCase[]
  mergeAuditLogs: MergeAuditLog[]
  shadowCodeMappings: ShadowCodeMapping[]
  personalUnsubscribes: PersonalUnsubscribeRecord[]
  blacklistTickets: BlacklistRiskTicket[]
  interceptLogs: InterceptAuditEvent[]
}>({
  leadContactExtra: deepClone(LEAD_CONTACT_EXTRA),
  importBatches: [],
  verifyCandidates: deepClone(INITIAL_DUPLICATE_CANDIDATES),
  exhibitionSessions: deepClone(INITIAL_EXHIBITION_SESSIONS),
  exhibitionTouches: deepClone(INITIAL_EXHIBITION_TOUCHES),
  pendingMergeCases: deepClone(INITIAL_PENDING_MERGE_CASES),
  mergeAuditLogs: deepClone(INITIAL_MERGE_AUDIT_LOGS),
  shadowCodeMappings: deepClone(INITIAL_SHADOW_CODE_MAPPINGS),
  personalUnsubscribes: deepClone(INITIAL_PERSONAL_UNSUBSCRIBES),
  blacklistTickets: deepClone(INITIAL_BLACKLIST_TICKETS),
  interceptLogs: deepClone(INITIAL_INTERCEPT_LOGS),
})

export function useDedupStore() {
  const crm = useCrmStore()

  // 首次初始化时用当前共享库数据计算预置导入批次报告
  if (!initialized.value) {
    initialized.value = true
    dedupState.importBatches = INITIAL_IMPORT_BATCH_SPECS.map((spec) => ({
      batchId: spec.batchId,
      batchName: spec.batchName,
      importedAt: spec.importedAt,
      operator: spec.operator,
      sourceChannel: spec.sourceChannel,
      rows: spec.rawRows.map((row) =>
        evaluateImportRow(
          row,
          crm.state.companies,
          crm.state.leads,
          dedupState.leadContactExtra,
          dedupState.personalUnsubscribes,
          spec.batchId
        )
      ),
    }))
  }

  // 权限辅助：主管复核（组长/总经理/审核岗/管理员）；解除整企禁联仅限授权管理员（admin 或 平台管理负责人刘刚）
  const canSupervisorReview = computed(() => {
    const r = crm.currentUser.value.role
    return r === 'manager' || r === 'admin' || r === 'auditor'
  })

  const canAdminLiftBlacklist = computed(() => {
    const u = crm.currentUser.value
    return u.role === 'admin' || u.id === 'staff-liu'
  })

  const isAuditor = computed(() => crm.currentUser.value.role === 'auditor')

  // ========================================================================
  // 04-1 七类查询：同时检索 05 线索库与 06 公司客户 + 已合并旧编号反查
  // ========================================================================
  function runSevenWaySearch(rawQuery: string, fieldType: QueryFieldType): {
    companyHits: DedupSearchHit[]
    leadHits: DedupSearchHit[]
    shadowCodeHit: ShadowCodeMapping | null
  } {
    const q = rawQuery.trim()
    const qLower = q.toLowerCase()
    const qCore = normalizeCompanyName(q)
    const qDigits = q.replace(/\D/g, '')
    const qDomain = qLower.replace(/^@/, '').replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0]

    const shadowCodeHit =
      q.length >= 4
        ? dedupState.shadowCodeMappings.find(
            (m) =>
              m.oldCode.toLowerCase().includes(qLower) ||
              m.oldName.toLowerCase().includes(qLower)
          ) || null
        : null

    const companyHits: DedupSearchHit[] = []
    const leadHits: DedupSearchHit[] = []

    // 1. 检索 06 公司客户（按公司主档 + 联系人全字段扫描）
    crm.state.companies.forEach((comp) => {
      const masked = shouldMaskCompanyForUser(comp, crm.currentUser.value)
      const compDomain = normalizeDomain(comp.website)
      const compCore = normalizeCompanyName(comp.name)
      const compSocial = normalizeSocialHandle(comp.socialMedia || '')
      const matchedFields: MatchedFieldTag[] = []

      const shadowMatch = dedupState.shadowCodeMappings.find(
        (m) => m.masterId === comp.id && qLower && m.oldCode.toLowerCase().includes(qLower)
      )
      if (shadowMatch) {
        matchedFields.push({
          field: 'shadow_code',
          label: '合并旧编号命中',
          snippet: `${shadowMatch.oldCode} → 主档 ${comp.companyCode}`,
        })
      }

      if (!q) {
        // 无输入时展示全部活跃索引概览
        const primary = comp.contacts.find((c) => c.isPrimary) || comp.contacts[0]
        companyHits.push({
          uid: `comp-${comp.id}`,
          recordType: 'company',
          recordId: comp.id,
          code: comp.companyCode,
          companyId: comp.id,
          companyName: comp.name,
          contactName: primary?.name || '—',
          contactTitle: primary?.title,
          email: primary?.email || '',
          emailDomain: extractEmailDomain(primary?.email || '') || compDomain,
          phone: primary?.phone || '',
          whatsapp: primary?.whatsapp || '',
          socialMedia: comp.socialMedia || '',
          website: comp.website,
          country: comp.country,
          firstSource: comp.firstSource,
          firstExhibitionLabel: comp.exhibitionHistory[0],
          ownerName: comp.ownerName,
          isMasked: masked,
          isBlacklisted: comp.isBlacklisted,
          mailStatus: primary?.mailStatus || 'missing',
          matchedFields: [{ field: 'company', label: '全库索引', snippet: comp.companyCode }],
        })
        return
      }

      const checkCompany = fieldType === 'all' || fieldType === 'company'
      const checkEmail = fieldType === 'all' || fieldType === 'email'
      const checkDomain = fieldType === 'all' || fieldType === 'email_domain'
      const checkName = fieldType === 'all' || fieldType === 'name'
      const checkPhone = fieldType === 'all' || fieldType === 'phone'
      const checkSocial = fieldType === 'all' || fieldType === 'social'

      if (checkCompany) {
        if (
          comp.name.toLowerCase().includes(qLower) ||
          comp.companyCode.toLowerCase().includes(qLower) ||
          (qCore.length >= 3 && compCore.includes(qCore))
        ) {
          matchedFields.push({ field: 'company', label: '公司名命中', snippet: comp.name })
        }
      }

      if (checkSocial && compSocial && compSocial.includes(qLower)) {
        matchedFields.push({ field: 'social', label: '社媒命中', snippet: comp.socialMedia || '' })
      }

      if (checkDomain && qDomain.length >= 2 && compDomain && compDomain.includes(qDomain)) {
        matchedFields.push({ field: 'email_domain', label: '官网/邮箱后缀命中', snippet: compDomain })
      }

      let highlightedContact = comp.contacts.find((c) => c.isPrimary) || comp.contacts[0]
      for (const ct of comp.contacts) {
        const ctEmail = normalizeEmail(ct.email)
        const ctDomain = extractEmailDomain(ctEmail)
        const ctPhoneDigits = (ct.phone || '').replace(/\D/g, '')
        const ctWaDigits = (ct.whatsapp || '').replace(/\D/g, '')
        let ctHit = false

        if (checkEmail && ctEmail && ctEmail.includes(qLower)) {
          matchedFields.push({
            field: 'email',
            label: '邮箱命中',
            snippet: masked ? `${ctEmail.slice(0, 2)}***@${ctDomain}` : ctEmail,
          })
          ctHit = true
        }
        if (checkDomain && qDomain.length >= 2 && ctDomain && ctDomain.includes(qDomain)) {
          if (!matchedFields.some((m) => m.field === 'email_domain')) {
            matchedFields.push({ field: 'email_domain', label: '邮箱后缀命中', snippet: `@${ctDomain}` })
          }
          ctHit = true
        }
        if (checkName && ct.name.toLowerCase().includes(qLower)) {
          matchedFields.push({ field: 'name', label: '姓名命中', snippet: ct.name })
          ctHit = true
        }
        if (
          checkPhone &&
          qDigits.length >= 3 &&
          (ctPhoneDigits.includes(qDigits) || ctWaDigits.includes(qDigits))
        ) {
          matchedFields.push({
            field: 'phone',
            label: '电话/WhatsApp 命中',
            snippet: masked ? '已脱敏保护（匹配后段号）' : ct.phone || ct.whatsapp || '',
          })
          ctHit = true
        }
        if (
          checkSocial &&
          ct.whatsapp &&
          (ct.whatsapp.toLowerCase().includes(qLower) ||
            (qLower.includes('whatsapp') && Boolean(ct.whatsapp)))
        ) {
          if (!matchedFields.some((m) => m.field === 'social')) {
            matchedFields.push({ field: 'social', label: 'WhatsApp/社媒命中', snippet: masked ? 'WhatsApp（脱敏）' : ct.whatsapp })
          }
          ctHit = true
        }

        if (ctHit) highlightedContact = ct
      }

      if (matchedFields.length > 0) {
        companyHits.push({
          uid: `comp-${comp.id}`,
          recordType: 'company',
          recordId: comp.id,
          code: comp.companyCode,
          companyId: comp.id,
          companyName: comp.name,
          contactName: highlightedContact?.name || '—',
          contactTitle: highlightedContact?.title,
          email: highlightedContact?.email || '',
          emailDomain: extractEmailDomain(highlightedContact?.email || '') || compDomain,
          phone: highlightedContact?.phone || '',
          whatsapp: highlightedContact?.whatsapp || '',
          socialMedia: comp.socialMedia || (highlightedContact?.whatsapp ? `WhatsApp: ${highlightedContact.whatsapp}` : ''),
          website: comp.website,
          country: comp.country,
          firstSource: comp.firstSource,
          firstExhibitionLabel: comp.exhibitionHistory[0],
          ownerName: comp.ownerName,
          isMasked: masked,
          isBlacklisted: comp.isBlacklisted,
          mailStatus: highlightedContact?.mailStatus || 'missing',
          matchedFields,
          shadowMergedNote: shadowMatch ? `含已合并副本原编号 ${shadowMatch.oldCode}` : undefined,
        })
      }
    })

    // 2. 检索 05 线索库（按个人主档扫描）
    crm.state.leads.forEach((lead) => {
      const masked = shouldMaskLeadForUser(lead, crm.currentUser.value)
      const extra = dedupState.leadContactExtra[lead.id] || {
        email: '',
        phone: '',
        whatsapp: '',
        social: '',
        website: '',
      }
      const leadEmail = normalizeEmail(extra.email)
      const leadDomain = extractEmailDomain(leadEmail) || normalizeDomain(extra.website)
      const leadPhoneDigits = (extra.phone || '').replace(/\D/g, '')
      const leadWaDigits = (extra.whatsapp || '').replace(/\D/g, '')
      const leadCore = normalizeCompanyName(lead.companyName)
      const matchedFields: MatchedFieldTag[] = []

      const linkedComp = lead.convertedCompanyId
        ? crm.state.companies.find((c) => c.id === lead.convertedCompanyId)
        : undefined

      if (!q) {
        leadHits.push({
          uid: `lead-${lead.id}`,
          recordType: 'lead',
          recordId: lead.id,
          code: lead.leadCode,
          companyId: lead.convertedCompanyId,
          companyName: lead.companyName,
          contactName: lead.name,
          contactTitle: lead.title,
          email: leadEmail,
          emailDomain: leadDomain,
          phone: extra.phone,
          whatsapp: extra.whatsapp,
          socialMedia: extra.social,
          website: extra.website,
          country: lead.country,
          firstSource: lead.source,
          ownerName: lead.ownerName,
          isMasked: masked,
          isBlacklisted: Boolean(linkedComp?.isBlacklisted),
          mailStatus:
            lead.mailStatus === '已退订'
              ? 'unsubscribed'
              : lead.mailStatus === '退信'
                ? 'bounced'
                : leadEmail
                  ? 'deliverable'
                  : 'missing',
          matchedFields: [{ field: 'name', label: '全库索引', snippet: lead.leadCode }],
        })
        return
      }

      const checkCompany = fieldType === 'all' || fieldType === 'company'
      const checkEmail = fieldType === 'all' || fieldType === 'email'
      const checkDomain = fieldType === 'all' || fieldType === 'email_domain'
      const checkName = fieldType === 'all' || fieldType === 'name'
      const checkPhone = fieldType === 'all' || fieldType === 'phone'
      const checkSocial = fieldType === 'all' || fieldType === 'social'

      if (
        checkCompany &&
        (lead.companyName.toLowerCase().includes(qLower) ||
          lead.leadCode.toLowerCase().includes(qLower) ||
          (qCore.length >= 3 && leadCore.includes(qCore)))
      ) {
        matchedFields.push({ field: 'company', label: '公司名命中', snippet: lead.companyName })
      }
      if (checkEmail && leadEmail && leadEmail.includes(qLower)) {
        matchedFields.push({
          field: 'email',
          label: '邮箱命中',
          snippet: masked ? `${leadEmail.slice(0, 2)}***@${leadDomain}` : leadEmail,
        })
      }
      if (checkDomain && qDomain.length >= 2 && leadDomain && leadDomain.includes(qDomain)) {
        matchedFields.push({ field: 'email_domain', label: '邮箱后缀命中', snippet: `@${leadDomain}` })
      }
      if (checkName && lead.name.toLowerCase().includes(qLower)) {
        matchedFields.push({ field: 'name', label: '姓名命中', snippet: lead.name })
      }
      if (
        checkPhone &&
        qDigits.length >= 3 &&
        (leadPhoneDigits.includes(qDigits) || leadWaDigits.includes(qDigits))
      ) {
        matchedFields.push({
          field: 'phone',
          label: '电话/WhatsApp 命中',
          snippet: masked ? '已脱敏保护' : extra.phone || extra.whatsapp,
        })
      }
      if (checkSocial && extra.social && extra.social.toLowerCase().includes(qLower)) {
        matchedFields.push({ field: 'social', label: '社媒命中', snippet: extra.social })
      }

      if (matchedFields.length > 0) {
        leadHits.push({
          uid: `lead-${lead.id}`,
          recordType: 'lead',
          recordId: lead.id,
          code: lead.leadCode,
          companyId: lead.convertedCompanyId,
          companyName: lead.companyName,
          contactName: lead.name,
          contactTitle: lead.title,
          email: leadEmail,
          emailDomain: leadDomain,
          phone: extra.phone,
          whatsapp: extra.whatsapp,
          socialMedia: extra.social,
          website: extra.website,
          country: lead.country,
          firstSource: lead.source,
          ownerName: lead.ownerName,
          isMasked: masked,
          isBlacklisted: Boolean(linkedComp?.isBlacklisted),
          mailStatus:
            lead.mailStatus === '已退订'
              ? 'unsubscribed'
              : lead.mailStatus === '退信'
                ? 'bounced'
                : leadEmail
                  ? 'deliverable'
                  : 'missing',
          matchedFields,
        })
      }
    })

    return { companyHits, leadHits, shadowCodeHit }
  }

  // ========================================================================
  // 04-2 录入与导入查重：新增批次报告 & 单行处置
  // ========================================================================
  function runNewImportBatch(batchName: string, sourceChannel: string, rawRows: RawImportRow[]): ImportBatchReport {
    const batchId = `IMP-${Date.now().toString().slice(-8)}`
    const evaluated = rawRows.map((row) =>
      evaluateImportRow(
        row,
        crm.state.companies,
        crm.state.leads,
        dedupState.leadContactExtra,
        dedupState.personalUnsubscribes,
        batchId
      )
    )
    const report: ImportBatchReport = {
      batchId,
      batchName: batchName || `导入查重批次 ${batchId}`,
      importedAt: formatNowTimestamp(),
      operator: crm.currentUser.value.name,
      sourceChannel,
      rows: evaluated,
    }
    dedupState.importBatches.unshift(report)

    const blockedCount = evaluated.filter((r) => r.verdict === 'blacklist_blocked').length
    const dupCount = evaluated.filter((r) => r.verdict === 'suspected_duplicate').length
    const newCount = evaluated.filter((r) => r.verdict === 'new_clean').length

    // 记录禁联拦截日志
    evaluated
      .filter((r) => r.verdict === 'blacklist_blocked')
      .forEach((r) => {
        dedupState.interceptLogs.unshift({
          id: `int-${Date.now()}-${r.raw.rowNo}`,
          checkedAt: formatNowTimestamp(),
          scenario: '批量导入',
          targetLabel: `${r.raw.rawCompanyName} (${r.matchedCompanyName || ''})`,
          targetEmail: r.normalized.email,
          result: 'blocked_enterprise',
          detail: `批次 ${batchId} 第 ${r.raw.rowNo} 行命中整企禁联黑名单，自动拦截阻断入库。`,
          operator: crm.currentUser.value.name,
        })
      })

    crm.pushBusEvent(
      '04 客户查重',
      '05 线索库 / 06 公司客户',
      crm.currentUser.value.name,
      `完成批次「${report.batchName}」清洗查重：可新增 ${newCount} 条、疑似重复 ${dupCount} 条、禁联拦截 ${blockedCount} 条`
    )
    notifyToast(`批次查重完成：新增 ${newCount}、疑似重复 ${dupCount}、禁联拦截 ${blockedCount}！`)
    return report
  }

  function importCleanRowToLead(batchId: string, rowId: string) {
    if (isAuditor.value) {
      notifyToast('权限拦截：审核岗不可执行线索入库操作', 'warning')
      return
    }
    const batch = dedupState.importBatches.find((b) => b.batchId === batchId)
    const row = batch?.rows.find((r) => r.id === rowId)
    if (!row || row.verdict !== 'new_clean' || row.importedAsNew) return

    const newLeadId = `lead-${Date.now()}`
    const newCode = `LD-2026-${Math.floor(500 + Math.random() * 450)}`
    crm.state.leads.unshift({
      id: newLeadId,
      leadCode: newCode,
      name: row.raw.rawContactName || '未命名联系人',
      companyName: row.raw.rawCompanyName,
      title: row.raw.rawTitle || 'Procurement',
      country: row.raw.rawCountry || '未知',
      interestedMaterial: '再生金属 / 塑料',
      registerStatus: '未注册',
      source: row.raw.rawSource,
      ownerName: crm.currentUser.value.name,
      mailStatus: row.hasPersonalUnsubscribeWarning ? '已退订' : '可发送',
      createdAt: formatNowTimestamp().slice(0, 10),
    })
    dedupState.leadContactExtra[newLeadId] = {
      email: row.normalized.email,
      phone: row.normalized.phone,
      whatsapp: row.normalized.whatsapp,
      social: row.raw.rawSocial,
      website: row.normalized.rootDomain ? `https://${row.normalized.rootDomain}` : '',
    }
    row.importedAsNew = true
    crm.pushBusEvent(
      '04 客户查重',
      '05 线索库',
      crm.currentUser.value.name,
      `清洗无重复行「${row.raw.rawCompanyName} · ${row.raw.rawContactName}」已入库为线索 ${newCode}`
    )
    notifyToast(`已入库为新线索 ${newCode}（标准化清洗后写入 05 线索库）！`)
  }

  function sendImportRowToVerifyQueue(batchId: string, rowId: string) {
    const batch = dedupState.importBatches.find((b) => b.batchId === batchId)
    const row = batch?.rows.find((r) => r.id === rowId)
    if (!row || row.sentToVerifyQueue) return

    const existingComp = row.matchedCompanyId
      ? crm.state.companies.find((c) => c.id === row.matchedCompanyId)
      : undefined
    const existingLead = row.matchedLeadId
      ? crm.state.leads.find((l) => l.id === row.matchedLeadId)
      : undefined
    const primary = existingComp?.contacts.find((c) => c.isPrimary) || existingComp?.contacts[0]
    const leadExtra = existingLead ? dedupState.leadContactExtra[existingLead.id] : undefined

    const isSharedOrDomain =
      row.normalized.isGenericSharedMail || row.reasons.some((r) => r.includes('仅同企业主域名'))

    dedupState.verifyCandidates.unshift({
      id: `dup-${Date.now()}`,
      createdAt: formatNowTimestamp(),
      sourceBatchLabel: `${batch?.batchId} · ${batch?.batchName}`,
      signalType: isSharedOrDomain ? 'shared_mailbox_or_domain_only' : 'normalized_company_match',
      signalBadge: isSharedOrDomain ? '共用邮箱 / 仅同域名提示' : '导入查重命中疑似重复',
      cautionNotice: row.reasons.join('；'),
      incoming: {
        recordKind: 'import_row',
        tempCode: `TMP-${row.raw.rowNo}-${Date.now().toString().slice(-3)}`,
        personName: row.raw.rawContactName,
        title: row.raw.rawTitle || '联系人',
        companyName: row.raw.rawCompanyName,
        country: row.raw.rawCountry || '未知',
        email: row.normalized.email,
        phone: row.normalized.phone,
        whatsapp: row.normalized.whatsapp,
        website: row.normalized.rootDomain ? `https://${row.normalized.rootDomain}` : '',
        source: row.raw.rawSource,
        exhibitionName: row.raw.exhibitionName,
        note: `由导入批次 ${batch?.batchId} 第 ${row.raw.rowNo} 行转入人工核实`,
      },
      existing: existingComp
        ? {
            recordType: 'company',
            companyId: existingComp.id,
            code: existingComp.companyCode,
            companyName: existingComp.name,
            contactName: primary?.name || '主联系人',
            email: primary?.email || '',
            phone: primary?.phone || '',
            ownerName: existingComp.ownerName,
            firstSource: existingComp.firstSource,
          }
        : {
            recordType: 'lead',
            leadId: existingLead?.id,
            code: existingLead?.leadCode || 'LD-UNKNOWN',
            companyName: existingLead?.companyName || row.raw.rawCompanyName,
            contactName: existingLead?.name || '原线索联系人',
            email: leadExtra?.email || '',
            phone: leadExtra?.phone || '',
            ownerName: existingLead?.ownerName || null,
            firstSource: existingLead?.source || '展会',
          },
      resolution: 'pending',
    })
    row.sentToVerifyQueue = true
    notifyToast(`已转入「04-3 重复记录核实」队列等待人工判定！`, 'info')
  }

  // ========================================================================
  // 04-3 重复记录核实：同一人合并 vs 同公司追加新联系人 vs 母子集团单独建档
  // ========================================================================
  function resolveCandidateAsSamePersonMerge(candidateId: string): string | null {
    if (isAuditor.value) {
      notifyToast('权限拦截：审核岗不可发起档案合并', 'warning')
      return null
    }
    const cand = dedupState.verifyCandidates.find((c) => c.id === candidateId)
    if (!cand || cand.resolution !== 'pending') return null

    const mergeId = `merge-${Date.now()}`
    const isCompany = cand.existing.recordType === 'company'
    dedupState.pendingMergeCases.unshift({
      id: mergeId,
      targetKind: isCompany ? 'company' : 'lead',
      title: `核实确认为同一自然人重复：${cand.incoming.personName} (${cand.existing.companyName})`,
      createdAt: formatNowTimestamp(),
      status: 'pending',
      masterId: isCompany ? cand.existing.companyId || '' : cand.existing.leadId || '',
      masterCode: cand.existing.code,
      masterName: isCompany ? cand.existing.companyName : `${cand.existing.contactName} · ${cand.existing.companyName}`,
      duplicateId: `dup-${cand.id}`,
      duplicateCode: cand.incoming.tempCode,
      duplicateName: `${cand.incoming.personName} · ${cand.incoming.companyName}`,
      duplicateOwnerName: crm.currentUser.value.name,
      duplicateFirstSource: cand.incoming.source,
      migratePreview: {
        timelineCount: 1,
        openTaskCount: 0,
        contactCount: 1,
        exhibitionCount: cand.incoming.exhibitionName ? 1 : 0,
      },
      fields: [
        {
          fieldKey: 'firstSource',
          fieldLabel: '首次建档来源（锁死主档最早来源）',
          masterValue: `${cand.existing.firstSource}（已锁死）`,
          duplicateValue: `${cand.incoming.source}（迁入历史来源轨迹）`,
          lockedToMaster: true,
          selected: 'master',
          lockReason: '合并时保留最早建档来源',
        },
        {
          fieldKey: 'title',
          fieldLabel: '联系人职位',
          masterValue: '主档现有职位',
          duplicateValue: cand.incoming.title,
          selected: 'duplicate',
        },
        {
          fieldKey: 'email',
          fieldLabel: '邮箱',
          masterValue: cand.existing.email || '—',
          duplicateValue: cand.incoming.email || '—',
          selected: 'master',
        },
        {
          fieldKey: 'phone',
          fieldLabel: '电话 / WhatsApp',
          masterValue: cand.existing.phone || '—',
          duplicateValue: cand.incoming.phone || '—',
          selected: 'master',
        },
      ],
    })

    cand.resolution = 'merge_same_person'
    cand.resolvedBy = crm.currentUser.value.name
    cand.resolvedAt = formatNowTimestamp()
    cand.linkedMergeCaseId = mergeId
    cand.resolutionSummary = `核实为同一自然人重复记录，已生成合并工单并转入「04-5 合并与纠错」核对字段。`

    crm.pushBusEvent(
      '04 客户查重',
      '05 线索库 / 06 公司客户',
      crm.currentUser.value.name,
      `核实「${cand.incoming.personName}」为同一自然人重复，已转入合并与纠错工作台`
    )
    notifyToast('已确认为同一自然人重复，并推送至「合并与纠错」进行字段比对与历史迁移！')
    return mergeId
  }

  function resolveCandidateAsAppendContact(candidateId: string) {
    if (isAuditor.value) {
      notifyToast('权限拦截：审核岗不可修改公司档案联系人', 'warning')
      return
    }
    const cand = dedupState.verifyCandidates.find((c) => c.id === candidateId)
    if (!cand || cand.resolution !== 'pending') return

    const compId = cand.existing.companyId
    const comp = compId ? crm.state.companies.find((c) => c.id === compId) : undefined
    if (!comp) {
      notifyToast('原记录尚在 05 线索库未转为公司主档，已保留为同公司新线索联系人！', 'info')
      const newLeadId = `lead-${Date.now()}`
      const newCode = `LD-2026-${Math.floor(600 + Math.random() * 350)}`
      crm.state.leads.unshift({
        id: newLeadId,
        leadCode: newCode,
        name: cand.incoming.personName,
        companyName: cand.existing.companyName,
        title: cand.incoming.title,
        country: cand.incoming.country,
        interestedMaterial: '再生金属 / 塑料',
        registerStatus: '未注册',
        source: cand.incoming.source,
        ownerName: cand.existing.ownerName || crm.currentUser.value.name,
        mailStatus: '可发送',
        createdAt: formatNowTimestamp().slice(0, 10),
      })
      dedupState.leadContactExtra[newLeadId] = {
        email: cand.incoming.email,
        phone: cand.incoming.phone,
        whatsapp: cand.incoming.whatsapp || '',
        social: '',
        website: cand.incoming.website || '',
      }
    } else {
      const isUnsub = dedupState.personalUnsubscribes.some(
        (u) => u.channel === 'email' && normalizeEmail(u.value) === normalizeEmail(cand.incoming.email)
      )
      crm.addContactToCompany(comp.id, {
        leadCode: cand.incoming.tempCode,
        name: cand.incoming.personName,
        title: cand.incoming.title,
        isPrimary: false,
        email: cand.incoming.email,
        phone: cand.incoming.phone,
        whatsapp: cand.incoming.whatsapp,
        mailStatus: isUnsub ? 'unsubscribed' : cand.incoming.email ? 'deliverable' : 'missing',
        employmentStatus: 'active',
        tenureStart: formatNowTimestamp().slice(0, 7),
      })
      if (cand.incoming.exhibitionName) {
        const tag = `${cand.incoming.exhibitionName}（重复接触 · 新增名片 ${cand.incoming.personName}）`
        if (!comp.exhibitionHistory.includes(tag)) {
          comp.exhibitionHistory.push(tag)
        }
      }
    }

    cand.resolution = 'append_company_contact'
    cand.resolvedBy = crm.currentUser.value.name
    cand.resolvedAt = formatNowTimestamp()
    cand.resolutionSummary = `已核实为「${cand.existing.companyName}」的新增联系人，已追加至该公司名下（未重复新建公司主档）。`

    crm.pushBusEvent(
      '04 客户查重',
      '06 公司客户',
      crm.currentUser.value.name,
      `为「${cand.existing.companyName}」追加新联系人 ${cand.incoming.personName}（不新增重复公司档）`
    )
    notifyToast(`已将「${cand.incoming.personName}」追加至「${cand.existing.companyName}」联系人列表！`)
  }

  function resolveCandidateAsSeparateGroupEntity(
    candidateId: string,
    relation: '子公司' | '母公司' | '集团兄弟企业' = '子公司'
  ) {
    if (isAuditor.value) {
      notifyToast('权限拦截：审核岗不可新建公司档案', 'warning')
      return
    }
    const cand = dedupState.verifyCandidates.find((c) => c.id === candidateId)
    if (!cand || cand.resolution !== 'pending') return

    const newComp = crm.createCompanyAccount({
      name: cand.incoming.companyName,
      country: cand.incoming.country,
      city: '-',
      companyType: '采购商 (Buyer)',
      mainMaterials: ['废铜', '再生铝'],
      website: cand.incoming.website || '-',
      firstSource: cand.incoming.source,
      primaryContactName: cand.incoming.personName,
      primaryContactTitle: cand.incoming.title,
      primaryContactEmail: cand.incoming.email,
      primaryContactPhone: cand.incoming.phone,
    })

    // 建立双向母子集团企业关联
    const parentComp = cand.existing.companyId
      ? crm.state.companies.find((c) => c.id === cand.existing.companyId)
      : undefined
    if (parentComp) {
      const reverseRelation = relation === '子公司' ? '母公司' : relation === '母公司' ? '子公司' : '集团兄弟企业'
      newComp.relatedCompanies.push({
        companyId: parentComp.id,
        companyName: parentComp.name,
        relation: reverseRelation,
        note: '由 04 客户查重核实为独立法人企业，单独建档并绑定集团关联（独立核算与计费）。',
      })
      parentComp.relatedCompanies.push({
        companyId: newComp.id,
        companyName: newComp.name,
        relation,
        note: '由 04 客户查重核实为独立法人企业，单独建档并绑定集团关联。',
      })
    }

    cand.resolution = 'separate_group_entity'
    cand.resolvedBy = crm.currentUser.value.name
    cand.resolvedAt = formatNowTimestamp()
    cand.resolutionSummary = `按母子集团企业规则单独建档为「${newComp.name} (${newComp.companyCode})」，并与「${cand.existing.companyName}」建立【${relation}】关联。`

    crm.pushBusEvent(
      '04 客户查重',
      '06 公司客户 / 02 数据看板',
      crm.currentUser.value.name,
      `集团关联企业「${newComp.name}」单独建档（${newComp.companyCode}），并与「${cand.existing.companyName}」绑定${relation}关系`
    )
    notifyToast(`已按母子集团规则单独建档「${newComp.name}」，并完成双向集团关联！`)
  }

  function resolveCandidateAsNotDuplicate(candidateId: string) {
    const cand = dedupState.verifyCandidates.find((c) => c.id === candidateId)
    if (!cand || cand.resolution !== 'pending') return
    cand.resolution = 'confirmed_not_duplicate'
    cand.resolvedBy = crm.currentUser.value.name
    cand.resolvedAt = formatNowTimestamp()
    cand.resolutionSummary = '人工核实确认与现有档案无重复关系，已解除疑似重复标记。'
    notifyToast('已标记为「确认非重复」，解除重复拦截提示。', 'info')
  }

  // ========================================================================
  // 04-4 跨展会识别：老客户识别、追加接触历史、锁死首次来源、统计净新增
  // ========================================================================
  const exhibitionStats = computed(() => {
    return dedupState.exhibitionSessions.map((session) => {
      const touches = dedupState.exhibitionTouches.filter((t) => t.sessionId === session.id)
      const totalCards = touches.length
      const uniqueCompanyIds = new Set(touches.map((t) => t.companyId))
      const netNewCompanyIds = new Set(
        touches.filter((t) => t.isFirstArchiveSession).map((t) => t.companyId)
      )
      // 只要某公司在本场不是首次建档，就属于老客户重复接触
      const repeatCompanyIds = new Set(
        touches
          .filter((t) => !t.isFirstArchiveSession && !netNewCompanyIds.has(t.companyId))
          .map((t) => t.companyId)
      )
      const newContactsAdded = touches.filter((t) => t.isNewContactAdded).length
      return {
        session,
        totalCards,
        uniqueCompanies: uniqueCompanyIds.size,
        netNewCompanies: netNewCompanyIds.size,
        repeatTouchCompanies: repeatCompanyIds.size,
        repeatTouchCount: touches.filter((t) => !t.isFirstArchiveSession).length,
        newContactsAdded,
      }
    })
  })

  function recordCrossExhibitionTouch(payload: {
    sessionId: string
    touchedDate: string
    receptionist: string
    companyId: string
    cardContactName: string
    cardContactTitle: string
    cardContactEmail: string
    cardContactPhone: string
    appendAsNewContact: boolean
    note: string
  }) {
    if (isAuditor.value) {
      notifyToast('权限拦截：审核岗不可登记展会接触记录', 'warning')
      return
    }
    const session = dedupState.exhibitionSessions.find((s) => s.id === payload.sessionId)
    const comp = crm.state.companies.find((c) => c.id === payload.companyId)
    if (!session || !comp) return

    if (comp.isBlacklisted) {
      dedupState.interceptLogs.unshift({
        id: `int-ex-${Date.now()}`,
        checkedAt: formatNowTimestamp(),
        scenario: '批量导入',
        targetLabel: `${comp.name} (${comp.companyCode})`,
        targetEmail: payload.cardContactEmail,
        result: 'blocked_enterprise',
        detail: `跨展会补录拦截：企业「${comp.name}」处于整企禁联黑名单，禁止追加营销联系人。`,
        operator: crm.currentUser.value.name,
      })
      notifyToast(`黑名单拦截：「${comp.name}」为整企禁联黑名单，不可录入参展跟进！`, 'warning')
      return
    }

    // 关键规则（会议手写 PDF P11）：
    // 已建档老客户再次参展 -> 锁死原 firstSource 不变，isFirstArchiveSession 必为 false，不重复计入本场净新增公司数！
    const lockedOrigin = comp.exhibitionHistory[0]
      ? `${comp.firstSource} · ${comp.exhibitionHistory[0]}（已锁死）`
      : `${comp.firstSource}（${comp.createdAt} 首次建档，已锁死）`

    const touchRecord: ExhibitionTouchRecord = {
      id: `et-${Date.now()}`,
      sessionId: session.id,
      sessionName: session.name,
      touchedAt: payload.touchedDate || formatNowTimestamp(),
      receptionist: payload.receptionist || crm.currentUser.value.name,
      companyId: comp.id,
      companyCode: comp.companyCode,
      companyName: comp.name,
      country: comp.country,
      cardContactName: payload.cardContactName,
      cardContactTitle: payload.cardContactTitle || '参展代表',
      cardContactEmail: normalizeEmail(payload.cardContactEmail),
      isNewContactAdded: payload.appendAsNewContact,
      isFirstArchiveSession: false, // 识别为老客户 -> 绝不重复计入净新增
      lockedFirstSource: lockedOrigin,
      note:
        payload.note ||
        `跨展会识别老客户复访：已追加 ${session.name} 接触记录，锁死首次建档来源不变，本场净新增公司数 +0。`,
    }

    dedupState.exhibitionTouches.unshift(touchRecord)

    // 同步写入 06 公司档案的 exhibitionHistory（保持首条首次建档记录不动）与时间线
    const historyEntry = `${session.name}（重复接触 · 接待人 ${touchRecord.receptionist}）`
    if (!comp.exhibitionHistory.includes(historyEntry)) {
      comp.exhibitionHistory.push(historyEntry)
    }

    // 如勾选追加新名片联系人，且邮箱未在公司已有联系人中重复
    let addedContact = false
    if (payload.appendAsNewContact && payload.cardContactName.trim()) {
      const normEmail = normalizeEmail(payload.cardContactEmail)
      const existsAlready = comp.contacts.some(
        (ct) =>
          (normEmail && normalizeEmail(ct.email) === normEmail) ||
          ct.name.toLowerCase() === payload.cardContactName.trim().toLowerCase()
      )
      if (!existsAlready) {
        crm.addContactToCompany(comp.id, {
          name: payload.cardContactName.trim(),
          title: payload.cardContactTitle.trim() || '展会新名片联系人',
          isPrimary: false,
          email: normEmail,
          phone: normalizePhoneOrWa(payload.cardContactPhone),
          mailStatus: normEmail ? 'deliverable' : 'missing',
          employmentStatus: 'active',
          tenureStart: formatNowTimestamp().slice(0, 7),
        })
        addedContact = true
      }
    }

    crm.state.timelineEvents.unshift({
      id: `tl-ex-${Date.now()}`,
      companyId: comp.id,
      occurredAt: formatNowTimestamp(),
      category: 'org_merge',
      direction: 'system',
      actor: touchRecord.receptionist,
      contactName: payload.cardContactName,
      title: `跨展会识别老客户：追加「${session.name}」接触历史`,
      summary: `现场接待人：${touchRecord.receptionist} · 名片联系人：${payload.cardContactName}。首次建档来源已锁死（${comp.firstSource}）不变，本场净新增公司数不重复计入。`,
    })

    crm.pushBusEvent(
      '04 客户查重',
      '06 公司客户 / 02 数据看板',
      crm.currentUser.value.name,
      `跨展会识别老客户「${comp.name}」参加「${session.name}」，追加参展历史并锁死首次来源（净新增 +0）`
    )
    notifyToast(
      `已追加「${comp.name}」在「${session.name}」的参展接触历史${addedContact ? '并新增名片联系人' : ''}（首次来源已锁死，净新增公司数不重复计入）！`
    )
  }

  // ========================================================================
  // 04-5 合并与纠错：主档保留、冲突字段核实、历史迁移、旧编号保留与审计
  // ========================================================================
  function executeMergeCase(caseId: string, customNote: string) {
    if (isAuditor.value) {
      notifyToast('权限拦截：审核岗不可执行合并纠错操作', 'warning')
      return
    }
    const mc = dedupState.pendingMergeCases.find((c) => c.id === caseId)
    if (!mc || mc.status === 'merged') return

    const nowStr = formatNowTimestamp()
    const resolutionNotes: string[] = []

    // 1. 逐项应用已核实的冲突字段至主档（首次来源锁死主档）
    if (mc.targetKind === 'company') {
      const masterComp = crm.state.companies.find((c) => c.id === mc.masterId)
      const dupCompIdx = crm.state.companies.findIndex((c) => c.id === mc.duplicateId)
      if (masterComp) {
        mc.fields.forEach((f) => {
          const pickedVal = f.lockedToMaster || f.selected === 'master' ? f.masterValue : f.duplicateValue
          resolutionNotes.push(`${f.fieldLabel}：采用${f.selected === 'duplicate' && !f.lockedToMaster ? '副本值' : '主档值'}（${pickedVal}）`)
          if (!f.lockedToMaster && f.selected === 'duplicate') {
            if (f.fieldKey === 'isriSpecs') masterComp.isriSpecs = f.duplicateValue
            if (f.fieldKey === 'name') masterComp.name = f.duplicateValue
          }
        })

        // 若副本真实存在于 state.companies，迁移其时间线/任务/联系人并从活跃列表剔除副本（看板计数自动剔除副本）
        if (dupCompIdx >= 0) {
          const dupComp = crm.state.companies[dupCompIdx]
          crm.state.timelineEvents.forEach((ev) => {
            if (ev.companyId === dupComp.id) ev.companyId = masterComp.id
          })
          crm.state.tasks.forEach((t) => {
            if (t.targetType === 'company' && t.targetId === dupComp.id) {
              t.targetId = masterComp.id
              t.targetName = masterComp.name
            }
          })
          crm.state.companies.splice(dupCompIdx, 1)
        }

        // 写入完整迁移审计时间线
        crm.state.timelineEvents.unshift({
          id: `tl-merge-${Date.now()}`,
          companyId: masterComp.id,
          occurredAt: nowStr,
          category: 'org_merge',
          direction: 'system',
          actor: crm.currentUser.value.name,
          title: `主档合并完成：吸收副本 ${mc.duplicateCode}（${mc.duplicateName}）`,
          summary: `已迁移 ${mc.migratePreview.timelineCount} 条沟通记录、${mc.migratePreview.openTaskCount} 条未结任务及历史来源（${mc.duplicateFirstSource}）；保留原编号 ${mc.duplicateCode} 供溯源，看板计数已剔除副本。${customNote ? ` 备注：${customNote}` : ''}`,
        })
      }
    } else {
      // 线索合并
      const masterLead = crm.state.leads.find((l) => l.id === mc.masterId)
      const dupLeadIdx = crm.state.leads.findIndex((l) => l.id === mc.duplicateId)
      if (masterLead) {
        mc.fields.forEach((f) => {
          const pickedVal = f.lockedToMaster || f.selected === 'master' ? f.masterValue : f.duplicateValue
          resolutionNotes.push(`${f.fieldLabel}：采用${f.selected === 'duplicate' && !f.lockedToMaster ? '副本值' : '主档值'}（${pickedVal}）`)
          if (!f.lockedToMaster && f.selected === 'duplicate') {
            if (f.fieldKey === 'companyName') masterLead.companyName = f.duplicateValue.replace(/（.*）/, '').trim()
            if (f.fieldKey === 'title') masterLead.title = f.duplicateValue
            if (f.fieldKey === 'interestedMaterial') masterLead.interestedMaterial = f.duplicateValue
          }
        })
        if (dupLeadIdx >= 0) {
          crm.state.tasks.forEach((t) => {
            if (t.targetType === 'lead' && t.targetId === mc.duplicateId) {
              t.targetId = masterLead.id
              t.targetName = masterLead.companyName
            }
          })
          crm.state.leads.splice(dupLeadIdx, 1)
        }
      }
    }

    // 2. 保留被合并副本原编号映射（看板剔除副本，但七类查询仍可反查！）
    dedupState.shadowCodeMappings.unshift({
      oldCode: mc.duplicateCode,
      oldName: mc.duplicateName,
      targetKind: mc.targetKind,
      masterId: mc.masterId,
      masterCode: mc.masterCode,
      masterName: mc.masterName,
      mergedAt: nowStr,
      operator: crm.currentUser.value.name,
    })

    // 3. 写入审计轨迹
    dedupState.mergeAuditLogs.unshift({
      id: `mal-${Date.now()}`,
      mergedAt: nowStr,
      operator: crm.currentUser.value.name,
      targetKind: mc.targetKind,
      masterId: mc.masterId,
      masterCode: mc.masterCode,
      masterName: mc.masterName,
      duplicateCode: mc.duplicateCode,
      duplicateName: mc.duplicateName,
      migratedTimelineCount: mc.migratePreview.timelineCount,
      migratedTaskCount: mc.migratePreview.openTaskCount,
      migratedContactsCount: mc.migratePreview.contactCount,
      fieldResolutions: resolutionNotes,
      note: customNote || '完成冲突字段核实与历史完整迁移，看板总量已自动剔除副本计数。',
    })

    mc.status = 'merged'
    mc.mergedAt = nowStr
    mc.mergedBy = crm.currentUser.value.name
    mc.mergedSummary = `主档 ${mc.masterCode} 已吸收副本 ${mc.duplicateCode}，迁移 ${mc.migratePreview.timelineCount} 条沟通与 ${mc.migratePreview.openTaskCount} 条任务。`

    crm.pushBusEvent(
      '04 客户查重',
      '06 公司客户 / 05 线索库 / 01 My工作台 / 02 数据看板',
      crm.currentUser.value.name,
      `合并副本 ${mc.duplicateCode} 至主档 ${mc.masterCode}（保留原编号溯源，看板计数自动剔除副本）`
    )
    notifyToast(`合并完成！已保留主档 ${mc.masterCode} 并迁移全部历史，原编号 ${mc.duplicateCode} 已归档溯源。`)
  }

  // ========================================================================
  // 04-6 黑名单拦截：个人退订 vs 整企禁联（主管复核 & 仅授权管理员解除）
  // ========================================================================
  function addPersonalUnsubscribe(payload: {
    channel: 'email' | 'phone_whatsapp'
    value: string
    contactName: string
    companyId?: string
    reason: string
  }) {
    if (isAuditor.value) {
      notifyToast('权限拦截：审核岗不可直接变更个人退订配置', 'warning')
      return
    }
    const cleanVal =
      payload.channel === 'email' ? normalizeEmail(payload.value) : normalizePhoneOrWa(payload.value)
    if (!cleanVal) {
      notifyToast('请输入有效的退订邮箱或电话/WhatsApp 号码', 'warning')
      return
    }

    const comp = payload.companyId
      ? crm.state.companies.find((c) => c.id === payload.companyId)
      : crm.state.companies.find((c) =>
          c.contacts.some(
            (ct) =>
              (payload.channel === 'email' && normalizeEmail(ct.email) === cleanVal) ||
              (payload.channel === 'phone_whatsapp' &&
                (normalizePhoneOrWa(ct.phone) === cleanVal || normalizePhoneOrWa(ct.whatsapp || '') === cleanVal))
          )
        )

    // 同步更新公司名下对应单个联系人的 mailStatus（绝不影响同公司其他联系人！）
    if (comp && payload.channel === 'email') {
      comp.contacts.forEach((ct) => {
        if (normalizeEmail(ct.email) === cleanVal) {
          ct.mailStatus = 'unsubscribed'
        }
      })
    }
    // 同步更新 05 线索库对应个人线索状态
    crm.state.leads.forEach((l) => {
      const extra = dedupState.leadContactExtra[l.id]
      if (extra && payload.channel === 'email' && normalizeEmail(extra.email) === cleanVal) {
        l.mailStatus = '已退订'
      }
    })

    dedupState.personalUnsubscribes.unshift({
      id: `unsub-${Date.now()}`,
      channel: payload.channel,
      value: cleanVal,
      contactName: payload.contactName || '指定联系人',
      companyId: comp?.id,
      companyName: comp?.name || '独立个人联系人',
      reason: payload.reason || '客户申请退订营销推送',
      recordedAt: formatNowTimestamp(),
      recordedBy: crm.currentUser.value.name,
      scopeNote: `个人级退订：仅排除 ${cleanVal}，${comp ? `同公司「${comp.name}」其他正常联系人仍可跟进` : '不影响其他企业档案'}。`,
    })

    crm.pushBusEvent(
      '04 客户查重',
      '03 邮件 / 05 线索库 / 06 公司客户',
      crm.currentUser.value.name,
      `登记个人退订 ${cleanVal}（仅排除该单个通道，不影响整企跟进）`
    )
    notifyToast(`已登记个人级退订 ${cleanVal}（同公司其他联系人不受影响）！`)
  }

  function submitEnterpriseBlacklistTicket(payload: {
    companyId: string
    riskCategory: BlacklistRiskTicket['riskCategory']
    evidenceRef: string
    evidenceDetail: string
  }) {
    const comp = crm.state.companies.find((c) => c.id === payload.companyId)
    if (!comp) return
    if (!payload.evidenceRef.trim() || !payload.evidenceDetail.trim()) {
      notifyToast('提交整企禁联申请必须保留风控凭证编号与详细说明！', 'warning')
      return
    }
    const ticket: BlacklistRiskTicket = {
      id: `RISK-${new Date().getFullYear()}-${Math.floor(40 + Math.random() * 59)}`,
      companyId: comp.id,
      companyCode: comp.companyCode,
      companyName: comp.name,
      country: comp.country,
      actionType: 'apply_blacklist',
      riskCategory: payload.riskCategory,
      evidenceRef: payload.evidenceRef.trim(),
      evidenceDetail: payload.evidenceDetail.trim(),
      submittedBy: crm.currentUser.value.name,
      submittedAt: formatNowTimestamp(),
      status: 'pending_supervisor',
    }
    dedupState.blacklistTickets.unshift(ticket)
    crm.pushBusEvent(
      '04 客户查重',
      '07 平台管理 / 06 公司客户',
      crm.currentUser.value.name,
      `提交「${comp.name}」整企禁联风控工单 ${ticket.id}（已保留凭证，待主管复核）`
    )
    notifyToast(`已提交欺诈/整企禁联风控申请 ${ticket.id}，已保留凭证并推送主管复核！`)
  }

  function reviewBlacklistTicket(ticketId: string, approve: boolean, comment: string) {
    if (!canSupervisorReview.value) {
      notifyToast('权限拦截：欺诈禁联须由主管（组长/总经理）或审核岗复核！请切换顶部角色测试。', 'warning')
      return
    }
    const ticket = dedupState.blacklistTickets.find((t) => t.id === ticketId)
    if (!ticket || ticket.status !== 'pending_supervisor') return

    const nowStr = formatNowTimestamp()
    ticket.status = approve ? 'approved' : 'rejected'
    ticket.reviewedBy = `${crm.currentUser.value.name}（${crm.currentUser.value.roleLabel}）`
    ticket.reviewedAt = nowStr
    ticket.reviewComment = comment || (approve ? '核验凭证属实，批准执行整企禁联。' : '证据不足，暂不执行整企禁联。')

    const comp = crm.state.companies.find((c) => c.id === ticket.companyId)
    if (approve && comp) {
      comp.isBlacklisted = true
      comp.followUpStage = 'closed'
      comp.blacklistReason = `${ticket.riskCategory}：${ticket.evidenceDetail}（凭证：${ticket.evidenceRef}）`
      comp.blacklistApprovedBy = ticket.reviewedBy
      crm.state.timelineEvents.unshift({
        id: `tl-bl-${Date.now()}`,
        companyId: comp.id,
        occurredAt: nowStr,
        category: 'platform_event',
        direction: 'system',
        actor: crm.currentUser.value.name,
        title: `风控复核生效：执行【整企禁联黑名单】（工单 ${ticket.id}）`,
        summary: `凭证：${ticket.evidenceRef} · 复核人：${ticket.reviewedBy}。系统将在导入、客群营销与公海认领前全链路拦截。`,
      })
      crm.pushBusEvent(
        '04 客户查重',
        '03 邮件 / 06 公司客户 / 02 数据看板 / 07 平台管理',
        crm.currentUser.value.name,
        `主管复核通过整企禁联「${comp.name}」(${ticket.id})，全链路拦截已生效`
      )
      notifyToast(`主管复核通过：「${comp.name}」整企禁联已生效！`)
    } else {
      notifyToast(`已驳回禁联工单 ${ticket.id}，「${ticket.companyName}」维持正常跟进状态。`, 'info')
    }
  }

  function liftEnterpriseBlacklist(companyId: string, liftReason: string) {
    if (!canAdminLiftBlacklist.value) {
      notifyToast('权限拦截：解除整企禁联限制仅限授权管理员（总经理/平台管理负责人）操作！', 'warning')
      return
    }
    if (!liftReason.trim()) {
      notifyToast('解除整企禁联必须填写解除依据与合规说明！', 'warning')
      return
    }
    const comp = crm.state.companies.find((c) => c.id === companyId)
    if (!comp || !comp.isBlacklisted) return

    const nowStr = formatNowTimestamp()
    comp.isBlacklisted = false
    comp.followUpStage = comp.ownerName ? 'paused' : 'public_pool'
    comp.blacklistReason = undefined
    comp.blacklistApprovedBy = undefined

    dedupState.blacklistTickets.unshift({
      id: `LIFT-${Date.now().toString().slice(-6)}`,
      companyId: comp.id,
      companyCode: comp.companyCode,
      companyName: comp.name,
      country: comp.country,
      actionType: 'lift_blacklist',
      riskCategory: '风控核实误判解除',
      evidenceRef: `ADMIN-LIFT-${nowStr.slice(0, 10)}`,
      evidenceDetail: liftReason.trim(),
      submittedBy: crm.currentUser.value.name,
      submittedAt: nowStr,
      status: 'approved',
      reviewedBy: `${crm.currentUser.value.name}（授权管理员）`,
      reviewedAt: nowStr,
      reviewComment: '授权管理员执行解除整企禁联限制并记录审计日志。',
    })

    crm.state.timelineEvents.unshift({
      id: `tl-lift-${Date.now()}`,
      companyId: comp.id,
      occurredAt: nowStr,
      category: 'platform_event',
      direction: 'system',
      actor: crm.currentUser.value.name,
      title: '授权管理员操作：解除【整企禁联】限制',
      summary: `解除说明：${liftReason.trim()}（操作人：${crm.currentUser.value.name} · 授权管理员）。`,
    })

    crm.pushBusEvent(
      '04 客户查重',
      '06 公司客户 / 07 平台管理',
      crm.currentUser.value.name,
      `授权管理员解除「${comp.name}」整企禁联限制并记录审计轨迹`
    )
    notifyToast(`已由授权管理员解除「${comp.name}」整企禁联限制！`)
  }

  function runPreflightInterceptCheck(
    scenario: InterceptAuditEvent['scenario'],
    companyId: string,
    contactEmail?: string
  ): InterceptAuditEvent {
    const comp = crm.state.companies.find((c) => c.id === companyId)
    const normEmail = normalizeEmail(contactEmail || '')
    let result: InterceptAuditEvent['result'] = 'allowed'
    let detail = ''

    if (comp?.isBlacklisted) {
      result = 'blocked_enterprise'
      detail = `【整企禁联强拦截】「${comp.name}」处于企业级黑名单中（批准人：${comp.blacklistApprovedBy || '风控审批'}），${scenario}流程已强制阻断！`
    } else if (
      scenario !== '公海认领流转' &&
      normEmail &&
      (dedupState.personalUnsubscribes.some(
        (u) => u.channel === 'email' && normalizeEmail(u.value) === normEmail
      ) ||
        comp?.contacts.some(
          (ct) => normalizeEmail(ct.email) === normEmail && ct.mailStatus === 'unsubscribed'
        ))
    ) {
      result = 'excluded_personal_unsub'
      detail = `【个人退订排除】邮箱 ${normEmail} 已标记个人退订，已在「${scenario}」中自动排除该邮箱；但「${comp?.name || '该公司'}」其他正常联系人仍可正常推进。`
    } else {
      result = 'allowed'
      detail = `【核查通过】「${comp?.name || '目标对象'}」${normEmail ? ` (${normEmail})` : ''} 未命中整企禁联黑名单及个人退订限制，允许继续执行「${scenario}」。`
    }

    const log: InterceptAuditEvent = {
      id: `int-${Date.now()}`,
      checkedAt: formatNowTimestamp(),
      scenario,
      targetLabel: comp ? `${comp.name} (${comp.companyCode})` : contactEmail || '未指定对象',
      targetEmail: normEmail || undefined,
      result,
      detail,
      operator: crm.currentUser.value.name,
    }
    dedupState.interceptLogs.unshift(log)
    return log
  }

  // 模块核心汇总指标
  const summaryMetrics = computed(() => {
    const pendingVerifyCount = dedupState.verifyCandidates.filter((c) => c.resolution === 'pending').length
    const pendingMergeCount = dedupState.pendingMergeCases.filter((c) => c.status === 'pending').length
    const totalNetNewExCompanies = new Set(
      dedupState.exhibitionTouches.filter((t) => t.isFirstArchiveSession).map((t) => `${t.sessionId}:${t.companyId}`)
    ).size
    const totalRepeatExTouches = dedupState.exhibitionTouches.filter((t) => !t.isFirstArchiveSession).length
    const blacklistedCompaniesCount = crm.state.companies.filter((c) => c.isBlacklisted).length
    const pendingRiskTickets = dedupState.blacklistTickets.filter((t) => t.status === 'pending_supervisor').length

    return {
      totalCompanies: crm.state.companies.filter((c) => !c.isBlacklisted).length,
      totalLeads: crm.state.leads.length,
      pendingVerifyCount,
      pendingMergeCount,
      totalNetNewExCompanies,
      totalRepeatExTouches,
      blacklistedCompaniesCount,
      personalUnsubCount: dedupState.personalUnsubscribes.length,
      pendingRiskTickets,
    }
  })

  return {
    crm,
    dedupState,
    canSupervisorReview,
    canAdminLiftBlacklist,
    isAuditor,
    summaryMetrics,
    exhibitionStats,
    runSevenWaySearch,
    runNewImportBatch,
    importCleanRowToLead,
    sendImportRowToVerifyQueue,
    resolveCandidateAsSamePersonMerge,
    resolveCandidateAsAppendContact,
    resolveCandidateAsSeparateGroupEntity,
    resolveCandidateAsNotDuplicate,
    recordCrossExhibitionTouch,
    executeMergeCase,
    addPersonalUnsubscribe,
    submitEnterpriseBlacklistTicket,
    reviewBlacklistTicket,
    liftEnterpriseBlacklist,
    runPreflightInterceptCheck,
  }
}
