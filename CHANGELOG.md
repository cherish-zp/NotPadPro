# 更新日志

本项目所有显著变更将记录于此文件。

格式基于 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，
版本号遵循 [语义化版本 2.0.0](https://semver.org/lang/zh-CN/)。

## [0.2.18] - 2026-12-03

### Added
- **内置 HTTP 请求工具（类 Postman，JetBrains .http 文件格式）**：
  - 侧栏「插件」下方新增 HTTP 视图：工作区根目录（可配置）下的文件夹/.http 文件树，
    支持新建/重命名（行内编辑，兼容中文输入法）/删除；`*.env.json` 环境文件自动发现
  - .http 文件成为一等公民：CM6 语法高亮（### 分隔、方法/URL/头/JSON body/{{变量}}）、
    顶部请求块导航条（### 注释即请求名，点击跳转）
  - 请求行左侧 IDEA 同款绿色 ▶ 运行按钮（点击发送该块），⌘⏎ 发送光标所在块
  - Rust reqwest 执行引擎（跟随重定向、30s 超时、可选跳过 SSL 校验），绕开浏览器
    CORS 限制可测任意内网接口；4xx/5xx 属正常响应
  - 响应面板：状态码着色/耗时/大小 + Body（JSON 自动格式化 / Raw）/ Headers / 复制；
    头部显示 {{变量}} 替换后的实际请求地址
  - 变量体系：http-client.env.json 环境（JetBrains 兼容，含 SSLConfiguration 节）+
    文件内 `@name = value` + `{{变量}}` 替换（env 优先）；发送前自动补载环境
    （重启/未开面板场景）；相对地址未配置变量时不发包并给出可读提示
  - IDEA 语法补齐：请求行 `HTTP/1.1` 尾巴、body 文件引用 `< ./file`（替换变量）与
    `< @./file`（不替换）
  - SSL：环境 `SSLConfiguration.verifyHostCertificate: false` 时跳过证书校验
    （内网自签名/私有 CA 场景）

### Fixed
- 行内重命名输入法兼容：改非受控 input + 组合态防护，中文打字不再丢字/候选框漂移
- 重命名/打开等文件操作的 Tauri 参数使用 camelCase 约定（此前部分双词参数静默失效）

## [0.2.7] - 2026-11-19

### Added
- **流光背景（圣手捕影同款）**：捕影 9 套动态流光皮肤（静谧/极光/幻彩流光/渐变/丝带/
  波浪/网格/星尘/流星）逐参数移植为 CSS 渲染引擎（呼吸/公转/摇摆光斑、conic 彩环
  morph、流星、星尘、field 遮罩、暗角、幻彩 6 色调色板 8s 轮换交叉淡化）；默认
  「跟随捕影」继承模式（读取捕影当前皮肤设置，背景统一），亦可固定某款/随机/关闭；
  尊重系统「减弱动态效果」。参数锁定测试 39 个，渲染引擎 DOM 测试 13 个。

## [0.2.6] - 2026-11-18


### Added
- **换行符 CRLF / LF 全链路支持**：打开文件时后端在原始字节上检测首个换行序列，
  状态栏正确显示 LF / CRLF（此前永远显示 LF）；保存按标签换行符写盘（修复
  CodeMirror `toString` 恒用 `\n` 导致 CRLF 文件保存后被静默转成 LF 的问题）；
  在 ⚙ 面板切换换行符时正文同步转换并置脏。
- **显示换行符**：每行行尾渲染 CRLF / LF 字样块（CRLF 橙色底、LF 黑底白字，
  悬停有说明；末行无换行符不标记），默认开启，⚙ 面板可关——与主流编辑器的
  「显示空白字符」一致，不用再猜文件用的哪种换行。
- 设置存储结构版本迁移：新增设置项且默认值变化时，旧数据里的旧默认不再覆盖
  新默认，用户主动修改过的选择则完整保留。

### Fixed
- 换行符下拉菜单改为不透明背景（原先半透明毛玻璃会被背景图片透出干扰文字），
  选项文案改为「LF — Mac / Linux」「CRLF — Windows」并附悬停解释；状态栏
  换行符值提亮并带 tooltip。设置持久化补 `settingsVersion` 版本标记。

## [0.2.4] - 2026-11-13

### Fixed
- **大文件重启恢复后编辑器空白、打字无反应**：正文超过 1MB 的文件标签持久化时省略
  正文（防 localStorage 爆配额），重启后异步从磁盘回读——但编辑器此前只在切换标签
  时才同步 store 内容，回读完成后无人通知，导致编辑区永远空白、输入被吞（状态栏
  行数/大小却正常，看似"整个编辑器卡死"）。现在外部内容变更（磁盘回读、编码切换
  重读）会写进编辑器文档；用字符串引用比较区分「自己防抖回写」与「外部变更」，
  击键热路径 O(1) 短路、零额外开销（新增 `externalContentSync` 6 个单元测试）。
  回读落库由三次 store 通知合并为一次 patch。
- **侧栏对比度**：便签栏文件名从次级文字色改为主文字色（浅色模式下不再发灰看不清），
  副路径去掉叠加透明度，激活项加粗，文件树行同步提亮；粉皮/深色模式自动适配。

## [0.2.3] - 2026-10-12

### Changed
- **自绘顶栏（编辑区净增一整行）**：原生标题栏与工具栏合并为一行 40px 毛玻璃顶栏——
  左侧标题显示当前标签名（无标签时为应用名），右侧高频动作（新建 / Markdown 预览 /
  保存 / 检查更新 / ⚙），中间空白为窗口拖拽区；macOS 保留系统红绿灯（Overlay 标题栏），
  Windows 自绘最小化/最大化/关闭。编码 / 语言 / 换行符 / 缩进（当前标签）与
  字号 / 自动换行（全局）收进 ⚙ 面板，行为与原工具栏一致。

### Fixed
- **Ctrl+F 搜索不再抢焦点 / 移动光标**：修复打搜索词时焦点被抢回编辑器、后续字母
  误打进正文的问题；现在只做查询高亮（全部匹配着色、当前项加深），回车仅在结果
  计数中循环，光标与焦点保持原位（`Esc` 关闭时才回编辑器）。新增真正的查询高亮
  装饰（此前并无高亮扩展，视觉全靠光标跳转），匹配计算抽为 `searchMatches`
  纯函数并配 9 个单测。
- **Tab 键修复**：无选区时在光标处插入缩进空格（此前 `indentWithTab` 会把整行
  连同内容一起右移）；有选区仍为缩进所选行，Shift+Tab 反向缩进不变，空格数跟随
  「缩进」设置（默认 2）。

## [0.2.2] - 2026-10-12

### Performance
- **Rust 后端**：全部重 IO 命令（读/写文件、目录列表、删除、贴图读取、编码探测等 13 个）
  改为 `async fn` + `spawn_blocking`，不再阻塞主线程；编码探测从整文件四轮全量解码试探
  改为采样前 64KB；`get_file_info` 流式数行（O(1) 内存，二进制文件不再误报 0 行）；
  `read_file_bytes` 加 20MB 上限防内存放大。
- **前端击键热路径**：状态栏行数走缓存（不再每击键 O(N) 全文切分）；光标更新加变化守卫；
  tabs 更新浅比较去重（无变化跳过通知与持久化）；便签持久化跳过无变化写入；
  设置写入 500ms 防抖；CodeMirror 内容同步 200ms 防抖（composition/blur 安全冲写）；
  Markdown 预览 / 查找替换防抖；侧栏拖拽 rAF 节流；全局键盘监听只挂一次；
  便签行与文件树行 memo 化。
- **包体积**：vite manualChunks 分包——主 chunk 1.33MB → **145KB（-89%）**，
  CodeMirror/react 独立 vendor chunk，DiffView 懒加载（diff 包随之按需拉取）。

### Changed
- **打开文件流水线三份实现合并**到 `src/utils/openFile.ts`（编码检测失败回落 UTF-8、
  语言推断、大小拦截的标准顺序）；修复 App.tsx 固定 UTF-8 与文件树点击丢语言两处漂移，
  新增 10 个单测。
- 设置面板 React.lazy 化（独立 chunk 12KB，打开设置时按需加载）。
- 移除死设置 `sidebarWidth`（实际布局一直是 MainLayout 本地状态），并防御性清理旧
  localStorage 遗留键。
- 删除死代码：后端 git_ops/search/state/utils 模块及 list_directory_recursive（前端零调用），
  前端 keybindings/formatters 工具、假插件数据、git 包装与陈旧 mock；Cargo 依赖 16 → 10 项
  （git2/regex/tokio/sha2/md-5/uuid/bytes/ignore/walkdir/dirs 移除），显著缩短编译时间。
- 颜色工具合并到 `src/utils/color.ts` 并补 14 个单测（设置面板与工具面板共用，消除双份实现）。
- CodeMirror 语法高亮改用 `--hl-*` CSS token（浅/深两套），修复深色主题下硬编码浅色
  对比度错误；搜索匹配高亮同步 token 化。
- `useTauri` 的浏览器 mock 仅在非 Tauri 环境生效（不再吞真实命令错误）。
- CI：`assemble-updater-json` 与 `sync-gitee` 两个 job 的 runner 钉到 ubuntu-24.04
  （ubuntu-latest 将于 2026-10-19 起迁移 Ubuntu 26，避免清单组装环境漂移）。
- Gitee 同步失败的报错改为可操作指引（令牌过期 / 缺 projects 权限时给出具体修复步骤）。
- 本地同步脚本 `sync-gitee-release.sh` 支持从 `~/.gitee-token` 读取令牌（环境变量优先）。
- CI 密钥归一化步骤兼容 Windows runner（stdout 强制 UTF-8，修复中文诊断输出崩溃），
  失败时打印收到内容的长度 / 行数 / 开头，并专门识别「贴成公钥」「读到空值」。

## [0.2.1] - 2026-10-11

### Added
- **界面皮肤「少女粉」🌸**：全新樱花奶油配色（浅色 51 项 token + 「粉夜」深色变体），
  设置 → 外观一键切换；皮肤接管强调色，工具栏/侧栏/弹窗全量换装。
- **编辑器图片背景**：支持选择本地图片作为编辑器背景（遮罩浓度 / 背景模糊可调），
  侧栏自动切换为毛玻璃浮层，设置 → 外观 → 背景图片。
- **更新按钮移至窗口右上角**：Codex 风格圆形状态按钮——待检 / 检查中旋转 /
  发现新版本脉动高亮 / 下载中显示进度 / 失败标红，点击即检查。
- **更新错误提示中文化**：updater 原始报错按类型转译（暂无新版本 / 网络失败 /
  签名校验失败 / 权限不足），不再向用户暴露英文原文。

### Fixed
- 应用内更新链路端到端验证通过（本地签名清单实测：检查 → 下载 → 校验 → 安装 → 重启）。

### Changed
- **依赖与构建链全面升级**：React 19、TypeScript 7（原生编译器）、Vite 8（Rolldown 内核）、
  Vitest 5、Zustand 5、diff 9、lucide-react 1.x、CodeMirror 6 全系最新、Tauri 2.12；
  Rust 侧 git2 0.21、dirs 7 并全量 `cargo update`。npm 依赖零过时。
- **移除未使用的 Tailwind CSS**：全项目无任何 Tailwind 工具类（样式走内联 style + CSS 变量），
  移除 tailwindcss / postcss / autoprefixer 依赖与配置；原由 Tailwind preflight 提供的
  全局重置（box-sizing、元素归一等）已以内联等价规则自持，渲染效果不变。
- **CI Actions 升级**：checkout v7 / setup-node v7 / upload-artifact v7 / tauri-action v1，
  Linux runner 升级 ubuntu-24.04，消除 Node.js 20 弃用警告。
- **应用更名「圣手编辑器」**：并入「圣手」系列本地工具（与圣手码头、圣手捕影同系列），
  品牌分层命名——用户可见名「圣手编辑器」、包内可执行名 `ShengShouBianJiQi`、
  identifier `com.cherish.shengshoubianjiqi`。
- **全新系列笔尖图标**：应用图标更换为圣手系列统一的笔尖视觉
  （macOS `.icns`、Windows `.ico` 全套尺寸同步更新）。

### Added（0.2.0 期间）
- **便签手动排序**：便签列表支持右键菜单「上移 / 下移」与鼠标拖拽两种方式调整顺序，
  排序结果持久化保存，重启后保持。
- **应用内一键更新**：接入 `tauri-plugin-updater`（minisign 签名验证，公钥内嵌），
  更新检查走双源端点——Gitee 常驻 latest release（国内可达）优先、GitHub 兜底；
  应用内可一键检查 / 下载 / 重启安装新版本。
- **GitHub Actions 多平台自动发布**：tag（`v*`）推送触发 CI 自动完成质量门禁
  （vitest 单测 + TypeScript 类型检查 + 前端构建 + Rust 测试）与三平台构建
  （macOS Apple Silicon / macOS Intel / Windows x64），自动创建 GitHub Release
  并重组更新器清单 latest.json；随后自动同步 Gitee Release（国内下载源）并维护
  Gitee 常驻 latest 更新检查端点；提供手动重跑与本地补传大附件入口。

[0.2.1]: https://github.com/cherish-zp/shengShouNotPadPro/releases/tag/v0.2.1
