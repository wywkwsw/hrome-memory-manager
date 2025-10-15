import React, { useState, useCallback } from 'react';
import MemoryManager from '../components/MemoryManager';
import WhitelistManager from '../components/WhitelistManager';
import StatusDisplay from '../components/StatusDisplay';
import '../styles/global.css';
import type { ReleaseResult } from '../types/chrome';

const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'memory' | 'whitelist' | 'status'>('memory');
  const [refreshKey, setRefreshKey] = useState(0);

  // 强制刷新所有组件
  const handleRefresh = useCallback(() => {
    setRefreshKey(prev => prev + 1);
  }, []);

  const handleReleaseComplete = useCallback((result: ReleaseResult) => {
    // 释放完成后刷新所有组件
    handleRefresh();
    
    // 可以在这里添加更多的后续处理
    console.log('内存释放完成:', result);
  }, [handleRefresh]);

  const handleWhitelistChange = useCallback(() => {
    // 白名单变化后刷新内存管理器
    handleRefresh();
  }, [handleRefresh]);

  const handleSettingsChange = useCallback(() => {
    // 设置变化后刷新相关组件
    handleRefresh();
  }, [handleRefresh]);

  const tabs = [
    { id: 'memory', label: '内存管理', icon: '🧹' },
    { id: 'whitelist', label: '白名单', icon: '📝' },
    { id: 'status', label: '统计', icon: '📊' }
  ] as const;

  return (
    <div style={{ 
      minHeight: '500px',
      backgroundColor: 'white',
      display: 'flex',
      flexDirection: 'column'
    }}>
      {/* 头部 */}
      <div style={{
        padding: '16px 20px 12px',
        borderBottom: '1px solid #e8eaed',
        backgroundColor: '#f8f9fa'
      }}>
        <h1 style={{
          fontSize: '18px',
          fontWeight: '600',
          margin: '0 0 12px 0',
          color: '#202124',
          textAlign: 'center',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '8px'
        }}>
          🧹 Chrome内存管理器
        </h1>
        
        {/* 标签页导航 */}
        <div style={{
          display: 'flex',
          backgroundColor: 'white',
          borderRadius: '6px',
          padding: '4px',
          border: '1px solid #e8eaed'
        }}>
          {tabs.map((tab) => (
            <button
              key={tab.id}
              className={`btn ${activeTab === tab.id ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setActiveTab(tab.id)}
              style={{
                flex: 1,
                fontSize: '12px',
                padding: '8px 4px',
                border: 'none',
                borderRadius: '4px'
              }}
            >
              <span style={{ marginRight: '4px' }}>{tab.icon}</span>
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* 内容区域 */}
      <div style={{
        flex: 1,
        padding: '16px 20px 20px',
        overflow: 'auto'
      }}>
        {activeTab === 'memory' && (
          <MemoryManager
            key={`memory-${refreshKey}`}
            onReleaseComplete={handleReleaseComplete}
          />
        )}
        
        {activeTab === 'whitelist' && (
          <WhitelistManager
            key={`whitelist-${refreshKey}`}
            onWhitelistChange={handleWhitelistChange}
          />
        )}
        
        {activeTab === 'status' && (
          <StatusDisplay
            key={`status-${refreshKey}`}
            onSettingsChange={handleSettingsChange}
          />
        )}
      </div>

      {/* 底部信息 */}
      <div style={{
        padding: '12px 20px',
        borderTop: '1px solid #e8eaed',
        backgroundColor: '#f8f9fa',
        textAlign: 'center'
      }}>
        <div style={{
          fontSize: '11px',
          color: '#5f6368',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '8px'
        }}>
          <span>v1.0.0</span>
          <span>•</span>
          <button
            style={{
              background: 'none',
              border: 'none',
              color: '#1a73e8',
              fontSize: '11px',
              cursor: 'pointer',
              textDecoration: 'underline'
            }}
            onClick={handleRefresh}
            title="刷新所有数据"
          >
            刷新
          </button>
        </div>
      </div>
    </div>
  );
};

export default App;
