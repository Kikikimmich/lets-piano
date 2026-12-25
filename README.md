# lets-piano · P&NO 钢琴练习工作台

一个可本地运行的网站：将你导入的 PDF 钢琴谱识别为 MusicXML，播放乐谱，连接 MIDI 钢琴进行实时跟弹。采用 React + TypeScript + Vite + Express，复用开源的 Audiveris、OpenSheetMusicDisplay 和 Pitchy。

## 启动

需要 **Node.js 22.13+（推荐 Node 24）**。

```sh
npm install
npm run dev
```

访问 **http://localhost:5173**。前端 5173，后端 3001；Vite 已代理 `/api`。

工作区已配置好 Windows 版 Audiveris，刷新页面即可导入 PDF。首次在另一台 Windows 电脑安装 PDF 引擎：

```sh
npm run setup:omr
```

脚本从 Audiveris 官方 GitHub Release 下载 **5.11.0**，校验 SHA-256，使用 MSI 管理提取将引擎与自带 JRE 解压到项目的 `.omr/engine`，不做系统级安装。该目录和用户文件都已加入 `.gitignore`。服务器自动检测本地引擎，无需重启。

其他平台：从 [Audiveris 官方仓库](https://github.com/Audiveris/audiveris/releases) 安装对应版本，复制 `.env.example` 为 `.env`，设置 `AUDIVERIS_BIN` 指向可执行文件。启动器需能直接执行（Linux 可使用带 shebang 的可执行脚本），不要填写含参数的命令字符串。Windows 建议使用官方 console 版本。

## 功能

- **PDF 识谱**：上传 → Audiveris 异步任务 → MXL/MusicXML → 双行五线谱 → 真实钢琴采样播放。上传显示 PDF 首页预览、识谱状态和错误原因。
- **直接导入**：MusicXML、XML、压缩 MXL；保留乐谱的音高、时值、和弦、连音、休止、声部与拍号。
- **试听**：播放/暂停、跳转小节、拖动进度、30–200 BPM、循环、节拍器、音量、声部筛选、乐谱缩放与全屏。
- **Web MIDI**：设备选择、热插拔、实时 Note On/Off、力度、CC64 延音踏板；音符与琴键联动。
- **自动跟谱**：在“跟弹模式”点击开始，光标等待正确音符。和弦的目标音需同时按住，可逐键按下；松开的键不再计入和弦。可选择双手、右手、左手。开启自动跟进时，速度由你的演奏决定；关闭后按 BPM 定速练习。
- **音高识别**：麦克风使用 Pitchy 检测单音，以 A4=440 Hz 为基准显示音名与音分偏差；显示错音和命中率。
- **其他**：可点击的钢琴、电脑键盘 A–L 试弹、MIDI/MusicXML 导出、本地乐谱库、练习记录、手机布局。

首次试用：内置的是自制基础五指练习。还可下载 [示例 PDF](public/samples/five-finger-study.pdf)，在“导入乐谱”中上传测试完整识谱流程。示例不是第三方曲目。

MIDI 与麦克风需要用户主动授权，建议使用 **Chrome / Edge** 和 **localhost 或 HTTPS**。无设备时可点击琴键测试。暂停不会结束当前练习；点击重置、切换模式或完成乐谱时会保存本次记录。

## 已验证

```sh
npm test           # 音频时钟、变速、和弦/多键、延音踏板、连音、MXL 和错误文件
npm run build     # TypeScript 检查与生产构建
npm run test:omr  # 后端运行时测试真实 Audiveris PDF 转换，约几十秒
```

实际 PDF 测试：示例转换后得到 **48 个音符、8 小节、32 拍**。浏览器实测了试听进度、跟弹正确/错误音符反馈、自动前进、练习记录和手机布局。音符采用 AudioContext 时钟提前 350ms 调度，绘制光标与音频调度独立；变速、跳转、暂停会取消旧的预排音符。和弦共用准确的音频时间戳，谱面声部、实时琴键互不切断，音符保留完整时值。当前环境没有实体 MIDI 钢琴，硬件连通及真实麦克风采集仍需在有设备的机器上测试。

## 生产构建

```sh
npm run build
npm start
```

访问 http://localhost:3001，Express 同时提供前端和 API。项目当前定位为个人本地练习台；如需向公网提供多人服务，应另行实现用户身份、任务隔离和独立的 OMR 工作进程。原始 PDF 在任务结束后删除，识别产物保存在 `.data`，运行中的服务每小时清理 24 小时以前的任务产物。任务索引在内存中，重启后旧任务不能通过 API 恢复。浏览器乐谱库与记录使用 localStorage。

## 当前边界

- OMR 不能保证百分之百正确。优先使用清晰的印刷钢琴谱；手写、歪斜、低分辨率及复杂排版可能需要在 Audiveris / MuseScore 中校对，再导入 MusicXML。
- 当前时间轴按**书面顺序**播放；反复、跳房子、D.C./D.S.、装饰音、踏板记号和谱内速度变化尚未展开。初始速度与用户 BPM 生效。
- 麦克风模式是**单音检测**，不是复音转录。右手包含和弦时也应使用 MIDI；建议耳机监听，避免播放声音串入麦克风。
- 多个乐章导出时先载入第一个，其余结果保存在本地 `.data`。
- 文件最大 20 MB，每次最多四个等待/处理任务，识谱串行运行，单任务超时五分钟。
- 钢琴音色使用 Splendid Grand Piano 的公共领域 Steinway 单音采样，四个录制力度层、78 个 Ogg 文件（约 6.9 MB）随项目提供。附近音高以采样移调覆盖，音色加载完成后再开始播放；无需连接外部音色网站。MIDI 监听与乐谱试听共用采样钢琴，节拍器仍是独立提示音。来源见 `public/audio/splendid-grand/NOTICE.md`，可用 `npm run setup:piano` 还原采样文件。

## 开源组件

| 组件 | 用途 | 许可证 |
| --- | --- | --- |
| [OpenSheetMusicDisplay](https://github.com/opensheetmusicdisplay/opensheetmusicdisplay) | MusicXML 排版、五线谱和光标 | BSD-3-Clause |
| [Audiveris](https://github.com/Audiveris/audiveris) | PDF 光学乐谱识别，独立 CLI 进程 | AGPL-3.0 |
| [Pitchy](https://github.com/ianprime0509/pitchy) | 实时单音检测 | MIT |
| [PDF.js](https://github.com/mozilla/pdf.js) | PDF 首页预览 | Apache-2.0 |
| [Tonejs/Midi](https://github.com/Tonejs/Midi) | MIDI 文件导出 | MIT |
| [smplr](https://github.com/danigb/smplr) | 采样钢琴、力度分层与释放包络 | MIT |
| [Splendid Grand Piano](https://github.com/sfzinstruments/SplendidGrandPiano) | AKAI / Steinway 单音录音（非曲目） | 公共领域 |

Audiveris 保留上游许可证与源码链接；其二进制不提交到本项目。重新分发相关组件时需遵循各自许可证。
