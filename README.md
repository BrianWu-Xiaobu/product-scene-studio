# Scene · 商品场景工作室

独立的 Apple Bento 风格商品场景生成页面，直接调用你已发布的 Dify Chatflow。

## 本地运行

需要 Node.js 22 或以上版本。

```sh
npm install
cp .env.example .env.local
# 在 .env.local 中填写服务端 DIFY_API_KEY
npm run build
npm run dev
```

当前机器已配置 `.env.local`，无需重新复制或填写。页面地址为 <http://localhost:3000>。修改前端后重新运行 `npm run build`；修改服务端后重启 `npm run dev`。

## 验收步骤

1. 打开本地页面，上传桌面的「商品图.png」。页面应显示商品预览、压缩前后大小，上传文件必须小于 3,000,000 字节。也可上传大于 3 MB 的手机原图；HEIC 在浏览器不能原生解码时，会按需加载转换模块。
2. 切换 7 种画面比例、3 种场景和 1–4 张数量。初始选择为 `1:1`、两种都要、2 张。
3. 点击「生成场景图片」。等待时依次显示上传、构思、生成、整理，显示实际等待时间；生成按钮和设定暂时禁用，避免重复提交。
4. 生成结束后检查图片墙。点击图片可放大；每张的「下载原图」应下载实际图片文件，文件扩展名跟随实际图片格式。
5. 缩窄浏览器或打开手机模拟视图，页面应改为单列布局，无横向溢出。
6. 浏览器开发者工具中，网络请求应发往本站 `/api/generate` 和 `/api/image`；浏览器源码与构建资源中不应出现 Dify API Key，也没有浏览器直连 Dify 的鉴权请求。

## Dify 接口

按官方 [Chatflow API](https://docs.dify.ai/en/api-reference/guides/chatflow) 实现：

- 服务端先通过 [`POST /files/upload`](https://docs.dify.ai/en/api-reference/files/upload-file) 上传压缩后的图片。
- 服务端通过 [`POST /chat-messages`](https://docs.dify.ai/en/api-reference/chat-messages/send-chat-message) 发起 `streaming` 请求；上传和生成使用相同的随机终端用户标识，每次生成开启独立会话。
- 输入变量来自你应用的真实 `/parameters`：`product_image`、`ratio`、`scen`、`cout`。界面选项映射为工作流的 `两者都要`、`纯商品展示`、`人机交互场景`。
- 页面阶段来自实际工作流事件，不使用虚构百分比。连接中断时，尝试通过 [`GET /workflows/run/{workflow_run_id}`](https://docs.dify.ai/en/api-reference/workflow-runs/get-workflow-run-detail) 读取原任务结果，不自动新建另一个收费任务。
- 只从最终回答、工作流最终输出和助手附件中提取图片。下载使用服务端签名链接，API Key 始终留在服务端。

## Vercel 配置

已创建 Vercel 项目 `product-scene-studio`，所属团队 `b-ri-na`。

环境变量已写入并回读确认：

| 变量 | 环境 | 存储方式 |
| --- | --- | --- |
| `DIFY_API_KEY` | Production、Preview | Sensitive |
| `DIFY_API_KEY` | Development | Encrypted |
| `DIFY_API_BASE` | Production、Preview、Development | Plain |

[查看 Vercel 环境变量](https://vercel.com/b-ri-na/product-scene-studio/settings/environment-variables)

本次按要求先完成本地运行；尚未发布线上部署。源码包含 `vercel.json`，部署目录应为本目录，构建命令为 `npm run build`，输出目录为 `dist`。Node Functions 最大执行时间为 300 秒。

`.env.local` 与 `.vercel` 均被 Git 忽略。打包源码时不包含本地密钥、node_modules 或构建缓存。

## 实现边界

- 图片处理全部在浏览器完成，透明背景图片上传前会合成为白底 JPEG，最长边限制为 2560 像素，并去掉照片元数据。
- 生成接口最多等待约 4 分半钟；实际耗时取决于 Dify 工作流与模型服务。失败会显示错误并保留上传图，用户可手动重试。
- 本次生成的图片链接应及时下载；Dify 或图片供应商的签名链接可能过期。页面刷新后不保留生成历史。
- 图片数量和场景由 Dify 工作流执行；返回数量不符时页面明确提示实际张数。
- 没有新增自动化测试。验收采用本地浏览器操作、真实 API 生成、构建和下载检查。

## 本次验收记录

- 桌面「商品图.png」在浏览器内从 1.04 MB 压缩到 0.18 MB。
- 一张 26.42 MB 的大图在浏览器内压缩到 2.94 MB，低于 3 MB 上限。
- 手机 390 像素宽度下没有横向溢出，上传卡片与作品卡片保持同宽。
- 已用桌面相机商品照真实生成商品展示场景与人物手持场景，得到 1024 × 1024 PNG 图片，逐张下载接口返回 `200 image/png` 和 attachment 文件名。
- 修正 Dify 同一图片多次签名造成的重复展示，按文件身份去重并保留最终签名链接。
- 生产构建通过；浏览器 HTML、JS、CSS 中扫描不到 API Key、`DIFY_API_KEY` 或 Bearer 凭据。
