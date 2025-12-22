"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const electron_1 = require("electron");
electron_1.contextBridge.exposeInMainWorld('electronAPI', {
    openFileDialog: () => electron_1.ipcRenderer.invoke('open-file-dialog'),
    readZipFile: (zipPath) => electron_1.ipcRenderer.invoke('read-zip-file', zipPath),
    readZipBuffer: (buffer) => electron_1.ipcRenderer.invoke('read-zip-buffer', buffer),
    readDirectory: (dirPath) => electron_1.ipcRenderer.invoke('read-directory', dirPath),
    getPathInfo: (targetPath) => electron_1.ipcRenderer.invoke('get-path-info', targetPath),
    onFileDropped: (callback) => {
        electron_1.ipcRenderer.on('file-dropped', (_event, filePath) => callback(filePath));
    },
});
