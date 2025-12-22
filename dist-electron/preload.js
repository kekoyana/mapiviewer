import { contextBridge, ipcRenderer } from 'electron';
contextBridge.exposeInMainWorld('electronAPI', {
    openFileDialog: () => ipcRenderer.invoke('open-file-dialog'),
    readZipFile: (zipPath) => ipcRenderer.invoke('read-zip-file', zipPath),
    onFileDropped: (callback) => {
        ipcRenderer.on('file-dropped', (_event, filePath) => callback(filePath));
    },
});
