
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
