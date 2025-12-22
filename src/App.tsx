import { useState, useEffect } from 'react';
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

  const handleOpenFile = async () => {
    try {
      setLoading(true);
      const zipPath = await window.electronAPI.openFileDialog();
      if (!zipPath) {
        setLoading(false);
        return;
      }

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

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') {
        setCurrentIndex(prev => Math.max(0, prev - 1));
      } else if (e.key === 'ArrowRight') {
        setCurrentIndex(prev => Math.min(images.length - 1, prev + 1));
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [images.length]);

  return (
    <div className="app">
      {images.length === 0 ? (
        <div className="welcome">
          <h1>ZIP画像ビュワー</h1>
          <button onClick={handleOpenFile} disabled={loading}>
            {loading ? '読み込み中...' : 'ZIPファイルを開く'}
          </button>
        </div>
      ) : (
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
              <button onClick={handlePrevious} disabled={currentIndex === 0}>
                ← 前へ
              </button>
              <button onClick={handleNext} disabled={currentIndex === images.length - 1}>
                次へ →
              </button>
            </div>
          </div>
          <div className="image-container">
            <img
              src={images[currentIndex].data}
              alt={images[currentIndex].name}
              className="image"
            />
          </div>
          <div className="image-name">{images[currentIndex].name}</div>
        </>
      )}
    </div>
  );
}

export default App;
