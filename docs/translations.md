# Crowdin でテレビの文言を翻訳する

TV の文言を変更するときは、[英語の原文](../mods/translations/resources/en.json) だけを編集します。日本語を含む各言語は Crowdin で翻訳し、承認済みの訳を取り込みます。既存の訳と翻訳者名は保持します。Android 固有の文言は APK 側で管理します。

## PC で確認する

[開発環境の準備](../CONTRIBUTING.md)を済ませ、`mods/` で `npm run test:translations` を実行します。空の訳、原文にないキー、変数の不一致、更新画面に残った本家のアプリ名を検査します。検査は原文や翻訳ファイルを書き換えません。

テストでは TV と同じ i18next の設定で、各項目を実際にどの言語で表示するか集計します。たとえば中南米スペイン語（`es-419`）の訳がないと、まずスペイン語（`es`）を探し、そこにも訳がなければ英語（`en`）を使います。日本語の訳がなければ英語を使います。

[言語コードの対応](../crowdin.yml)はリポジトリ直下にあります。[準備処理](../mods/dev/crowdin.mjs)が翻訳者名を除いた原文と設定を同じ作業フォルダにコピーします。設定内の `/en.json` と `/locales/` はそのコピーを基準にしています。Crowdin CLI はワークフローが作業フォルダで実行します。

## 普段の流れ

1. 自動同期を有効にすると、`dev` で英語原文が変わったときに [TCE / Crowdin sync](../.github/workflows/tce-crowdin.yml) が原文を送ります。翻訳者名は送りません。
2. 12 時間ごとに承認済みの訳を取得し、検査に通った変更を `crowdin` ブランチに保存します。`dev` との差分を確認できます。このブランチは自動処理専用です。
3. 取り込むときは GitHub Actions の「TCE / Crowdin sync」で **`dev` を選び、`import-dev` を実行**します。最新の `dev` に承認済みの訳を再取得し、`npm test` が通ると Crowdin Bot が翻訳の変更だけを `dev` に記録します。検査中に `dev` が進んだ場合は、最新の状態で再実行してください。

承認済みの訳を取得する前後に、Crowdin の英語原文を別々にダウンロードします。両方とも翻訳者名を除いた `dev` の原文と一致した場合だけ訳を取り込みます。キーや変数が同じでも文面が違えば、翻訳ファイルを書き換える前に停止します。原文の送信に失敗していた場合は、`dev` で `upload-english` を実行し、変更した文の訳と承認状況を確認してから取り込みをやり直してください。

取り込みで `main` の更新や JS の公開は行いません。差分だけを確認するときや、ブランチの保護設定で `dev` への直接の書き込みが制限されている場合は、`download-approved` で `translations.patch` を取得できます。手動実行時は `dev` を選びます。初期選択の `check` は Crowdin に接続せず、翻訳の検査と送信用データの準備を行います。

## 初回の設定

初期登録用の訳は `mods/dist/crowdin/seed/`、承認済みの取得先は `mods/dist/crowdin/approved/` に分けています。初期データや別のワークフロー実行の結果、英語原文が変わった後の取得結果は取り込めません。新しい同期には空の作業フォルダを使ってください。本家の全言語書き換え用スクリプトは使用しません。

1. [ワークフロー](../.github/workflows/tce-crowdin.yml) を既定ブランチと `dev` に用意します。Crowdin で英語を原文とする専用プロジェクトを作り、[言語コードの対応](../crowdin.yml) と対象言語を確認します。
2. GitHub リポジトリの Actions の Secrets に `CROWDIN_PROJECT_ID` と `CROWDIN_PERSONAL_TOKEN` を登録します。
3. 「TCE / Crowdin sync」で `dev` を選び、`upload-english` で英語原文を送ります。移行時は一度だけ `seed-translations` で既存訳を候補として送ります。自動承認はしません。
4. `download-approved` で結果を確認し、Actions の Variables で `CROWDIN_AUTO_SYNC` を `true` にすると自動同期が有効になります。手動の操作はこの設定に関係なく使えます。

[開発ガイドに戻る](development.md)
