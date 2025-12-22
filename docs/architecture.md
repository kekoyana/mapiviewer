# アーキテクチャ設計

## プロセス構成

pivtviewは標準的なElectronアプリケーションの3プロセス構成を採用しています。

### プロセス間通信図

```
┌─────────────────────────────────────────────────┐
│           Electronメインプロセス                 │
│  (dist-electron/main.js - ESモジュール)         │
│                                                  │
│  責務:                                            │
│  - BrowserWindow管理                             │
│  - ファイルシステムアクセス                       │
│  - ZIPファイル処理（adm-zip）                    │
│  - ダイアログ表示                                 │
│  - アプリアイコンへのドロップ処理                 │
│                                                  │
│  技術:                                            │
│  - Node.js ESモジュール形式                       │
│  - TypeScript → JavaScript (ES2020)             │
└─────────────────┬───────────────────────────────┘
                  │
                  │ IPC通信
                  │ (invoke/handle, send/on)
                  │
┌─────────────────┴───────────────────────────────┐
│           Preloadスクリプト                      │
│  (dist-electron/preload.cjs - CommonJS)         │
│                                                  │
│  責務:                                            │
│  - セキュアなIPC通信インターフェース提供          │
│  - contextBridgeによるAPI公開                    │
│  - レンダラーとメインプロセスの橋渡し             │
│                                                  │
│  技術:                                            │
│  - Node.js CommonJS形式（.cjs拡張子必須）        │
│  - TypeScript → JavaScript (CommonJS)           │
└─────────────────┬───────────────────────────────┘
                  │
                  │ window.electronAPI
                  │ (グローバルオブジェクト)
                  │
┌─────────────────┴───────────────────────────────┐
│         レンダラープロセス (React)               │
│  (dist/index.html + bundled JS)                 │
│                                                  │
│  責務:                                            │
│  - UI表示                                         │
│  - ユーザー操作処理                               │
│  - 画像表示ロジック                               │
│  - 状態管理（React Hooks）                        │
│                                                  │
│  技術:                                            │
│  - React 19.2.0                                  │
│  - TypeScript → JavaScript (Viteバンドル)        │
└──────────────────────────────────────────────────┘
```

## 重要な設計判断

### 1. ESモジュール vs CommonJS

#### 問題

package.jsonに`"type": "module"`が設定されているため、すべての`.js`ファイルがESモジュールとして扱われます。しかし、Electronのpreloadスクリプトは**CommonJS形式**である必要があります。

#### 解決策

**main.ts（メインプロセス）**:
```json
// electron/tsconfig.json
{
  "compilerOptions": {
    "module": "ES2020",  // ESモジュール形式
    ...
  }
}
```

**preload.ts（Preloadスクリプト）**:
```json
// electron/tsconfig.preload.json
{
  "compilerOptions": {
    "module": "commonjs",  // CommonJS形式
    ...
  }
}
```

**ビルド後の処理**:
```bash
# preload.jsを.cjs拡張子にリネーム（CommonJSとして強制）
mv dist-electron/preload.js dist-electron/preload.cjs
```

**main.tsでの参照**:
```typescript
// .cjs拡張子で参照
preload: path.join(__dirname, 'preload.cjs')
```

#### なぜこれが必要か

1. Electronのpreloadスクリプトは`require()`を使用する環境で実行される
2. package.jsonの`"type": "module"`により、`.js`ファイルはESモジュールとして解釈される
3. `.cjs`拡張子を使うことで、package.jsonの設定を上書きしてCommonJSとして扱わせる

### 2. __dirnameの代替実装

#### 問題

ESモジュールでは`__dirname`と`__filename`が利用できません。

#### 解決策

```typescript
import { fileURLToPath } from 'url';
import * as path from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
```

#### 使用箇所

- preloadスクリプトのパス指定
- プロダクションビルド時のHTMLファイルパス指定

### 3. ドラッグ&ドロップの実装方法

#### 問題

セキュリティ上の理由から、Web環境（およびElectronのレンダラープロセス）では、ドロップされたFileオブジェクトの`path`プロパティにアクセスできません。

#### 解決策: 2つのアプローチ

**アプローチ1: ウィンドウへのドロップ（ArrayBuffer経由）**

```typescript
// App.tsx
const handleDrop = async (e: React.DragEvent) => {
  const file = e.dataTransfer.files[0];

  // Fileオブジェクトの内容をArrayBufferとして読み取る
  const arrayBuffer = await file.arrayBuffer();

  // ArrayBufferをメインプロセスに送信
  const images = await window.electronAPI.readZipBuffer(arrayBuffer);
};
```

```typescript
// main.ts
ipcMain.handle('read-zip-buffer', async (_event, buffer: ArrayBuffer) => {
  const nodeBuffer = Buffer.from(buffer);
  const zip = new AdmZip(nodeBuffer);
  // 処理...
});
```

**アプローチ2: アプリアイコンへのドロップ（パス経由）**

```typescript
// main.ts
app.on('open-file', (event, filePath) => {
  event.preventDefault();
  if (filePath.endsWith('.zip')) {
    mainWindow.webContents.send('file-dropped', filePath);
  }
});
```

```typescript
// App.tsx
useEffect(() => {
  window.electronAPI.onFileDropped((filePath: string) => {
    loadZipFile(filePath);
  });
}, []);
```

#### なぜ2つの方法が必要か

- ウィンドウへのドロップ: ファイルパスが取得できないため、内容をArrayBufferとして送る
- アプリアイコンへのドロップ: OS経由でファイルパスが渡されるため、パスを直接使える

### 4. IPC通信の設計

#### セキュリティを重視した設計

**contextBridgeの使用**:
```typescript
// preload.ts
contextBridge.exposeInMainWorld('electronAPI', {
  openFileDialog: () => ipcRenderer.invoke('open-file-dialog'),
  readZipFile: (zipPath: string) => ipcRenderer.invoke('read-zip-file', zipPath),
  // ...
});
```

**なぜcontextBridgeを使うか**:
- `nodeIntegration: false`により、レンダラープロセスから直接Node.js APIにアクセスできない
- contextBridgeで公開したAPIのみ使用可能（最小権限の原則）
- XSS攻撃のリスクを軽減

#### IPC通信パターン

**双方向通信（invoke/handle）**:
```typescript
// レンダラー → メインプロセス（リクエスト/レスポンス）
const result = await ipcRenderer.invoke('handler-name', arg1, arg2);
```

**単方向通信（send/on）**:
```typescript
// メインプロセス → レンダラー（イベント通知）
mainWindow.webContents.send('event-name', data);
```

## ビルドプロセス

### 開発モード

```bash
npm run electron:dev
```

**実行フロー**:
```
1. vite起動
   ↓
2. wait-on http://localhost:5173
   ↓
3. tsc -p electron/tsconfig.json
   ↓ main.ts → main.js (ESモジュール)
4. tsc -p electron/tsconfig.preload.json
   ↓ preload.ts → preload.js (CommonJS)
5. mv dist-electron/preload.js dist-electron/preload.cjs
   ↓
6. VITE_DEV_SERVER_URL=http://localhost:5173 electron .
```

**main.tsでの分岐**:
```typescript
if (process.env.VITE_DEV_SERVER_URL) {
  // 開発モード: Viteサーバーに接続
  mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  mainWindow.webContents.openDevTools();
} else {
  // プロダクションモード: ビルド済みファイルを読み込み
  mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
}
```

### プロダクションビルド

```bash
npm run electron:build
```

**実行フロー**:
```
1. tsc -b
   ↓ TypeScriptプロジェクト全体をビルド
2. vite build
   ↓ Reactアプリをビルド → dist/
3. tsc -p electron/tsconfig.json
   ↓ main.ts → main.js
4. tsc -p electron/tsconfig.preload.json
   ↓ preload.ts → preload.js
5. mv dist-electron/preload.js dist-electron/preload.cjs
```

**出力ディレクトリ**:
- `dist/`: Viteでビルドされたフロントエンド
- `dist-electron/`: TypeScriptでコンパイルされたElectronコード

## ZIP処理アーキテクチャ

### 処理フロー

```typescript
// 1. ZIPファイル/Bufferを受け取る
const zip = new AdmZip(zipPath);  // または AdmZip(buffer)

// 2. エントリーを列挙
const zipEntries = zip.getEntries();

// 3. 画像ファイルをフィルタリング
const imageExtensions = ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp'];
for (const entry of zipEntries) {
  if (entry.isDirectory) continue;
  const ext = path.extname(entry.entryName).toLowerCase();
  if (!imageExtensions.includes(ext)) continue;

  // 4. 画像データを取得
  const imageData = entry.getData();

  // 5. Base64エンコード
  const base64 = imageData.toString('base64');

  // 6. Data URL形式で返却
  const dataUrl = `data:${mimeType};base64,${base64}`;
}
```

### なぜBase64エンコードするのか

1. **クロスプロセス通信**: IPC通信でバイナリデータを直接送信するより、文字列の方が扱いやすい
2. **ブラウザ互換性**: `<img src="data:image/jpeg;base64,...">`で直接表示可能
3. **メモリ管理**: Reactの状態として保持しやすい

### パフォーマンス考慮事項

**現在の実装**:
- すべての画像を一度に読み込み、メモリに保持
- 小〜中規模のZIPファイル（数十〜数百MB）向け

**将来の改善案**:
- 遅延読み込み: 現在表示中の画像 + 前後数枚のみメモリに保持
- ページング: 一定枚数ごとに分割して読み込み
- キャッシュ: LRUキャッシュで最近表示した画像を保持

## 状態管理

### React Hooksによるシンプルな状態管理

```typescript
function App() {
  const [images, setImages] = useState<ImageData[]>([]);        // 画像リスト
  const [currentIndex, setCurrentIndex] = useState(0);          // 現在の画像インデックス
  const [sortMode, setSortMode] = useState<SortMode>('filename'); // ソートモード
  const [loading, setLoading] = useState(false);                // 読み込み中フラグ
  const [isDragging, setIsDragging] = useState(false);          // ドラッグ中フラグ
  const [isPlaying, setIsPlaying] = useState(false);            // 自動再生中フラグ
  const [playInterval, setPlayInterval] = useState(1000);       // 再生間隔（ミリ秒）
  const [showUI, setShowUI] = useState(true);                   // UI表示/非表示

  // ...
}
```

### 自動再生機能の実装

**タイマー管理**:
```typescript
useEffect(() => {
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
```

**設計ポイント**:
- `setInterval`で指定間隔ごとに次のページへ遷移
- 関数形式のupdateで最新の状態を取得
- useEffectのクリーンアップ関数でタイマーを確実にクリア
- ループ再生: 最後のページから最初のページへ自動的に戻る

### UI表示/非表示機能

**条件付きレンダリング**:
```typescript
{showUI && (
  <>
    <div className="controls">...</div>
    <div className="autoplay-controls">...</div>
  </>
)}

{!showUI && (
  <button className="toggle-ui-button">👁️</button>
)}
```

**設計ポイント**:
- ヘッダー（コントロールバー、自動再生バー）とフッター（ファイル名）を一括で表示/非表示
- UI非表示時は画像右上にトグルボタンを表示
- キーボードショートカット（Fキー）で素早く切り替え

**なぜRedux/Zustandを使わないのか**:
- 状態が単純（グローバル状態は不要）
- コンポーネント間で状態を共有する必要がない
- useStateとuseCallbackで十分管理可能

**将来的に状態管理ライブラリが必要になる場合**:
- 複数のZIPファイルを同時に開く機能
- プレイリスト機能
- ブックマーク機能
- 設定の永続化（自動再生の間隔、UI表示状態など）

## セキュリティ考慮事項

### 1. contextIsolation: true

レンダラープロセスとpreloadスクリプトのコンテキストを分離し、XSS攻撃のリスクを軽減。

### 2. nodeIntegration: false

レンダラープロセスから直接Node.js APIにアクセスできないようにする。

### 3. 最小権限の原則

preloadスクリプトで公開するAPIを必要最小限に限定。

### 4. ファイルアクセスの制限

- ZIPファイルのみ処理（拡張子チェック）
- 画像ファイルのみ抽出（拡張子ホワイトリスト）

## 拡張ポイント

### 機能追加時の考慮事項

**新しいファイル形式のサポート**:
```typescript
// main.ts
const imageExtensions = [
  '.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp',
  '.svg', '.tiff', '.ico'  // 追加
];
```

**新しいアーカイブ形式のサポート**:
- RAR: `node-unrar-js`
- 7z: `node-7z`
- tar.gz: `tar-stream`

**画像変換・加工機能**:
- Sharp: 高速な画像処理ライブラリ
- Canvas API: クライアントサイドでの画像加工

**設定の永続化**:
- electron-store: ユーザー設定の保存
- 最近開いたファイル、ソート設定、ウィンドウサイズなど
