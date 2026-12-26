import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('electronAPI', {
  openFileDialog: () => ipcRenderer.invoke('open-file-dialog'),
  readArchiveFile: (archivePath: string) => ipcRenderer.invoke('read-archive-file', archivePath),
  readArchiveBuffer: (buffer: ArrayBuffer) => ipcRenderer.invoke('read-archive-buffer', buffer),
  readDirectory: (dirPath: string) => ipcRenderer.invoke('read-directory', dirPath),
  getPathInfo: (targetPath: string) => ipcRenderer.invoke('get-path-info', targetPath),
  onFileDropped: (callback: (filePath: string) => void) => {
    ipcRenderer.on('file-dropped', (_event, filePath) => callback(filePath));
  },
});
