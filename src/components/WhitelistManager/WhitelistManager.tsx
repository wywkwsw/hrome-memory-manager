import React, { useState, useEffect } from 'react';
import { StorageManager } from '../../utils/storage';
import { TabManager } from '../../utils/tabManager';
import type { WhitelistItem } from '../../types/chrome';

interface WhitelistManagerProps {
  onWhitelistChange?: () => void;
}

const WhitelistManager: React.FC<WhitelistManagerProps> = ({ onWhitelistChange }) => {
  const [whitelist, setWhitelist] = useState<WhitelistItem[]>([]);
  const [newUrl, setNewUrl] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [currentTabUrl, setCurrentTabUrl] = useState('');

  useEffect(() => {
    loadWhitelist();
    loadCurrentTab();
  }, []);

  const loadWhitelist = async () => {
    try {
      const items = await StorageManager.getWhitelist();
      setWhitelist(items);
    } catch (error) {
      console.error('加载白名单失败:', error);
    }
  };

  const loadCurrentTab = async () => {
    try {
      const currentTab = await TabManager.getCurrentTab();
      if (currentTab && currentTab.url) {
        setCurrentTabUrl(currentTab.url);
      }
    } catch (error) {
      console.error('获取当前标签页失败:', error);
    }
  };

  const handleAddUrl = async () => {
    if (!newUrl.trim()) {
      return;
    }

    setIsAdding(true);
    try {
      const item = await StorageManager.addWhitelistItem(
        newUrl.trim(),
        newDescription.trim() || undefined
      );
      
      if (item) {
        await loadWhitelist();
        setNewUrl('');
        setNewDescription('');
        setShowAddForm(false);
        
        if (onWhitelistChange) {
          onWhitelistChange();
        }
      } else {
        alert('添加失败，该URL可能已存在');
      }
    } catch (error) {
      console.error('添加白名单项失败:', error);
      alert('添加失败: ' + (error instanceof Error ? error.message : '未知错误'));
    } finally {
      setIsAdding(false);
    }
  };

  const handleRemoveItem = async (id: string) => {
    const confirmed = window.confirm('确定要删除这个白名单项吗？');
    if (!confirmed) {
      return;
    }

    try {
      const success = await StorageManager.removeWhitelistItem(id);
      if (success) {
        await loadWhitelist();
        
        if (onWhitelistChange) {
          onWhitelistChange();
        }
      } else {
        alert('删除失败');
      }
    } catch (error) {
      console.error('删除白名单项失败:', error);
      alert('删除失败');
    }
  };

  const handleToggleEnabled = async (id: string, enabled: boolean) => {
    try {
      const success = await StorageManager.updateWhitelistItem(id, { enabled });
      if (success) {
        await loadWhitelist();
        
        if (onWhitelistChange) {
          onWhitelistChange();
        }
      }
    } catch (error) {
      console.error('更新白名单项失败:', error);
    }
  };

  const handleAddCurrentTab = () => {
    if (currentTabUrl) {
      try {
        const url = new URL(currentTabUrl);
        setNewUrl(url.origin);
        setShowAddForm(true);
      } catch (error) {
        setNewUrl(currentTabUrl);
        setShowAddForm(true);
      }
    }
  };

  const isValidUrl = (url: string) => {
    try {
      new URL(url);
      return true;
    } catch {
      return false;
    }
  };

  const formatUrl = (url: string) => {
    if (url.length > 40) {
      return url.substring(0, 37) + '...';
    }
    return url;
  };

  const formatDate = (timestamp: number) => {
    return new Date(timestamp).toLocaleDateString('zh-CN', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  return (
    <div className="card">
      <div className="card-header">
        <span>白名单管理 ({whitelist.filter(item => item.enabled).length})</span>
        <div style={{ display: 'flex', gap: '8px' }}>
          {currentTabUrl && (
            <button
              className="btn btn-small btn-secondary"
              onClick={handleAddCurrentTab}
              title="添加当前页面到白名单"
            >
              ➕
            </button>
          )}
          <button
            className="btn btn-small btn-secondary"
            onClick={() => setShowAddForm(!showAddForm)}
            title={showAddForm ? "取消添加" : "添加URL"}
          >
            {showAddForm ? '✖️' : '⚙️'}
          </button>
        </div>
      </div>

      <div className="card-content">
        {/* 添加表单 */}
        {showAddForm && (
          <div style={{ marginBottom: '16px', padding: '12px', backgroundColor: '#f8f9fa', borderRadius: '6px' }}>
            <div style={{ marginBottom: '8px' }}>
              <input
                type="url"
                className="input"
                placeholder="输入URL (如: https://example.com)"
                value={newUrl}
                onChange={(e) => setNewUrl(e.target.value)}
                style={{ marginBottom: '8px' }}
              />
              <input
                type="text"
                className="input"
                placeholder="描述 (可选)"
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
              />
            </div>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                className="btn btn-primary btn-small"
                onClick={handleAddUrl}
                disabled={isAdding || !newUrl.trim() || !isValidUrl(newUrl)}
                style={{ flex: 1 }}
              >
                {isAdding ? (
                  <>
                    <span className="loading" />
                    添加中...
                  </>
                ) : (
                  '添加到白名单'
                )}
              </button>
              <button
                className="btn btn-secondary btn-small"
                onClick={() => {
                  setShowAddForm(false);
                  setNewUrl('');
                  setNewDescription('');
                }}
              >
                取消
              </button>
            </div>
          </div>
        )}

        {/* 白名单列表 */}
        {whitelist.length === 0 ? (
          <div style={{ 
            textAlign: 'center', 
            padding: '20px', 
            color: '#5f6368',
            fontSize: '14px'
          }}>
            <div style={{ fontSize: '24px', marginBottom: '8px' }}>📝</div>
            <div>还没有白名单项</div>
            <div style={{ fontSize: '12px', marginTop: '4px' }}>
              添加重要网站到白名单，防止被误释放
            </div>
          </div>
        ) : (
          <ul className="list">
            {whitelist.map((item) => (
              <li key={item.id} className="list-item">
                <div className="list-item-content">
                  <div className="list-item-title">
                    {formatUrl(item.url)}
                  </div>
                  <div className="list-item-subtitle">
                    {item.description && (
                      <span>{item.description} • </span>
                    )}
                    <span>添加于 {formatDate(item.createdAt)}</span>
                  </div>
                </div>
                
                <div className="list-item-actions">
                  <button
                    className={`btn btn-small ${item.enabled ? 'btn-success' : 'btn-secondary'}`}
                    onClick={() => handleToggleEnabled(item.id, !item.enabled)}
                    title={item.enabled ? '点击禁用' : '点击启用'}
                  >
                    {item.enabled ? '✓' : '○'}
                  </button>
                  
                  <button
                    className="btn btn-small btn-danger"
                    onClick={() => handleRemoveItem(item.id)}
                    title="删除"
                  >
                    🗑️
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {/* 提示信息 */}
        {whitelist.length > 0 && (
          <div style={{ 
            marginTop: '12px', 
            fontSize: '12px', 
            color: '#5f6368',
            padding: '8px',
            backgroundColor: '#f8f9fa',
            borderRadius: '4px'
          }}>
            💡 白名单中的页面不会被释放内存。你可以随时启用/禁用或删除白名单项。
          </div>
        )}
      </div>
    </div>
  );
};

export default WhitelistManager;
