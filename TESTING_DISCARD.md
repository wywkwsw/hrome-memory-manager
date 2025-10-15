# Tab Discard 功能测试指南

## 测试目标
验证 Chrome 内存管理器能否成功将标签页置于 discarded 状态，并在 `chrome://discards/` 中显示为 "DISCARDED"。

## 准备工作

### 1. 安装/更新扩展
1. 在Chrome中访问 `chrome://extensions/`
2. 启用"开发者模式"
3. 如果已安装旧版本，点击"移除"卸载
4. 点击"加载已解压的扩展程序"
5. 选择 `dist` 文件夹

### 2. 打开测试标签页
创建几个用于测试的标签页，建议：
- 3-5个简单的网页（如新闻网站、博客等）
- 1-2个复杂页面（如Gmail、Google Docs）
- 避免：视频播放页面、正在编辑的文档

### 3. 打开监控工具
在新标签页中打开：
1. `chrome://discards/` - 查看标签页生命周期状态
2. 扩展的Service Worker控制台（用于查看日志）
   - 在 `chrome://extensions/` 中找到扩展
   - 点击"检查视图 service worker"

## 测试步骤

### 测试1：基本释放功能

**操作：**
1. 点击扩展图标打开弹窗
2. 确保不在当前测试页面的标签页上
3. 点击"释放内存"按钮
4. 观察结果提示

**预期结果：**
- 扩展显示"成功释放 X 个标签页"
- Service Worker控制台显示：
  ```
  正在释放标签页: [页面标题] ID: [ID]
  ✅ 成功释放标签页: [页面标题] 验证状态: discarded = true
  ```

**验证：**
1. 刷新 `chrome://discards/` 页面
2. 查找被释放的标签页
3. 确认 "LifecycleState" 列显示为 "DISCARDED"
4. 确认 "Discarded" 列为 "Yes"

### 测试2：验证失败情况

**操作：**
1. 在Gmail或Google Docs等页面进行编辑
2. 尝试释放这些标签页

**预期结果：**
- Service Worker控制台可能显示：
  ```
  ⚠️ 标签页调用discard后未变为discarded状态: [页面标题]
  ```
- 这些页面计入失败计数
- 扩展显示详细的失败信息

**验证：**
1. 在 `chrome://discards/` 中检查这些页面
2. 确认 "Auto Discardable" 列可能为 "No"
3. 或者页面有 `beforeunload` 监听器

### 测试3：诊断功能

**操作：**
1. 打开扩展弹窗
2. 点击内存管理页面的 🔍 按钮
3. 查看诊断报告

**预期结果：**
- 显示详细的标签页统计
- 包括已释放、活跃、特殊页面等分类
- 控制台输出完整的诊断信息

### 测试4：Proactive Discard 功能

**操作：**
1. 打开扩展，切换到"统计"页面
2. 启用"主动丢弃 (Proactive Discard)"
3. 设置参数：
   - 最大标签页数：10
   - 空闲时间阈值：15分钟
   - 内存阈值：70%
4. 打开超过10个标签页
5. 切换到其他标签页并等待

**预期结果：**
- Service Worker控制台显示每分钟的检查日志
- 当条件满足时自动释放标签页
- 显示 "✅ 主动释放标签页成功: [标题]"

### 测试5：手动触发 Proactive Check

**操作：**
1. 启用 Proactive Discard 功能
2. 在内存管理页面点击 🧠 按钮

**预期结果：**
- 立即触发一次检查
- 根据当前条件释放合适的标签页
- 显示执行结果

## 调试技巧

### 查看详细日志
在 Service Worker 控制台中运行：

```javascript
// 查看所有标签页状态
chrome.tabs.query({}, (tabs) => {
  console.table(tabs.map(t => ({
    id: t.id,
    title: t.title?.substring(0, 30),
    active: t.active,
    discarded: t.discarded,
    autoDiscardable: t.autoDiscardable,
    audible: t.audible
  })));
});
```

### 手动测试 Discard API
```javascript
// 获取第一个非活跃标签页并尝试释放
chrome.tabs.query({active: false}, async (tabs) => {
  if (tabs.length > 0) {
    const tab = tabs[0];
    console.log('测试释放:', tab.title, tab.id);
    
    try {
      // 尝试设置为可丢弃
      await chrome.tabs.update(tab.id, { autoDiscardable: true });
      
      // 执行丢弃
      await chrome.tabs.discard(tab.id);
      
      // 验证结果
      setTimeout(() => {
        chrome.tabs.get(tab.id, (updated) => {
          console.log('释放后状态:', {
            discarded: updated.discarded,
            autoDiscardable: updated.autoDiscardable
          });
        });
      }, 200);
    } catch (error) {
      console.error('释放失败:', error);
    }
  }
});
```

## 常见问题

### Q: 显示成功但 chrome://discards 中仍显示 Active
**A:** 可能原因：
1. 刷新 `chrome://discards/` 页面
2. 页面可能有 beforeunload 监听器阻止丢弃
3. 浏览器策略可能限制丢弃
4. 查看Service Worker控制台的⚠️警告信息

### Q: 所有标签页都释放失败
**A:** 检查：
1. 是否所有标签页都在白名单中
2. 是否都是特殊页面（chrome://）
3. 是否都是当前活跃标签页
4. 浏览器版本是否过低（需要Chrome 54+）

### Q: autoDiscardable 设置失败
**A:** 这是正常的，某些Chrome版本或平台可能不支持此属性。扩展会记录日志但继续尝试释放。

## 成功标准

✅ 测试通过条件：
1. 能成功释放至少一个普通网页标签页
2. 在 `chrome://discards/` 中确认 LifecycleState 为 "DISCARDED"
3. 释放后的标签页点击会重新加载
4. 失败的标签页有清晰的日志说明原因
5. Proactive Discard 能够自动工作

⚠️ 部分通过：
- 某些特殊页面无法释放是正常的
- 带 beforeunload 的页面无法释放是预期行为
- autoDiscardable 设置失败但仍能释放是可接受的

❌ 测试失败：
- 所有普通网页都无法释放
- 没有任何验证日志输出
- 扩展报错或崩溃

## 报告问题

如果测试失败，请提供：
1. Chrome 版本（访问 `chrome://version/`）
2. 操作系统
3. Service Worker 控制台的完整日志
4. `chrome://discards/` 的截图
5. 尝试释放的页面URL
6. 测试时的具体步骤
