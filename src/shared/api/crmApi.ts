import { apiRequest } from './httpClient'

// ==================== 00. Auth & Global Search ====================
export const authApi = {
  login: (username: string, password: string) =>
    apiRequest<{
      accessToken: string
      expiresAt: string
      sessionId: string
      user: {
        id: string
        username: string
        name: string
        department: string
        role: 'sales' | 'manager' | 'auditor' | 'admin'
        roleLabel: string
        phone?: string
        email?: string
        isSuperAdmin: boolean
      }
    }>('/api/auth/login', { method: 'POST', body: { username, password }, skipAuth: true }),

  logout: () => apiRequest<{ loggedOut: boolean }>('/api/auth/logout', { method: 'POST' }),

  me: () =>
    apiRequest<{
      id: string
      username: string
      name: string
      department: string
      role: 'sales' | 'manager' | 'auditor' | 'admin'
      roleLabel: string
      phone?: string
      email?: string
      isSuperAdmin: boolean
    }>('/api/auth/me'),

  getStaff: () =>
    apiRequest<
      Array<{
        id: string
        username: string
        name: string
        department: string
        role: 'sales' | 'manager' | 'auditor' | 'admin'
        roleLabel: string
        phone?: string
        email?: string
      }>
    >('/api/auth/staff'),

  sendSmsCode: (phone: string) =>
    apiRequest<{ sent: boolean; expiresInSeconds: number }>('/api/auth/sms-code', {
      method: 'POST',
      body: { phone },
      skipAuth: true,
    }),

  resetPassword: (phone: string, code: string, newPassword: string) =>
    apiRequest<{ reset: boolean }>('/api/auth/reset-password', {
      method: 'POST',
      body: { phone, code, newPassword },
      skipAuth: true,
    }),

  getSessions: () => apiRequest<any[]>('/api/auth/sessions'),
  revokeSession: (sessionId: string) => apiRequest<any>(`/api/auth/sessions/${sessionId}`, { method: 'DELETE' }),
}

export const searchApi = {
  globalSearch: (keyword: string) =>
    apiRequest<{ companies: any[]; leads: any[]; total: number }>('/api/search', {
      query: { keyword },
    }),
}

// ==================== 01. Workbench & Tasks ====================
export const tasksApi = {
  query: (params?: { scope?: string; status?: string; targetType?: string; page?: number; pageSize?: number }) =>
    apiRequest<{ items: any[]; total: number; page: number; pageSize: number }>('/api/tasks', { query: params }),

  upsert: (body: {
    targetType: 'company' | 'lead'
    targetId: string
    targetName: string
    contactName: string
    taskCategory: string
    title: string
    dueDate: string
    dueTime?: string
    ownerName?: string
    sourceSegmentId?: string
    note?: string
  }) => apiRequest<{ created: boolean; task: any }>('/api/tasks/upsert', { method: 'POST', body }),

  reschedule: (id: string, body: { newDate: string; newTime: string; reason: string }) =>
    apiRequest<any>(`/api/tasks/${id}/reschedule`, { method: 'PUT', body }),

  complete: (
    id: string,
    body: {
      nextStatus: string
      conclusion: string
      recheckDate?: string
      closeReason?: string
      nextFollowUp?: { title: string; dueDate: string; dueTime?: string }
    }
  ) => apiRequest<any>(`/api/tasks/${id}/complete`, { method: 'POST', body }),
}

export const workbenchApi = {
  getSummary: () => apiRequest<any>('/api/workbench/summary'),
  getSupervision: () => apiRequest<any[]>('/api/workbench/supervision'),
}

// ==================== 02. Dashboard ====================
export const dashboardApi = {
  getOverview: (ownerName?: string) => apiRequest<any>('/api/dashboard/overview', { query: { ownerName } }),
  getTrends: (days = 7, ownerName?: string) => apiRequest<any[]>('/api/dashboard/trends', { query: { days, ownerName } }),
  getFunnel: (ownerName?: string) => apiRequest<any>('/api/dashboard/funnel', { query: { ownerName } }),
  getOpsMetrics: (ownerName?: string) => apiRequest<any[]>('/api/dashboard/ops-metrics', { query: { ownerName } }),
  getDrilldown: (metric: string, ownerName?: string) =>
    apiRequest<any[]>('/api/dashboard/drilldown', { query: { metric, ownerName } }),
}

// ==================== 03. Mail & IM ====================
export const mailApi = {
  getMailboxes: () => apiRequest<any[]>('/api/mail/mailboxes'),
  saveMailbox: (body: any) => apiRequest<any>('/api/mail/mailboxes', { method: 'POST', body }),
  getThreads: (query?: { mailboxId?: string; folder?: string; unreadOnly?: boolean }) =>
    apiRequest<any[]>('/api/mail/threads', { query }),
  getMessages: (threadId: string) => apiRequest<any[]>(`/api/mail/threads/${threadId}/messages`),
  sendMail: (body: any) => apiRequest<any>('/api/mail/send', { method: 'POST', body }),
  attributeThread: (threadId: string, companyId: string) =>
    apiRequest<any>(`/api/mail/threads/${threadId}/attribute`, { method: 'PUT', body: { companyId } }),
  getTemplates: () => apiRequest<any[]>('/api/mail/templates'),
  saveTemplate: (body: any) => apiRequest<any>('/api/mail/templates', { method: 'POST', body }),
  getImMessages: (companyId?: string, channel?: string) =>
    apiRequest<any[]>('/api/mail/im-sessions', { query: { companyId, channel } }),
  recordImMessage: (body: any) => apiRequest<any>('/api/mail/im-sessions', { method: 'POST', body }),
}

// ==================== 04. Dedup ====================
export const dedupApi = {
  search: (keyword: string, fieldType = 'all') =>
    apiRequest<any[]>('/api/dedup/search', { query: { keyword, fieldType } }),
  evaluateImport: (rows: any[]) => apiRequest<any>('/api/dedup/import/evaluate', { method: 'POST', body: rows }),
  getExhibitionStats: () => apiRequest<any[]>('/api/dedup/exhibition-stats'),
  recordExhibitionLog: (body: any) => apiRequest<any>('/api/dedup/exhibition-logs', { method: 'POST', body }),
  merge: (body: { targetType: 'company' | 'lead'; masterId: string; mergedId: string; reason: string }) =>
    apiRequest<any>('/api/dedup/merge', { method: 'POST', body }),
  getBlacklistAudits: () => apiRequest<any[]>('/api/dedup/blacklist/audits'),
  applyBlacklist: (body: { companyId: string; actionType: 'block' | 'unblock'; reason: string }) =>
    apiRequest<any>('/api/dedup/blacklist/apply', { method: 'POST', body }),
  reviewBlacklist: (auditId: string, body: { reviewStatus: 'approved' | 'rejected'; reviewNote?: string }) =>
    apiRequest<any>(`/api/dedup/blacklist/${auditId}/review`, { method: 'POST', body }),
}

// ==================== 05. Leads ====================
export const leadsApi = {
  query: (params?: {
    scope?: string
    keyword?: string
    source?: string
    country?: string
    registerStatus?: string
    mailStatus?: string
    page?: number
    pageSize?: number
  }) => apiRequest<{ pageData: { items: any[]; total: number }; stats: any }>('/api/leads', { query: params }),

  getDetail: (id: string) => apiRequest<any>(`/api/leads/${id}`),
  create: (body: any) => apiRequest<any>('/api/leads', { method: 'POST', body }),
  claim: (id: string) => apiRequest<any>(`/api/leads/${id}/claim`, { method: 'POST' }),
  assign: (id: string, body: { newOwnerName?: string; autoByRule?: boolean; reason?: string }) =>
    apiRequest<any>(`/api/leads/${id}/assign`, { method: 'POST', body }),
  followUp: (id: string, body: any) => apiRequest<any>(`/api/leads/${id}/follow-up`, { method: 'POST', body }),
  updateTags: (id: string, tags: string[]) =>
    apiRequest<any>(`/api/leads/${id}/tags`, { method: 'PUT', body: { tags } }),
  convert: (id: string, body: any) => apiRequest<any>(`/api/leads/${id}/convert`, { method: 'POST', body }),
}

// ==================== 06. Companies ====================
export const companiesApi = {
  query: (params?: {
    scope?: string
    keyword?: string
    country?: string
    companyType?: string
    followUpStage?: string
    membershipState?: string
    page?: number
    pageSize?: number
  }) => apiRequest<{ items: any[]; total: number }>('/api/companies', { query: params }),

  getDetail: (id: string) => apiRequest<any>(`/api/companies/${id}`),
  create: (body: any) => apiRequest<any>('/api/companies', { method: 'POST', body }),
  claim: (id: string) => apiRequest<any>(`/api/companies/${id}/claim`, { method: 'POST' }),
  transfer: (id: string, body: { newOwnerName: string; reason: string }) =>
    apiRequest<any>(`/api/companies/${id}/transfer`, { method: 'POST', body }),
  followUp: (id: string, body: any) => apiRequest<any>(`/api/companies/${id}/follow-up`, { method: 'POST', body }),
  addContact: (id: string, body: any) => apiRequest<any>(`/api/companies/${id}/contacts`, { method: 'POST', body }),
  syncVerification: (id: string, body: { nextStatus: string; reviewNote?: string; versionNo?: string }) =>
    apiRequest<any>(`/api/companies/${id}/verification`, { method: 'PUT', body }),
  updateStoreStatus: (id: string, body: { nextStatus: string; reviewNote?: string }) =>
    apiRequest<any>(`/api/companies/${id}/store-status`, { method: 'PUT', body }),
  addMembership: (id: string, body: any) => apiRequest<any>(`/api/companies/${id}/memberships`, { method: 'POST', body }),
  createDeal: (id: string, body: any) => apiRequest<any>(`/api/companies/${id}/deals`, { method: 'POST', body }),
  updateDeal: (id: string, dealId: string, body: any) =>
    apiRequest<any>(`/api/companies/${id}/deals/${dealId}`, { method: 'PUT', body }),
  confirmCreditGrade: (id: string, body: { grade: string; reviewNote?: string }) =>
    apiRequest<any>(`/api/companies/${id}/credit-grade`, { method: 'PUT', body }),
}

// ==================== 05/06. Segments ====================
export const segmentsApi = {
  preview: (body: any) => apiRequest<any>('/api/segments/preview', { method: 'POST', body }),
  list: (targetType: 'lead' | 'company') => apiRequest<any[]>('/api/segments', { query: { targetType } }),
  execute: (body: any) => apiRequest<any>('/api/segments/execute', { method: 'POST', body }),
  refresh: (id: string) => apiRequest<any>(`/api/segments/${id}/refresh`, { method: 'POST' }),
  getBatchSnapshot: (batchId: string) => apiRequest<any[]>(`/api/segments/batches/${batchId}/snapshot`),
}

// ==================== 07. Admin ====================
export const adminApi = {
  listStaff: () => apiRequest<any[]>('/api/admin/staff'),
  createStaff: (body: any) => apiRequest<any>('/api/admin/staff', { method: 'POST', body }),
  updateStaff: (id: string, body: any) => apiRequest<any>(`/api/admin/staff/${id}`, { method: 'PUT', body }),
  listDictionaries: (dictType?: string) => apiRequest<any[]>('/api/admin/dictionaries', { query: { dictType } }),
  createDictionary: (body: any) => apiRequest<any>('/api/admin/dictionaries', { method: 'POST', body }),
  updateDictionary: (id: string, body: any) => apiRequest<any>(`/api/admin/dictionaries/${id}`, { method: 'PUT', body }),
  listOrders: (status?: string) => apiRequest<any[]>('/api/admin/orders', { query: { status } }),
  createOrder: (body: any) => apiRequest<any>('/api/admin/orders', { method: 'POST', body }),
  getAiUsage: (startDate?: string, endDate?: string) =>
    apiRequest<any>('/api/admin/ai-usage', { query: { startDate, endDate } }),
  recordAiUsage: (body: any) => apiRequest<any>('/api/admin/ai-usage/record', { method: 'POST', body }),
  listRules: () => apiRequest<any[]>('/api/admin/rules'),
  updateRule: (ruleKey: string, body: { isEnabled: boolean; ruleValueJson?: string }) =>
    apiRequest<any>(`/api/admin/rules/${ruleKey}`, { method: 'PUT', body }),
  listSyncLogs: (syncResult?: string) => apiRequest<any[]>('/api/admin/sync-status', { query: { syncResult } }),
  queryOperationLogs: (page = 1, pageSize = 30) =>
    apiRequest<any>('/api/admin/operation-logs', { query: { page, pageSize } }),
  triggerJob: (jobName: string) => apiRequest<any>(`/api/admin/jobs/${jobName}/trigger`, { method: 'POST' }),
}
