export interface ElectronAPI {
  openFileDialog: () => Promise<string | null>;
  readArchiveFile: (archivePath: string) => Promise<Array<{ name: string; data: string }>>;
  readArchiveBuffer: (buffer: ArrayBuffer) => Promise<Array<{ name: string; data: string }>>;
  readDirectory: (dirPath: string) => Promise<Array<{ name: string; data: string }>>;
  getPathInfo: (targetPath: string) => Promise<'archive' | 'directory' | 'file' | 'unknown' | 'not-found'>;
  onFileDropped: (callback: (filePath: string) => void) => void;
}

declare global {
  interface Window {
    electronAPI: ElectronAPI;
  }
}
