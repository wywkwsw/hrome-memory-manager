import browser from 'webextension-polyfill';
import type { 
  TabInfo, 
  ReleaseResult, 
  GetTabsResult, 
  BackgroundMessage,
  ReleaseMemoryMessage 
} from '../types/chrome';
import { StorageManager } from './storage';

/**
 * 标签页管理工具类
 */
export class TabManager {
  /**
   * 获取当前标签页信息
   */
  static async getCurrentTab(): Promise<TabInfo | null> {
    try {
      const tabs = await browser.tabs.query({ active: true, currentWindow: true });
      const currentTab = tabs[0];
      
      if (!currentTab || !currentTab.id) {
        return null;
      }

      return {
        id: currentTab.id,
        title: currentTab.title || '未知页面',
        url: currentTab.url || '',
        active: currentTab.active || false,
        discarded: currentTab.discarded || false,
        favIconUrl: currentTab.favIconUrl
      };
    } catch (error) {
      console.error('获取当前标签页失败:', error);
      return null;
    }
  }

  /**
   * 获取所有标签页信息
   */
  static async getAllTabs(): Promise<GetTabsResult> {
    try {
      const message: BackgroundMessage = { action: 'getTabs' };
      const result = await browser.runtime.sendMessage(message) as GetTabsResult;
      return result;
    } catch (error) {
      console.error('获取标签页信息失败:', error);
      return {
        success: false,
        tabs: [],
        currentTabId: 0,
        error: error instanceof Error ? error.message : '获取标签页信息失败'
      };
    }
  }

  /**
   * 释放内存（除当前标签页外的其他标签页）
   */
  static async releaseMemory(): Promise<ReleaseResult> {
    try {
      // 获取当前标签页
      const currentTab = await this.getCurrentTab();
      if (!currentTab) {
        throw new Error('无法获取当前标签页信息');
      }

      // 获取白名单
      const whitelist = await StorageManager.getWhitelistUrls();

      // 发送释放内存消息到background脚本
      const message: ReleaseMemoryMessage = {
        action: 'releaseMemory',
        currentTabId: currentTab.id,
        whitelist
      };

      const result = await browser.runtime.sendMessage(message) as ReleaseResult;

      // 更新统计数据
      if (result.success && result.releasedCount > 0) {
        await StorageManager.updateStatistics(result.releasedCount);
      }

      return result;
    } catch (error) {
      console.error('释放内存失败:', error);
      return {
        success: false,
        releasedCount: 0,
        failedCount: 0,
        releasedTabs: [],
        failedTabs: [],
        message: '释放内存失败',
        error: error instanceof Error ? error.message : '未知错误'
      };
    }
  }

  /**
   * 释放指定标签页的内存
   */
  static async releaseSpecificTab(tabId: number): Promise<boolean> {
    try {
      // 检查是否为当前标签页
      const currentTab = await this.getCurrentTab();
      if (currentTab && currentTab.id === tabId) {
        throw new Error('不能释放当前标签页');
      }

      // 获取标签页信息
      const tab = await browser.tabs.get(tabId);
      if (!tab.url) {
        throw new Error('无效的标签页');
      }

      // 检查是否在白名单中
      const isWhitelisted = await StorageManager.isUrlWhitelisted(tab.url);
      if (isWhitelisted) {
        throw new Error('该页面在白名单中，无法释放');
      }

      // 释放标签页
      await browser.tabs.discard(tabId);
      
      // 更新统计
      await StorageManager.updateStatistics(1);
      
      return true;
    } catch (error) {
      console.error('释放指定标签页失败:', error);
      return false;
    }
  }

  /**
   * 恢复被释放的标签页
   */
  static async restoreTab(tabId: number): Promise<boolean> {
    try {
      // 激活标签页（这会自动恢复被释放的标签页）
      await browser.tabs.update(tabId, { active: true });
      return true;
    } catch (error) {
      console.error('恢复标签页失败:', error);
      return false;
    }
  }

  /**
   * 获取可释放的标签页数量
   */
  static async getReleasableTabsCount(): Promise<number> {
    try {
      const result = await this.getAllTabs();
      if (!result.success) {
        return 0;
      }

      const currentTabId = result.currentTabId;
      const whitelist = await StorageManager.getWhitelistUrls();

      let count = 0;
      for (const tab of result.tabs) {
        // 跳过当前标签页
        if (tab.id === currentTabId) {
          continue;
        }

        // 跳过没有URL的标签页
        if (!tab.url) {
          continue;
        }

        // 跳过特殊页面
        if (this.isSpecialPage(tab.url)) {
          continue;
        }

        // 跳过白名单页面
        const isWhitelisted = whitelist.some(whitelistUrl => {
          try {
            const pattern = whitelistUrl.replace(/\*/g, '.*');
            const regex = new RegExp(pattern);
            return regex.test(tab.url);
          } catch (e) {
            return tab.url.includes(whitelistUrl);
          }
        });

        if (!isWhitelisted) {
          count++;
        }
      }

      return count;
    } catch (error) {
      console.error('获取可释放标签页数量失败:', error);
      return 0;
    }
  }

  /**
   * 获取已释放的标签页列表
   */
  static async getDiscardedTabs(): Promise<TabInfo[]> {
    try {
      const result = await this.getAllTabs();
      if (!result.success) {
        return [];
      }

      return result.tabs.filter(tab => tab.discarded);
    } catch (error) {
      console.error('获取已释放标签页列表失败:', error);
      return [];
    }
  }

  /**
   * 批量恢复已释放的标签页
   */
  static async restoreAllDiscardedTabs(): Promise<number> {
    try {
      const discardedTabs = await this.getDiscardedTabs();
      let restoredCount = 0;

      for (const tab of discardedTabs) {
        try {
          await this.restoreTab(tab.id);
          restoredCount++;
        } catch (error) {
          console.error(`恢复标签页 ${tab.id} 失败:`, error);
        }
      }

      return restoredCount;
    } catch (error) {
      console.error('批量恢复标签页失败:', error);
      return 0;
    }
  }

  /**
   * 检查标签页是否可以释放
   */
  static async canReleaseTab(tabId: number): Promise<boolean> {
    try {
      // 获取当前标签页
      const currentTab = await this.getCurrentTab();
      if (currentTab && currentTab.id === tabId) {
        return false; // 不能释放当前标签页
      }

      // 获取标签页信息
      const tab = await browser.tabs.get(tabId);
      if (!tab.url) {
        return false; // 没有URL的标签页不能释放
      }

      // 检查是否为特殊页面
      if (this.isSpecialPage(tab.url)) {
        return false;
      }

      // 检查是否在白名单中
      const isWhitelisted = await StorageManager.isUrlWhitelisted(tab.url);
      return !isWhitelisted;
    } catch (error) {
      console.error('检查标签页是否可释放失败:', error);
      return false;
    }
  }

  /**
   * 获取标签页内存使用情况（估算）
   */
  static async getTabMemoryInfo(): Promise<{
    totalTabs: number;
    activeTabs: number;
    discardedTabs: number;
    releasableTabs: number;
  }> {
    try {
      const result = await this.getAllTabs();
      if (!result.success) {
        return {
          totalTabs: 0,
          activeTabs: 0,
          discardedTabs: 0,
          releasableTabs: 0
        };
      }

      const totalTabs = result.tabs.length;
      const activeTabs = result.tabs.filter(tab => !tab.discarded).length;
      const discardedTabs = result.tabs.filter(tab => tab.discarded).length;
      const releasableTabs = await this.getReleasableTabsCount();

      return {
        totalTabs,
        activeTabs,
        discardedTabs,
        releasableTabs
      };
    } catch (error) {
      console.error('获取标签页内存信息失败:', error);
      return {
        totalTabs: 0,
        activeTabs: 0,
        discardedTabs: 0,
        releasableTabs: 0
      };
    }
  }

  // 私有工具方法

  /**
   * 检查是否为特殊页面（不能释放的页面）
   */
  private static isSpecialPage(url: string): boolean {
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
}

// 导出默认实例
export default TabManager;
