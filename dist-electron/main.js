import { app, BrowserWindow, ipcMain, dialog } from 'electron';
import * as path from 'path';
import { fileURLToPath } from 'url';
import * as fs from 'fs';
import AdmZip from 'adm-zip';
import { createExtractorFromData } from 'node-unrar-js';
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const archiveExtensions = ['.zip', '.rar'];
const isArchivePath = (filePath) => {
    return archiveExtensions.includes(path.extname(filePath).toLowerCase());
};
let mainWindow = null;
const createWindow = () => {
    mainWindow = new BrowserWindow({
        width: 1200,
        height: 800,
        webPreferences: {
            preload: path.join(__dirname, 'preload.cjs'),
            contextIsolation: true,
            nodeIntegration: false,
        },
    });
    // 開発モードではViteサーバーに接続、プロダクションではビルドしたファイルを読み込む
    if (process.env.VITE_DEV_SERVER_URL) {
        mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
        mainWindow.webContents.openDevTools();
    }
    else {
        mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
    }
    // ウィンドウへのファイルドロップを処理
    mainWindow.webContents.on('will-navigate', (event, url) => {
        event.preventDefault();
    });
    mainWindow.webContents.setWindowOpenHandler(() => {
        return { action: 'deny' };
    });
    mainWindow.on('closed', () => {
        mainWindow = null;
    });
};
app.whenReady().then(() => {
    createWindow();
    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) {
            createWindow();
        }
    });
});
// macOSでアプリアイコンにファイルをドラッグ&ドロップした時の処理
app.on('open-file', (event, filePath) => {
    event.preventDefault();
    const stats = fs.statSync(filePath);
    if (isArchivePath(filePath) || stats.isDirectory()) {
        if (mainWindow) {
            mainWindow.webContents.send('file-dropped', filePath);
        }
    }
});
app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        app.quit();
    }
});
// Electron 43以降はダイアログが前回の場所を覚えないため、起動中だけ自前で保持する
let lastOpenedDirectory;
// ファイルまたはフォルダダイアログを開く
ipcMain.handle('open-file-dialog', async () => {
    const result = await dialog.showOpenDialog({
        properties: ['openFile', 'openDirectory'],
        filters: [{ name: 'ZIP/RAR Files', extensions: ['zip', 'rar'] }],
        defaultPath: lastOpenedDirectory,
    });
    if (result.canceled || result.filePaths.length === 0) {
        return null;
    }
    lastOpenedDirectory = path.dirname(result.filePaths[0]);
    return result.filePaths[0];
});
const imageMimeTypes = {
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.bmp': 'image/bmp',
};
const getImageMimeType = (fileName) => {
    return imageMimeTypes[path.extname(fileName).toLowerCase()];
};
const toImageEntry = (name, data) => ({
    name,
    data: `data:${getImageMimeType(name)};base64,${Buffer.from(data).toString('base64')}`,
});
const readZip = (buffer) => {
    return new AdmZip(buffer)
        .getEntries()
        .filter(entry => !entry.isDirectory && getImageMimeType(entry.entryName))
        .map(entry => toImageEntry(entry.entryName, entry.getData()));
};
const readRar = async (buffer) => {
    // node-unrar-jsはArrayBufferを要求するため、Bufferが参照する範囲だけをコピーして渡す
    const extractor = await createExtractorFromData({ data: Uint8Array.from(buffer).buffer });
    const { files } = extractor.extract({
        files: header => !header.flags.directory && getImageMimeType(header.name) !== undefined,
    });
    const images = [];
    // filesは遅延評価。最後まで回さないとWASM側のメモリが解放されない
    for (const { fileHeader, extraction } of files) {
        if (extraction) {
            images.push(toImageEntry(fileHeader.name, extraction));
        }
    }
    return images;
};
// RAR4/RAR5共通の先頭シグネチャ
const rarSignature = Buffer.from('Rar!\x1a\x07', 'latin1');
// 拡張子と中身が食い違うファイルもあるため、形式は先頭バイトで判定する
const readArchive = async (buffer) => {
    const isRar = buffer.subarray(0, rarSignature.length).equals(rarSignature);
    const images = isRar ? await readRar(buffer) : readZip(buffer);
    console.log(`Total images found in ${isRar ? 'RAR' : 'ZIP'}:`, images.length);
    return images;
};
// ZIP/RARファイルから画像を読み込む（パス指定）
ipcMain.handle('read-archive-file', async (_event, archivePath) => {
    console.log('Reading archive file:', archivePath);
    try {
        return await readArchive(fs.readFileSync(archivePath));
    }
    catch (error) {
        console.error('Error reading archive file:', error);
        throw error;
    }
});
// ZIP/RARファイルから画像を読み込む（Buffer指定）
ipcMain.handle('read-archive-buffer', async (_event, buffer) => {
    console.log('Reading archive from buffer, size:', buffer.byteLength);
    try {
        return await readArchive(Buffer.from(buffer));
    }
    catch (error) {
        console.error('Error reading archive buffer:', error);
        throw error;
    }
});
// フォルダから画像を読み込む（再帰的）
const readImagesFromDirectory = (dirPath) => {
    const images = [];
    const walkDirectory = (currentPath, basePath) => {
        const entries = fs.readdirSync(currentPath, { withFileTypes: true });
        for (const entry of entries) {
            const fullPath = path.join(currentPath, entry.name);
            if (entry.isDirectory()) {
                walkDirectory(fullPath, basePath);
            }
            else if (entry.isFile()) {
                if (getImageMimeType(entry.name)) {
                    // ベースパスからの相対パスを名前として使用
                    images.push(toImageEntry(path.relative(basePath, fullPath), fs.readFileSync(fullPath)));
                }
            }
        }
    };
    walkDirectory(dirPath, dirPath);
    return images;
};
// フォルダから画像を読み込む
ipcMain.handle('read-directory', async (_event, dirPath) => {
    console.log('Reading directory:', dirPath);
    try {
        const images = readImagesFromDirectory(dirPath);
        console.log('Total images found in directory:', images.length);
        return images;
    }
    catch (error) {
        console.error('Error reading directory:', error);
        console.error('Error details:', error instanceof Error ? error.message : String(error));
        throw error;
    }
});
ipcMain.handle('get-path-info', async (_event, targetPath) => {
    console.log('get-path-info request', targetPath);
    try {
        const stats = fs.statSync(targetPath);
        console.log('stat result', {
            isFile: stats.isFile(),
            isDirectory: stats.isDirectory(),
            size: stats.size,
        });
        if (stats.isDirectory()) {
            return 'directory';
        }
        if (stats.isFile()) {
            if (isArchivePath(targetPath)) {
                return 'archive';
            }
            return 'file';
        }
        return 'unknown';
    }
    catch (error) {
        console.error('Error getting path info:', targetPath, error);
        return 'not-found';
    }
});
