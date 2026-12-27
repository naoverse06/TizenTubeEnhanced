# Crowdin でテレビの文言を翻訳する

TV の文言を変更するときは、[英語の原文](../mods/translations/resources/en.json) だけを編集します。日本語を含む各言語は Crowdin で翻訳します。Android 固有の文言は APK 側で管理します。

定期取得と手動取り込みの両方で、Crowdin が出力する訳を承認の有無にかかわらず検査します。翻訳途中の言語も対象です。訳があれば既存の文言を更新し、未翻訳で空文字になった項目や出力にない項目はそのまま残します。翻訳者名と Crowdin の承認状態は変更しません。

## PC で確認する

[開発環境の準備](../CONTRIBUTING.md)を済ませ、`mods/` で `npm run test:translations` を実行します。空の訳、原文にないキー、変数の不一致、更新画面に残った本家のアプリ名を検査します。検査は原文や翻訳ファイルを書き換えません。

テストは TV と同じ i18next 設定で、各メッセージの参照先を集計します。中南米スペイン語（`es-419`）の訳がなければスペイン語（`es`）、次に英語（`en`）を参照します。設定の短い見出し（`label`）が未翻訳のときは、画面と同じく従来の見出し（`title`）の訳を優先します。

[言語コードの対応](../crowdin.yml)はリポジトリ直下にあります。[準備処理](../mods/dev/crowdin.mjs)が翻訳者名を除いた原文と設定を同じ作業フォルダにコピーします。設定内の `/en.json` と `/locales/` はそのコピーを基準にしています。Crowdin CLI はワークフローが作業フォルダで実行します。

## 普段の流れ

1. 自動同期を有効にすると、`dev` で英語原文が変わったときに [Crowdin push from GitHub](../.github/workflows/crowdin_push.yml) が原文を送ります。翻訳者名は送りません。
2. 12 時間ごとに訳を取得し、検査に通った変更を `crowdin` ブランチに保存します。`dev` との差分を確認できます。このブランチは自動処理専用です。
3. リリース前に [Crowdin pull and merge](../.github/workflows/crowdin_pull.yml) で **Run workflow** を押します。既定の `main` と `import-dev` のままで構いません。`dev` で起動しても取り込み先は同じです。最新の `dev` を基準に訳を再取得し、`npm test` が通ると Crowdin Bot が翻訳の変更だけを `dev` に記録します。検査中に `dev` が進んだ場合は、最新の状態で再実行してください。

訳を取得する前後に、Crowdin の英語原文を別々にダウンロードします。両方とも翻訳者名を除いた `dev` の原文と一致した場合だけ訳を取り込みます。キーや変数が同じでも文面が違えば、翻訳ファイルを書き換える前に停止します。原文の送信に失敗していた場合は、`dev` で `upload-english` を実行し、以前の訳が新しい原文に合っているか確認してから取り込みをやり直してください。

取り込みで `main` の更新や JS の公開は行いません。差分だけを確認するときは `download-translations` を選びます。`import-dev` と同じ検査を行い、ブランチに書き込まずに `translations.patch` を取得できます。英語原文の送信を手動実行するときは `dev` を選びます。どちらのワークフローでも `check` は Crowdin に接続せず、翻訳の検査と送信用データの準備を行います。

## 初回の設定

初期登録用の訳は `mods/dist/crowdin/seed/`、通常の取得先は `mods/dist/crowdin/approved/` に分けています。`main` のワークフローと `dev` の準備処理に互換性を持たせるため、未承認の訳も従来のフォルダに取得します。初期データや別のワークフロー実行の結果、英語原文が変わった後の取得結果は取り込めません。新しい同期には空の作業フォルダを使ってください。本家の全言語書き換え用スクリプトは使用しません。

1. 送信と取り込みの両方のワークフローを既定ブランチと `dev` に用意します。Crowdin で英語を原文とする専用プロジェクトを作り、[言語コードの対応](../crowdin.yml) と対象言語を確認します。
2. GitHub リポジトリの Actions の Secrets に `CROWDIN_PROJECT_ID` と `CROWDIN_PERSONAL_TOKEN` を登録します。
3. 「Crowdin push from GitHub」で `dev` を選び、`upload-english` で英語原文を送ります。移行時は一度だけ `seed-translations` で既存訳を候補として送ります。自動承認はしません。
4. 「Crowdin pull and merge」の `download-translations` で結果を確認し、Actions の Variables で `CROWDIN_AUTO_SYNC` を `true` にすると自動同期が有効になります。手動の操作はこの設定に関係なく使えます。

[開発ガイドに戻る](development.md)
