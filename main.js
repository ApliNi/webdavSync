import { createClient } from 'webdav';
import { URL } from 'url';
import { cfg } from './config.js';

async function syncWebDAV() {
    console.log('开始 WebDAV 同步');
    let errorCount = 0; // 初始化错误计数器
    const sourceClient = createClient(cfg.SOURCE_CONFIG.url, {
        username: cfg.SOURCE_CONFIG.username,
        password: cfg.SOURCE_CONFIG.password
    });
    const destClient = createClient(cfg.DEST_CONFIG.url, {
        username: cfg.DEST_CONFIG.username,
        password: cfg.DEST_CONFIG.password
    });

    const sourceUrl = new URL(cfg.SOURCE_CONFIG.url);
    const destUrl = new URL(cfg.DEST_CONFIG.url);

    // 如果为同一服务端，创建一个根客户端用于 COPY 操作
    let rootClient = null;
    if (sourceUrl.origin === destUrl.origin && cfg.ENABLE_SERVER_SIDE_COPY) {
        rootClient = createClient(sourceUrl.origin, {
            username: cfg.SOURCE_CONFIG.username,
            password: cfg.SOURCE_CONFIG.password
        });
    }

    try {
        console.log('正在列出文件...');
        const sourceItems = await sourceClient.getDirectoryContents('/', { deep: true });
        const destItems = await destClient.getDirectoryContents('/', { deep: true });

        const sourceMap = new Map(sourceItems.map(item => [item.filename, item]));
        const destMap = new Map(destItems.map(item => [item.filename, item]));

        const toCreateDirs = [];
        const toCopyFiles = [];
        const toDelete = [];

        for (const [filename, sourceItem] of sourceMap.entries()) {
            const destItem = destMap.get(filename);
            if (sourceItem.type === 'directory') {
                if (!destItem) toCreateDirs.push(sourceItem);
            } else {
                if (!destItem || sourceItem.size !== destItem.size ||
                    (Math.abs(new Date(sourceItem.lastmod) - new Date(destItem.lastmod)) > cfg.TIME_TOLERANCE_MS &&
                     new Date(sourceItem.lastmod) > new Date(destItem.lastmod))) {
                    toCopyFiles.push(sourceItem);
                }
            }
        }

        for (const [filename, destItem] of destMap.entries()) {
            if (!sourceMap.has(filename)) {
                toDelete.push(destItem);
            }
        }
        
        const totalTasks = toCreateDirs.length + toCopyFiles.length + toDelete.length;
        if (totalTasks === 0) {
            console.log('源和目标已同步');
            return;
        }
        
        // 计算总任务数的位数，用于后续补零
        const totalDigits = String(totalTasks).length;
        let completedTasks = 0;

        toCreateDirs.sort((a, b) => a.filename.split('/').length - b.filename.split('/').length);
        for (const dir of toCreateDirs) {
            completedTasks++;
            // 格式化当前任务索引，补足前导零
            const paddedIndex = String(completedTasks).padStart(totalDigits, '0');
            console.log(`[${paddedIndex}/${totalTasks}] [创建目录]: ${dir.filename}`);
            await destClient.createDirectory(dir.filename).catch(err => {
                console.error(`创建目录失败: ${dir.filename}`, err);
                errorCount++;
            });
        }

		progressManager.clear();

        if (toCopyFiles.length > 0) {
            const uploadQueue = [...toCopyFiles];
            const activeUploads = Math.min(cfg.MAX_CONCURRENT_UPLOADS, uploadQueue.length);
            
            const title = `--- 源[${sourceItems.length}] -> 目标[${destItems.length}] | 正在复制 ${uploadQueue.length} 个文件, 并发: ${activeUploads} ---`;
            progressManager.setup(activeUploads, title);
            
            const workerPromises = [];

            for (let i = 0; i < activeUploads; i++) {
                const workerId = i;
                const worker = async () => {
                    while (uploadQueue.length > 0) {
                        const file = uploadQueue.shift();
                        if (!file) continue;

                        const taskIndex = ++completedTasks;
                        const paddedIndex = String(taskIndex).padStart(totalDigits, '0');
                        const prefix = `[${paddedIndex}/${totalTasks}]`;
                        
                        let lastError = null;
                        for (let attempt = 0; attempt <= cfg.MAX_RETRIES; attempt++) {
                            try {
                                if (attempt > 0) {
                                    const retryMsg = `[重试 ${attempt}/${cfg.MAX_RETRIES}] (等待 ${cfg.RETRY_INTERVAL}ms...)`;
                                    progressManager.update(workerId, `${prefix} ${retryMsg} ~ ${file.filename}`);
                                    await new Promise(resolve => setTimeout(resolve, cfg.RETRY_INTERVAL));
                                }

                                // 检查是否存在同名文件，如果存在（代表是更新操作），则先删除
                                if (destMap.has(file.filename)) {
                                    progressManager.update(workerId, `${prefix} [删除旧文件] ~ ${file.filename}`);
                                    await destClient.deleteFile(file.filename);
                                }

                                if (rootClient) {
                                    progressManager.update(workerId, `${prefix} [服务端复制] ~ ${file.filename}`);
                                    
                                    const sourceBasePath = new URL(cfg.SOURCE_CONFIG.url).pathname;
                                    const destBasePath = new URL(cfg.DEST_CONFIG.url).pathname;

                                    const sourceFullPath = (sourceBasePath + file.filename).replace(/\/\/+/g, '/');
                                    const destFullPath = (destBasePath + file.filename).replace(/\/\/+/g, '/');
                                    
                                    await rootClient.copyFile(sourceFullPath, destFullPath);
                                } else {
                                    const onProgress = (progress, transferred, total) => {
                                        const bar = formatProgressBar(progress, transferred, total);
                                        progressManager.update(workerId, `${prefix} ${bar} ~ ${file.filename}`);
                                    };
                                    
                                    onProgress(0, 0, file.size);
                                    const readStream = sourceClient.createReadStream(file.filename);
                                    let transferred = 0;
                                    readStream.on('data', chunk => {
                                        transferred += chunk.length;
                                        const progress = Math.min(100, (transferred / file.size) * 100);
                                        onProgress(progress, transferred, file.size);
                                    });

                                    await destClient.putFileContents(file.filename, readStream, {});
                                }
                                
                                lastError = null;
                                break;

                            } catch (error) {
                                lastError = error;
                                if (attempt === cfg.MAX_RETRIES) {
                                    progressManager.update(workerId, `${prefix} [错误 - 已放弃] ~ ${file.filename}: ${error.message}`);
                                    errorCount++;
                                }
                            }
                        }
                    }
                };
                workerPromises.push(worker());
            }

            await Promise.all(workerPromises);
        }

        toDelete.sort((a, b) => {
            if (a.type !== b.type) return a.type === 'file' ? -1 : 1;
            return b.filename.split('/').length - a.filename.split('/').length;
        });
        for (const item of toDelete) {
            completedTasks++;
            // 格式化当前任务索引，补足前导零
            const paddedIndex = String(completedTasks).padStart(totalDigits, '0');
            console.log(`[${paddedIndex}/${totalTasks}] [删除旧${item.type === 'file' ? '文件' : '目录'}]: ${item.filename}`);
            await destClient.deleteFile(item.filename).catch(err => {
                console.error(`删除项目失败: ${item.filename}`, err);
                errorCount++;
            });
        }

        console.log(`\n--- 同步完成, 项目: ${totalTasks} ---`);
        console.log(`目录创建: ${toCreateDirs.length}`);
        console.log(`文件更新: ${toCopyFiles.length}`);
        console.log(`项目删除: ${toDelete.length}`);
        console.log(`错误数量: ${errorCount}`);
    } catch (error) {
        console.error('\n同步过程中发生错误:', error);
    }
}


function formatProgressBar(progress, transferredBytes = 0, totalBytes = 0) {
    const barLength = 15;
    const safeProgress = Math.max(0, Math.min(100, progress));
    const filledLength = Math.round(barLength * (safeProgress / 100));
    const emptyLength = barLength - filledLength;
    
    const bar = '='.repeat(filledLength) + ' '.repeat(emptyLength);
    const transferredMB = (transferredBytes / 1024 / 1024).toFixed(2);
    const totalMB = (totalBytes / 1024 / 1024).toFixed(2);
    
    return `[${bar}] ${safeProgress.toFixed(2)}% (${transferredMB}MB / ${totalMB}MB)`;
}

const progressManager = {
    lines: [],
    header: '',
	lock: false,
    setup(numLines, headerText = '') {
        this.lines = Array(numLines).fill('');
        this.header = headerText;
    },
    update(lineIndex, text) {
        this.lines[lineIndex] = text;
        this.render();
    },
    render() {
		if(this.lock) return;
		this.lock = true;
		setTimeout(() => {
			process.stdout.write(`\x1B[2J\x1B[H${this.header}\n${this.lines.join('\n')}\n`);
			this.lock = false;
		}, 100);
    },
    clear() {
        process.stdout.write('\x1B[2J\x1B[H');
    }
};

syncWebDAV();
