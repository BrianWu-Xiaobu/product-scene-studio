<div align="center">

<img src="favicon.svg" alt="Scene 蓝色标志" width="128">

# Scene · 商品场景工作室

**一张商品照，试出不同的陈列和使用场景。**

为电商运营和内容创作者设计。上传原图，选择画幅、场景和张数，就能在同一页对比候选图、放大检查细节并下载原图。

![面向](https://img.shields.io/badge/面向-电商创作者-1465D8)
![工作流](https://img.shields.io/badge/工作流-Dify_Chatflow-2854C5)
![环境](https://img.shields.io/badge/Node.js-22%2B-327549)
![运行](https://img.shields.io/badge/运行-本地网页-49576D)

[产品预览](#preview) · [快速开始](#start) · [创作流程](#workflow) · [接入 Dify](#dify) · [常见问题](#faq)

</div>

---

## ✨ 这是什么

同一台相机，商品详情页要看清机身的纹理，社交平台的竖图要让人看出它握在手里有多大。两张图要回答的问题不同，适合的构图也不同。

Scene 把这些选择放在生成之前。创作者负责选图和判断效果，浏览器负责压缩，服务端把图片和选项交给你配置的 Dify Chatflow。

<a id="preview"></a>

[![Scene 桌面工作台。左侧上传商品图并设置画面，右侧集中查看生成结果。](docs/images/studio.png)](docs/images/studio.png)

| 需要的画面 | 选择哪种场景 | 选图时重点检查 |
| --- | --- | --- |
| 看清外形和材质 | 纯商品展示场景 | 颜色、轮廓、按键位置和品牌文字 |
| 说明大小和握持方式 | 人机交互场景 | 手势、遮挡和商品比例 |
| 比较两种创意方向 | 两种都要 | 两组图片里的商品是否一致 |

<a id="start"></a>

## 🚀 快速开始

准备 **Node.js 22 或更高版本**。只体验界面、上传预览和本地压缩时，可以把密钥留空。实际出图需要自己发布的 [Dify Chatflow](#dify) 和可用的生图服务。

```sh
git clone https://github.com/BrianWu-Xiaobu/product-scene-studio.git
cd product-scene-studio
npm ci
cp -n .env.example .env.local
npm run build
npm run dev
```

打开 [http://127.0.0.1:3000](http://127.0.0.1:3000)。服务端读取构建后的 `dist/`。修改前端后需要重新构建，修改环境变量后需要重启服务。

<a id="workflow"></a>

## 🧭 从原图到候选图

<table>
<tr>
<td width="32%" align="center"><img src="docs/images/settings.png" alt="用项目图标测试上传，选择 3 比 4、纯商品展示、3 张" width="270"></td>
<td valign="top">

**1 · 检查原图**

上传 JPG、PNG、WebP 或 HEIC。浏览器显示优化前后的大小。透明区域会变成白色，提交前先看预览。

**2 · 一次只改一个条件**

例如先选 3:4、纯商品展示、3 张，比较同一画幅下的构图。要看实际使用效果，可以保持画幅不变，再改为人机交互场景。

**3 · 跟踪进度**

点击「生成场景图片」，页面按工作流事件显示上传、构思、生成和整理进度。返回张数与请求不同时，以实际结果为准。

**4 · 核对后下载**

点开大图，对照原图检查商品细节。选好后点击「下载原图」，在刷新页面前保存文件。

</td>
</tr>
</table>

<a id="dify"></a>

## 🔌 接入 Dify

仓库包含前端、服务端和图片下载接口。**需要自行配置生图工作流**，仓库未附带可直接导入的 Chatflow 或 API 密钥。

在 `.env.local` 中填写服务端变量。云端默认地址为 `https://api.dify.ai/v1`，自托管实例请填自己的 API 基址。

```dotenv
DIFY_API_BASE=https://api.dify.ai/v1
DIFY_API_KEY=
```

在 Chatflow 的开始节点设置以下输入。变量名与 [服务端请求](api/generate.js) 一致，尤其要保留 `scen`、`cout` 的拼写。

| 变量 | 类型 | 传给工作流的值 |
| --- | --- | --- |
| `product_image` | 单张图片 | 上传后得到的文件 ID 与图片类型信息 |
| `ratio` | 字符串 | `1:1`、`3:4`、`4:3`、`2:3`、`3:2`、`16:9`、`9:16` |
| `scen` | 字符串 | 两者都要、纯商品展示、人机交互场景 |
| `cout` | 数字 | 1 至 4 |

服务端先调用 `/files/upload`，再向 `/chat-messages` 发起流式请求。请让工作流在最终回答、输出或助手附件中返回可访问的 HTTPS 图片。首次联调建议只请求一张，确认能放大和下载后再增加数量。

## 🔒 数据与费用

- 原图上限为 50 MB。浏览器将图片转为最长边不超过 2560 像素、大小不超过 3 MB 的 JPEG。点击生成后，压缩图才会经服务端传给 Dify 和所配置的模型服务。
- 密钥只放在服务端。请勿提交 `.env.local`。生成可能消耗模型额度，连接中断后服务端会尝试查询原任务，手动重试会发起新任务。
- 本地服务仅监听回环地址。若部署给多人使用，先设置访问控制和用量限制。仓库中的 [Vercel 配置](vercel.json) 只提供构建和函数运行参数。

<a id="faq"></a>

## ❓ 常见问题

**能打开页面，为什么无法生成？**
先确认 `DIFY_API_KEY` 已填写并重启服务，再核对四个变量的名称、类型和工作流是否已经发布。

**工作流已完成，为什么没有图片？**
检查最终输出是否包含服务端可读取的图片链接。仅在中间节点生成图片、最终只返回说明文字时，页面可能拿不到结果。

**刷新后能找回图片吗？**
页面不保存生成历史，临时链接也可能提前失效。请及时下载需要的图片。

## 📁 代码导航

| 路径 | 职责 |
| --- | --- |
| [index.html](index.html) · [src/main.js](src/main.js) | 上传预览、压缩、创作选项、进度和图片墙 |
| [server.mjs](server.mjs) | 本地静态页面和 API 路由 |
| [api/generate.js](api/generate.js) | 校验请求、上传文件、读取工作流事件和恢复进度 |
| [lib/dify.js](lib/dify.js) · [api/image.js](api/image.js) | 提取图片、去重、校验下载链接和返回文件 |
