# TizenTube Cobalt Enhanced の JavaScript を配信する

[TCE / Pages deployment](../.github/workflows/tce-pages.yml) で検証と公開を分けます。通常の push、タグ作成、`dev` の更新では配信しません。公開先は JS 側の GitHub Pages です。APK のビルドや署名鍵、npm の公開権限は使いません。

## 安定版と同時に配信する

両リポジトリで配布連携を有効化し、PC の監視を配布モードにすると、[配布ツール](https://github.com/naoverse06/TizenTubeCobaltEnhanced/blob/dev/tools/tce/release_worker.py) が安定版 APK の公開を確認した後に Pages を起動します。PC は両側の `TCE_RELEASE_ENABLED` を照合します。[初回の準備](https://github.com/naoverse06/TizenTubeCobaltEnhanced/blob/dev/docs/tce/releases.md#初回の準備と動作確認) で Variables の読み取り、JS 側の Actions の書き込みと両方の `dev` への同期権限を確認してください。

自動配信では `revision`、`publish_sha256`、`stable_tag` を指定します。`main` の先端と最新の安定版タグを配信直前に照合し、JS の SHA-256 が APK 同梱版と同じ場合だけ公開します。配信後はテレビ用の URL も検査します。先行版は APK に同梱された JS で動作し、安定版の配信先には接続しません。

APK が公開済みで Pages が失敗した場合は、実行ログを確認してから下記の手順で JS だけを配信できます。緊急修正や切り戻しを含む手動実行では `stable_tag` を空にします。

## PC で検証する

Node.js と npm を用意し、リポジトリのルートから実行します。ワークフローの Node.js は 26.13.1 です。既に依存関係を導入済みでロックファイルに変更がなければ、`npm ci` は省略できます。

```sh
cd mods
npm ci --ignore-scripts
npm test
```

`mods/dist/tce-pages/` に配布用ファイルができます。ローカル版の `manifest.json` は `commit` が `null` です。テストは PC 内でサーバーを一時起動し、テレビの読み込み方法に合わせて配信データを確認します。生成物は Git に追加しません。

すでに生成した配布物を検査する場合は `npm run test:bundle` を使います。手動の Pages ワークフローも、公開対象のコミット ID が入った配布情報を上書きしないようにこの検査を使います。

通常の `npm run build` は従来どおりルートの `dist/userScript.js` を作ります。どちらのビルドにも TCE のアプリ更新機能が入ります。TCE の Android 連携がない旧 APK では、更新メニューを表示せず、自動確認も行いません。

## APK の更新確認

- 同じ JS で APK の更新対象を切り替えます。設定の `apkUpdateChannel` の初期値は `main` です。`dev` を選ぶと正式版に加え、先行版も対象になります。GitHub Pages の公開元は引き続き `main` です。
- [APK 側の Releases](https://github.com/naoverse06/TizenTubeCobaltEnhanced/releases) の一覧から、タグの版と `prerelease` の組み合わせで判断します。タグは正式版が `vX.Y.Z`、先行版が `vX.Y.Z-dev.N` です。下書きは除外し、同じ版の先行版より正式版を新しいものとして扱います。日時やブランチ名だけで判定しません。
- 対象の最新リリースについて端末の ABI に一致する `TCE-<versionCode>-<ABI>.apk` を1個だけ選びます。添付の不足、重複、URL・ハッシュの形式不正、版コードの逆転がある場合、手動確認でエラーを表示します。
- `window.h5vcc.tizentube` からバージョンと ABI、`window.TceUpdater` から版コードを取得します。利用者が更新を選んだときだけ `TceUpdater.download` にバージョン、版コード、SHA-256 を渡します。ダウンロード先の組み立てと APK の検証は Android 側が担当します。開始時の戻り値はインストール完了を表しません。
- テストでは GitHub の応答と Android の入口を模擬して、設定と選択結果、延期、通信失敗、ダウンロード要求を確認します。公開前には対応 APK でインストールと再起動後の設定保持も確認してください。

## 公開と切り戻し

初回はこのワークフローを既定ブランチ `main` に反映し、[Pages 設定](https://github.com/naoverse06/TizenTubeEnhanced/settings/pages) の配信元を **GitHub Actions** にします。公開する前に `github-pages` 環境のデプロイ対象を `main` に限定します。

1. **検証**　[Actions の TCE / Pages deployment](https://github.com/naoverse06/TizenTubeEnhanced/actions/workflows/tce-pages.yml) で **Run workflow** と対象ブランチを選びます。入力欄をすべて空にすると、配布物の作成とテストだけが走ります。`dev` でも検証できます。
2. **記録**　公開候補は `main` で検証します。実行結果のサマリーから 40 桁のコミット ID と 64 桁の SHA-256 を控え、配布物と対応する APK の版を記録します。直前の正常版の組も残します。
3. **公開**　同じワークフローを `main` で再実行し、`revision` に控えたコミット ID、`publish_sha256` に SHA-256（小文字）を入力します。`main` の履歴にある版を作り直し、ハッシュが一致した場合だけ公開します。`publish_sha256` が空なら公開しません。
4. **確認**　公開後の `verify` で、接続確認用 HEAD と時刻付き GET 両方の CORS、GET の応答形式・サイズ・SHA-256、配布情報のコミット ID を確認します。反映待ちで失敗した場合は、下記のコマンドで再確認できます。公開後の検証に失敗しても自動では元に戻りません。
5. **切り戻し**　手順 3 と 4 を直前の正常版のコミット ID と SHA-256 で行います。公開済みの履歴を変更する必要はありません。再ビルドが一致しないときは、指定したコミット・Node.js・ロックファイルを確認します。

公開済みの版を再確認するには、`mods/` で次を実行します。

```sh
node delivery/verify.mjs <SHA-256> <コミットID>
```

## APK との接続

| 用途 | 配信先 |
| --- | --- |
| 直接読み込む JS | `https://naoverse06.github.io/TizenTubeEnhanced/v1/userScript.js` |
| JS の版・コミット・ハッシュ・バイト数 | `https://naoverse06.github.io/TizenTubeEnhanced/v1/manifest.json` |

`v1` は既存の Android 連携を使う配信経路です。互換性を壊す場合は旧 APK の経路を残し、別の経路を用意します。ルートの `package.json` の版が同じでも、コミットと SHA-256 で配布内容を区別できます。

TCE のアプリ ID は `app.tizentube.cobalt.enhanced` です。APK の `tce_script.h` と `document.cc` で YouTube TV のメイン画面に限定して JS を読み込み、同じ URL に HEAD を送ります。HEAD 単独の失敗では実行中の JS を切り替えません。接続先の例外は `content_security_policy.cc`、ローカル検証の対象は `mods/dev/cobalt.mjs` で確認できます。

取得に失敗した場合や8秒待っても JS が開始しない場合は、APK の `assets/tce/userScript.js` を読み込みます。`window.__tceStarted` は実行開始時の二重起動防止用です。実行完了や機能の正常動作は別に確認してください。APK には同じビルドの `manifest.json` と `LICENSE.txt` も含めます。GitHub Pages の公開後の照合と APK 同梱版の照合は、端末がネット経由で受け取る JS の実行前署名検証とは別です。
