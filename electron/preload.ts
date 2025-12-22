import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('electronAPI', {
  openFileDialog: () => ipcRenderer.invoke('open-file-dialog'),
  readZipFile: (zipPath: string) => ipcRenderer.invoke('read-zip-file', zipPath),
  readZipBuffer: (buffer: ArrayBuffer) => ipcRenderer.invoke('read-zip-buffer', buffer),
  readDirectory: (dirPath: string) => ipcRenderer.invoke('read-directory', dirPath),
  getPathInfo: (targetPath: string) => ipcRenderer.invoke('get-path-info', targetPath),
  onFileDropped: (callback: (filePath: string) => void) => {
    ipcRenderer.on('file-dropped', (_event, filePath) => callback(filePath));
  },
});
