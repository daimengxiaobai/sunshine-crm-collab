export type WorkbenchTab = 'schedule' | 'new_leads' | 'mail_alerts' | 'renewals' | 'supervision'

export type MailFilterNoiseType = 'none' | 'bounce' | 'unsubscribe' | 'auto_reply'

export interface WorkbenchEmailAlert {
  id: string
  senderName: string
  senderEmail: string
  subject: string
  snippet: string
  receivedAt: string // YYYY-MM-DD HH:mm
  isUnread: boolean
  isProcessed: boolean
  targetType: 'company' | 'lead' | 'unknown'
  companyId?: string
  leadId?: string
  companyName: string
  ownerName: string | null // null = 公海客户
  isPublicPoolReply: boolean
  noiseType: MailFilterNoiseType
  noiseFilterReason?: string
  recentHistorySummary: string
  lastOutboundAt?: string
  lastEffectiveReplyAt?: string
}

export type SupervisionAnomalyType =
  | 'assigned_no_contact'
  | 'task_overdue'
  | 'unhandled_reply'
  | 'following_no_plan'

export interface SupervisionItem {
  id: string
  anomalyType: SupervisionAnomalyType
  anomalyLabel: string
  targetType: 'company' | 'lead'
  targetId: string
  targetName: string
  contactName: string
  ownerName: string
  waitHours: number
  waitLabel: string
  detail: string
  suggestedAction: string
  relatedTaskId?: string
  relatedMailId?: string
  isPool?: boolean
}

export interface UrgeRecord {
  itemId: string
  urgedBy: string
  urgedAt: string
  note: string
}

export interface CalendarDayCell {
  dateStr: string // YYYY-MM-DD
  dayNum: number
  weekday: number // 0=Sun..6=Sat
  isCurrentMonth: boolean
  isToday: boolean
}
