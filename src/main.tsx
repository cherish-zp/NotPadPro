import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";
// 星夜流心皮肤的统一视觉系统：必须排在 index.css 之后（与 .dark 同特异性，靠后者覆盖）
import "./skins/starryFlow.css";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
