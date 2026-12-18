import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { refreshScrollbarStyle } from './lib/scrollStyle';
import './index.css';
import './radio.css';
import './components/scroll/scroll-area.css';

const rootEl = document.getElementById('root');
if (!rootEl) throw new Error('缺少 #root 节点');

// 量一次系统现在画的是哪种滚动条（传统 / 覆盖式），写在 <html data-scrollbars>；
// 整页标尺（ScrollArea）据此决定显隐节奏。浏览器自己那条一律藏掉（data-scrollbar-native="hidden"）：
// 右侧已经由整页标尺画了一条，原生那条再出现就是并排的两条。
// 窗口尺寸变化或重新获得焦点时会自动重量（macOS「根据鼠标或触控板自动」会换画法）。
refreshScrollbarStyle();

createRoot(rootEl).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
