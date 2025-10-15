# Chrome 内存管理器

一个功能强大的 Chrome 扩展，用于智能管理浏览器标签页内存，提供手动释放和自动主动丢弃功能。

## ✨ 核心功能

### 🧹 一键内存释放
- 快速释放除当前标签页外的所有其他标签页内存
- 真实验证释放结果，确保标签页进入 discarded 状态
- 详细的成功/失败反馈和日志

### 🛡️ 白名单保护
- 保护重要页面不被释放
- 支持精确URL和通配符匹配
- 快速添加/删除/管理白名单项

### 🧠 Proactive Discard（主动丢弃）
类似 Chrome 内置的 `chrome://discards/` 功能：
- **自动监控**：持续跟踪所有标签页活动状态
- **智能触发**：根据多重条件自动释放内存
  - 标签页数量阈值（可调 10-100）
  - 内存使用阈值（可调 50%-95%）
  - 空闲时间阈值（15分钟-2小时）
- **优先级排序**：优先释放最久未使用的标签页
- **批量限制**：一次最多释放5个，避免系统负载

### 📊 统计与监控
- 总释放次数统计
- 今日/本周释放记录
- 最后释放时间
- Proactive Discard 运行状态

### 🔍 诊断工具
- 详细的标签页状态分析
- 自动分类（活跃/已释放/特殊/白名单）
- 完整的日志输出
- 问题排查辅助

## 🚀 快速开始

### 安装

#### 从源码安装（开发版）
1. 克隆仓库：
   ```bash
   git clone <repository-url>
   cd Cleaning-memory
   ```

2. 安装依赖并构建：
   ```bash
   npm install
   npm run build
   ```

3. 在 Chrome 中加载扩展：
   - 访问 `chrome://extensions/`
   - 启用"开发者模式"
   - 点击"加载已解压的扩展程序"
   - 选择 `dist` 文件夹

### 基本使用

#### 手动释放内存
1. 点击扩展图标打开弹窗
2. 在"内存管理"页面点击"释放内存"按钮
3. 查看释放结果和详细信息

#### 设置白名单
1. 切换到"白名单"标签页
2. 输入要保护的URL（支持通配符 `*`）
3. 点击"添加"按钮
4. 示例：
   - `https://mail.google.com/*` - 保护Gmail
   - `https://docs.google.com/*` - 保护Google Docs
   - `*://github.com/*` - 保护所有GitHub页面

#### 启用 Proactive Discard
1. 切换到"统计"标签页
2. 展开设置区域
3. 勾选"主动丢弃 (Proactive Discard)"
4. 配置参数：
   - **最大标签页数**：超过此数量时触发释放
   - **空闲时间阈值**：标签页多久未使用才释放
   - **内存阈值**：内存使用超过此百分比时触发
5. 点击保存

#### 手动触发检查
- 在内存管理页面点击 🧠 按钮
- 立即执行一次 Proactive Discard 检查

#### 诊断问题
- 在内存管理页面点击 🔍 按钮
- 查看详细的诊断报告
- 检查 Service Worker 控制台获取完整日志

## 🛠️ 技术栈

- **前端框架**: React 19 + TypeScript
- **构建工具**: Vite 7
- **扩展构建**: CRXJS Vite Plugin
- **API封装**: webextension-polyfill
- **扩展规范**: Chrome Manifest V3

## 📖 文档

- [Proactive Discard 功能说明](PROACTIVE_DISCARD.md)
- [Tab Discard 故障排除](DISCARD_TROUBLESHOOTING.md)
- [Tab Discard 测试指南](TESTING_DISCARD.md)
- [一般故障排除](TROUBLESHOOTING.md)
- [测试指南](TESTING.md)

## 🔧 开发

### 开发模式
```bash
npm run dev
```
启动 Vite 开发服务器，支持 HMR（热模块替换）。

### 构建生产版本
```bash
npm run build
```
生成优化后的生产版本到 `dist` 目录。

### 预览构建结果
```bash
npm run preview
```

## 📁 项目结构

```
Cleaning-memory/
├── dist/                    # 构建输出目录
├── public/                  # 静态资源
│   └── icons/              # 扩展图标
├── src/
│   ├── background/         # Service Worker
│   │   └── index.ts        # 后台逻辑、消息处理
│   ├── components/         # React 组件
│   │   ├── MemoryManager/  # 内存管理组件
│   │   ├── WhitelistManager/ # 白名单管理组件
│   │   └── StatusDisplay/  # 统计显示组件
│   ├── popup/              # 弹窗页面
│   │   ├── index.html      # 弹窗HTML
│   │   ├── index.tsx       # React 入口
│   │   └── App.tsx         # 主应用组件
│   ├── types/              # TypeScript 类型定义
│   │   └── chrome.d.ts     # Chrome API 类型
│   ├── utils/              # 工具类
│   │   ├── storage.ts      # 存储管理
│   │   ├── tabManager.ts   # 标签页管理
│   │   └── proactiveDiscard.ts # 主动丢弃管理器
│   └── styles/             # 样式文件
│       └── global.css      # 全局样式
├── manifest.json           # 扩展配置文件
├── vite.config.ts          # Vite 配置
├── tsconfig.json           # TypeScript 配置
└── package.json            # 项目依赖
```

## ⚙️ 核心实现

### 内存释放验证

扩展会验证每个标签页是否真的被释放：

```typescript
// 调用 discard API
await browser.tabs.discard(tab.id);

// 等待浏览器处理
await new Promise(resolve => setTimeout(resolve, 100));

// 验证结果
const updatedTab = await browser.tabs.get(tab.id);

if (updatedTab.discarded) {
  // 真正成功
  releasedCount++;
} else {
  // 失败，记录原因
  failedCount++;
}
```

### Proactive Discard 算法

1. **监控**: 跟踪所有标签页的活动时间
2. **检查**: 每分钟检查是否满足触发条件
3. **筛选**: 过滤出符合条件的候选标签页
4. **排序**: 按优先级排序（最久未用 > 无音频 > 创建时间）
5. **释放**: 批量释放（最多5个），验证结果
6. **统计**: 更新统计数据，显示通知

## 🔒 隐私与安全

- **无数据上传**: 所有数据仅存储在本地
- **最小权限**: 只请求必要的 `tabs` 和 `storage` 权限
- **开源透明**: 完整源码可审查
- **无追踪**: 不收集任何用户行为数据

## ⚠️ 限制与注意事项

### 无法释放的标签页
- 当前活跃的标签页
- 系统页面（`chrome://`、`edge://`、扩展页面）
- 白名单中的页面
- 带 `beforeunload` 监听器的页面（未保存数据）
- 正在播放媒体的标签页
- 被浏览器策略保护的页面

### 浏览器要求
- Chrome 54+ （支持 `tabs.discard` API）
- 推荐使用最新版 Chrome/Edge

### 性能建议
- 首次使用建议保持默认设置
- 超过50个标签页时可能需要较长时间
- 可以调整 Proactive Discard 参数优化体验

## 🐛 故障排除

### 释放失败
1. 查看 Service Worker 控制台日志
2. 使用诊断功能 🔍 检查标签页状态
3. 参考 [DISCARD_TROUBLESHOOTING.md](DISCARD_TROUBLESHOOTING.md)

### chrome://discards 状态不一致
- 刷新 `chrome://discards/` 页面
- 检查标签页的 `autoDiscardable` 属性
- 查看详细的日志输出（✅ 成功 / ⚠️ 失败）

### Proactive Discard 不工作
- 确认已在设置中启用
- 检查触发条件是否满足
- 查看 Service Worker 是否运行

## 📝 版本历史

### v1.0.0
- ✅ 基本内存释放功能
- ✅ 白名单管理
- ✅ Proactive Discard 主动丢弃
- ✅ 释放结果验证
- ✅ 详细日志和诊断工具
- ✅ 统计与监控

## 🤝 贡献

欢迎提交 Issue 和 Pull Request！

## 📄 许可证

MIT License

## 🙏 致谢

- Chrome Extension API 文档
- React 和 Vite 社区
- CRXJS 插件作者
- webextension-polyfill 项目
