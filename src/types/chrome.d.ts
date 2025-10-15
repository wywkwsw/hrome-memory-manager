// Chrome扩展相关类型定义

export interface WhitelistItem {
  id: string;
  url: string;
  pattern: string;
  description?: string;
  createdAt: number;
  enabled: boolean;
}

export interface StorageData {
  whitelist: WhitelistItem[];
  settings: ExtensionSettings;
  statistics: MemoryStatistics;
}

export interface ExtensionSettings {
  autoRelease: boolean;
  releaseInterval: number; // 分钟
  showNotifications: boolean;
  confirmBeforeRelease: boolean;
  proactiveDiscard: boolean; // 主动丢弃功能
  memoryThreshold: number; // 内存阈值百分比
  idleTimeThreshold: number; // 标签页空闲时间阈值（分钟）
  maxTabsBeforeDiscard: number; // 触发释放的最大标签页数量
}

export interface MemoryStatistics {
  totalReleased: number;
  lastReleaseTime: number;
  releasedToday: number;
  releasedThisWeek: number;
}

export interface TabInfo {
  id: number;
  title: string;
  url: string;
  active: boolean;
  discarded: boolean;
  favIconUrl?: string;
}

export interface ReleaseResult {
  success: boolean;
  releasedCount: number;
  failedCount: number;
  releasedTabs: string[];
  failedTabs: string[];
  message: string;
  error?: string;
}

export interface GetTabsResult {
  success: boolean;
  tabs: TabInfo[];
  currentTabId: number;
  error?: string;
}

// 消息类型
export interface ReleaseMemoryMessage {
  action: 'releaseMemory';
  currentTabId: number;
  whitelist: string[];
}

export interface GetTabsMessage {
  action: 'getTabs';
}

export type BackgroundMessage = ReleaseMemoryMessage | GetTabsMessage;
