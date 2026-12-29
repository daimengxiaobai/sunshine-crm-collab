import * as signalR from '@microsoft/signalr'
import { getAuthToken, isApiMode } from './httpClient'

export interface BusActivityPush {
  sourceModule: string
  targetModules: string
  actor: string
  action: string
  summary: string
  occurredAt: string
}

export interface RoleAlertPush {
  level: 'urgent' | 'warning' | 'info'
  badge: string
  title: string
  description: string
  targetType?: string
  targetId?: string
}

export interface TaskUpdatedPush {
  taskId: string
  targetType: string
  targetId: string
  title: string
  dueDate: string
  status: string
  changeType: string
}

export interface SignalRCallbacks {
  onBusActivity?: (payload: BusActivityPush) => void
  onRoleAlert?: (payload: RoleAlertPush) => void
  onTaskUpdated?: (payload: TaskUpdatedPush) => void
  onStateChange?: (connected: boolean) => void
}

let connection: signalR.HubConnection | null = null

export async function startCrmSignalR(callbacks: SignalRCallbacks): Promise<void> {
  if (!isApiMode()) return
  const token = getAuthToken()
  if (!token) return

  if (connection && connection.state === signalR.HubConnectionState.Connected) {
    return
  }

  const base = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '')
  connection = new signalR.HubConnectionBuilder()
    .withUrl(`${base}/hubs/crm-bus`, {
      accessTokenFactory: () => getAuthToken() || '',
    })
    .withAutomaticReconnect([0, 2000, 5000, 10000])
    .configureLogging(signalR.LogLevel.Warning)
    .build()

  connection.on('OnBusActivity', (payload: BusActivityPush) => {
    callbacks.onBusActivity?.(payload)
  })
  connection.on('OnRoleAlert', (payload: RoleAlertPush) => {
    callbacks.onRoleAlert?.(payload)
  })
  connection.on('OnTaskUpdated', (payload: TaskUpdatedPush) => {
    callbacks.onTaskUpdated?.(payload)
  })

  connection.onreconnected(() => callbacks.onStateChange?.(true))
  connection.onclose(() => callbacks.onStateChange?.(false))

  try {
    await connection.start()
    callbacks.onStateChange?.(true)
  } catch {
    callbacks.onStateChange?.(false)
  }
}

export async function stopCrmSignalR(): Promise<void> {
  if (connection) {
    try {
      await connection.stop()
    } catch {
      // ignore
    }
    connection = null
  }
}
