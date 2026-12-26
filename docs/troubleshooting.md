# トラブルシューティング

## よくある問題と解決方法

### 1. window.electronAPI is undefined

#### 症状

```
App.tsx:38 Uncaught TypeError: Cannot read properties of undefined (reading 'readArchiveFile')
    at App.tsx:38:53
```

ブラウザのコンソールに上記エラーが表示され、ボタンが動作しない。

#### 原因

preloadスクリプトが正しく読み込まれていない。主な原因:

1. preload.cjsファイルが存在しない
2. main.jsでpreload.jsを参照している（.cjs拡張子ではない）
3. preloadスクリプトがESモジュール形式でコンパイルされている

#### 確認方法

```bash
# 1. preload.cjsが存在するか確認
ls -la dist-electron/

# 2. preload.cjsの内容がCommonJS形式か確認
head -5 dist-electron/preload.cjs
# "use strict"; で始まり、exports.xxx が含まれていればOK
```

#### 解決方法

**方法1: ビルドスクリプトを実行**
```bash
rm -rf dist-electron
npx tsc -p electron/tsconfig.json
npx tsc -p electron/tsconfig.preload.json
mv dist-electron/preload.js dist-electron/preload.cjs
npm run electron:dev
```

**方法2: 完全にクリーンビルド**
```bash
rm -rf dist-electron dist node_modules
npm install
npm run electron:dev
```

#### 予防策

package.jsonのスクリプトが正しく設定されていることを確認:

```json
{
  "scripts": {
    "electron:dev": "concurrently \"vite\" \"wait-on http://localhost:5173 && tsc -p electron/tsconfig.json && tsc -p electron/tsconfig.preload.json && mv dist-electron/preload.js dist-electron/preload.cjs && VITE_DEV_SERVER_URL=http://localhost:5173 electron .\""
  }
}
```

### 2. ZIP/RARファイルの読み込みに失敗しました

#### 症状

ZIP/RARファイルをドラッグ&ドロップまたは選択した後、「ZIP/RARファイルの読み込みに失敗しました」というアラートが表示される。

#### デバッグ方法

**ステップ1: メインプロセスのログを確認**

ターミナル（`npm run electron:dev`を実行している方）を確認:

```
[1] Reading archive file: /path/to/file.zip
[1] Total images found in ZIP: 2
```

**正常な場合**: 上記のようなログが表示される
**異常な場合の例**:

```
# パスがundefinedの場合
[1] Reading archive file: undefined

# ZIPファイルが壊れている場合
[1] Error reading archive file: Error: Invalid or unsupported zip format
```

**ステップ2: レンダラープロセスのログを確認**

DevToolsのConsoleタブを確認:

```javascript
// 正常な場合
// エラーなし

// 異常な場合
App.tsx:50 Error loading archive file: TypeError: Cannot read properties of undefined (reading 'readArchiveFile')
```

#### 原因と解決方法

**原因1: ドラッグ&ドロップでファイルパスがundefined**

**症状**: `Reading archive file: undefined`

**原因**: ウィンドウへのドラッグ&ドロップでFileオブジェクトのpathプロパティを使おうとしている

**解決方法**:
- ウィンドウへのドロップは`readArchiveBuffer` APIを使用（既に実装済み）
- コードが正しく実装されているか確認

```typescript
// App.tsx - handleDrop()
const arrayBuffer = await zipFile.arrayBuffer();
const loadedImages = await window.electronAPI.readArchiveBuffer(arrayBuffer);
```

**原因2: ZIPファイルが壊れている**

**症状**: `Error: Invalid or unsupported zip format`

**解決方法**:
- 別のZIPファイルで試す
- ZIPファイルを再作成する
- unzipコマンドでファイルの整合性を確認:
  ```bash
  unzip -t file.zip
  ```

**原因3: パスワード付きRAR、または分割RAR**

**症状**: `UnrarError: Password for encrypted file or header is not specified`、または`UnrarError: File read error`（後者は壊れたRARでも出る）

**解決方法**: どちらも非対応のため、展開してからフォルダとして開く

**原因4: 画像ファイルが含まれていない**

**症状**: `Total images found in ZIP: 0`（RARの場合は`in RAR`）

**解決方法**:
- ZIPファイルの内容を確認:
  ```bash
  unzip -l file.zip
  ```
- 対応フォーマット（.jpg, .jpeg, .png, .gif, .webp, .bmp）が含まれているか確認

**原因5: メモリ不足**

**症状**: 大きなZIPファイルで読み込みが失敗する

**解決方法**:
- 小さなZIPファイルで試す
- Node.jsのメモリ上限を増やす:
  ```json
  // package.json
  {
    "scripts": {
      "electron:dev": "NODE_OPTIONS=--max-old-space-size=4096 concurrently ..."
    }
  }
  ```

### 3. 画像が表示されない

#### 症状

ZIPファイルは読み込めているが、画像が真っ白または表示されない。

#### 原因と解決方法

**原因1: Base64エンコードが正しくない**

**確認方法**:
```javascript
// DevToolsのConsoleで確認
console.log(images[0].data.substring(0, 50));
// "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQAB..." のような形式か確認
```

**原因2: MIMEタイプが正しくない**

**確認方法**:
```typescript
// main.ts - imageMimeTypes
// 拡張子とMIMEタイプの対応表を確認
```

**原因3: CSSの問題**

**確認方法**:
```css
/* App.css */
.image {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
}
```

### 4. TypeScriptコンパイルエラー

#### エラー例1: Cannot find module 'electron'

```
electron/main.ts:1:26 - error TS2307: Cannot find module 'electron' or its corresponding type declarations.
```

**解決方法**:
```bash
npm install electron --save-dev
```

#### エラー例2: enableRemoteModule does not exist

```
electron/main.ts(19,7): error TS2353: Object literal may only specify known properties, and 'enableRemoteModule' does not exist in type 'WebPreferences'.
```

**原因**: 古いElectronのプロパティを使用している

**解決方法**: そのプロパティを削除

```typescript
// ❌
webPreferences: {
  preload: ...,
  enableRemoteModule: false,  // 削除
}

// ✅
webPreferences: {
  preload: ...,
}
```

#### エラー例3: module vs moduleResolution

```
error TS5110: Option 'module' must be set to 'Node16' when option 'moduleResolution' is set to 'Node16'.
```

**解決方法**: tsconfig.jsonで整合性を取る

```json
{
  "compilerOptions": {
    "module": "ES2020",
    "moduleResolution": "node"
  }
}
```

### 5. Viteサーバーに接続できない

#### 症状

Electronウィンドウが開くが、真っ白で何も表示されない。

#### 確認方法

```bash
# ターミナルのログを確認
[0] ROLLDOWN-VITE v7.2.5  ready in 103 ms
[0] ➜  Local:   http://localhost:5173/
```

上記のログが表示されていればViteサーバーは起動している。

#### 原因と解決方法

**原因1: ポート5173が使用中**

**解決方法**:
```bash
# ポートを使用しているプロセスを確認
lsof -i :5173

# プロセスを終了
kill -9 <PID>
```

**原因2: wait-onのタイミング問題**

**解決方法**: package.jsonのwait-onのタイムアウトを延長

```json
{
  "scripts": {
    "electron:dev": "concurrently \"vite\" \"wait-on -t 30000 http://localhost:5173 && ...\""
  }
}
```

### 6. ホットリロードが効かない

#### 症状

ソースコードを変更してもElectronアプリに反映されない。

#### 解決方法

**フロントエンド（React）の変更**:
- Viteのホットリロードが有効（自動反映される）
- ブラウザのキャッシュをクリア: Cmd+Shift+R (macOS)

**Electronプロセスの変更**:
- `electron/main.ts`や`electron/preload.ts`の変更は自動反映されない
- アプリを再起動する必要がある
- Ctrl+C → `npm run electron:dev`

**自動再起動を有効にする場合**:
```bash
npm install --save-dev nodemon

# package.json
{
  "scripts": {
    "electron:dev": "concurrently \"vite\" \"nodemon --watch electron --exec 'tsc -p electron/tsconfig.json && tsc -p electron/tsconfig.preload.json && mv dist-electron/preload.js dist-electron/preload.cjs && VITE_DEV_SERVER_URL=http://localhost:5173 electron .'\""
  }
}
```

### 7. Macのセキュリティ警告

#### 症状

「"Electron"は、開発元を確認できないため開けません。」

#### 解決方法

**方法1: システム環境設定から許可**
1. システム環境設定 → セキュリティとプライバシー
2. 「一般」タブ
3. 「このまま開く」をクリック

**方法2: コマンドラインから許可**
```bash
xattr -cr /path/to/Electron.app
```

**方法3: 開発者として実行**
```bash
# Gatekeeper を一時的に無効化（非推奨）
sudo spctl --master-disable
```

### 8. パフォーマンスの問題

#### 症状

大きなZIPファイル（数百MB）で読み込みが遅い、またはアプリがフリーズする。

#### 対策

**1. ファイルサイズの制限**

```typescript
// main.ts
ipcMain.handle('read-archive-buffer', async (_event, buffer: ArrayBuffer) => {
  // 100MBを超える場合は警告
  if (buffer.byteLength > 100 * 1024 * 1024) {
    throw new Error('ファイルサイズが大きすぎます（100MB以下にしてください）');
  }
  // ...
});
```

**2. 画像数の制限**

```typescript
// main.ts - readZip() / readRar()
const MAX_IMAGES = 1000;
let imageCount = 0;

for (const entry of entries) {
  if (imageCount >= MAX_IMAGES) {
    console.warn(`画像が${MAX_IMAGES}枚を超えています。一部のみ読み込みます。`);
    break;
  }
  // ...
  imageCount++;
}
```

**3. プログレス表示**

```typescript
// 将来の改善: プログレスバーを表示
mainWindow.webContents.send('load-progress', {
  current: imageCount,
  total: totalImages
});
```

## デバッグツール

### Electronのログ

**メインプロセスのログ**:
```typescript
// main.ts
console.log('Main process log');
```
→ ターミナルに出力

**レンダラープロセスのログ**:
```typescript
// App.tsx
console.log('Renderer process log');
```
→ DevToolsのConsoleに出力

### DevToolsを常に開く

```typescript
// main.ts
if (process.env.VITE_DEV_SERVER_URL) {
  mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  mainWindow.webContents.openDevTools();  // 常に開く
}
```

### IPC通信のデバッグ

```typescript
// preload.ts - すべてのIPC通信をログ出力
contextBridge.exposeInMainWorld('electronAPI', {
  readArchiveFile: (archivePath: string) => {
    console.log('[IPC] readArchiveFile called with:', archivePath);
    return ipcRenderer.invoke('read-archive-file', archivePath);
  },
  // ...
});
```

## ヘルプが必要な場合

### 1. ログを収集

```bash
# 開発モードで起動し、ログを保存
npm run electron:dev 2>&1 | tee debug.log
```

### 2. 環境情報を確認

```bash
node --version
npm --version
```

```json
// package.json
{
  "dependencies": {...},
  "devDependencies": {...}
}
```

### 3. 再現手順を明確に

1. どのZIPファイルを使用したか
2. どの操作を行ったか（ダイアログ、ドロップなど）
3. どんなエラーメッセージが表示されたか
4. ターミナルとDevToolsのログ

## チェックリスト

問題が発生した場合、以下を確認してください:

- [ ] `dist-electron/preload.cjs`が存在するか
- [ ] `npm run electron:dev`でエラーが出ていないか
- [ ] Viteサーバーが起動しているか（http://localhost:5173）
- [ ] DevToolsのConsoleにエラーが表示されていないか
- [ ] ZIPファイルが壊れていないか（`unzip -t`で確認）
- [ ] Node.jsとnpmのバージョンが最新か
- [ ] `npm install`を実行したか
- [ ] `node_modules`を削除して再インストールしたか
