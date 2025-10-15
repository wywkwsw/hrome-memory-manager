import browser from 'webextension-polyfill';
import { StorageManager } from './storage';
import type { ExtensionSettings } from '../types/chrome';

/**
 * Proactive Discard 主动内存管理器
 * 实现类似 chrome://discards/ 的主动丢弃功能
 */
export class ProactiveDiscardManager {
  private static instance: ProactiveDiscardManager;
  private intervalId: number | null = null;
  private isRunning = false;
  private lastActivityTime = new Map<number, number>(); // tabId -> lastActiveTime

  private constructor() {
    this.setupTabActivityTracking();
  }

  static getInstance(): ProactiveDiscardManager {
    if (!ProactiveDiscardManager.instance) {
      ProactiveDiscardManager.instance = new ProactiveDiscardManager();
    }
    return ProactiveDiscardManager.instance;
  }

  /**
   * 启动主动丢弃功能
   */
  async start(): Promise<void> {
    if (this.isRunning) {
      return;
    }

    const settings = await StorageManager.getSettings();
    if (!settings.proactiveDiscard) {
      return;
    }

    this.isRunning = true;
    console.log('启动 Proactive Discard 功能');

    // 每分钟检查一次
    this.intervalId = window.setInterval(async () => {
      await this.performProactiveDiscard();
    }, 60 * 1000);

    // 立即执行一次检查
    await this.performProactiveDiscard();
  }

  /**
   * 停止主动丢弃功能
   */
  stop(): void {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    this.isRunning = false;
    console.log('停止 Proactive Discard 功能');
  }

  /**
   * 重启功能（用于设置更新后）
   */
  async restart(): Promise<void> {
    this.stop();
    await this.start();
  }

  /**
   * 执行主动丢弃检查
   */
  private async performProactiveDiscard(): Promise<void> {
    try {
      const settings = await StorageManager.getSettings();
      
      if (!settings.proactiveDiscard) {
        this.stop();
        return;
      }

      // 获取所有标签页
      const tabs = await browser.tabs.query({});
      const currentTab = await browser.tabs.query({ active: true, currentWindow: true });
      const currentTabId = currentTab[0]?.id;

      console.log(`Proactive Discard 检查: ${tabs.length} 个标签页`);

      // 检查是否需要释放内存
      const shouldDiscard = await this.shouldTriggerDiscard(tabs, settings);
      
      if (!shouldDiscard) {
        return;
      }

      // 获取候选释放标签页
      const candidateTabs = await this.getCandidateTabsForDiscard(tabs, currentTabId, settings);
      
      if (candidateTabs.length === 0) {
        console.log('没有找到可释放的候选标签页');
        return;
      }

      // 按优先级排序并释放
      const sortedCandidates = this.sortTabsByDiscardPriority(candidateTabs);
      const tabsToDiscard = sortedCandidates.slice(0, Math.min(5, sortedCandidates.length)); // 一次最多释放5个

      console.log(`准备主动释放 ${tabsToDiscard.length} 个标签页`);

      let releasedCount = 0;
      for (const tab of tabsToDiscard) {
        try {
          if (tab.id && !tab.discarded) {
            // 调用discard API
            await browser.tabs.discard(tab.id);
            
            // 等待浏览器处理
            await new Promise(resolve => setTimeout(resolve, 100));
            
            // 验证是否真的被释放
            const updatedTab = await browser.tabs.get(tab.id);
            
            if (updatedTab.discarded) {
              releasedCount++;
              console.log(`✅ 主动释放标签页成功: ${tab.title}`);
            } else {
              console.warn(`⚠️ 标签页调用discard后未变为discarded: ${tab.title}`, {
                autoDiscardable: (updatedTab as any).autoDiscardable
              });
            }
          }
        } catch (error) {
          console.error(`释放标签页失败: ${tab.title}`, error);
        }
      }

      if (releasedCount > 0) {
        // 更新统计
        await StorageManager.updateStatistics(releasedCount);
        
        // 显示通知
        if (settings.showNotifications) {
          this.showDiscardNotification(releasedCount);
        }
      }

    } catch (error) {
      console.error('Proactive Discard 执行失败:', error);
    }
  }

  /**
   * 判断是否应该触发主动丢弃
   */
  private async shouldTriggerDiscard(tabs: browser.Tabs.Tab[], settings: ExtensionSettings): Promise<boolean> {
    // 检查标签页数量阈值
    if (tabs.length >= settings.maxTabsBeforeDiscard) {
      console.log(`标签页数量 (${tabs.length}) 超过阈值 (${settings.maxTabsBeforeDiscard})`);
      return true;
    }

    // 检查内存使用情况（模拟）
    const activeTabsCount = tabs.filter(tab => !tab.discarded).length;
    const memoryUsageRatio = (activeTabsCount / tabs.length) * 100;
    
    if (memoryUsageRatio >= settings.memoryThreshold) {
      console.log(`内存使用率 (${memoryUsageRatio.toFixed(1)}%) 超过阈值 (${settings.memoryThreshold}%)`);
      return true;
    }

    return false;
  }

  /**
   * 获取候选释放标签页
   */
  private async getCandidateTabsForDiscard(
    tabs: browser.Tabs.Tab[], 
    currentTabId: number | undefined, 
    settings: ExtensionSettings
  ): Promise<browser.Tabs.Tab[]> {
    const whitelist = await StorageManager.getWhitelistUrls();
    const now = Date.now();
    const idleThresholdMs = settings.idleTimeThreshold * 60 * 1000;

    return tabs.filter(tab => {
      // 跳过当前标签页
      if (tab.id === currentTabId) {
        return false;
      }

      // 跳过已释放的标签页
      if (tab.discarded) {
        return false;
      }

      // 跳过没有URL的标签页
      if (!tab.url) {
        return false;
      }

      // 跳过特殊页面
      if (this.isSpecialPage(tab.url)) {
        return false;
      }

      // 跳过白名单页面
      const isWhitelisted = whitelist.some(whitelistUrl => {
        try {
          const pattern = whitelistUrl.replace(/\*/g, '.*');
          const regex = new RegExp(pattern);
          return regex.test(tab.url || '');
        } catch (e) {
          return tab.url?.includes(whitelistUrl) || false;
        }
      });

      if (isWhitelisted) {
        return false;
      }

      // 检查空闲时间
      const lastActivity = this.lastActivityTime.get(tab.id || 0) || 0;
      const idleTime = now - lastActivity;
      
      return idleTime >= idleThresholdMs;
    });
  }

  /**
   * 按丢弃优先级排序标签页
   */
  private sortTabsByDiscardPriority(tabs: browser.Tabs.Tab[]): browser.Tabs.Tab[] {
    return tabs.sort((a, b) => {
      // 获取最后活动时间
      const aLastActivity = this.lastActivityTime.get(a.id || 0) || 0;
      const bLastActivity = this.lastActivityTime.get(b.id || 0) || 0;
      
      // 优先释放最久未使用的标签页
      if (aLastActivity !== bLastActivity) {
        return aLastActivity - bLastActivity;
      }

      // 其次考虑是否有音频播放
      if (a.audible !== b.audible) {
        return (a.audible ? 1 : 0) - (b.audible ? 1 : 0);
      }

      // 最后按标签页ID排序（较老的标签页优先）
      return (a.id || 0) - (b.id || 0);
    });
  }

  /**
   * 设置标签页活动跟踪
   */
  private setupTabActivityTracking(): void {
    // 监听标签页激活事件
    browser.tabs.onActivated.addListener((activeInfo) => {
      this.updateTabActivity(activeInfo.tabId);
    });

    // 监听标签页更新事件
    browser.tabs.onUpdated.addListener((tabId, changeInfo) => {
      if (changeInfo.status === 'complete' || changeInfo.url) {
        this.updateTabActivity(tabId);
      }
    });

    // 监听标签页创建事件
    browser.tabs.onCreated.addListener((tab) => {
      if (tab.id) {
        this.updateTabActivity(tab.id);
      }
    });

    // 监听标签页移除事件
    browser.tabs.onRemoved.addListener((tabId) => {
      this.lastActivityTime.delete(tabId);
    });
  }

  /**
   * 更新标签页活动时间
   */
  private updateTabActivity(tabId: number): void {
    this.lastActivityTime.set(tabId, Date.now());
  }

  /**
   * 检查是否为特殊页面
   */
  private isSpecialPage(url: string): boolean {
    const specialPrefixes = [
      'chrome://',
      'chrome-extension://',
      'edge://',
      'about:',
      'moz-extension://',
      'safari-extension://'
    ];

    return specialPrefixes.some(prefix => url.startsWith(prefix));
  }

  /**
   * 显示丢弃通知
   */
  private showDiscardNotification(count: number): void {
    // 这里可以使用 Chrome 通知 API
    console.log(`🧹 Proactive Discard: 自动释放了 ${count} 个标签页的内存`);
    
    // 如果需要，可以添加浏览器通知
    // browser.notifications.create({
    //   type: 'basic',
    //   iconUrl: 'icons/icon-48.png',
    //   title: 'Chrome内存管理器',
    //   message: `自动释放了 ${count} 个标签页的内存`
    // });
  }

  /**
   * 获取当前状态信息
   */
  getStatus(): {
    isRunning: boolean;
    trackedTabs: number;
    lastCheck: number;
  } {
    return {
      isRunning: this.isRunning,
      trackedTabs: this.lastActivityTime.size,
      lastCheck: Date.now()
    };
  }

  /**
   * 手动触发一次检查
   */
  async triggerManualCheck(): Promise<void> {
    console.log('手动触发 Proactive Discard 检查');
    await this.performProactiveDiscard();
  }
}

// 导出单例实例
export default ProactiveDiscardManager.getInstance();
