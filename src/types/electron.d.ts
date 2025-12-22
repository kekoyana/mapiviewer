export interface ElectronAPI {
  openFileDialog: () => Promise<string | null>;
  readZipFile: (zipPath: string) => Promise<Array<{ name: string; data: string }>>;
}

declare global {
  interface Window {
    electronAPI: ElectronAPI;
  }
}
