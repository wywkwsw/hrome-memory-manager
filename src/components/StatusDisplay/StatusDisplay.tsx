import React, { useState, useEffect } from 'react';
import { StorageManager } from '../../utils/storage';
import browser from 'webextension-polyfill';
import type { MemoryStatistics, ExtensionSettings } from '../../types/chrome';

interface StatusDisplayProps {
  onSettingsChange?: () => void;
}

const StatusDisplay: React.FC<StatusDisplayProps> = ({ onSettingsChange }) => {
  const [statistics, setStatistics] = useState<MemoryStatistics>({
    totalReleased: 0,
    lastReleaseTime: 0,
    releasedToday: 0,
    releasedThisWeek: 0
  });
  const [settings, setSettings] = useState<ExtensionSettings>({
    autoRelease: false,
    releaseInterval: 30,
    showNotifications: true,
    confirmBeforeRelease: true,
    proactiveDiscard: false,
    memoryThreshold: 80,
    idleTimeThreshold: 30,
    maxTabsBeforeDiscard: 20
  });
  const [showSettings, setShowSettings] = useState(false);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      const [stats, userSettings] = await Promise.all([
        StorageManager.getStatistics(),
        StorageManager.getSettings()
      ]);
      setStatistics(stats);
      setSettings(userSettings);
    } catch (error) {
      console.error('加载数据失败:', error);
    }
  };

  const handleSettingChange = async (key: keyof ExtensionSettings, value: any) => {
    const newSettings = { ...settings, [key]: value };
    setSettings(newSettings);
    
    try {
      await StorageManager.saveSettings(newSettings);
      
      // 如果是Proactive Discard设置变更，通知background脚本
      if (key === 'proactiveDiscard') {
        try {
          await browser.runtime.sendMessage({ 
            action: 'toggleProactiveDiscard', 
            enabled: value 
          });
        } catch (error) {
          console.error('切换Proactive Discard失败:', error);
        }
      }
      
      if (onSettingsChange) {
        onSettingsChange();
      }
    } catch (error) {
      console.error('保存设置失败:', error);
      // 恢复原设置
      setSettings(settings);
    }
  };

  const handleExportData = async () => {
    try {
      const data = await StorageManager.exportData();
      const blob = new Blob([data], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      
      const a = document.createElement('a');
      a.href = url;
      a.download = `chrome-memory-manager-backup-${new Date().toISOString().split('T')[0]}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (error) {
      console.error('导出数据失败:', error);
      alert('导出失败');
    }
  };

  const handleImportData = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    input.onchange = async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;

      try {
        const text = await file.text();
        const success = await StorageManager.importData(text);
        if (success) {
          alert('导入成功！');
          await loadData();
        } else {
          alert('导入失败，请检查文件格式');
        }
      } catch (error) {
        console.error('导入数据失败:', error);
        alert('导入失败');
      }
    };
    input.click();
  };

  const handleResetData = async () => {
    const confirmed = window.confirm(
      '确定要重置所有数据吗？这将清除白名单、设置和统计数据，此操作不可撤销。'
    );
    if (!confirmed) return;

    try {
      await StorageManager.clearAllData();
      await loadData();
      alert('数据已重置');
    } catch (error) {
      console.error('重置数据失败:', error);
      alert('重置失败');
    }
  };

  const formatLastReleaseTime = (timestamp: number) => {
    if (timestamp === 0) return '从未释放';
    
    const now = Date.now();
    const diff = now - timestamp;
    const minutes = Math.floor(diff / (1000 * 60));
    const hours = Math.floor(diff / (1000 * 60 * 60));
    const days = Math.floor(diff / (1000 * 60 * 60 * 24));

    if (minutes < 1) return '刚刚';
    if (minutes < 60) return `${minutes}分钟前`;
    if (hours < 24) return `${hours}小时前`;
    if (days < 7) return `${days}天前`;
    
    return new Date(timestamp).toLocaleDateString('zh-CN');
  };

  const getEfficiencyLevel = () => {
    if (statistics.totalReleased >= 100) return { level: '专家', color: '#34a853' };
    if (statistics.totalReleased >= 50) return { level: '熟练', color: '#1a73e8' };
    if (statistics.totalReleased >= 20) return { level: '进阶', color: '#f9ab00' };
    if (statistics.totalReleased >= 5) return { level: '新手', color: '#ea4335' };
    return { level: '初学者', color: '#5f6368' };
  };

  const efficiency = getEfficiencyLevel();

  return (
    <div className="card">
      <div className="card-header">
        <span>状态统计</span>
        <button
          className="btn btn-small btn-secondary"
          onClick={() => setShowSettings(!showSettings)}
          title="设置"
        >
          ⚙️
        </button>
      </div>

      <div className="card-content">
        {/* 统计信息 */}
        <div style={{ 
          display: 'grid', 
          gridTemplateColumns: '1fr 1fr', 
          gap: '12px', 
          marginBottom: '16px' 
        }}>
          <div style={{ textAlign: 'center' }}>
            <div style={{ 
              fontSize: '24px', 
              fontWeight: '600', 
              color: '#1a73e8',
              marginBottom: '4px'
            }}>
              {statistics.totalReleased}
            </div>
            <div style={{ fontSize: '12px', color: '#5f6368' }}>
              总计释放
            </div>
          </div>
          
          <div style={{ textAlign: 'center' }}>
            <div style={{ 
              fontSize: '24px', 
              fontWeight: '600', 
              color: '#34a853',
              marginBottom: '4px'
            }}>
              {statistics.releasedToday}
            </div>
            <div style={{ fontSize: '12px', color: '#5f6368' }}>
              今日释放
            </div>
          </div>
        </div>

        {/* 效率等级 */}
        <div style={{ 
          textAlign: 'center', 
          marginBottom: '16px',
          padding: '8px',
          backgroundColor: '#f8f9fa',
          borderRadius: '6px'
        }}>
          <div style={{ 
            fontSize: '14px', 
            fontWeight: '600', 
            color: efficiency.color,
            marginBottom: '4px'
          }}>
            🏆 {efficiency.level}用户
          </div>
          <div style={{ fontSize: '12px', color: '#5f6368' }}>
            上次释放: {formatLastReleaseTime(statistics.lastReleaseTime)}
          </div>
        </div>

        {/* 设置面板 */}
        {showSettings && (
          <div style={{ 
            marginTop: '16px',
            padding: '12px',
            backgroundColor: '#f8f9fa',
            borderRadius: '6px'
          }}>
            <div style={{ 
              fontSize: '14px', 
              fontWeight: '600', 
              marginBottom: '12px',
              color: '#202124'
            }}>
              扩展设置
            </div>

            {/* 设置选项 */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <label style={{ 
                display: 'flex', 
                alignItems: 'center', 
                gap: '8px',
                fontSize: '14px'
              }}>
                <input
                  type="checkbox"
                  checked={settings.confirmBeforeRelease}
                  onChange={(e) => handleSettingChange('confirmBeforeRelease', e.target.checked)}
                />
                释放前确认
              </label>

              <label style={{ 
                display: 'flex', 
                alignItems: 'center', 
                gap: '8px',
                fontSize: '14px'
              }}>
                <input
                  type="checkbox"
                  checked={settings.showNotifications}
                  onChange={(e) => handleSettingChange('showNotifications', e.target.checked)}
                />
                显示通知
              </label>

              <label style={{ 
                display: 'flex', 
                alignItems: 'center', 
                gap: '8px',
                fontSize: '14px'
              }}>
                <input
                  type="checkbox"
                  checked={settings.autoRelease}
                  onChange={(e) => handleSettingChange('autoRelease', e.target.checked)}
                />
                自动释放 (实验性)
              </label>

              <label style={{ 
                display: 'flex', 
                alignItems: 'center', 
                gap: '8px',
                fontSize: '14px'
              }}>
                <input
                  type="checkbox"
                  checked={settings.proactiveDiscard}
                  onChange={(e) => handleSettingChange('proactiveDiscard', e.target.checked)}
                />
                主动丢弃 (Proactive Discard)
              </label>

              {settings.autoRelease && (
                <div style={{ 
                  marginLeft: '24px',
                  marginTop: '4px',
                  marginBottom: '4px'
                }}>
                  <label style={{ 
                    display: 'flex', 
                    alignItems: 'center', 
                    gap: '8px',
                    fontSize: '13px'
                  }}>
                    间隔时间:
                    <select
                      value={settings.releaseInterval}
                      onChange={(e) => handleSettingChange('releaseInterval', parseInt(e.target.value))}
                      style={{ 
                        padding: '4px 8px', 
                        borderRadius: '4px', 
                        border: '1px solid #dadce0',
                        fontSize: '13px'
                      }}
                    >
                      <option value={15}>15分钟</option>
                      <option value={30}>30分钟</option>
                      <option value={60}>1小时</option>
                      <option value={120}>2小时</option>
                    </select>
                  </label>
                </div>
              )}

              {settings.proactiveDiscard && (
                <div style={{ 
                  marginLeft: '24px', 
                  marginTop: '8px',
                  padding: '12px', 
                  backgroundColor: '#f8f9fa', 
                  borderRadius: '6px',
                  border: '1px solid #e8eaed'
                }}>
                  <div style={{ 
                    fontSize: '13px', 
                    fontWeight: '600', 
                    marginBottom: '12px', 
                    color: '#202124',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px'
                  }}>
                    <span>🧠</span>
                    <span>主动丢弃设置</span>
                  </div>
                  
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <div style={{
                      display: 'grid',
                      gridTemplateColumns: '100px 1fr',
                      alignItems: 'center',
                      gap: '8px'
                    }}>
                      <label style={{ fontSize: '13px', color: '#5f6368' }}>
                        最大标签页数
                      </label>
                      <input
                        type="number"
                        min="10"
                        max="100"
                        value={settings.maxTabsBeforeDiscard}
                        onChange={(e) => handleSettingChange('maxTabsBeforeDiscard', parseInt(e.target.value))}
                        style={{ 
                          width: '70px',
                          padding: '4px 8px', 
                          borderRadius: '4px', 
                          border: '1px solid #dadce0',
                          fontSize: '13px'
                        }}
                      />
                    </div>

                    <div style={{
                      display: 'grid',
                      gridTemplateColumns: '100px 1fr',
                      alignItems: 'center',
                      gap: '8px'
                    }}>
                      <label style={{ fontSize: '13px', color: '#5f6368' }}>
                        空闲时间
                      </label>
                      <select
                        value={settings.idleTimeThreshold}
                        onChange={(e) => handleSettingChange('idleTimeThreshold', parseInt(e.target.value))}
                        style={{ 
                          width: '100px',
                          padding: '4px 8px', 
                          borderRadius: '4px', 
                          border: '1px solid #dadce0',
                          fontSize: '13px'
                        }}
                      >
                        <option value={15}>15分钟</option>
                        <option value={30}>30分钟</option>
                        <option value={60}>1小时</option>
                        <option value={120}>2小时</option>
                      </select>
                    </div>

                    <div style={{
                      display: 'grid',
                      gridTemplateColumns: '100px 1fr',
                      alignItems: 'center',
                      gap: '8px'
                    }}>
                      <label style={{ fontSize: '13px', color: '#5f6368' }}>
                        内存阈值
                      </label>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <input
                          type="number"
                          min="50"
                          max="95"
                          value={settings.memoryThreshold}
                          onChange={(e) => handleSettingChange('memoryThreshold', parseInt(e.target.value))}
                          style={{ 
                            width: '60px',
                            padding: '4px 8px', 
                            borderRadius: '4px', 
                            border: '1px solid #dadce0',
                            fontSize: '13px'
                          }}
                        />
                        <span style={{ fontSize: '13px', color: '#5f6368' }}>%</span>
                      </div>
                    </div>
                  </div>
                  
                  <div style={{ 
                    fontSize: '11px', 
                    color: '#5f6368', 
                    marginTop: '12px',
                    lineHeight: '1.4',
                    padding: '8px',
                    backgroundColor: '#fff',
                    borderRadius: '4px',
                    border: '1px solid #e8eaed'
                  }}>
                    💡 主动丢弃会根据标签页数量、空闲时间和内存使用情况自动释放标签页内存
                  </div>
                </div>
              )}
            </div>

            {/* 数据管理 */}
            <div style={{ 
              marginTop: '16px',
              paddingTop: '12px',
              borderTop: '1px solid #e8eaed'
            }}>
              <div style={{ 
                fontSize: '14px', 
                fontWeight: '600', 
                marginBottom: '8px',
                color: '#202124'
              }}>
                数据管理
              </div>
              
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  className="btn btn-small btn-secondary"
                  onClick={handleExportData}
                >
                  📤 导出
                </button>
                
                <button
                  className="btn btn-small btn-secondary"
                  onClick={handleImportData}
                >
                  📥 导入
                </button>
                
                <button
                  className="btn btn-small btn-danger"
                  onClick={handleResetData}
                >
                  🗑️重置
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 使用提示 */}
        {statistics.totalReleased === 0 && (
          <div style={{ 
            marginTop: '12px',
            fontSize: '12px',
            color: '#5f6368',
            padding: '8px',
            backgroundColor: '#e8f0fe',
            borderRadius: '4px',
            textAlign: 'center'
          }}>
            💡 点击"释放内存"按钮开始使用，释放不需要的标签页内存
          </div>
        )}
      </div>
    </div>
  );
};

export default StatusDisplay;
