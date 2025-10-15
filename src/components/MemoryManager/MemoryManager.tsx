import React, { useState, useEffect } from 'react';
import { TabManager } from '../../utils/tabManager';
import { StorageManager } from '../../utils/storage';
import browser from 'webextension-polyfill';
import type { ReleaseResult } from '../../types/chrome';

interface MemoryManagerProps {
  onReleaseComplete?: (result: ReleaseResult) => void;
}

const MemoryManager: React.FC<MemoryManagerProps> = ({ onReleaseComplete }) => {
  const [isReleasing, setIsReleasing] = useState(false);
  const [lastResult, setLastResult] = useState<ReleaseResult | null>(null);
  const [memoryInfo, setMemoryInfo] = useState({
    totalTabs: 0,
    activeTabs: 0,
    discardedTabs: 0,
    releasableTabs: 0
  });
  const [settings, setSettings] = useState({
    confirmBeforeRelease: true,
    showNotifications: true,
    proactiveDiscard: false
  });
  const [proactiveStatus, setProactiveStatus] = useState({
    isRunning: false,
    trackedTabs: 0
  });

  // 加载内存信息和设置
  useEffect(() => {
    loadMemoryInfo();
    loadSettings();
    loadProactiveStatus();
  }, []);

  const loadMemoryInfo = async () => {
    try {
      const info = await TabManager.getTabMemoryInfo();
      setMemoryInfo(info);
    } catch (error) {
      console.error('加载内存信息失败:', error);
    }
  };

  const loadSettings = async () => {
    try {
      const userSettings = await StorageManager.getSettings();
      setSettings({
        confirmBeforeRelease: userSettings.confirmBeforeRelease,
        showNotifications: userSettings.showNotifications,
        proactiveDiscard: userSettings.proactiveDiscard
      });
    } catch (error) {
      console.error('加载设置失败:', error);
    }
  };

  const loadProactiveStatus = async () => {
    try {
      const result = await browser.runtime.sendMessage({ action: 'getProactiveStatus' }) as any;
      if (result?.success) {
        setProactiveStatus({
          isRunning: result.isRunning || false,
          trackedTabs: result.trackedTabs || 0
        });
      }
    } catch (error) {
      console.error('加载Proactive Discard状态失败:', error);
    }
  };

  const handleReleaseMemory = async () => {
    // 确认对话框
    if (settings.confirmBeforeRelease) {
      const confirmed = window.confirm(
        `即将释放 ${memoryInfo.releasableTabs} 个标签页的内存，是否继续？`
      );
      if (!confirmed) {
        return;
      }
    }

    setIsReleasing(true);
    setLastResult(null);

    try {
      const result = await TabManager.releaseMemory();
      setLastResult(result);
      
      // 更新内存信息
      await loadMemoryInfo();
      
      // 通知父组件
      if (onReleaseComplete) {
        onReleaseComplete(result);
      }

      // 显示通知
      if (settings.showNotifications && result.success) {
        // 这里可以添加浏览器通知
        console.log('内存释放完成:', result.message);
      }
    } catch (error) {
      const errorResult: ReleaseResult = {
        success: false,
        releasedCount: 0,
        failedCount: 0,
        releasedTabs: [],
        failedTabs: [],
        message: '释放内存时发生错误',
        error: error instanceof Error ? error.message : '未知错误'
      };
      setLastResult(errorResult);
    } finally {
      setIsReleasing(false);
    }
  };

  const handleRestoreAll = async () => {
    if (memoryInfo.discardedTabs === 0) {
      return;
    }

    try {
      const restoredCount = await TabManager.restoreAllDiscardedTabs();
      await loadMemoryInfo();
      
      if (restoredCount > 0) {
        setLastResult({
          success: true,
          releasedCount: 0,
          failedCount: 0,
          releasedTabs: [],
          failedTabs: [],
          message: `成功恢复 ${restoredCount} 个标签页`
        });
      }
    } catch (error) {
      console.error('恢复标签页失败:', error);
    }
  };

  const handleDiagnose = async () => {
    try {
      // 获取详细的标签页信息进行诊断
      const result = await TabManager.getAllTabs();
      if (result.success) {
        // 分类标签页
        const activeTabs = result.tabs.filter(tab => !tab.discarded && tab.id !== result.currentTabId);
        const discardedTabs = result.tabs.filter(tab => tab.discarded);
        const specialPages = result.tabs.filter(tab => 
          tab.url.startsWith('chrome://') || 
          tab.url.startsWith('chrome-extension://') ||
          tab.url.startsWith('edge://') ||
          tab.url.startsWith('about:')
        );
        const currentTab = result.tabs.find(tab => tab.id === result.currentTabId);
        
        // 获取白名单信息
        const whitelist = await StorageManager.getWhitelistUrls();
        const whitelistedTabs = result.tabs.filter(tab => {
          return whitelist.some(whitelistUrl => {
            try {
              const pattern = whitelistUrl.replace(/\*/g, '.*');
              const regex = new RegExp(pattern);
              return regex.test(tab.url);
            } catch (e) {
              return tab.url.includes(whitelistUrl);
            }
          });
        });

        const diagnosticInfo = {
          totalTabs: result.tabs.length,
          activeTabs: activeTabs.length,
          discardedTabs: discardedTabs.length,
          specialPages: specialPages.length,
          whitelistedTabs: whitelistedTabs.length,
          currentTabId: result.currentTabId,
          tabDetails: {
            current: currentTab,
            active: activeTabs,
            discarded: discardedTabs,
            special: specialPages,
            whitelisted: whitelistedTabs
          }
        };
        
        console.log('详细诊断信息:', diagnosticInfo);
        
        // 构建详细的诊断报告
        let report = `=== Chrome内存管理器诊断报告 ===\n\n`;
        report += `📊 总体统计:\n`;
        report += `• 总标签页: ${diagnosticInfo.totalTabs}\n`;
        report += `• 活跃标签页: ${diagnosticInfo.activeTabs}\n`;
        report += `• 已释放标签页: ${diagnosticInfo.discardedTabs}\n`;
        report += `• 特殊页面: ${diagnosticInfo.specialPages}\n`;
        report += `• 白名单页面: ${diagnosticInfo.whitelistedTabs}\n`;
        report += `• 当前标签页ID: ${diagnosticInfo.currentTabId}\n\n`;

        // 当前标签页详情
        if (currentTab) {
          report += `🎯 当前标签页:\n`;
          report += `• ID: ${currentTab.id}\n`;
          report += `• 标题: ${currentTab.title}\n`;
          report += `• URL: ${currentTab.url}\n\n`;
        }

        // 活跃标签页详情
        if (activeTabs.length > 0) {
          report += `✅ 活跃标签页 (${activeTabs.length}个):\n`;
          activeTabs.slice(0, 5).forEach((tab, index) => {
            const isWhitelisted = whitelistedTabs.some(wTab => wTab.id === tab.id);
            const isSpecial = specialPages.some(sTab => sTab.id === tab.id);
            report += `${index + 1}. [ID:${tab.id}] ${tab.title}`;
            if (isWhitelisted) report += ` [白名单]`;
            if (isSpecial) report += ` [特殊页面]`;
            report += `\n   URL: ${tab.url}\n`;
          });
          if (activeTabs.length > 5) {
            report += `   ... 还有 ${activeTabs.length - 5} 个活跃标签页\n`;
          }
          report += `\n`;
        }

        // 已释放标签页详情
        if (discardedTabs.length > 0) {
          report += `💤 已释放标签页 (${discardedTabs.length}个):\n`;
          discardedTabs.slice(0, 5).forEach((tab, index) => {
            report += `${index + 1}. [ID:${tab.id}] ${tab.title}\n`;
            report += `   URL: ${tab.url}\n`;
          });
          if (discardedTabs.length > 5) {
            report += `   ... 还有 ${discardedTabs.length - 5} 个已释放标签页\n`;
          }
          report += `\n`;
        }

        // 特殊页面详情
        if (specialPages.length > 0) {
          report += `⚠️ 特殊页面 (${specialPages.length}个，无法释放):\n`;
          specialPages.slice(0, 3).forEach((tab, index) => {
            report += `${index + 1}. [ID:${tab.id}] ${tab.title}\n`;
            report += `   URL: ${tab.url}\n`;
          });
          if (specialPages.length > 3) {
            report += `   ... 还有 ${specialPages.length - 3} 个特殊页面\n`;
          }
          report += `\n`;
        }

        // 白名单页面详情
        if (whitelistedTabs.length > 0) {
          report += `🛡️ 白名单页面 (${whitelistedTabs.length}个，受保护):\n`;
          whitelistedTabs.slice(0, 3).forEach((tab, index) => {
            report += `${index + 1}. [ID:${tab.id}] ${tab.title}\n`;
            report += `   URL: ${tab.url}\n`;
          });
          if (whitelistedTabs.length > 3) {
            report += `   ... 还有 ${whitelistedTabs.length - 3} 个白名单页面\n`;
          }
          report += `\n`;
        }

        // 可释放标签页分析
        const releasableTabs = activeTabs.filter(tab => {
          const isWhitelisted = whitelistedTabs.some(wTab => wTab.id === tab.id);
          const isSpecial = specialPages.some(sTab => sTab.id === tab.id);
          return !isWhitelisted && !isSpecial;
        });

        report += `🧹 可释放分析:\n`;
        report += `• 可释放标签页: ${releasableTabs.length}个\n`;
        if (releasableTabs.length === 0) {
          report += `• 原因: 所有标签页都是当前页面、白名单页面、特殊页面或已被释放\n`;
        } else {
          report += `• 这些标签页可以被释放:\n`;
          releasableTabs.slice(0, 3).forEach((tab, index) => {
            report += `  ${index + 1}. ${tab.title}\n`;
          });
          if (releasableTabs.length > 3) {
            report += `  ... 还有 ${releasableTabs.length - 3} 个\n`;
          }
        }

        report += `\n💡 提示: 完整的技术信息已输出到浏览器控制台`;

        // 显示报告
        alert(report);
      }
    } catch (error) {
      console.error('诊断失败:', error);
      alert('诊断失败: ' + (error instanceof Error ? error.message : '未知错误'));
    }
  };

  const handleTriggerProactiveCheck = async () => {
    try {
      const result = await browser.runtime.sendMessage({ action: 'triggerProactiveCheck' }) as any;
      if (result?.success) {
        setLastResult({
          success: true,
          releasedCount: 0,
          failedCount: 0,
          releasedTabs: [],
          failedTabs: [],
          message: result.message || 'Proactive Discard 检查已触发'
        });
        
        // 刷新状态
        await loadMemoryInfo();
        await loadProactiveStatus();
      } else {
        setLastResult({
          success: false,
          releasedCount: 0,
          failedCount: 0,
          releasedTabs: [],
          failedTabs: [],
          message: 'Proactive Discard 检查失败',
          error: result?.error
        });
      }
    } catch (error) {
      console.error('触发Proactive Discard失败:', error);
      setLastResult({
        success: false,
        releasedCount: 0,
        failedCount: 0,
        releasedTabs: [],
        failedTabs: [],
        message: 'Proactive Discard 检查失败',
        error: error instanceof Error ? error.message : '未知错误'
      });
    }
  };

  const getMemoryStatusColor = () => {
    const ratio = memoryInfo.activeTabs / memoryInfo.totalTabs;
    if (ratio > 0.8) return '#ea4335'; // 红色
    if (ratio > 0.6) return '#f9ab00'; // 黄色
    return '#34a853'; // 绿色
  };

  return (
    <div className="card">
      <div className="card-header">
        <span>内存管理</span>
        <div style={{ display: 'flex', gap: '4px' }}>
          {settings.proactiveDiscard && (
            <button 
              className={`btn btn-small ${proactiveStatus.isRunning ? 'btn-success' : 'btn-secondary'}`}
              onClick={handleTriggerProactiveCheck}
              title={`Proactive Discard ${proactiveStatus.isRunning ? '运行中' : '未运行'} - 点击手动检查`}
            >
              🧠
            </button>
          )}
          <button 
            className="btn btn-small btn-secondary"
            onClick={handleDiagnose}
            title="诊断问题"
          >
            🔍
          </button>
          <button 
            className="btn btn-small btn-secondary"
            onClick={loadMemoryInfo}
            title="刷新信息"
          >
            🔄
          </button>
        </div>
      </div>
      
      <div className="card-content">
        {/* 内存状态显示 */}
        <div style={{ marginBottom: '16px' }}>
          <div style={{ 
            display: 'flex', 
            justifyContent: 'space-between', 
            marginBottom: '8px',
            fontSize: '12px',
            color: '#5f6368'
          }}>
            <span>标签页状态</span>
            <span>{memoryInfo.activeTabs}/{memoryInfo.totalTabs}</span>
          </div>
          
          <div style={{
            width: '100%',
            height: '6px',
            backgroundColor: '#f1f3f4',
            borderRadius: '3px',
            overflow: 'hidden'
          }}>
            <div style={{
              width: `${(memoryInfo.activeTabs / Math.max(memoryInfo.totalTabs, 1)) * 100}%`,
              height: '100%',
              backgroundColor: getMemoryStatusColor(),
              transition: 'width 0.3s ease'
            }} />
          </div>
          
          <div style={{ 
            display: 'grid', 
            gridTemplateColumns: settings.proactiveDiscard ? '1fr 1fr 1fr' : '1fr 1fr', 
            gap: '8px', 
            marginTop: '12px',
            fontSize: '12px'
          }}>
            <div>
              <div style={{ color: '#5f6368' }}>活跃标签页</div>
              <div style={{ fontWeight: '600', color: '#202124' }}>
                {memoryInfo.activeTabs}
              </div>
            </div>
            <div>
              <div style={{ color: '#5f6368' }}>已释放</div>
              <div style={{ fontWeight: '600', color: '#34a853' }}>
                {memoryInfo.discardedTabs}
              </div>
            </div>
            {settings.proactiveDiscard && (
              <div>
                <div style={{ color: '#5f6368' }}>智能监控</div>
                <div style={{ 
                  fontWeight: '600', 
                  color: proactiveStatus.isRunning ? '#34a853' : '#5f6368' 
                }}>
                  {proactiveStatus.isRunning ? '运行中' : '未运行'}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 操作按钮 */}
        <div style={{ display: 'flex', gap: '8px', marginBottom: '16px' }}>
          <button
            className="btn btn-primary"
            onClick={handleReleaseMemory}
            disabled={isReleasing || memoryInfo.releasableTabs === 0}
            style={{ flex: 1 }}
          >
            {isReleasing ? (
              <>
                <span className="loading" />
                释放中...
              </>
            ) : (
              <>
                🧹 释放内存 ({memoryInfo.releasableTabs})
              </>
            )}
          </button>
          
          {memoryInfo.discardedTabs > 0 && (
            <button
              className="btn btn-secondary"
              onClick={handleRestoreAll}
              title="恢复所有已释放的标签页"
            >
              ↩️
            </button>
          )}
        </div>

        {/* 结果显示 */}
        {lastResult && (
          <div className={`status ${lastResult.success ? 'status-success' : 'status-error'}`}>
            {lastResult.message}
            {lastResult.error && (
              <div style={{ fontSize: '11px', marginTop: '4px', opacity: 0.8 }}>
                错误详情: {lastResult.error}
              </div>
            )}
            {lastResult.failedCount > 0 && (
              <div style={{ fontSize: '11px', marginTop: '4px', opacity: 0.8 }}>
                失败的标签页: {lastResult.failedTabs.slice(0, 3).join(', ')}
                {lastResult.failedTabs.length > 3 && ` 等${lastResult.failedTabs.length}个`}
              </div>
            )}
            {lastResult.releasedCount > 0 && (
              <div style={{ fontSize: '11px', marginTop: '4px', opacity: 0.8 }}>
                已释放: {lastResult.releasedTabs.slice(0, 3).join(', ')}
                {lastResult.releasedTabs.length > 3 && ` 等${lastResult.releasedTabs.length}个`}
              </div>
            )}
          </div>
        )}

        {/* 提示信息 */}
        {memoryInfo.releasableTabs === 0 && memoryInfo.totalTabs > 1 && (
          <div className="status status-info">
            所有标签页都在白名单中或已被释放
          </div>
        )}
        
        {memoryInfo.totalTabs <= 1 && (
          <div className="status status-warning">
            只有当前标签页，无需释放内存
          </div>
        )}
      </div>
    </div>
  );
};

export default MemoryManager;
