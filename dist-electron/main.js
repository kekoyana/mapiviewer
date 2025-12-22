import { app, BrowserWindow, ipcMain, dialog } from 'electron';
import * as path from 'path';
import { fileURLToPath } from 'url';
import * as fs from 'fs';
import AdmZip from 'adm-zip';
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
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
    if (filePath.endsWith('.zip') || stats.isDirectory()) {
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
// ファイルまたはフォルダダイアログを開く
ipcMain.handle('open-file-dialog', async () => {
    const result = await dialog.showOpenDialog({
        properties: ['openFile', 'openDirectory'],
        filters: [{ name: 'ZIP Files', extensions: ['zip'] }],
    });
    if (result.canceled || result.filePaths.length === 0) {
        return null;
    }
    return result.filePaths[0];
});
// ZIP処理の共通関数
const processZip = (zip) => {
    const zipEntries = zip.getEntries();
    console.log('ZIP entries count:', zipEntries.length);
    const imageExtensions = ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp'];
    const images = [];
    for (const entry of zipEntries) {
        if (entry.isDirectory)
            continue;
        const ext = path.extname(entry.entryName).toLowerCase();
        if (!imageExtensions.includes(ext))
            continue;
        console.log('Processing image:', entry.entryName);
        const imageData = entry.getData();
        const base64 = imageData.toString('base64');
        // MIMEタイプを決定
        let mimeType = 'image/jpeg';
        if (ext === '.png')
            mimeType = 'image/png';
        else if (ext === '.gif')
            mimeType = 'image/gif';
        else if (ext === '.webp')
            mimeType = 'image/webp';
        else if (ext === '.bmp')
            mimeType = 'image/bmp';
        images.push({
            name: entry.entryName,
            data: `data:${mimeType};base64,${base64}`,
        });
    }
    console.log('Total images found:', images.length);
    return images;
};
// ZIPファイルから画像を読み込む（パス指定）
ipcMain.handle('read-zip-file', async (_event, zipPath) => {
    console.log('Reading ZIP file:', zipPath);
    try {
        const zip = new AdmZip(zipPath);
        return processZip(zip);
    }
    catch (error) {
        console.error('Error reading ZIP file:', error);
        console.error('Error details:', error instanceof Error ? error.message : String(error));
        throw error;
    }
});
// ZIPファイルから画像を読み込む（Buffer指定）
ipcMain.handle('read-zip-buffer', async (_event, buffer) => {
    console.log('Reading ZIP from buffer, size:', buffer.byteLength);
    try {
        const nodeBuffer = Buffer.from(buffer);
        const zip = new AdmZip(nodeBuffer);
        return processZip(zip);
    }
    catch (error) {
        console.error('Error reading ZIP buffer:', error);
        console.error('Error details:', error instanceof Error ? error.message : String(error));
        throw error;
    }
});
// フォルダから画像を読み込む（再帰的）
const readImagesFromDirectory = (dirPath) => {
    const imageExtensions = ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp'];
    const images = [];
    const walkDirectory = (currentPath, basePath) => {
        const entries = fs.readdirSync(currentPath, { withFileTypes: true });
        for (const entry of entries) {
            const fullPath = path.join(currentPath, entry.name);
            if (entry.isDirectory()) {
                walkDirectory(fullPath, basePath);
            }
            else if (entry.isFile()) {
                const ext = path.extname(entry.name).toLowerCase();
                if (imageExtensions.includes(ext)) {
                    const imageBuffer = fs.readFileSync(fullPath);
                    const base64 = imageBuffer.toString('base64');
                    // MIMEタイプを決定
                    let mimeType = 'image/jpeg';
                    if (ext === '.png')
                        mimeType = 'image/png';
                    else if (ext === '.gif')
                        mimeType = 'image/gif';
                    else if (ext === '.webp')
                        mimeType = 'image/webp';
                    else if (ext === '.bmp')
                        mimeType = 'image/bmp';
                    // ベースパスからの相対パスを名前として使用
                    const relativePath = path.relative(basePath, fullPath);
                    images.push({
                        name: relativePath,
                        data: `data:${mimeType};base64,${base64}`,
                    });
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
            if (targetPath.toLowerCase().endsWith('.zip')) {
                return 'zip';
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
