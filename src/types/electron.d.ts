export interface ElectronAPI {
  openFileDialog: () => Promise<string | null>;
  readZipFile: (zipPath: string) => Promise<Array<{ name: string; data: string }>>;
  onFileDropped: (callback: (filePath: string) => void) => void;
}

declare global {
  interface Window {
    electronAPI: ElectronAPI;
  }
}
