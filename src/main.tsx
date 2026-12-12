import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";
// 高级白 Porcelain 面层（默认浅色基座；深色/皮肤类不匹配时自然退出）
import "./styles/theme-porcelain.css";
// 星夜流心皮肤的统一视觉系统：必须排在 index.css 之后（与 .dark 同特异性，靠后者覆盖）
import "./skins/starryFlow.css";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
