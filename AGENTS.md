# TizenTube Enhanced（TCE の JavaScript 開発）

`origin` は `naoverse06/TizenTubeEnhanced`、`upstream` は `reisxd/TizenTube` です。このPCの編集元は従来どおり `TizenTube/` です。Android TV で動く JavaScript（JS）は `mods/`、TizenTube Cobalt Enhanced（TCE）の APK は別リポジトリ `TizenTubeCobaltEnhanced`（このPCでは `../TizenTubeCobalt/`）が担当します。両方に変更が及ぶ場合はそれぞれの指示と差分を確認します。Android TV の JS 変更に Samsung Tizen 向けの `service/` や `standalone/` のビルドは不要です。

## ブランチ運用

- `main` は正式版の基準、`dev` は変更をまとめて検証するブランチです。コードや文書は作業ブランチで編集し、続きの作業ではそのブランチを維持します。
- 新規作業は対象リポジトリの `git status -sb`、`git remote -v`、`git branch -vv` を確認します。基準の指定がなければ `git fetch --no-tags --no-recurse-submodules origin dev` で更新した `origin/dev` から、目的に応じて `fix/…`、`feat/…`、`docs/…` などを作ります。別件の未コミット変更を混ぜず、作業後はそのブランチに残します。
- 本家の更新は `origin/dev` から作った同期用の作業ブランチに `upstream/main` を取り込みます。検証後の反映順は作業ブランチ → `dev` → `main` です。取り込み、反映、公開は依頼された範囲で行います。
- `main` と `dev` を保護し、直接のコミットや push は対象ブランチと操作を明示された場合に限ります。push はそのターンに「push」または「プッシュ」と依頼された場合だけ行い、送信先の指定がなければ `origin` を使います。
- 本家の更新確認には、隣の APK リポジトリの `python -B ../TizenTubeCobalt/tools/tce/upstream.py --fetch` を使えます。両リポジトリの参照を更新して変更箇所を比較します。取り込みは行いません。
- [コミットと変更履歴](docs/commits.md) に従い、件名は `type(scope): Description` 形式です。履歴はルートで `node .github/tce/changelog.mjs`、件名案は `--message` で確認します。履歴用の依存関係は `mods/` と分けています。調査・テストでタグを付けません。
- GitHub Actions は [JS の検査](.github/workflows/tce-checks.yml)、[Crowdin への送信](.github/workflows/crowdin_push.yml)と[取り込み](.github/workflows/crowdin_pull.yml)、[Pages 配信](.github/workflows/tce-pages.yml)、[下書き PR](.github/workflows/open_pull_request.yml) と [APK 配布の依頼](.github/workflows/release.yml) に使います。本家と同期するときは、Samsung Tizen 版の公開処理が再び含まれていないか確認します。

## 作業場所と確認方法

[機能別の早見表と命名規則](docs/development.md) に沿って変更します。JS のテストは `mods/tests/`、翻訳と履歴の設定はルートの `crowdin.yml` と `release.config.mjs` です。履歴ツールと専用テストは `.github/tce/` にあります。

- `mods/userScript.js` が入口です。`mods/rollup.config.js` はChrome 47向けに変換し、1つのファイルにまとめます。読み込み順や共有処理に注意します。
- `mods/youtube/jsonHooks.js` が応答を受け取り、広告は `mods/features/adblock.js`、動画一覧は `mods/features/videoLists.js`、長押しは `mods/ui/videoMenu.js` で処理します。SponsorBlock は `mods/features/sponsorblock.js` と `mods/ui/sponsorBlockButtons.js` です。
- 設定は `mods/ui/settings/youtubeSettingsEntry.js`、`mods/ui/settings/settingsMenu.js`、`mods/config.js` から追います。リモコン入力は `mods/ui/initializeTvUi.js`、操作の振り分けは `mods/youtube/commandHandler.js` です。既存の設定値と操作を維持してください。
- コマンドは `mods` で実行します。初回・ロックファイル変更時は `npm.cmd ci --ignore-scripts`、通常は `npm.cmd run build` で `../dist/userScript.js` を作ります。生成物は編集・コミットしません。
- Git の `dev` ブランチと、このPCの `mods/dev/` にある検証用ツールは別です。以下の `dev` と `test` は `mods/package.json` に該当スクリプトがあるときに使います。
- TCE（`app.tizentube.cobalt.enhanced`）の先行版は APK 同梱 JS のみを使います。安定版と通常の開発版は `https://naoverse06.github.io/TizenTubeEnhanced/v1/userScript.js` を読み込み、読み込み失敗時や8秒以内に開始できないときは APK 同梱版を使います。起動済みの開発版を指定し、`npm.cmd run dev -- <ADBの端末名>` で手元のJSを試します。表示されたハッシュと目的の動作を確認してください。JSだけの修正でAPKを再ビルドする必要はありません。
- `npm.cmd test` は配信用 JS を生成し、開発用の切り替え、翻訳、更新処理と配信データを検証します。生成済みの配布物は `npm.cmd run test:bundle` で再生成せずに検査できます。広告、再生、設定などの動作は、変更した機能に合わせて別途確認します。文書だけの変更は差分と参照先を確認します。
- TV の文言は、日本語で表示例を指定された場合も `mods/translations/resources/en.json` の英語原文だけを編集します。日本語を含む各言語の訳は [Crowdin で管理](docs/translations.md) し、未承認の訳も検査して取り込みます。未翻訳の補完やテストのために `ja.json` などを直接編集したり、JS に訳を埋め込んだりしません。
- 文言の変更前後で、英語以外の言語ファイルと翻訳者名（`__contributors`）が変わっていないことを確認します。全言語を書き換える `translations/update-translations.js` は使いません。
- `mods/` の `npm.cmd run test:translations` で確認します。日本語を含め未翻訳の項目は英語表示を許容します。短い見出しの未翻訳時は従来の見出しの訳を優先し、集計でもこの順序を使います。空の訳、原文にないキー、変数の不一致はエラーです。既存のキーや変数を変えるときは、古い訳への影響も確認します。
- `crowdin` は定期取得の結果を確認する専用ブランチです。「Crowdin pull and merge」の既定操作 `import-dev` は `main` から起動した場合も最新の `dev` に対して訳を再取得し、検証後に直接書き込みます。未翻訳の項目は既存の訳を保持します。動作確認には `check` を使い、準備やテストのために送信・取り込みを実行しません。
- `mods/features/updater.js` が扱うAPKの更新とJSの配信は別です。JS の版はルートの `package.json` で確認します。準備や動作確認で公開・配信先の変更は行いません。

## 独自版の開発方針

- 長時間の再ビルドを避けるため、既存のJSと `h5vcc.tizentube` の範囲で実現できる変更はJS側で完結させます。新しいAndroid連携が必要なら、未対応の旧APKでの動作を決め、隣のリポジトリのビルド手順に従います。
- APK の更新先は `naoverse06/TizenTubeCobaltEnhanced` の GitHub Releases です。`main` は正式版、`dev` は先行版も対象です。配布の連携は初期状態では無効です。両リポジトリで有効化後は `dev` から `main` へのマージが安定版の依頼になるため、準備・確認のためにマージしません。安定版 APK の公開後、[Pages](docs/js-delivery.md) を更新し、両方の `dev` を公開済みの `main` に強制更新なしで同期します。`mods/delivery/build.mjs` と `docs/js-delivery.md` で配布するJSの版、対応するAPK、問題発生時に戻す版を確認します。

## このPCの専用スキル

必要なものだけ `$CODEX_HOME/skills/<名前>/SKILL.md`（既定は `~/.codex/skills` 配下）から参照します。

- JSの変更は `tizentube-js`、仮想端末・実機は `tizentube-tv-test`、APK側の変更は `cobalt-android-build`。
- 本家との差分は `tizentube-upstream`、独自配信とアプリ内更新は `tizentube-release`。
