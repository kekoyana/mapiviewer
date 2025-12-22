import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('electronAPI', {
  openFileDialog: () => ipcRenderer.invoke('open-file-dialog'),
  readZipFile: (zipPath: string) => ipcRenderer.invoke('read-zip-file', zipPath),
});
