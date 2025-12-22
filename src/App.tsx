import { useState, useEffect, useCallback } from 'react';
import './App.css';

type SortMode = 'filename' | 'random';

interface ImageData {
  name: string;
  data: string;
}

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

  const loadZipFile = useCallback(async (zipPath: string) => {
    try {
      setLoading(true);
      const loadedImages = await window.electronAPI.readZipFile(zipPath);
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
      console.error('Error loading ZIP file:', error);
      alert('ZIPファイルの読み込みに失敗しました');
      setLoading(false);
    }
  }, [sortMode]);

  const handleOpenFile = async () => {
    const zipPath = await window.electronAPI.openFileDialog();
    if (zipPath) {
      await loadZipFile(zipPath);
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

    const files = Array.from(e.dataTransfer.files);
    const zipFile = files.find(file => file.name.endsWith('.zip'));

    if (zipFile) {
      try {
        setLoading(true);
        // FileReaderを使ってファイルをArrayBufferとして読み取る
        const arrayBuffer = await zipFile.arrayBuffer();
        const loadedImages = await window.electronAPI.readZipBuffer(arrayBuffer);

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
        console.error('Error loading ZIP file:', error);
        alert('ZIPファイルの読み込みに失敗しました');
        setLoading(false);
      }
    } else {
      alert('ZIPファイルをドロップしてください');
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
        loadZipFile(filePath);
      });
    }
  }, [loadZipFile]);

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
          <div className="drag-message">ZIPファイルをドロップ</div>
        </div>
      )}
      {images.length === 0 ? (
        <div className="welcome">
          <h1>ZIP画像ビュワー</h1>
          <p className="instruction">ZIPファイルをドラッグ&ドロップ、またはボタンで開く</p>
          <button onClick={handleOpenFile} disabled={loading}>
            {loading ? '読み込み中...' : 'ZIPファイルを開く'}
          </button>
        </div>
      ) : (
        <>
          {showUI && (
            <>
              <div className="controls">
                <div className="controls-left">
                  <button onClick={handleOpenFile}>別のファイルを開く</button>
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
