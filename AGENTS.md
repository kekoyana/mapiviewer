# pivtview - ZIP/RAR画像ビュワー

## プロジェクト概要

macOS向けのZIP/RARファイル内画像閲覧デスクトップアプリケーション。
Electron + React + TypeScriptで構築。

### 主要機能

- ZIP/RARファイル内の画像を解凍せずに閲覧
- 対応フォーマット: JPG, JPEG, PNG, GIF, WebP, BMP
- 3種類の読み込み方法（ダイアログ、ドラッグ&ドロップ、アプリアイコンへのドロップ）
- ソート機能（ファイル名順/ランダム）
- キーボードナビゲーション（←→キー）
- 自動ページ送り機能（ループ再生、0.1秒単位で間隔設定可能）
- UI表示/非表示切り替え（Fキー）

## クイックスタート

```bash
# 依存関係インストール
npm install

# 開発モードで起動
npm run electron:dev

# プロダクションビルド
npm run electron:build
```

## ディレクトリ構造

```
pivtview/
├── AGENTS.md              # このファイル（ClaudeCode用）
├── docs/                  # 詳細ドキュメント
│   ├── architecture.md   # アーキテクチャと設計判断
│   ├── data-flow.md      # データフローと処理フロー
│   └── troubleshooting.md # トラブルシューティング
├── electron/              # Electronメインプロセス
│   ├── main.ts           # メインプロセス（ESモジュール）
│   ├── preload.ts        # Preloadスクリプト（CommonJSにコンパイル）
│   ├── tsconfig.json     # main.ts用設定
│   └── tsconfig.preload.json # preload.ts用設定
├── src/                   # Reactアプリケーション
│   ├── App.tsx           # メインコンポーネント
│   ├── App.css           # スタイル
│   └── types/
│       └── electron.d.ts # Electron API型定義
└── dist-electron/         # Electronビルド出力（.gitignore）
    ├── main.js           # コンパイル済み（ESモジュール）
    └── preload.cjs       # コンパイル済み（CommonJS）
```

## 技術スタック

- **フロントエンド**: React 19.2.0, TypeScript 5.9.3
- **ビルドツール**: Vite 7.2.5 (rolldown-vite)
- **デスクトップ**: Electron 39.2.7
- **ZIP処理**: adm-zip 0.5.18
- **RAR処理**: node-unrar-js 2.0.2（パスワード付き・分割RARは非対応）

## 主要コマンド

```bash
# 開発モード（Viteサーバー + Electron起動）
npm run electron:dev

# プロダクションビルド
npm run electron:build

# Viteのみ起動（ブラウザで確認）
npm run dev

# Lintチェック
npm run lint
```

## 重要な注意点

### 1. PreloadスクリプトはCommonJS形式

- `electron/preload.ts`はCommonJS形式でコンパイルされ、`.cjs`拡張子にリネームされる
- package.jsonに`"type": "module"`があるため、この処理が必要
- ビルドスクリプトで自動的に`preload.js` → `preload.cjs`に変更される

### 2. ESモジュールでの__dirname

- `electron/main.ts`はESモジュール形式のため、`__dirname`は使えない
- 代わりに以下を使用:
  ```typescript
  import { fileURLToPath } from 'url';
  const __filename = fileURLToPath(import.meta.url);
  const __dirname = path.dirname(__filename);
  ```

### 3. ドラッグ&ドロップの実装

- ウィンドウへのドロップ: `File.arrayBuffer()`で内容を取得 → `readArchiveBuffer` API使用
- アプリアイコンへのドロップ: `app.on('open-file')`でパスを取得 → `readArchiveFile` API使用

### 4. メインプロセスで使うライブラリは`dependencies`に入れる

- electron-builderは`devDependencies`をパッケージに含めない
- `adm-zip`や`node-unrar-js`を`devDependencies`に移すと、配布したアプリが起動時に落ちる

## よくあるトラブル

### `window.electronAPI is undefined`

**原因**: preloadスクリプトが読み込まれていない

**解決方法**:
```bash
rm -rf dist-electron
npx tsc -p electron/tsconfig.json
npx tsc -p electron/tsconfig.preload.json
mv dist-electron/preload.js dist-electron/preload.cjs
npm run electron:dev
```

### ZIP/RARファイル読み込みエラー

**確認事項**:
1. ターミナルのログを確認（メインプロセス）
2. DevToolsのコンソールを確認（レンダラープロセス）
3. `Reading archive file: undefined`の場合、ファイルパスが正しく渡されていない

## 詳細ドキュメント

変更・拡張を行う際は、以下のドキュメントを参照してください:

- [docs/architecture.md](docs/architecture.md) - アーキテクチャと設計判断
- [docs/data-flow.md](docs/data-flow.md) - データフローと処理フロー
- [docs/troubleshooting.md](docs/troubleshooting.md) - トラブルシューティング

## 主要な状態管理

### React State (App.tsx)

```typescript
const [images, setImages] = useState<ImageData[]>([]);        // 画像リスト
const [currentIndex, setCurrentIndex] = useState(0);          // 現在の画像インデックス
const [sortMode, setSortMode] = useState<SortMode>('filename'); // ソートモード
const [loading, setLoading] = useState(false);                // 読み込み中フラグ
const [isDragging, setIsDragging] = useState(false);          // ドラッグ中フラグ
const [isPlaying, setIsPlaying] = useState(false);            // 自動再生中フラグ
const [playInterval, setPlayInterval] = useState(1000);       // 再生間隔（ミリ秒）
const [showUI, setShowUI] = useState(true);                   // UI表示/非表示
```

### キーボードショートカット

- **←キー**: 前の画像
- **→キー**: 次の画像
- **Fキー**: UI表示/非表示切り替え

## 開発時のヒント

### Electronのログ確認

- **メインプロセス**: `npm run electron:dev`を実行したターミナル
- **レンダラープロセス**: Electronウィンドウ内のDevTools（デフォルトで開く）

### ファイル構成の変更

1. **新しいIPCハンドラー追加**:
   - `electron/main.ts`: `ipcMain.handle()`を追加
   - `electron/preload.ts`: `contextBridge.exposeInMainWorld()`に追加
   - `src/types/electron.d.ts`: `ElectronAPI`インターフェースに追加

2. **UI変更**:
   - `src/App.tsx`: コンポーネントロジック
   - `src/App.css`: スタイル

### ビルドプロセスの理解

開発モードでは以下が順次実行されます:
1. Vite起動（ポート5173）
2. Viteサーバーの起動を待機
3. TypeScriptコンパイル（main.ts, preload.ts）
4. preload.js → preload.cjs リネーム
5. Electron起動

## ライセンス

（未設定）
