import browser from 'webextension-polyfill';
import type { WhitelistItem, StorageData, ExtensionSettings, MemoryStatistics } from '../types/chrome';

// 存储键名常量
const STORAGE_KEYS = {
  WHITELIST: 'whitelist',
  SETTINGS: 'settings',
  STATISTICS: 'statistics'
} as const;

// 默认设置
const DEFAULT_SETTINGS: ExtensionSettings = {
  autoRelease: false,
  releaseInterval: 30,
  showNotifications: true,
  confirmBeforeRelease: true,
  proactiveDiscard: false,
  memoryThreshold: 80, // 80%内存使用率
  idleTimeThreshold: 30, // 30分钟空闲时间
  maxTabsBeforeDiscard: 20 // 超过20个标签页时触发
};

// 默认统计数据
const DEFAULT_STATISTICS: MemoryStatistics = {
  totalReleased: 0,
  lastReleaseTime: 0,
  releasedToday: 0,
  releasedThisWeek: 0
};

/**
 * 存储工具类
 */
export class StorageManager {
  /**
   * 获取白名单
   */
  static async getWhitelist(): Promise<WhitelistItem[]> {
    try {
      const result = await browser.storage.sync.get(STORAGE_KEYS.WHITELIST);
      return (result[STORAGE_KEYS.WHITELIST] as WhitelistItem[]) || [];
    } catch (error) {
      console.error('获取白名单失败:', error);
      return [];
    }
  }

  /**
   * 保存白名单
   */
  static async saveWhitelist(whitelist: WhitelistItem[]): Promise<boolean> {
    try {
      await browser.storage.sync.set({
        [STORAGE_KEYS.WHITELIST]: whitelist
      });
      return true;
    } catch (error) {
      console.error('保存白名单失败:', error);
      return false;
    }
  }

  /**
   * 添加白名单项
   */
  static async addWhitelistItem(url: string, description?: string): Promise<WhitelistItem | null> {
    try {
      const whitelist = await this.getWhitelist();
      
      // 检查是否已存在
      const exists = whitelist.some(item => item.url === url);
      if (exists) {
        throw new Error('该URL已在白名单中');
      }

      // 创建新项
      const newItem: WhitelistItem = {
        id: this.generateId(),
        url,
        pattern: this.urlToPattern(url),
        description,
        createdAt: Date.now(),
        enabled: true
      };

      // 添加到白名单
      whitelist.push(newItem);
      const success = await this.saveWhitelist(whitelist);
      
      return success ? newItem : null;
    } catch (error) {
      console.error('添加白名单项失败:', error);
      return null;
    }
  }

  /**
   * 删除白名单项
   */
  static async removeWhitelistItem(id: string): Promise<boolean> {
    try {
      const whitelist = await this.getWhitelist();
      const filteredList = whitelist.filter(item => item.id !== id);
      return await this.saveWhitelist(filteredList);
    } catch (error) {
      console.error('删除白名单项失败:', error);
      return false;
    }
  }

  /**
   * 更新白名单项
   */
  static async updateWhitelistItem(id: string, updates: Partial<WhitelistItem>): Promise<boolean> {
    try {
      const whitelist = await this.getWhitelist();
      const index = whitelist.findIndex(item => item.id === id);
      
      if (index === -1) {
        throw new Error('白名单项不存在');
      }

      // 更新项目
      whitelist[index] = { ...whitelist[index], ...updates };
      
      // 如果URL发生变化，更新pattern
      if (updates.url) {
        whitelist[index].pattern = this.urlToPattern(updates.url);
      }

      return await this.saveWhitelist(whitelist);
    } catch (error) {
      console.error('更新白名单项失败:', error);
      return false;
    }
  }

  /**
   * 获取设置
   */
  static async getSettings(): Promise<ExtensionSettings> {
    try {
      const result = await browser.storage.sync.get(STORAGE_KEYS.SETTINGS);
      return { ...DEFAULT_SETTINGS, ...(result[STORAGE_KEYS.SETTINGS] as Partial<ExtensionSettings> || {}) };
    } catch (error) {
      console.error('获取设置失败:', error);
      return DEFAULT_SETTINGS;
    }
  }

  /**
   * 保存设置
   */
  static async saveSettings(settings: Partial<ExtensionSettings>): Promise<boolean> {
    try {
      const currentSettings = await this.getSettings();
      const newSettings = { ...currentSettings, ...settings };
      
      await browser.storage.sync.set({
        [STORAGE_KEYS.SETTINGS]: newSettings
      });
      return true;
    } catch (error) {
      console.error('保存设置失败:', error);
      return false;
    }
  }

  /**
   * 获取统计数据
   */
  static async getStatistics(): Promise<MemoryStatistics> {
    try {
      const result = await browser.storage.sync.get(STORAGE_KEYS.STATISTICS);
      return { ...DEFAULT_STATISTICS, ...(result[STORAGE_KEYS.STATISTICS] as Partial<MemoryStatistics> || {}) };
    } catch (error) {
      console.error('获取统计数据失败:', error);
      return DEFAULT_STATISTICS;
    }
  }

  /**
   * 更新统计数据
   */
  static async updateStatistics(releasedCount: number): Promise<boolean> {
    try {
      const stats = await this.getStatistics();
      const now = Date.now();
      const today = new Date().setHours(0, 0, 0, 0);
      const thisWeek = this.getWeekStart(new Date()).getTime();

      // 重置每日统计
      if (stats.lastReleaseTime < today) {
        stats.releasedToday = 0;
      }

      // 重置每周统计
      if (stats.lastReleaseTime < thisWeek) {
        stats.releasedThisWeek = 0;
      }

      // 更新统计
      const newStats: MemoryStatistics = {
        totalReleased: stats.totalReleased + releasedCount,
        lastReleaseTime: now,
        releasedToday: stats.releasedToday + releasedCount,
        releasedThisWeek: stats.releasedThisWeek + releasedCount
      };

      await browser.storage.sync.set({
        [STORAGE_KEYS.STATISTICS]: newStats
      });
      return true;
    } catch (error) {
      console.error('更新统计数据失败:', error);
      return false;
    }
  }

  /**
   * 获取所有存储数据
   */
  static async getAllData(): Promise<StorageData> {
    const [whitelist, settings, statistics] = await Promise.all([
      this.getWhitelist(),
      this.getSettings(),
      this.getStatistics()
    ]);

    return {
      whitelist,
      settings,
      statistics
    };
  }

  /**
   * 清空所有数据
   */
  static async clearAllData(): Promise<boolean> {
    try {
      await browser.storage.sync.clear();
      return true;
    } catch (error) {
      console.error('清空数据失败:', error);
      return false;
    }
  }

  /**
   * 导出数据
   */
  static async exportData(): Promise<string> {
    try {
      const data = await this.getAllData();
      return JSON.stringify(data, null, 2);
    } catch (error) {
      console.error('导出数据失败:', error);
      throw error;
    }
  }

  /**
   * 导入数据
   */
  static async importData(jsonData: string): Promise<boolean> {
    try {
      const data: StorageData = JSON.parse(jsonData);
      
      // 验证数据格式
      if (!data.whitelist || !Array.isArray(data.whitelist)) {
        throw new Error('无效的数据格式');
      }

      // 保存数据
      await browser.storage.sync.set({
        [STORAGE_KEYS.WHITELIST]: data.whitelist,
        [STORAGE_KEYS.SETTINGS]: { ...DEFAULT_SETTINGS, ...data.settings },
        [STORAGE_KEYS.STATISTICS]: { ...DEFAULT_STATISTICS, ...data.statistics }
      });

      return true;
    } catch (error) {
      console.error('导入数据失败:', error);
      return false;
    }
  }

  /**
   * 检查URL是否在白名单中
   */
  static async isUrlWhitelisted(url: string): Promise<boolean> {
    try {
      const whitelist = await this.getWhitelist();
      return whitelist.some(item => {
        if (!item.enabled) return false;
        
        try {
          const regex = new RegExp(item.pattern);
          return regex.test(url);
        } catch (e) {
          // 如果正则表达式无效，使用简单匹配
          return url.includes(item.url);
        }
      });
    } catch (error) {
      console.error('检查白名单失败:', error);
      return false;
    }
  }

  /**
   * 获取白名单URL列表（用于background脚本）
   */
  static async getWhitelistUrls(): Promise<string[]> {
    try {
      const whitelist = await this.getWhitelist();
      return whitelist
        .filter(item => item.enabled)
        .map(item => item.url);
    } catch (error) {
      console.error('获取白名单URL失败:', error);
      return [];
    }
  }

  // 私有工具方法

  /**
   * 生成唯一ID
   */
  private static generateId(): string {
    return Date.now().toString(36) + Math.random().toString(36).substr(2);
  }

  /**
   * URL转换为匹配模式
   */
  private static urlToPattern(url: string): string {
    try {
      const urlObj = new URL(url);
      // 简单的域名匹配模式
      return `^https?://${urlObj.hostname.replace(/\./g, '\\.')}.*`;
    } catch (e) {
      // 如果URL无效，返回原始字符串的转义版本
      return url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }
  }

  /**
   * 获取一周的开始时间
   */
  private static getWeekStart(date: Date): Date {
    const d = new Date(date);
    const day = d.getDay();
    const diff = d.getDate() - day;
    return new Date(d.setDate(diff));
  }
}

// 导出默认实例
export default StorageManager;
