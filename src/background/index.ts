import browser from 'webextension-polyfill';
import ProactiveDiscardManager from '../utils/proactiveDiscard';

// 消息类型定义
interface ReleaseMemoryMessage {
  action: 'releaseMemory';
  currentTabId: number;
  whitelist: string[];
}

interface GetTabsMessage {
  action: 'getTabs';
}

interface ProactiveDiscardMessage {
  action: 'toggleProactiveDiscard' | 'getProactiveStatus' | 'triggerProactiveCheck';
  enabled?: boolean;
}

type Message = ReleaseMemoryMessage | GetTabsMessage | ProactiveDiscardMessage;

// 辅助函数：尝试设置标签页为可自动丢弃
async function ensureAutoDiscardable(tabId: number): Promise<boolean> {
  try {
    // 尝试使用Chrome的autoDiscardable属性（如果可用）
    if ('update' in browser.tabs) {
      await browser.tabs.update(tabId, { autoDiscardable: true } as any);
      return true;
    }
  } catch (error) {
    console.log('设置autoDiscardable失败（可能不支持）:', error);
  }
  return false;
}

// 监听来自popup的消息
browser.runtime.onMessage.addListener(
  async (message: unknown) => {
    console.log('Background收到消息:', message);

    try {
      // 类型检查
      if (!message || typeof message !== 'object') {
        throw new Error('无效的消息格式');
      }

      const msg = message as Message;

      if (msg.action === 'releaseMemory') {
        const result = await handleReleaseMemory(msg);
        return result;
      } else if (msg.action === 'getTabs') {
        const result = await handleGetTabs();
        return result;
      } else if (msg.action === 'toggleProactiveDiscard') {
        const result = await handleToggleProactiveDiscard(msg.enabled || false);
        return result;
      } else if (msg.action === 'getProactiveStatus') {
        const result = await handleGetProactiveStatus();
        return result;
      } else if (msg.action === 'triggerProactiveCheck') {
        const result = await handleTriggerProactiveCheck();
        return result;
      }
      
      throw new Error('未知的消息类型');
    } catch (error) {
      console.error('Background处理消息时出错:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : '未知错误'
      };
    }
  }
);

// 处理释放内存请求
async function handleReleaseMemory(message: ReleaseMemoryMessage) {
  const { currentTabId, whitelist } = message;
  
  try {
    // 检查权限
    const hasPermission = await browser.permissions.contains({
      permissions: ['tabs']
    });
    
    if (!hasPermission) {
      throw new Error('缺少必要的标签页权限，请重新安装扩展');
    }

    // 获取所有标签页
    const tabs = await browser.tabs.query({});
    console.log('获取到标签页数量:', tabs.length);
    
    if (tabs.length === 0) {
      return {
        success: false,
        releasedCount: 0,
        failedCount: 0,
        releasedTabs: [],
        failedTabs: [],
        message: '未找到任何标签页',
        error: '无法获取标签页信息'
      };
    }

    let releasedCount = 0;
    let failedCount = 0;
    const releasedTabs: string[] = [];
    const failedTabs: string[] = [];

    for (const tab of tabs) {
      // 跳过当前标签页
      if (tab.id === currentTabId) {
        continue;
      }

      // 跳过没有URL的标签页
      if (!tab.url) {
        continue;
      }

      // 检查是否在白名单中
      const isWhitelisted = whitelist.some(whitelistUrl => {
        try {
          // 支持简单的通配符匹配
          const pattern = whitelistUrl.replace(/\*/g, '.*');
          const regex = new RegExp(pattern);
          return regex.test(tab.url || '');
        } catch (e) {
          // 如果正则表达式无效，使用简单的包含匹配
          return tab.url?.includes(whitelistUrl) || false;
        }
      });

      if (isWhitelisted) {
        console.log('跳过白名单页面:', tab.url);
        continue;
      }

      // 跳过特殊页面（chrome://、extension://等）
      if (tab.url.startsWith('chrome://') || 
          tab.url.startsWith('chrome-extension://') ||
          tab.url.startsWith('edge://') ||
          tab.url.startsWith('about:')) {
        continue;
      }

      // 尝试释放标签页内存
      try {
        if (tab.id) {
          // 检查标签页是否已经被释放
          if (tab.discarded) {
            console.log('标签页已被释放，跳过:', tab.title || tab.url);
            continue;
          }

          // 检查标签页是否可以被释放
          if (tab.active) {
            console.log('跳过活跃标签页:', tab.title || tab.url);
            continue;
          }

          console.log('正在释放标签页:', tab.title || tab.url, 'ID:', tab.id);
          
          // 尝试确保标签页可被丢弃
          await ensureAutoDiscardable(tab.id);
          
          // 调用discard API
          await browser.tabs.discard(tab.id);
          
          // 等待一小段时间让浏览器处理
          await new Promise(resolve => setTimeout(resolve, 100));
          
          // 验证标签页是否真的被释放了
          const updatedTab = await browser.tabs.get(tab.id);
          
          if (updatedTab.discarded) {
            releasedCount++;
            releasedTabs.push(tab.title || tab.url || '未知页面');
            console.log('✅ 成功释放标签页:', tab.title || tab.url, '验证状态: discarded =', updatedTab.discarded);
          } else {
            failedCount++;
            failedTabs.push(tab.title || tab.url || '未知页面');
            console.warn('⚠️ 标签页调用discard后未变为discarded状态:', tab.title || tab.url, {
              tabId: tab.id,
              autoDiscardable: (updatedTab as any).autoDiscardable,
              discarded: updatedTab.discarded,
              active: updatedTab.active
            });
          }
        }
      } catch (error) {
        failedCount++;
        failedTabs.push(tab.title || tab.url || '未知页面');
        console.error('释放标签页失败:', tab.title || tab.url, 'Error:', error);
        
        // 记录详细的错误信息
        if (error instanceof Error) {
          console.error('错误详情:', {
            name: error.name,
            message: error.message,
            tabId: tab.id,
            tabUrl: tab.url,
            tabActive: tab.active,
            tabDiscarded: tab.discarded
          });
        }
      }
    }

    // 构建详细的结果消息
    let message = '';
    if (releasedCount === 0 && failedCount === 0) {
      message = '没有找到可释放的标签页';
    } else if (releasedCount > 0 && failedCount === 0) {
      message = `成功释放 ${releasedCount} 个标签页`;
    } else if (releasedCount === 0 && failedCount > 0) {
      message = `释放失败，${failedCount} 个标签页无法释放`;
    } else {
      message = `成功释放 ${releasedCount} 个标签页，${failedCount} 个失败`;
    }

    console.log('内存释放完成:', {
      releasedCount,
      failedCount,
      totalProcessed: releasedCount + failedCount,
      totalTabs: tabs.length,
      message
    });

    return {
      success: releasedCount > 0 || (releasedCount === 0 && failedCount === 0),
      releasedCount,
      failedCount,
      releasedTabs,
      failedTabs,
      message
    };

  } catch (error) {
    console.error('释放内存过程中出错:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : '释放内存失败'
    };
  }
}

// 处理获取标签页信息请求
async function handleGetTabs() {
  try {
    const tabs = await browser.tabs.query({});
    const currentTab = await browser.tabs.query({ active: true, currentWindow: true });
    
    return {
      success: true,
      tabs: tabs.map(tab => ({
        id: tab.id,
        title: tab.title,
        url: tab.url,
        active: tab.active,
        discarded: tab.discarded
      })),
      currentTabId: currentTab[0]?.id
    };
  } catch (error) {
    console.error('获取标签页信息失败:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : '获取标签页信息失败'
    };
  }
}

// 处理Proactive Discard开关
async function handleToggleProactiveDiscard(enabled: boolean) {
  try {
    console.log(`${enabled ? '启用' : '禁用'} Proactive Discard 功能`);
    
    if (enabled) {
      await ProactiveDiscardManager.start();
    } else {
      ProactiveDiscardManager.stop();
    }

    return {
      success: true,
      enabled,
      message: `Proactive Discard 已${enabled ? '启用' : '禁用'}`
    };
  } catch (error) {
    console.error('切换 Proactive Discard 失败:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : '切换失败'
    };
  }
}

// 获取Proactive Discard状态
async function handleGetProactiveStatus() {
  try {
    const status = ProactiveDiscardManager.getStatus();
    return {
      success: true,
      ...status
    };
  } catch (error) {
    console.error('获取 Proactive Discard 状态失败:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : '获取状态失败'
    };
  }
}

// 手动触发Proactive Discard检查
async function handleTriggerProactiveCheck() {
  try {
    await ProactiveDiscardManager.triggerManualCheck();
    return {
      success: true,
      message: '已触发 Proactive Discard 检查'
    };
  } catch (error) {
    console.error('触发 Proactive Discard 检查失败:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : '触发检查失败'
    };
  }
}

// 扩展安装时的初始化
browser.runtime.onInstalled.addListener(async (details) => {
  console.log('Chrome内存管理器已安装:', details.reason);
  
  if (details.reason === 'install') {
    console.log('欢迎使用Chrome内存管理器！');
  }

  // 启动时检查是否需要启用 Proactive Discard
  try {
    // 这里需要导入 StorageManager，但为了避免循环依赖，我们延迟加载
    const { StorageManager } = await import('../utils/storage');
    const settings = await StorageManager.getSettings();
    
    if (settings.proactiveDiscard) {
      console.log('启动时启用 Proactive Discard');
      await ProactiveDiscardManager.start();
    }
  } catch (error) {
    console.error('启动时初始化 Proactive Discard 失败:', error);
  }
});

// 扩展启动时的初始化
browser.runtime.onStartup.addListener(async () => {
  console.log('Chrome内存管理器启动');
  
  try {
    const { StorageManager } = await import('../utils/storage');
    const settings = await StorageManager.getSettings();
    
    if (settings.proactiveDiscard) {
      console.log('启动时启用 Proactive Discard');
      await ProactiveDiscardManager.start();
    }
  } catch (error) {
    console.error('启动时初始化 Proactive Discard 失败:', error);
  }
});

// 导出类型供其他模块使用
export type { Message, ReleaseMemoryMessage, GetTabsMessage, ProactiveDiscardMessage };
