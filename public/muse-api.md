# 赛博薅蛋的鸡窝 · Muse 开放 API v1

可用来把公众号文章整理为鸡蛋，批量存草稿，再由窝主审核。生产站点为 `https://saibohaodan.supeng0224.workers.dev`。下文的相对路径均以 `/api/v1` 为前缀。

## 给 Muse 的任务说明

> 使用环境变量 NEST_API_KEY 调用鸡窝开放 API。只向 https://saibohaodan.supeng0224.workers.dev/api/v1/ 发送该凭据，禁止跟随跳转或打印密钥。先 GET /categories 校验权限和分类。把我提供的文章按资源拆分，排除快讯。url 填官方领取链接，article 填公众号原文，缺少必填信息就列出待确认项，不编造数据。默认仅新增草稿，每批最多 25 条，调用 POST /eggs/batch。重复链接跳过。仅在我要求更新时查找并核实已有 ID，只传需要修改的字段。未经我明确要求，不发布、不更改已发布内容。逐批检查 ok 和 results，最后汇报新增、更新、跳过、冲突和失败的数量及对应 ID。不要把示例数据写进生产站点。

## 第一次连接

1. 站点管理员打开「管理后台 → 开放 API → 创建密钥」，名称可填 Muse。创建后只展示一次完整密钥。请通过工具的安全配置注入环境变量 `NEST_API_KEY`。不要把密钥放进提示词、URL、源码或日志。
2. 在服务端或脚本中使用 HTTPS。每次请求都带 `Authorization: Bearer <密钥>`。写入还需 `Content-Type: application/json`，正文为 UTF-8 JSON。无需登录 Cookie、Origin、问天令牌或 Cloudflare 凭据。
3. 先执行下面的只读测试。应返回 200 和分类列表。不要用写入请求测试生产环境。

```bash
BASE='https://saibohaodan.supeng0224.workers.dev/api/v1'
: "${NEST_API_KEY:?请先配置 NEST_API_KEY}"
curl -sS --fail-with-body -H "Authorization: Bearer $NEST_API_KEY" "$BASE/categories"
```

密钥能读取全部非删除鸡蛋（包括草稿）、读取分类、新增、编辑和发布鸡蛋。不能删除鸡蛋、修改分类或网站设置、管理用户或密钥、上传图片。每个工具单独建一把密钥。丢失或泄露时在后台撤销并重新创建。撤销后旧密钥不能再用。创建者被禁用或不再是管理员时，其密钥也无法使用。

## 接口速查

| 方法与路径 | 输入和结果 |
| --- | --- |
| `GET /categories` | 返回 `categories` 数组，每项含 `id`、`name`、`hidden`。默认选择 `hidden=0` 的分类 |
| `GET /eggs?limit=50&offset=0` | 按创建时间倒序列出 `id,title,category,url,status,created`。limit 为 1–100，offset 从 0 开始。以 `nextOffset` 取下一页，null 表示结束 |
| `GET /eggs/{id}` | 返回 `{"egg":{...}}`，含完整字段。更新前先核对资源 |
| `POST /eggs` | 单条新增，正文直接传鸡蛋对象，不传 id。201 新增，200 表示跳过或发生并发冲突 |
| `PATCH /eggs/{id}` | 单条更新，正文只传要修改的字段，例如 `{"summary":"新简介"}`。不在正文传 id |
| `POST /eggs/batch` | 混合批量新增和更新，正文为 `{"eggs":[...]}`。每批 1–25 条，不传 settings 或 categories |

## 批量新增示例

以下使用占位链接，仅演示格式。把真实数据保存为 `eggs.json`。以接口实际返回的分类 ID 为准。初始分类为 token、desktop、vps、domain、github。

```json
{
  "eggs": [
    {
      "category": "token",
      "title": "示例模型试用",
      "summary": "注册后在控制台领取试用额度。",
      "url": "https://example.org/claim/model",
      "article": "https://example.org/posts/model",
      "tags": "AI 模型",
      "status": "draft"
    },
    {
      "category": "vps",
      "title": "示例云主机",
      "summary": "仅限新账号申请。",
      "url": "https://example.org/claim/server"
    }
  ]
}
```

确认要写入真实数据后，在已配置 BASE 和 NEST_API_KEY 的环境中执行。

```bash
curl -sS --fail-with-body -H "Authorization: Bearer $NEST_API_KEY" \
  -H 'Content-Type: application/json' --data-binary @eggs.json "$BASE/eggs/batch"
```

返回示例展示了一条新增和一条重复。单条写入也使用相同的 results 数组。

```json
{"ok":true,"results":[
  {"index":0,"id":"c7b215f0-4be6-4313-8edf-032fb23535c0","action":"created"},
  {"index":1,"id":"existing_egg","action":"skipped"}
]}
```

## 更新和去重

- 新增必须省略 id 和 created。系统生成 UUID 和毫秒时间戳。状态默认是 draft。
- 新增按领取链接 url 去掉首尾空格后的完整字符串去重。同批重复和已存在的非删除记录都会跳过，保留原内容。大小写、查询参数和结尾斜杠可能造成差异。标题和公众号文章地址不参与去重。
- 批量更新在每条对象中指定已有 id。没传的字段保持不变，包括原状态。不要把创建示例的默认值填回已有记录。更新已发布内容会直接影响前台。
- 同批不能多次更新同一 ID。不要在同一批次中交换或复用其他条目原本的领取链接。
- 单条及批量写入都要检查 `ok` 和每项的 `action`。index 从 0 开始。created 表示新增，updated 表示已更新，skipped 表示跳过，conflict 表示并发状态改变使该行未写入。发生 conflict 时 ok 为 false，其他行可能已成功，请先重新查询，勿将冲突行的 ID 当作已写入的记录。
- 大批量请串行分批，保存每批结果。网络中断后先查询，已成功的批次无需重发。

下面的例子只更新两条记录。必须替换为站内实际 ID。

```json
{"eggs":[
  {"id":"actual_id_1","summary":"更新后的领取说明"},
  {"id":"actual_id_2","expires":"2027-12-31","quota":"每月 100 次"}
]}
```

## 字段约定

| 字段 | 格式 |
| --- | --- |
| category | 新增必填，使用分类 ID |
| title | 新增必填，1–80 字符 |
| summary | 新增必填，1–300 字符 |
| url | 新增必填，HTTP 或 HTTPS 领取链接，最多 2048 字符 |
| article | 公众号原文链接，HTTP 或 HTTPS，最多 2048 字符 |
| image | HTTPS 图片直链，最多 2048 字符，或已有的站内图片路径。不要传文件或 Base64 |
| details | 详细说明，最多 10000 字符 |
| tags | 空格分隔的字符串，最多 300 字符 |
| quota、requirements、card、region | 免费额度、领取条件、信用卡要求、地区限制。每项为最多 300 字符的字符串 |
| expires | 有效期最后一天，格式 YYYY-MM-DD，按北京时间计算 |
| pinned | 数字 0 或 1，默认 0 |
| status | draft 草稿、live 发布、expired 过期、hidden 下架。禁止 deleted |

可选文本缺省为空字符串。更新时明确传空字符串会清空相应可选文本。拒绝未知字段、null 和手动指定创建时间。

## 遇到错误

错误正文为 `{"error":"说明"}`。校验错误中「第 N 条」从 1 开始。遇到以下校验错误时，本批尚未写入。

| HTTP 状态 | 处理方法 |
| --- | --- |
| 400 | 检查 JSON、必填字段、日期、分类和批次大小。批量接口只接收带 eggs 的对象 |
| 401 | 检查密钥是否正确、被撤销，或创建者是否仍有权限。禁止在排查时输出密钥 |
| 404 | 检查路径、方法和目标 ID，已删除的记录不能更新 |
| 409 | 检查批次是否重复更新同一 ID，或目标领取链接是否已占用 |
| 413 / 415 | 请求体上限 6 MiB，写入使用 application/json |
| 429 | 每把密钥每分钟最多 60 次请求。等待一分钟后重试 |
| 5xx | 暂停写入，重新查询已完成的数据后再决定是否重试 |
