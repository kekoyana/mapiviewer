# pivtview - ZIP/RAR/フォルダ画像ビュワー

macOS向けのZIP/RARファイル内画像やローカルフォルダ内の画像を閲覧するためのデスクトップアプリケーション。

![License](https://img.shields.io/badge/license-未設定-lightgrey)
![Electron](https://img.shields.io/badge/Electron-39.2.7-blue)
![React](https://img.shields.io/badge/React-19.2.0-61dafb)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9.3-3178c6)

## 特徴

- 🗜️ ZIP/RARファイル内の画像を解凍せずに直接閲覧（パスワード付きRARと分割RARは非対応）
- 📁 フォルダをそのままドロップして画像を一括閲覧（Finderからのドラッグ&ドロップ対応）
- 🖼️ 対応フォーマット: JPG, JPEG, PNG, GIF, WebP, BMP
- 📂 3種類の読み込み方法
  - ファイル選択ダイアログ
  - ウィンドウへのドラッグ&ドロップ
  - アプリアイコンへのドラッグ&ドロップ（macOS）
- 🔀 ソート機能（ファイル名順/ランダム）
- ⌨️ キーボードナビゲーション（←→キー）
- 🖥️ フィット表示（ウィンドウサイズに自動調整）
- ▶️ 自動ページ送り機能（ループ再生、0.1秒単位で間隔設定）
- 👁️ UI表示/非表示切り替え（Fキー）

## スクリーンショット

（TODO: スクリーンショットを追加）

## インストール

### 前提条件

- Node.js 18以上
- npm 8以上

### セットアップ

```bash
# リポジトリをクローン
git clone <repository-url>
cd pivtview

# 依存関係をインストール
npm install
```

## 使い方

### 開発モード

```bash
npm run electron:dev
```

開発モードでは以下が実行されます:
- Vite開発サーバーが起動（ポート5173）
- Electronアプリが起動
- DevToolsが自動的に開く
- ホットリロードが有効

### プロダクションビルド

```bash
npm run electron:build
```

ビルドされたファイルは`dist/`と`dist-electron/`に出力されます。

### Mac用実行ファイルの作成

Mac用のアプリケーションパッケージ（.app）とインストーラー（.dmg）を作成できます。

#### テストビルド（パッケージのみ、インストーラーなし）

```bash
npm run electron:pack
```

`release/mac/pivtview.app` が生成されます。このアプリケーションは直接実行できます。

#### 完全なビルド（DMGとZIP形式のインストーラー付き）

```bash
npm run electron:dist
```

`release/` ディレクトリに以下が生成されます:
- `pivtview.app` - Mac用アプリケーション
- `pivtview-0.0.0.dmg` - DMGインストーラー
- `pivtview-0.0.0-mac.zip` - ZIPアーカイブ

#### 注意事項

- 初回ビルド時は依存関係のダウンロードのため時間がかかります
- ビルドには約100-200MBのディスク容量が必要です
- コード署名なしでビルドされるため、初回起動時にmacOSの警告が表示される場合があります
  - 右クリック→「開く」で実行できます

### その他のコマンド

```bash
# Viteのみ起動（ブラウザで確認）
npm run dev

# Lintチェック
npm run lint

# TypeScriptビルド
npm run build
```

## 操作方法

### ZIP/RAR/フォルダを開く

1. **ファイル選択ダイアログ**: 「ZIP/RARファイル/フォルダを開く」ボタンをクリックし、ZIP・RARまたは画像が入ったフォルダを選択
2. **ドラッグ&ドロップ**: ZIP/RARファイルまたは画像フォルダをウィンドウにドロップ
   - Finderなどからフォルダをドロップした場合、アプリが内部でフォルダを走査して画像を読み込みます
3. **アプリアイコン**: DockのアイコンにZIP/RARファイルやフォルダをドロップ（macOS）

### 画像の閲覧

- **←キー**: 前の画像
- **→キー**: 次の画像
- **「並び替え」ボタン**: ファイル名順/ランダムを切り替え

### 自動ページ送り

- **「▶ 自動再生」ボタン**: 自動ページ送りを開始（ループ再生）
- **「⏸ 停止」ボタン**: 自動ページ送りを停止
- **間隔設定**: 0.1秒〜任意の秒数を指定可能（停止時のみ変更可能）

### UI表示/非表示

- **Fキー**: ヘッダー/フッターの表示/非表示を切り替え
- **👁️ボタン**: 同じく表示/非表示を切り替え（画像右上に表示）

## 技術スタック

- **フロントエンド**
  - React 19.2.0
  - TypeScript 5.9.3
  - Vite 7.2.5 (rolldown-vite)

- **デスクトップアプリ**
  - Electron 39.2.7

- **主要ライブラリ**
  - adm-zip: ZIPファイル解凍
  - node-unrar-js: RARファイル解凍（公式unrarのWASM版）
  - concurrently: 並列実行
  - wait-on: サーバー起動待機

## プロジェクト構造

```
pivtview/
├── electron/           # Electronメインプロセス
│   ├── main.ts        # メインプロセス
│   └── preload.ts     # Preloadスクリプト
├── src/               # Reactアプリケーション
│   ├── App.tsx        # メインコンポーネント
│   ├── App.css        # スタイル
│   └── types/         # 型定義
├── docs/              # ドキュメント
│   ├── architecture.md
│   ├── data-flow.md
│   └── troubleshooting.md
└── AGENTS.md          # ClaudeCode用クイックリファレンス
```

## ドキュメント

- [AGENTS.md](AGENTS.md) - クイックリファレンス（ClaudeCode用）
- [docs/architecture.md](docs/architecture.md) - アーキテクチャ設計
- [docs/data-flow.md](docs/data-flow.md) - データフローと処理フロー
- [docs/troubleshooting.md](docs/troubleshooting.md) - トラブルシューティング

## トラブルシューティング

### よくある問題

#### window.electronAPI is undefined

```bash
rm -rf dist-electron
npx tsc -p electron/tsconfig.json
npx tsc -p electron/tsconfig.preload.json
mv dist-electron/preload.js dist-electron/preload.cjs
npm run electron:dev
```

詳細は[docs/troubleshooting.md](docs/troubleshooting.md)を参照してください。

## 開発

### 新しい機能の追加

1. [docs/architecture.md](docs/architecture.md)でアーキテクチャを理解
2. [docs/data-flow.md](docs/data-flow.md)でデータフローを確認
3. 機能を実装
4. テスト

### コーディング規約

- TypeScriptの型チェックを必ず通す
- ESLintのルールに従う
- コミット前に`npm run lint`を実行

## ライセンス

（未設定）

## 作者

（未設定）

## 謝辞

このプロジェクトは以下のオープンソースプロジェクトを使用しています:
- [Electron](https://www.electronjs.org/)
- [React](https://react.dev/)
- [Vite](https://vitejs.dev/)
- [adm-zip](https://github.com/cthackers/adm-zip)
- [node-unrar-js](https://github.com/YuJianrong/node-unrar.js)
