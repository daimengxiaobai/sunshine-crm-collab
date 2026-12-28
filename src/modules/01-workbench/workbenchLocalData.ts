import type { CalendarDayCell, WorkbenchEmailAlert } from './workbenchTypes'

export function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

export function formatDateISO(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

export function getTodayISO(): string {
  return formatDateISO(new Date())
}

export function parseDateISO(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number)
  return new Date(y, (m || 1) - 1, d || 1)
}

export function addDaysISO(dateStr: string, offset: number): string {
  const dt = parseDateISO(dateStr)
  dt.setDate(dt.getDate() + offset)
  return formatDateISO(dt)
}

/**
 * 判断任务是否已逾期（状态本身为 overdue，或未完成且截止日早于今日）
 */
export function isTaskOverdueDate(status: string, dueDate: string, todayISO = getTodayISO()): boolean {
  if (status === 'completed') return false
  if (status === 'overdue') return true
  return dueDate < todayISO
}

/**
 * 生成以周一为起点的 6×7 (42天) 月历网格
 */
export function buildMonthGrid(year: number, monthIndex0: number, todayISO = getTodayISO()): CalendarDayCell[] {
  const firstOfMonth = new Date(year, monthIndex0, 1)
  const jsDay = firstOfMonth.getDay() // 0=Sun..6=Sat
  const mondayOffset = jsDay === 0 ? 6 : jsDay - 1
  const gridStart = new Date(year, monthIndex0, 1 - mondayOffset)

  const cells: CalendarDayCell[] = []
  for (let i = 0; i < 42; i += 1) {
    const cur = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i)
    const dateStr = formatDateISO(cur)
    cells.push({
      dateStr,
      dayNum: cur.getDate(),
      weekday: cur.getDay(),
      isCurrentMonth: cur.getMonth() === monthIndex0,
      isToday: dateStr === todayISO,
    })
  }
  return cells
}

/**
 * 生成包含指定日期的周一~周日 7 天周历网格
 */
export function buildWeekGrid(anchorDateISO: string, todayISO = getTodayISO()): CalendarDayCell[] {
  const anchor = parseDateISO(anchorDateISO)
  const jsDay = anchor.getDay()
  const mondayOffset = jsDay === 0 ? 6 : jsDay - 1
  const monday = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() - mondayOffset)

  const cells: CalendarDayCell[] = []
  for (let i = 0; i < 7; i += 1) {
    const cur = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i)
    const dateStr = formatDateISO(cur)
    cells.push({
      dateStr,
      dayNum: cur.getDate(),
      weekday: cur.getDay(),
      isCurrentMonth: cur.getMonth() === anchor.getMonth(),
      isToday: dateStr === todayISO,
    })
  }
  return cells
}

export function formatWeekdayZh(dateStr: string): string {
  const map = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
  return map[parseDateISO(dateStr).getDay()] || ''
}

export function computeWaitHours(fromTimestamp: string | null): number {
  if (!fromTimestamp) return 72
  const normalized = fromTimestamp.length === 10 ? `${fromTimestamp} 09:00` : fromTimestamp
  const parsed = new Date(normalized.replace(' ', 'T'))
  if (Number.isNaN(parsed.getTime())) return 24
  const diffMs = Date.now() - parsed.getTime()
  return Math.max(1, Math.round(diffMs / 3600000))
}

export function formatWaitDuration(hours: number): string {
  if (hours < 24) return `${hours} 小时`
  const days = Math.floor(hours / 24)
  const rem = hours % 24
  return rem > 0 ? `${days} 天 ${rem} 小时` : `${days} 天`
}

// 为共享线索补充精细入库时间与渠道明细（不改动 shared/types.ts 契约）
export const LEAD_INTAKE_META: Record<string, { intakeTime: string; channelDetail: string; remark: string }> = {
  'lead-pool-1': {
    intakeTime: '14:20',
    channelDetail: 'LinkedIn 再生铝采购群表单',
    remark: '月采购再生铝锭 300 吨，急需北美/墨西哥本土货源报价，尚未分配负责人。',
  },
  'lead-mia': {
    intakeTime: '10:45',
    channelDetail: 'SUNSHINE 官网快速询盘表单',
    remark: '关注废紫铜米 99.9%，要求核实 CIF 洛杉矶报价与认证工厂清单。',
  },
  'lead-leo': {
    intakeTime: '09:15',
    channelDetail: '2026 墨西哥工业废料展名片扫码',
    remark: '蒙特雷本地铜铝水箱拆解厂，询问如何上架货场供应。',
  },
  'lead-evan': {
    intakeTime: '16:10',
    channelDetail: '2026 亚特兰大金属回收展',
    remark: '已转化为 Cedar Metals Corp. 主联系人，目前推进企业认证补件。',
  },
  'lead-ava': {
    intakeTime: '16:12',
    channelDetail: '2026 亚特兰大金属回收展',
    remark: '同属 Cedar Metals Corp.，已点击退订群发营销邮件（仅排除营销发信）。',
  },
}

/**
 * 工作台新邮件提醒初始流（严格对齐 PDF P2/P7：公海回信优先高亮 + 自动过滤退信/退订/自动回复）
 */
export const INITIAL_WORKBENCH_EMAIL_ALERTS: WorkbenchEmailAlert[] = [
  {
    id: 'wb-mail-pool-summit',
    senderName: 'Leo Cruz',
    senderEmail: 'leo.cruz@summitcopper.mx',
    subject: 'Re: Inquiry on ISRI Ocean Cu/Al Radiator Scrap Buyers (300 MT/Month)',
    snippet:
      'Hola! We have 300 MT/month clean Cu/Al radiator scrap ready in Monterrey. Can you connect us with verified buyers and send Silver membership quote?',
    receivedAt: '2026-12-28 11:25',
    isUnread: true,
    isProcessed: false,
    targetType: 'company',
    companyId: 'comp-summit-pool',
    companyName: 'Summit Copper S.A. de C.V.',
    ownerName: null,
    isPublicPoolReply: true,
    noiseType: 'none',
    recentHistorySummary: '原跟进人超期回收公海后，客户主动回信求购并咨询会员报价，须优先认领响应！',
    lastOutboundAt: '2026-11-18 10:00',
    lastEffectiveReplyAt: '2026-12-22 21:30',
  },
  {
    id: 'wb-mail-northstar',
    senderName: 'Lukas Weber',
    senderEmail: 'l.weber@northstarmetal.de',
    subject: 'Re: Uncoated Bright Copper Wire (Millberry >99.95%) — Need 2 New Yards',
    snippet:
      'Thanks Qianqian. The Spanish supplier sample had thin tin coating—please send two verified pure uncoated Millberry yards before 14:00 today.',
    receivedAt: '2026-12-28 09:42',
    isUnread: true,
    isProcessed: false,
    targetType: 'company',
    companyId: 'comp-northstar',
    companyName: 'Northstar Metal GmbH',
    ownerName: '陈倩倩',
    isPublicPoolReply: false,
    noiseType: 'none',
    recentHistorySummary: '金牌战略买家，近 30 天有效沟通 4 次；今日明确提出补发无涂层亮铜货源诉求。',
    lastOutboundAt: '2026-12-19 09:10',
    lastEffectiveReplyAt: '2026-12-19 08:40',
  },
  {
    id: 'wb-mail-baltic',
    senderName: 'Marek Kowalski',
    senderEmail: 'marek@balticscrap.pl',
    subject: 'Re: Silver Trial Expiring Dec 31 — Confirming 2027 Annual PI Details',
    snippet:
      'We received 8 real inquiries during the 3-month trial! Please confirm bank wire instructions on PI-SUN-20261221-11 so our finance can pay before year-end.',
    receivedAt: '2026-12-28 08:55',
    isUnread: true,
    isProcessed: false,
    targetType: 'company',
    companyId: 'comp-baltic',
    companyName: 'Baltic Scrap Trading Sp. z o.o.',
    ownerName: '李志颖',
    isPublicPoolReply: false,
    noiseType: 'none',
    recentHistorySummary: '3 个月活动体验期将于 12-31 到期，客户主动回信确认打款转正细节。',
    lastOutboundAt: '2026-12-21 17:00',
    lastEffectiveReplyAt: '2026-12-21 19:45',
  },
  {
    id: 'wb-mail-meridian',
    senderName: 'Ella Park',
    senderEmail: 'ella.park@meridianplastics.com',
    subject: 'Re: 2027 Gold Membership Renewal & Mexican HDPE Supplier Shortlist',
    snippet:
      'Back from holiday—the 2026 sourcing summary looks great. Could you share the 3 newly verified Mexican HDPE suppliers before we release the renewal PO?',
    receivedAt: '2026-12-27 22:18',
    isUnread: true,
    isProcessed: false,
    targetType: 'company',
    companyId: 'comp-meridian',
    companyName: 'Meridian Plastics Inc.',
    ownerName: '陈倩倩',
    isPublicPoolReply: false,
    noiseType: 'none',
    recentHistorySummary: '此前近 30 天无有效回复，现已打破沉默回信，须尽快发送墨西哥 HDPE 名单促成续签！',
    lastOutboundAt: '2026-12-10 16:20',
    lastEffectiveReplyAt: '2026-11-12 09:45',
  },
  {
    id: 'wb-mail-lead-mia',
    senderName: 'Mia Chen',
    senderEmail: 'mia.chen@pacificwirescrap.com',
    subject: 'Re: Copper Granules 99.9% Monthly Demand (200 MT)',
    snippet:
      'Hi Qianqian, confirming we need 200 MT/month starting January. Please send the SUNSHINE registration link so our team can verify and post our RFQ.',
    receivedAt: '2026-12-27 16:40',
    isUnread: true,
    isProcessed: false,
    targetType: 'lead',
    leadId: 'lead-mia',
    companyName: 'Pacific Wire Scrap',
    ownerName: '陈倩倩',
    isPublicPoolReply: false,
    noiseType: 'none',
    recentHistorySummary: '线索首联后客户主动回信索要注册链接，可推进注册并转化为公司客户档案。',
    lastOutboundAt: '2026-12-19 09:30',
  },
  // 以下 3 封演示「自动过滤退信、退订与自动回复」（不计入新邮件未读红点）
  {
    id: 'wb-mail-noise-bounce',
    senderName: 'Mail Delivery Subsystem',
    senderEmail: 'mailer-daemon@googlemail.com',
    subject: 'Delivery Status Notification (Failure): vikram@shadowalloys.in',
    snippet: '550 5.1.1 The email account that you tried to reach does not exist. Permanent hard bounce.',
    receivedAt: '2026-12-28 07:12',
    isUnread: false,
    isProcessed: true,
    targetType: 'company',
    companyId: 'comp-blacklist',
    companyName: 'Shadow Alloys Trading Co.',
    ownerName: '刘刚',
    isPublicPoolReply: false,
    noiseType: 'bounce',
    noiseFilterReason: '系统已自动识别 550 硬退信（Mailer-Daemon），已从新邮件待办剔除并标记邮箱退信状态。',
    recentHistorySummary: '自动拦截的退信通知，不触发有效沟通更新。',
  },
  {
    id: 'wb-mail-noise-unsub',
    senderName: 'Ava Kim',
    senderEmail: 'ava.kim@cedarmetals.com',
    subject: 'Unsubscribe Request — Please remove from marketing list',
    snippet: 'Please remove my email address from your bulk newsletter and renewal campaign emails.',
    receivedAt: '2026-12-27 19:05',
    isUnread: false,
    isProcessed: true,
    targetType: 'company',
    companyId: 'comp-cedar',
    companyName: 'Cedar Metals Corp.',
    ownerName: '李志颖',
    isPublicPoolReply: false,
    noiseType: 'unsubscribe',
    noiseFilterReason: '命中退订关键词并自动同步个人级退订状态（仅排除该邮箱营销发信，同公司 Evan Lee 不受影响）。',
    recentHistorySummary: '自动归入退订拦截记录，不计入客户实质回信。',
  },
  {
    id: 'wb-mail-noise-ooo',
    senderName: 'Ben Cook (Auto-Reply)',
    senderEmail: 'ben.cook@westloopmetals.com',
    subject: 'Automatic reply: Out of Office until Jan 2 (Year-End Holiday)',
    snippet: 'Thank you for your message. I am currently out of office for year-end holidays with limited email access...',
    receivedAt: '2026-12-27 14:20',
    isUnread: false,
    isProcessed: true,
    targetType: 'company',
    companyId: 'comp-westloop',
    companyName: 'Westloop Metals LLC',
    ownerName: '刘刚',
    isPublicPoolReply: false,
    noiseType: 'auto_reply',
    noiseFilterReason: '识别邮件头 Auto-Submitted / Out of Office 自动回复，已自动过滤且绝不更新「最近有效沟通时间」。',
    recentHistorySummary: '假期自动回复已过滤，保留原续签回访待办。',
  },
]
