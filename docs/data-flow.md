# データフローと処理フロー

## 概要

このドキュメントでは、pivtviewの主要な機能におけるデータフローを詳細に説明します。

## 1. ファイル選択ダイアログでのZIP/フォルダ読み込み

### フロー図

```
User clicks "ZIPファイル/フォルダを開く"
  ↓
App.tsx: handleOpenFile()
  ↓
window.electronAPI.openFileDialog()
  ↓
[IPC invoke] 'open-file-dialog'
  ↓
main.ts: ipcMain.handle('open-file-dialog')
  ↓
dialog.showOpenDialog({
  properties: ['openFile', 'openDirectory'],
  filters: [{ name: 'ZIP Files', extensions: ['zip'] }]
})
  ↓
User selects file
  ↓
[IPC response] filePath: string | null
  ↓
App.tsx: receives selectedPath
  ↓
if (selectedPath) loadPath(selectedPath)
  ↓
if path endsWith('.zip')
  window.electronAPI.readZipFile(selectedPath)
else
  window.electronAPI.readDirectory(selectedPath)
  ↓
[IPC invoke] 'read-zip-file' with zipPath
  ↓
main.ts: ipcMain.handle('read-zip-file')
  ↓
const zip = new AdmZip(zipPath)
  ↓
processZip(zip)
  ├─ zip.getEntries()
  ├─ Filter by extension (.jpg, .png, etc.)
  ├─ entry.getData() for each image
  ├─ imageData.toString('base64')
  └─ Create data URL: `data:${mimeType};base64,${base64}`
  ↓
[IPC response] images: Array<{ name: string; data: string }>
  ↓
App.tsx: receives loadedImages
  ↓
sortImages(loadedImages, sortMode)
  ├─ if 'filename': sort by name
  └─ if 'random': Fisher-Yates shuffle
  ↓
setImages(sorted)
setCurrentIndex(0)
setLoading(false)
  ↓
React re-renders with new images
  ↓
Display first image
```

### コードフロー

**1. ボタンクリック (App.tsx)**
```typescript
const handleOpenFile = async () => {
  const path = await window.electronAPI.openFileDialog();
  if (path) {
    await loadPath(path);
  }
};
```

**2. ファイルダイアログ表示 (main.ts)**
```typescript
ipcMain.handle('open-file-dialog', async () => {
  const result = await dialog.showOpenDialog({
    properties: ['openFile', 'openDirectory'],
    filters: [{ name: 'ZIP Files', extensions: ['zip'] }],
  });

  if (result.canceled || result.filePaths.length === 0) {
    return null;
  }

  return result.filePaths[0];
});
```

**3. ZIP読み込み (App.tsx)**
```typescript
const loadPath = useCallback(async (filePath: string) => {
  try {
    setLoading(true);
    const loadedImages = filePath.endsWith('.zip')
      ? await window.electronAPI.readZipFile(filePath)
      : await window.electronAPI.readDirectory(filePath);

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
```

**4. ZIP処理 (main.ts)**
```typescript
ipcMain.handle('read-zip-file', async (_event, zipPath: string) => {
  console.log('Reading ZIP file:', zipPath);
  try {
    const zip = new AdmZip(zipPath);
    return processZip(zip);
  } catch (error) {
    console.error('Error reading ZIP file:', error);
    throw error;
  }
});

const processZip = (zip: AdmZip) => {
  const zipEntries = zip.getEntries();
  const imageExtensions = ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp'];
  const images: Array<{ name: string; data: string }> = [];

  for (const entry of zipEntries) {
    if (entry.isDirectory) continue;

    const ext = path.extname(entry.entryName).toLowerCase();
    if (!imageExtensions.includes(ext)) continue;

    const imageData = entry.getData();
    const base64 = imageData.toString('base64');

    let mimeType = 'image/jpeg';
    if (ext === '.png') mimeType = 'image/png';
    else if (ext === '.gif') mimeType = 'image/gif';
    else if (ext === '.webp') mimeType = 'image/webp';
    else if (ext === '.bmp') mimeType = 'image/bmp';

    images.push({
      name: entry.entryName,
      data: `data:${mimeType};base64,${base64}`,
    });
  }

  return images;
};
```

## 2. ウィンドウへのドラッグ&ドロップ（ZIP/フォルダ）

### フロー図

```
User drags ZIP file or image folder over window
  ↓
App.tsx: handleDragOver(e)
  ├─ e.preventDefault()
  └─ setIsDragging(true)
  ↓
Drag overlay displayed: "ZIPファイル/フォルダをドロップ"
  ↓
User drops file
  ↓
App.tsx: handleDrop(e)
  ↓
e.preventDefault()
setIsDragging(false)
  ↓
const files = Array.from(e.dataTransfer.files)
const fileWithPath = files.find(file => file.path)
  ↓
if (fileWithPath) {
  loadPath(fileWithPath.path)  // ZIP/フォルダをファイルパス経由で読み込み
} else if (firstFile.name.endsWith('.zip')) {
  setLoading(true)
  const arrayBuffer = await firstFile.arrayBuffer()
  window.electronAPI.readZipBuffer(arrayBuffer) // ZIPをArrayBufferでIPC送信
  （以降、ZIP処理はセクション1と同様）
} else {
  setLoading(true)
  const images = await readImagesFromDataTransfer(e.dataTransfer.items)
  // FileSystem APIでフォルダ内容を再帰的に取得してImageDataへ
}
  ↓
sortImages(images, sortMode)
setImages(sorted)
setCurrentIndex(0)
setLoading(false)
  ↓
Display images
```

### コードフロー

**1. ドラッグイベント処理 (App.tsx)**
```typescript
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
```

**2. ドロップイベント処理 (App.tsx)**
```typescript
const handleDrop = async (e: React.DragEvent) => {
  e.preventDefault();
  e.stopPropagation();
  setIsDragging(false);

  const files = Array.from(e.dataTransfer.files) as DroppedFile[];
  if (files.length === 0) return;

  const fileWithPath = files.find(hasNativePath);
  if (fileWithPath) {
    await loadPath(fileWithPath.path);
    return;
  }

  const firstFile = files[0];
  if (firstFile.name.toLowerCase().endsWith('.zip')) {
    // Browser-like fallback: read ZIP as ArrayBuffer and send via IPC
    const arrayBuffer = await firstFile.arrayBuffer();
    const loadedImages = await window.electronAPI.readZipBuffer(arrayBuffer);
    setImages(sortImages(loadedImages, sortMode));
    setCurrentIndex(0);
    setLoading(false);
    return;
  }

  // Finderからフォルダをドロップした場合など、FileSystem APIで中身を走査
  const dataTransferImages = await readImagesFromDataTransfer(e.dataTransfer.items);
  if (dataTransferImages.length === 0) {
    alert('画像ファイルが見つかりませんでした');
    return;
  }
  setImages(sortImages(dataTransferImages, sortMode));
  setCurrentIndex(0);
  setLoading(false);
};
```

**3. ArrayBufferからZIP処理 (main.ts)**
```typescript
ipcMain.handle('read-zip-buffer', async (_event, buffer: ArrayBuffer) => {
  console.log('Reading ZIP from buffer, size:', buffer.byteLength);
  try {
    const nodeBuffer = Buffer.from(buffer);
    const zip = new AdmZip(nodeBuffer);
    return processZip(zip);
  } catch (error) {
    console.error('Error reading ZIP buffer:', error);
    throw error;
  }
});
```

### フォルダのドラッグ&ドロップが動作する理由

- Finderなどの一部環境では`File.path`が空になるため、フォルダをドロップしてもファイルシステムのパスが取得できません。
- その場合でも、`DataTransferItem.webkitGetAsEntry()`経由でフォルダ階層を再帰的に列挙し、画像ファイルを読み込むフォールバックを実装しています。
- ZIPファイルは従来どおりArrayBuffer経由でメインプロセスに渡し、adm-zipで処理します。

## 3. アプリアイコンへのドラッグ&ドロップ（macOS）

### フロー図

```
User drags ZIP file or folder to Dock icon
  ↓
macOS sends 'open-file' event to Electron
  ↓
main.ts: app.on('open-file', (event, filePath) => {...})
  ↓
event.preventDefault()
  ↓
if (filePath endsWith '.zip' or points to a directory)
  ↓
mainWindow.webContents.send('file-dropped', filePath)
  ↓
[IPC send] 'file-dropped' event with filePath
  ↓
preload.ts: ipcRenderer.on('file-dropped', ...)
  ↓
Execute registered callback
  ↓
App.tsx: useEffect() → onFileDropped callback
  ↓
loadPath(filePath)
  ↓
window.electronAPI.readZipFile(filePath)
  ↓
（以降、ファイル選択ダイアログと同じ処理）
  ↓
Display images
```

### コードフロー

**1. macOSからのイベント受信 (main.ts)**
```typescript
app.on('open-file', (event, filePath) => {
  event.preventDefault();
  const stats = fs.statSync(filePath);
  if (filePath.endsWith('.zip') || stats.isDirectory()) {
    if (mainWindow) {
      mainWindow.webContents.send('file-dropped', filePath);
    }
  }
});
```

**2. Preloadスクリプトでのイベント中継 (preload.ts)**
```typescript
contextBridge.exposeInMainWorld('electronAPI', {
  // ...
  onFileDropped: (callback: (filePath: string) => void) => {
    ipcRenderer.on('file-dropped', (_event, filePath) => callback(filePath));
  },
});
```

**3. レンダラーでのイベント受信 (App.tsx)**
```typescript
useEffect(() => {
  // アプリアイコンへのドラッグ&ドロップを受け取る
  if (window.electronAPI) {
    window.electronAPI.onFileDropped((filePath: string) => {
      loadPath(filePath);
    });
  }
}, [loadPath]);
```

### 3つの読み込み方法の比較

| 方法 | データ形式 | IPC通信方式 | 特徴 |
|------|-----------|-------------|------|
| ファイル選択ダイアログ | ファイルパス（文字列） | invoke/handle | ユーザーが明示的に選択 |
| ウィンドウへのドロップ | ArrayBuffer | invoke/handle | ファイルパス取得不可 |
| アプリアイコンへのドロップ | ファイルパス（文字列） | send/on | macOS専用機能 |

## 4. ソート機能

### フロー図

```
User clicks "並び替え" button
  ↓
App.tsx: handleSortToggle()
  ↓
Determine new mode:
  if (sortMode === 'filename') → newMode = 'random'
  if (sortMode === 'random') → newMode = 'filename'
  ↓
setSortMode(newMode)
  ↓
if (images.length > 0)
  ↓
  const sorted = sortImages(images, newMode)
  ↓
  setImages(sorted)
  setCurrentIndex(0)
  ↓
React re-renders
  ↓
Display first image of re-sorted list
```

### ソートアルゴリズム

**ファイル名順**:
```typescript
if (mode === 'filename') {
  return [...imgs].sort((a, b) => a.name.localeCompare(b.name));
}
```

**ランダム（Fisher-Yatesシャッフル）**:
```typescript
const shuffleArray = <T,>(array: T[]): T[] => {
  const shuffled = [...array];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
};

if (mode === 'random') {
  return shuffleArray(imgs);
}
```

### なぜFisher-Yatesアルゴリズムを使うのか

**特徴**:
- O(n)の時間計算量（効率的）
- 完全にランダムなシャッフル（偏りなし）
- インプレース操作が可能

**代替案との比較**:
```typescript
// ❌ 偏りが生じる可能性がある
array.sort(() => Math.random() - 0.5);

// ✅ 完全にランダム（Fisher-Yates）
for (let i = array.length - 1; i > 0; i--) {
  const j = Math.floor(Math.random() * (i + 1));
  [array[i], array[j]] = [array[j], array[i]];
}
```

## 5. キーボードナビゲーション

### フロー図

```
User presses ArrowLeft or ArrowRight
  ↓
window: 'keydown' event
  ↓
App.tsx: useEffect() → handleKeyDown listener
  ↓
if (e.key === 'ArrowLeft')
  ↓
  setCurrentIndex(prev => Math.max(0, prev - 1))
  ↓
if (e.key === 'ArrowRight')
  ↓
  setCurrentIndex(prev => Math.min(images.length - 1, prev + 1))
  ↓
React re-renders
  ↓
Display new image at currentIndex
```

### コードフロー

```typescript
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
```

### なぜ関数形式のupdateを使うのか

**問題**:
```typescript
// ❌ 古いcurrentIndexを参照する可能性がある
setCurrentIndex(currentIndex - 1);
```

**解決策**:
```typescript
// ✅ 常に最新の値を参照
setCurrentIndex(prev => Math.max(0, prev - 1));
```

**理由**:
- useEffectの依存配列に`currentIndex`を含めると無限ループの可能性
- 関数形式のupdateを使えば、依存配列に含める必要がない
- 常に最新の状態を基に更新できる

## 6. 画像表示

### レンダリングフロー

```
images[currentIndex]
  ↓
<img
  src={images[currentIndex].data}
  alt={images[currentIndex].name}
  className="image"
/>
  ↓
CSS: .image {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
}
  ↓
Browser renders image
  ↓
Image fits within window bounds
```

### Data URL形式

**形式**:
```
data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDA...
```

**利点**:
- ファイルシステムへのアクセス不要
- ブラウザが直接デコード
- React状態として管理しやすい

**欠点**:
- メモリ使用量が多い（Base64エンコードで約33%増加）
- 大量の画像では遅くなる可能性

### CSS object-fit: contain

**動作**:
- 画像のアスペクト比を維持
- コンテナ内に完全に収まるように縮小
- 余白は背景色で埋められる

**代替案**:
- `object-fit: cover`: コンテナを完全に覆う（画像が切れる可能性）
- `object-fit: fill`: コンテナに合わせて伸縮（アスペクト比が崩れる）
- `object-fit: scale-down`: containとnoneの小さい方

## パフォーマンス最適化のポイント

### 現在の実装

**メモリ使用量**:
```
100枚 × 平均500KB = 50MB
Base64エンコード: 50MB × 1.33 = 66.5MB
React状態として保持: 約70MB
```

### 将来の改善案

**1. 遅延読み込み**:
```typescript
// 現在表示中 + 前後2枚のみメモリに保持
const visibleRange = {
  start: Math.max(0, currentIndex - 2),
  end: Math.min(images.length - 1, currentIndex + 2)
};
```

**2. 仮想化**:
```typescript
// react-windowやreact-virtuosoを使用
// 画面外の画像はDOMから削除
```

**3. Web Worker**:
```typescript
// Base64デコードをWeb Workerで実行
// メインスレッドをブロックしない
```

**4. IndexedDB**:
```typescript
// 画像をIndexedDBにキャッシュ
// 次回読み込み時に高速化
```
