import { useState, useEffect, useCallback } from 'react';
import './App.css';

type SortMode = 'filename' | 'random';

interface ImageData {
  name: string;
  data: string;
}

type DroppedFile = File & { path?: string };
type DroppedFileWithPath = DroppedFile & { path: string };

const hasNativePath = (file: DroppedFile): file is DroppedFileWithPath => {
  return typeof file.path === 'string' && file.path.length > 0;
};

const imageExtensions = ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp'];

const isSupportedImageFile = (fileName: string) => {
  const lower = fileName.toLowerCase();
  return imageExtensions.some(ext => lower.endsWith(ext));
};

const isArchiveFile = (fileName: string) => {
  const lower = fileName.toLowerCase();
  return lower.endsWith('.zip') || lower.endsWith('.rar');
};

const getMimeType = (fileName: string) => {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.bmp')) return 'image/bmp';
  return 'image/jpeg';
};

type FileSystemEntry = {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  fullPath?: string;
  file?: (callback: (file: File) => void, errorCallback?: (error: DOMException) => void) => void;
  createReader?: () => {
    readEntries: (
      callback: (entries: FileSystemEntry[]) => void,
      errorCallback?: (error: DOMException) => void,
    ) => void;
  };
};

type DataTransferItemWithEntry = DataTransferItem & {
  webkitGetAsEntry?: () => FileSystemEntry | null;
};

const isDirectoryEntry = (entry: FileSystemEntry): entry is FileSystemEntry & { createReader: NonNullable<FileSystemEntry['createReader']> } => {
  return Boolean(entry.isDirectory && entry.createReader);
};

const isFileEntry = (entry: FileSystemEntry): entry is FileSystemEntry & { file: NonNullable<FileSystemEntry['file']> } => {
  return Boolean(entry.isFile && entry.file);
};

const readAllDirectoryEntries = async (directoryEntry: FileSystemEntry & { createReader: NonNullable<FileSystemEntry['createReader']> }) => {
  const reader = directoryEntry.createReader();
  const entries: FileSystemEntry[] = [];

  const readBatch = () =>
    new Promise<FileSystemEntry[]>((resolve, reject) => {
      reader.readEntries(resolve, error => {
        if (error) {
          reject(error);
          return;
        }
        resolve([]);
      });
    });

  while (true) {
    let batch: FileSystemEntry[] = [];
    try {
      batch = await readBatch();
    } catch (error) {
      console.error('Error while reading directory entries', error);
      break;
    }
    if (batch.length === 0) break;
    entries.push(...batch);
  }

  return entries;
};

const fileEntryToFile = (entry: FileSystemEntry & { file: NonNullable<FileSystemEntry['file']> }) => {
  return new Promise<File>((resolve, reject) => {
    try {
      entry.file(resolve, reject);
    } catch (error) {
      reject(error);
    }
  });
};

const readFileAsDataUrl = (file: File) => {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
};

const readImagesFromDataTransfer = async (items: DataTransferItemList): Promise<ImageData[]> => {
  const results: ImageData[] = [];
  const itemArray = Array.from(items) as DataTransferItemWithEntry[];

  const traverseEntry = async (entry: FileSystemEntry, parentPath: string) => {
    if (isDirectoryEntry(entry)) {
      const childEntries = await readAllDirectoryEntries(entry);
      for (const child of childEntries) {
        const nextPath = parentPath ? `${parentPath}${entry.name}/` : `${entry.name}/`;
        await traverseEntry(child, nextPath);
      }
      return;
    }

    if (isFileEntry(entry)) {
      if (!isSupportedImageFile(entry.name)) return;
      const file = await fileEntryToFile(entry);
      const dataUrl = await readFileAsDataUrl(file);
      const relativePath = parentPath ? `${parentPath}${entry.name}` : entry.name;
      const mimeType = getMimeType(entry.name);
      results.push({ name: relativePath, data: dataUrl.startsWith('data:') ? dataUrl : `data:${mimeType};base64,${dataUrl}` });
    }
  };

  for (const item of itemArray) {
    const entry = item.webkitGetAsEntry ? item.webkitGetAsEntry() : null;
    if (!entry) continue;
    await traverseEntry(entry, '');
  }

  return results;
};

function App() {
  const [images, setImages] = useState<ImageData[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [sortMode, setSortMode] = useState<SortMode>('filename');
  const [loading, setLoading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playInterval, setPlayInterval] = useState(1000); // ミリ秒単位（デフォルト1秒）
  const [showUI, setShowUI] = useState(true); // UI表示/非表示

  const shuffleArray = <T,>(array: T[]): T[] => {
    const shuffled = [...array];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
  };

  const sortImages = (imgs: ImageData[], mode: SortMode): ImageData[] => {
    if (mode === 'filename') {
      return [...imgs].sort((a, b) => a.name.localeCompare(b.name));
    } else {
      return shuffleArray(imgs);
    }
  };

  const loadPath = useCallback(async (filePath: string) => {
    try {
      setLoading(true);
      let loadedImages: ImageData[];

      // ファイルパスがZIP/RARファイルかフォルダかを判断
      // Electronのファイルシステムを直接使えないため、拡張子で判断
      if (isArchiveFile(filePath)) {
        loadedImages = await window.electronAPI.readArchiveFile(filePath);
      } else {
        // フォルダとして読み込む
        loadedImages = await window.electronAPI.readDirectory(filePath);
      }

      if (loadedImages.length === 0) {
        alert('画像ファイルが見つかりませんでした');
        setLoading(false);
        return;
      }

      const sorted = sortImages(loadedImages, sortMode);
      setImages(sorted);
      setCurrentIndex(0);
      setLoading(false);
    } catch (error) {
      console.error('Error loading path:', error);
      alert('ファイル/フォルダの読み込みに失敗しました');
      setLoading(false);
    }
  }, [sortMode]);

  const handleOpenFile = async () => {
    const path = await window.electronAPI.openFileDialog();
    if (path) {
      await loadPath(path);
    }
  };

  const handleSortToggle = () => {
    const newMode: SortMode = sortMode === 'filename' ? 'random' : 'filename';
    setSortMode(newMode);
    if (images.length > 0) {
      const sorted = sortImages(images, newMode);
      setImages(sorted);
      setCurrentIndex(0);
    }
  };

  const handlePrevious = () => {
    if (currentIndex > 0) {
      setCurrentIndex(currentIndex - 1);
    }
  };

  const handleNext = () => {
    if (currentIndex < images.length - 1) {
      setCurrentIndex(currentIndex + 1);
    }
  };

  const handlePlayToggle = () => {
    if (images.length === 0) return;
    setIsPlaying(!isPlaying);
  };

  const handleIntervalChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const seconds = parseFloat(e.target.value);
    if (!isNaN(seconds) && seconds >= 0.1) {
      setPlayInterval(seconds * 1000); // 秒をミリ秒に変換
    }
  };

  const handleToggleUI = () => {
    setShowUI(!showUI);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);

    const files = Array.from(e.dataTransfer.files) as DroppedFile[];
    if (files.length === 0) return;

    const fileWithPath = files.find(hasNativePath);
    if (fileWithPath) {
      console.log('Loading from path:', fileWithPath.path);
      await loadPath(fileWithPath.path);
      return;
    }

    const firstFile = files[0];
    if (isArchiveFile(firstFile.name)) {
      try {
        setLoading(true);
        const arrayBuffer = await firstFile.arrayBuffer();
        const loadedImages = await window.electronAPI.readArchiveBuffer(arrayBuffer);

        if (loadedImages.length === 0) {
          alert('画像ファイルが見つかりませんでした');
          setLoading(false);
          return;
        }

        const sorted = sortImages(loadedImages, sortMode);
        setImages(sorted);
        setCurrentIndex(0);
        setLoading(false);
        return;
      } catch (error) {
        console.error('Error loading archive file:', error);
        alert('ZIP/RARファイルの読み込みに失敗しました');
        setLoading(false);
        return;
      }
    }

    try {
      setLoading(true);
      const dataTransferImages = await readImagesFromDataTransfer(e.dataTransfer.items);
      if (dataTransferImages.length === 0) {
        alert('画像ファイルが見つかりませんでした');
        setLoading(false);
        return;
      }

      const sorted = sortImages(dataTransferImages, sortMode);
      setImages(sorted);
      setCurrentIndex(0);
      setLoading(false);
    } catch (error) {
      console.error('Error reading dropped directory via DataTransfer items:', error);
      alert('ZIP/RARファイルまたはフォルダをドロップしてください');
      setLoading(false);
    }
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') {
        setCurrentIndex(prev => Math.max(0, prev - 1));
      } else if (e.key === 'ArrowRight') {
        setCurrentIndex(prev => Math.min(images.length - 1, prev + 1));
      } else if (e.key === 'f' || e.key === 'F') {
        // Fキーでヘッダー/フッター表示切り替え
        setShowUI(prev => !prev);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [images.length]);

  useEffect(() => {
    // アプリアイコンへのドラッグ&ドロップを受け取る
    if (window.electronAPI) {
      window.electronAPI.onFileDropped((filePath: string) => {
        loadPath(filePath);
      });
    }
  }, [loadPath]);

  useEffect(() => {
    // 自動再生のタイマー
    if (!isPlaying || images.length === 0) return;

    const timer = setInterval(() => {
      setCurrentIndex(prev => {
        // 最後のページに到達したら最初に戻る（ループ）
        if (prev >= images.length - 1) {
          return 0;
        }
        return prev + 1;
      });
    }, playInterval);

    return () => clearInterval(timer);
  }, [isPlaying, playInterval, images.length]);

  return (
    <div
      className="app"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {isDragging && (
        <div className="drag-overlay">
          <div className="drag-message">ZIP/RARファイル/フォルダをドロップ</div>
        </div>
      )}
      {images.length === 0 ? (
        <div className="welcome">
          <h1>画像ビュワー</h1>
          <p className="instruction">ZIP/RARファイル/フォルダをドラッグ&ドロップ、またはボタンで開く</p>
          <button onClick={handleOpenFile} disabled={loading}>
            {loading ? '読み込み中...' : 'ZIP/RARファイル/フォルダを開く'}
          </button>
        </div>
      ) : (
        <>
          {showUI && (
            <>
              <div className="controls">
                <div className="controls-left">
                  <button onClick={handleOpenFile}>別のファイル/フォルダを開く</button>
                  <button onClick={handleSortToggle}>
                    並び替え: {sortMode === 'filename' ? 'ファイル名順' : 'ランダム'}
                  </button>
                </div>
                <div className="controls-center">
                  {currentIndex + 1} / {images.length}
                </div>
                <div className="controls-right">
                  <button onClick={handlePrevious} disabled={currentIndex === 0 || isPlaying}>
                    ← 前へ
                  </button>
                  <button onClick={handleNext} disabled={currentIndex === images.length - 1 || isPlaying}>
                    次へ →
                  </button>
                  <button onClick={handleToggleUI} title="UIを非表示 (Fキー)">
                    👁️
                  </button>
                </div>
              </div>
              <div className="autoplay-controls">
                <button onClick={handlePlayToggle} className="play-button">
                  {isPlaying ? '⏸ 停止' : '▶ 自動再生'}
                </button>
                <label className="interval-label">
                  間隔:
                  <input
                    type="number"
                    min="0.1"
                    step="0.1"
                    value={playInterval / 1000}
                    onChange={handleIntervalChange}
                    disabled={isPlaying}
                    className="interval-input"
                  />
                  秒
                </label>
              </div>
            </>
          )}
          <div className="image-container">
            <img
              src={images[currentIndex].data}
              alt={images[currentIndex].name}
              className="image"
            />
            {!showUI && (
              <button onClick={handleToggleUI} className="toggle-ui-button" title="UIを表示 (Fキー)">
                👁️
              </button>
            )}
          </div>
          {showUI && (
            <div className="image-name">{images[currentIndex].name}</div>
          )}
        </>
      )}
    </div>
  );
}

export default App;
