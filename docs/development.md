# テレビ画面と再生機能の開発ガイド

[開発環境の準備](../CONTRIBUTING.md)を済ませたら、[`mods/userScript.js`](../mods/userScript.js) から対象機能の読み込み順を確認します。Android TV 向けの作業では Samsung Tizen 用の `service/` と `standalone/` のビルドは不要です。

## 機能別の早見表

| 変更したいこと | 実装を追う順番 | 主な確認方法 |
| --- | --- | --- |
| 広告の処理 | [YouTube の応答](../mods/youtube/jsonHooks.js) → [広告の判定](../mods/features/adblock.js) | 設定のオン・オフ、通常の動画や一覧への影響をテレビで確認 |
| 動画一覧と長押し | [一覧](../mods/features/videoLists.js) → [動画メニューとフィードバック](../mods/ui/videoMenu.js) | ホーム、検索、追加読み込み、キューへの追加を確認 |
| サイドバー | [ガイドの操作](../mods/ui/customGuideAction.js) → [表示順とチャンネルの追加](../mods/ui/sidebarModification.js) | 通常と Kids のメニュー項目を確認 |
| リモコンと再生画面 | [キー入力](../mods/ui/initializeTvUi.js) → [再生ボタン](../mods/ui/playerButtons.js)・[再生メニュー](../mods/ui/playbackMenu.js) | 設定の表示、決定、戻る、小窓再生を確認 |
| SponsorBlock | [区間の取得と再生](../mods/features/sponsorblock.js) → [スキップボタン](../mods/ui/sponsorBlockButtons.js) → [操作の処理](../mods/youtube/commandHandler.js) | 連続再生、手動と自動のスキップ、対象区間がない動画を確認 |
| 設定項目と保存 | [既定値](../mods/config.js) → [設定メニュー](../mods/ui/settings/youtubeSettingsEntry.js)・[設定画面](../mods/ui/settings/settingsMenu.js) → [選択肢](../mods/ui/settings/optionMenu.js) | リモコンの決定と戻る操作、再起動後の設定値を確認 |
| 再生速度と画質 | [速度の画面](../mods/ui/speedUI.js)・[画質の選択](../mods/features/preferredVideoQuality.js) | 動画の切り替え後の動作を確認 |
| プロフィール選択 | [表示制御](../mods/ui/disableWhosWatching.js) | [設定変更とタイマーのテスト](../mods/tests/whosWatching.test.mjs) |
| アプリ内更新 | [通知と確認画面](../mods/features/updater.js) → [リリース選択](../mods/features/releases.js) → Android の `TceUpdater.download` | [正式版・先行版・旧 APK のテスト](../mods/tests/updater.test.mjs) |
| 画面の文言 | [英語原文](../mods/translations/resources/en.json) → [Crowdin](translations.md) | [翻訳と取り込みのテスト](../mods/tests/translations.test.mjs) |
| 開発版への接続 | [ADB と DevTools](../mods/dev/cobalt.mjs) | [接続と中断のテスト](../mods/tests/cobalt.test.mjs) |
| JS の配信 | [生成](../mods/delivery/build.mjs) → [公開後の検査](../mods/delivery/verify.mjs) | [配布内容と二重起動のテスト](../mods/tests/verify.test.mjs) |

## 機能を追加する場所

- 設定の表示順と短い項目は [settingsMenu.js](../mods/ui/settings/settingsMenu.js) で確認します。項目の多い [SponsorBlock](../mods/ui/settings/sponsorBlockSettings.js)、[再生](../mods/ui/settings/playbackSettings.js)、[表示](../mods/ui/settings/interfaceSettings.js) は各画面のファイルで組み立てます。
- YouTube に操作を送るときは [sendCommand.js](../mods/youtube/sendCommand.js) を使います。[commandHandler.js](../mods/youtube/commandHandler.js) は受信した操作を振り分けるので、各画面から読み込むと循環します。
- [jsonHooks.js](../mods/youtube/jsonHooks.js) はガイドの処理より先に読み込みます。動画やメニューの加工は該当機能に置き、応答を受け取る処理から呼びます。
- 再生や更新の処理は `mods/features/`、画面やリモコン用の表示は `mods/ui/` に置きます。既存の機能を直すときは該当ファイルを優先し、新しいファイルには `preferredVideoQuality.js` のように機能を表す名前を付けます。
- 設定の既定値は `config.js` にまとめ、既存の `ytaf-configuration` と設定項目のキーを保ちます。画面の文言には翻訳キーを使います。新しい Android 連携を使う場合は、未対応の APK でその機能を呼ばずに済むようにします。
- PC での開発や翻訳に使う処理は `mods/dev/`、配布物の生成と検査は `mods/delivery/` に置きます。機能のテストは [`mods/tests/`](../mods/tests/) に `機能名.test.mjs` の形式で置きます。変更履歴のテストは専用の依存関係と一緒に [`.github/tce/`](../.github/tce/) で実行します。

## PC でビルドとテストを行う

[`mods/package.json`](../mods/package.json) のコマンドはすべて `mods/` で実行します。[Test pull request](../.github/workflows/tce-checks.yml) も同じテストを使います。

| 目的 | コマンド | 結果 |
| --- | --- | --- |
| 通常の JS を生成 | `npm run build` | [Rollup](../mods/rollup.config.js) がリポジトリ直下の `dist/userScript.js` を生成 |
| 変更をまとめて検査 | `npm test` | 配信用 JS をローカル生成し、`mods/tests/` のテストを実行 |
| 翻訳だけ検査 | `npm run test:translations` | 原文、訳、変数、取り込み処理を検査 |
| APK 同梱用の JS を生成 | `node delivery/build.mjs` | `mods/dist/tce-pages/` に JS、配布情報、ライセンスなどを生成 |
| 作成済みの配布物を検査 | `npm run test:bundle` | 配布情報やコミット ID を上書きせず、同じテストを実行 |

`npm test` はテレビの操作や動画の再生までは確認しません。公開方法と切り戻しは[配信手順](js-delivery.md)を参照してください。

## APK を作り直さずにテレビで試す

設定画面や再生操作など、既存の Android 連携で動く JS の変更に使えます。配信中の JS と APK の中身は変わりません。テレビが使えない間は上の `npm test` まで進められます。

1. PC から ADB で接続し、テレビで **TizenTube Cobalt Enhanced の開発版** を起動します。YouTube TV のホーム画面を開いてください。アプリの再読み込みで再生は中断されます。
2. `mods/` で `adb devices` を実行し、対象の行が `device` になっていることを確認します。次の `<端末名>` をその行の先頭の値に置き換えます。

   ```sh
   npm run dev -- <端末名>
   ```

3. 初回とファイル保存時に JS をビルドし、テレビの画面を再読み込みします。「ローカルJSの末尾まで実行を確認しました」と表示されたら、変更した操作をリモコンで試します。実行を確認できない場合は、同梱版が先に起動していないか確認してください。
4. Enter または Ctrl+C で終了し、アプリを再起動して通常の配信版または同梱版に戻します。

表示された SHA-256 はリポジトリ直下の `dist/userScript.js` と照合します。PowerShell では `mods/` から `Get-FileHash ../dist/userScript.js -Algorithm SHA256` を実行します。公開用の確認には [配信手順](js-delivery.md) の `mods/dist/tce-pages/v1/manifest.json` を使います。
