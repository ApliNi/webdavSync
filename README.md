# WebDavSync

一个适用于 WebDAV 存储的文件同步工具.

## 特点
- [x] `WebDAV -> WebDAV` 同步
- [x] 自动创建目录
- [x] 自动删除旧文件
- [x] 自动错误重试
- [x] 并发下载上传
- [x] 进度条显示
- [x] 支持服务器端复制

## 配置
```js
export const cfg = {
	// 源服务器
	SOURCE_CONFIG: {
		url: 'http://127.0.0.1:5244/dav/webdavSync/',
		username: 'username',
		password: 'password'
	},
	// 目标服务器
	DEST_CONFIG: {
		url: 'http://127.0.0.1:5244/dav/test/',
		username: 'username',
		password: 'password'
	},
	// 高级配置
	MAX_CONCURRENT_UPLOADS: 4,		// 并发线程
	MAX_RETRIES: 20,				// 每个文件最多重试次数
	RETRY_INTERVAL: 4000,			// 重试间隔毫秒
	ENABLE_SERVER_SIDE_COPY: true,	// 当源和目标在同一服务器时, 将使用 COPY 方法
};
```

## 演示
```
开始 WebDAV 同步
正在列出文件...
[001/641] [创建目录]: /node_modules
[002/641] [创建目录]: /node_modules/.bin
...

--- 源[645] -> 目标[6] | 正在复制 549 个文件, 并发: 4 ---
[147/641] [服务器复制] ~ /node_modules/entities/dist/commonjs/decode.d.ts.map
[148/641] [服务器复制] ~ /node_modules/entities/dist/commonjs/decode.js
[146/641] [服务器复制] ~ /node_modules/entities/dist/commonjs/decode.d.ts
[145/641] [重试 1/20] (等待 4000ms...) ~ /node_modules/entities/dist/commonjs/decode-codepoint.js.m

--- 源[645] -> 目标[302] | 正在复制 361 个文件, 并发: 4 ---
[329/378] [===============] 100.00% (0.00MB / 0.00MB) ~ /node_modules/webdav/dist/node/response.d.ts
[328/378] [===============] 100.00% (0.00MB / 0.00MB) ~ /node_modules/webdav/dist/node/request.js
[324/378] [重试 1/20] (等待 4000ms...) ~ /node_modules/webdav/dist/node/operations/search.js
[330/378] [===============] 100.00% (0.00MB / 0.00MB) ~ /node_modules/webdav/dist/node/response.js

...
[377/378] [删除旧文件]: /node_modules/base-64/010239b28-604f-4f8f-b963-686ed1d9cda3.transfer
[378/378] [删除旧文件]: /node_modules/base-64/0b2da4e57-ca51-4391-8130-c1cf63df30fa.transfer

--- 同步完成, 项目: 378 ---
目录创建: 0
文件更新: 361
项目删除: 17
错误数量: 0
```



