/* ==========================================================================
   04 客户查重模块 — 数据标准化清洗与跨库查重匹配引擎
   ========================================================================== */

import type { CompanyAccount, SharedLeadSummary, StaffMember } from '../../shared/types'
import { maskSensitiveText } from '../../shared/crmSharedStore'
import type {
  ImportEvaluatedRow,
  ImportVerdictStatus,
  NormalizedImportFields,
  PersonalUnsubscribeRecord,
  RawImportRow,
} from './dedupTypes'

const LEGAL_SUFFIX_REGEX =
  /\b(limited|ltd|incorporated|inc|corporation|corp|llc|l\.l\.c|gmbh|ag|s\.a\.\s*de\s*c\.v\.|s\.a\.|sp\.\s*z\s*o\.o\.|fze|fzco|b\.v\.|bv|pvt|pty|co\.|company|trading|international|intl|group|holdings)\b/gi

const PUBLIC_EMAIL_DOMAINS = new Set([
  'gmail.com',
  'yahoo.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'icloud.com',
  'qq.com',
  '163.com',
  '126.com',
  'foxmail.com',
  'protonmail.com',
])

const GENERIC_MAILBOX_PREFIXES = new Set([
  'info',
  'sales',
  'contact',
  'admin',
  'office',
  'export',
  'import',
  'purchasing',
  'procurement',
  'support',
  'hello',
  'inquiry',
  'trade',
  'service',
])

/**
 * 标准化公司英文名：去 Ltd/Inc/Corp/LLC/GmbH/S.A. de C.V./Sp. z o.o./FZE 等尾缀与标点
 */
export function normalizeCompanyName(raw: string): string {
  if (!raw) return ''
  const cleaned = raw
    .trim()
    .replace(/[.,/\\()'"&\-_]+/g, ' ')
    .replace(LEGAL_SUFFIX_REGEX, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
  return cleaned
}

/**
 * 标准化官网主域名：去协议、www、路径、端口与空格
 */
export function normalizeDomain(raw: string): string {
  if (!raw || raw.trim() === '-') return ''
  let s = raw.trim().toLowerCase()
  s = s.replace(/^https?:\/\//, '')
  s = s.replace(/^www\./, '')
  s = s.split('/')[0].split('?')[0].split('#')[0].split(':')[0]
  // 去掉演示占位段 .example. 以对齐邮箱真实域名
  s = s.replace(/\.example\./g, '.')
  return s.trim()
}

export function normalizeEmail(raw: string): string {
  if (!raw) return ''
  return raw.trim().toLowerCase().replace(/\s+/g, '')
}

export function isValidEmailFormat(email: string): boolean {
  if (!email) return false
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)
}

export function extractEmailDomain(email: string): string {
  const norm = normalizeEmail(email)
  const parts = norm.split('@')
  return parts.length === 2 ? parts[1] : ''
}

export function isPublicEmailDomain(domain: string): boolean {
  return PUBLIC_EMAIL_DOMAINS.has(domain.toLowerCase())
}

export function isGenericSharedEmail(email: string): boolean {
  const norm = normalizeEmail(email)
  const [prefix] = norm.split('@')
  return Boolean(prefix && GENERIC_MAILBOX_PREFIXES.has(prefix))
}

/**
 * 标准化电话 / WhatsApp 格式：统一提取国家码与纯数字，格式化为 +<digits>
 */
export function normalizePhoneOrWa(raw: string): string {
  if (!raw) return ''
  const trimmed = raw.trim()
  const hasPlus = trimmed.startsWith('+') || trimmed.startsWith('00')
  let digits = trimmed.replace(/\D/g, '')
  if (!digits) return ''
  if (trimmed.startsWith('00') && digits.startsWith('00')) {
    digits = digits.slice(2)
  }
  // 10 位北美号码默认补 +1
  if (!hasPlus && digits.length === 10) {
    return `+1${digits}`
  }
  return `+${digits}`
}

export function normalizeSocialHandle(raw: string): string {
  if (!raw) return ''
  return raw
    .trim()
    .replace(/^https?:\/\/(www\.)?/i, '')
    .replace(/\s+/g, ' ')
    .toLowerCase()
}

export function normalizeImportRow(raw: RawImportRow): NormalizedImportFields {
  const email = normalizeEmail(raw.rawEmail)
  const emailDomain = extractEmailDomain(email)
  const rootDomain = normalizeDomain(raw.rawWebsite) || (!isPublicEmailDomain(emailDomain) ? emailDomain : '')
  return {
    companyCoreName: normalizeCompanyName(raw.rawCompanyName),
    rootDomain,
    email,
    emailDomain,
    phone: normalizePhoneOrWa(raw.rawPhone),
    whatsapp: normalizePhoneOrWa(raw.rawWhatsapp || raw.rawPhone),
    social: normalizeSocialHandle(raw.rawSocial),
    isPublicMail: Boolean(emailDomain && isPublicEmailDomain(emailDomain)),
    isGenericSharedMail: Boolean(email && isGenericSharedEmail(email)),
  }
}

export function shouldMaskLeadForUser(lead: SharedLeadSummary, user: StaffMember): boolean {
  if (user.role === 'admin' || user.role === 'manager' || user.role === 'auditor') return false
  return lead.ownerName !== user.name
}

export function formatMaskedValue(val: string, shouldMask: boolean): string {
  if (!val) return '—'
  return shouldMask ? maskSensitiveText(val, true) : val
}

/**
 * 对单条原始导入/录入行执行标准化清洗 + 跨库（公司/线索/黑名单/退订）查重判定
 */
export function evaluateImportRow(
  raw: RawImportRow,
  companies: CompanyAccount[],
  leads: SharedLeadSummary[],
  leadContactExtra: Record<string, { email: string; phone: string; whatsapp: string; social: string; website: string }>,
  personalUnsubscribes: PersonalUnsubscribeRecord[],
  rowIdPrefix: string
): ImportEvaluatedRow {
  const normalized = normalizeImportRow(raw)
  const reasons: string[] = []
  let verdict: ImportVerdictStatus = 'new_clean'
  let matchedCompanyId: string | undefined
  let matchedCompanyName: string | undefined
  let matchedLeadId: string | undefined
  let matchedLeadCode: string | undefined
  let hasPersonalUnsubscribeWarning = false

  // 1. 基础有效性校验（无效行）
  if (!raw.rawCompanyName.trim() && !raw.rawContactName.trim()) {
    verdict = 'invalid_row'
    reasons.push('公司名与联系人姓名同时缺失，无法入库')
  } else if (!raw.rawEmail.trim() && !raw.rawPhone.trim() && !raw.rawWhatsapp.trim()) {
    verdict = 'invalid_row'
    reasons.push('缺少有效联系方式（邮箱、电话、WhatsApp 至少填写一项）')
  } else if (raw.rawEmail.trim() && !isValidEmailFormat(normalized.email)) {
    verdict = 'invalid_row'
    reasons.push(`邮箱格式无效：「${raw.rawEmail}」`)
  }

  if (verdict === 'invalid_row') {
    return {
      id: `${rowIdPrefix}-${raw.rowNo}`,
      raw,
      normalized,
      verdict,
      reasons,
    }
  }

  // 2. 整企黑名单前置拦截（最高优先级）
  for (const comp of companies) {
    if (!comp.isBlacklisted) continue
    const compCore = normalizeCompanyName(comp.name)
    const compDomain = normalizeDomain(comp.website)
    const hitCompanyName = Boolean(normalized.companyCoreName && compCore && compCore === normalized.companyCoreName)
    const hitDomain = Boolean(
      normalized.rootDomain && !normalized.isPublicMail && compDomain && compDomain === normalized.rootDomain
    )
    const hitContact = comp.contacts.some(
      (ct) =>
        (normalized.email && normalizeEmail(ct.email) === normalized.email) ||
        (normalized.phone && normalizePhoneOrWa(ct.phone) === normalized.phone)
    )
    if (hitCompanyName || hitDomain || hitContact) {
      verdict = 'blacklist_blocked'
      matchedCompanyId = comp.id
      matchedCompanyName = comp.name
      reasons.push(
        `命中整企禁联黑名单「${comp.name} (${comp.companyCode})」：${comp.blacklistReason || '风控高危禁联，严禁入库或外联'}`
      )
      return {
        id: `${rowIdPrefix}-${raw.rowNo}`,
        raw,
        normalized,
        verdict,
        reasons,
        matchedCompanyId,
        matchedCompanyName,
      }
    }
  }

  // 3. 个人级退订核查（不阻断公司入库，但明确标记退订警示）
  const hitUnsub = personalUnsubscribes.find(
    (u) =>
      (u.channel === 'email' && normalized.email && normalizeEmail(u.value) === normalized.email) ||
      (u.channel === 'phone_whatsapp' &&
        ((normalized.phone && normalizePhoneOrWa(u.value) === normalized.phone) ||
          (normalized.whatsapp && normalizePhoneOrWa(u.value) === normalized.whatsapp)))
  )
  if (hitUnsub) {
    hasPersonalUnsubscribeWarning = true
    reasons.push(
      `个人退订提示：${hitUnsub.value} 已标记个人退订（仅排除该联系通道营销发信，同公司其他联系人可正常跟进）`
    )
  }

  // 4. 跨 06 公司客户库查重
  for (const comp of companies) {
    if (comp.isBlacklisted) continue
    const compCore = normalizeCompanyName(comp.name)
    const compDomain = normalizeDomain(comp.website)
    const exactContact = comp.contacts.find(
      (ct) =>
        (normalized.email && normalizeEmail(ct.email) === normalized.email) ||
        (normalized.phone && normalizePhoneOrWa(ct.phone) === normalized.phone) ||
        (normalized.whatsapp && ct.whatsapp && normalizePhoneOrWa(ct.whatsapp) === normalized.whatsapp)
    )
    if (exactContact) {
      verdict = 'suspected_duplicate'
      matchedCompanyId = comp.id
      matchedCompanyName = comp.name
      if (normalized.isGenericSharedMail) {
        reasons.push(`命中企业共用邮箱 ${normalized.email}（关联 ${comp.name}），共用邮箱仅提示可能关联，请人工核实`)
      } else {
        reasons.push(`精准命中公司「${comp.name}」已有联系人 ${exactContact.name}（邮箱/电话一致）`)
      }
      break
    }

    const companyNameHit = Boolean(
      normalized.companyCoreName &&
        compCore &&
        (compCore === normalized.companyCoreName ||
          (normalized.companyCoreName.length >= 6 &&
            (compCore.includes(normalized.companyCoreName) || normalized.companyCoreName.includes(compCore))))
    )
    const domainHit = Boolean(
      normalized.rootDomain &&
        !normalized.isPublicMail &&
        compDomain &&
        compDomain === normalized.rootDomain
    )
    if (companyNameHit || domainHit) {
      verdict = 'suspected_duplicate'
      matchedCompanyId = comp.id
      matchedCompanyName = comp.name
      if (companyNameHit && domainHit) {
        reasons.push(`标准化公司名（${normalized.companyCoreName}）与主域名（${normalized.rootDomain}）双命中「${comp.name}」`)
      } else if (companyNameHit) {
        reasons.push(`去尾缀标准化公司名命中已有客户「${comp.name}」（需核实同一公司新联系人或集团子公司）`)
      } else {
        reasons.push(`仅同企业主域名（${normalized.rootDomain}）命中「${comp.name}」，仅提示可能关联，需人工核实`)
      }
      break
    }
  }

  // 5. 跨 05 线索库查重
  if (verdict === 'new_clean') {
    for (const lead of leads) {
      const extra = leadContactExtra[lead.id]
      const leadCore = normalizeCompanyName(lead.companyName)
      const hitEmail = Boolean(normalized.email && extra?.email && normalizeEmail(extra.email) === normalized.email)
      const hitPhone = Boolean(
        normalized.phone && extra?.phone && normalizePhoneOrWa(extra.phone) === normalized.phone
      )
      const hitCompany = Boolean(normalized.companyCoreName && leadCore && leadCore === normalized.companyCoreName)
      if (hitEmail || hitPhone || hitCompany) {
        verdict = 'suspected_duplicate'
        matchedLeadId = lead.id
        matchedLeadCode = lead.leadCode
        reasons.push(
          hitEmail || hitPhone
            ? `命中 05 线索库记录 ${lead.leadCode}（${lead.name} / ${lead.companyName}）邮箱或电话`
            : `命中 05 线索库同公司线索 ${lead.leadCode}（${lead.companyName}），建议核实是否同一人或追加联系人`
        )
        break
      }
    }
  }

  if (verdict === 'new_clean' && reasons.length === 0) {
    reasons.push('标准化清洗通过，跨线索库与公司客户库均无重名/重邮/禁联命中，可安全新增入库')
  }

  return {
    id: `${rowIdPrefix}-${raw.rowNo}`,
    raw,
    normalized,
    verdict,
    reasons,
    matchedCompanyId,
    matchedCompanyName,
    matchedLeadId,
    matchedLeadCode,
    hasPersonalUnsubscribeWarning,
  }
}
