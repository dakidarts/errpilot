import * as vscode from 'vscode';

export interface NotificationEvent {
  id: string;
  timestamp: number;
  type: 'info' | 'warning' | 'error' | 'success';
  title: string;
  message: string;
  source: string;
  actions?: Array<{
    label: string;
    command: string;
    args?: unknown[];
  }>;
  read: boolean;
}

const NOTIFICATION_HISTORY_KEY = 'errpilot.notificationHistory';
const MAX_NOTIFICATIONS = 50;

let notificationHistory: NotificationEvent[] = [];
let outputChannel: vscode.OutputChannel | null = null;

export function initNotificationCenter(channel: vscode.OutputChannel) {
  outputChannel = channel;
  loadNotificationHistory();
  return {
    dispose: () => {
      saveNotificationHistory();
    },
  };
}

function loadNotificationHistory() {
  try {
    const stored = vscode.workspace.getConfiguration('errpilot').get<NotificationEvent[]>(NOTIFICATION_HISTORY_KEY);
    if (stored && Array.isArray(stored)) {
      notificationHistory = stored.slice(-MAX_NOTIFICATIONS);
    }
  } catch {
    notificationHistory = [];
  }
}

function saveNotificationHistory() {
  try {
    void vscode.workspace.getConfiguration('errpilot').update(
      NOTIFICATION_HISTORY_KEY,
      notificationHistory.slice(-MAX_NOTIFICATIONS),
      vscode.ConfigurationTarget.Global
    );
  } catch {
    outputChannel?.appendLine('[ErrPilot] Failed to save notification history.');
  }
}

function generateId(): string {
  return `notif-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function addNotification(event: Omit<NotificationEvent, 'id' | 'timestamp' | 'read'>): NotificationEvent {
  const notification: NotificationEvent = {
    ...event,
    id: generateId(),
    timestamp: Date.now(),
    read: false,
  };

  notificationHistory.unshift(notification);
  if (notificationHistory.length > MAX_NOTIFICATIONS) {
    notificationHistory = notificationHistory.slice(0, MAX_NOTIFICATIONS);
  }

  // Show VS Code notification for important events
  if (event.type === 'error') {
    void vscode.window.showErrorMessage(`${event.title}: ${event.message}`);
  } else if (event.type === 'warning') {
    void vscode.window.showWarningMessage(`${event.title}: ${event.message}`);
  } else if (event.type === 'success') {
    void vscode.window.showInformationMessage(`${event.title}: ${event.message}`);
  }

  outputChannel?.appendLine(`[ErrPilot] [${event.type.toUpperCase()}] ${event.title}: ${event.message}`);

  saveNotificationHistory();
  return notification;
}

export function markAsRead(id: string) {
  const notification = notificationHistory.find((n) => n.id === id);
  if (notification) {
    notification.read = true;
    saveNotificationHistory();
  }
}

export function markAllAsRead() {
  for (const notification of notificationHistory) {
    notification.read = true;
  }
  saveNotificationHistory();
}

export function clearNotificationHistory() {
  notificationHistory = [];
  saveNotificationHistory();
}

export function getUnreadCount(): number {
  return notificationHistory.filter((n) => !n.read).length;
}

export function getNotifications(filter?: { type?: string; unreadOnly?: boolean }): NotificationEvent[] {
  let filtered = [...notificationHistory];

  if (filter?.type) {
    filtered = filtered.filter((n) => n.type === filter.type);
  }

  if (filter?.unreadOnly) {
    filtered = filtered.filter((n) => !n.read);
  }

  return filtered;
}

export async function showNotificationCenter() {
  const notifications = getNotifications();
  const unreadCount = getUnreadCount();

  if (notifications.length === 0) {
    void vscode.window.showInformationMessage('No notifications.');
    return;
  }

  const items = notifications.map((n) => ({
    label: `${n.read ? '○' : '●'} ${n.title}`,
    description: new Date(n.timestamp).toLocaleString(),
    detail: `${n.type.toUpperCase()} — ${n.message.slice(0, 80)}${n.message.length > 80 ? '...' : ''}`,
    notification: n,
  }));

  const selected = await vscode.window.showQuickPick(items, {
    placeHolder: `Notification Center (${unreadCount} unread)`,
    matchOnDescription: true,
    matchOnDetail: true,
  });

  if (selected) {
    markAsRead(selected.notification.id);

    const actions = ['Mark all as read', 'Clear history'];
    if (selected.notification.actions && selected.notification.actions.length > 0) {
      for (const action of selected.notification.actions) {
        actions.push(action.label);
      }
    }

    const action = await vscode.window.showInformationMessage(
      `${selected.notification.title}\n\n${selected.notification.message}`,
      ...actions
    );

    if (action === 'Mark all as read') {
      markAllAsRead();
      void vscode.window.showInformationMessage('All notifications marked as read.');
    } else if (action === 'Clear history') {
      clearNotificationHistory();
      void vscode.window.showInformationMessage('Notification history cleared.');
    } else if (action && selected.notification.actions) {
      const notificationAction = selected.notification.actions.find((a) => a.label === action);
      if (notificationAction) {
        void vscode.commands.executeCommand(notificationAction.command, ...(notificationAction.args || []));
      }
    }
  }
}

export function getNotificationSummary(): string {
  const unreadCount = getUnreadCount();
  const totalCount = notificationHistory.length;

  if (unreadCount === 0) {
    return '$(check) All caught up';
  }

  return `$(bell) ${unreadCount} unread of ${totalCount}`;
}
