# コミットと変更履歴

両リポジトリの変更履歴をこのリポジトリから別々に確認できます。件名は `type(scope): Description` 形式で、説明は英語の命令形で大文字から始め、末尾にピリオドを付けません。[Piko の変更履歴](https://github.com/crimera/piko/blob/main/.releaserc) と [Morphe Manager の翻訳検証](https://github.com/MorpheApp/morphe-manager/blob/main/.github/workflows/crowdin_pull.yml) を参考にしています。

| 種別 | 用途 | 版の変更候補 |
| --- | --- | --- |
| `feat` | 機能追加 | minor |
| `fix`、`improve` | 不具合修正、改善 | patch |
| `docs`、`refactor`、`chore` | 文書、内部整理、開発環境 | 通常は変更なし |

互換性を失う変更は本文末の `BREAKING CHANGE: …` で内容を説明すると major が優先されます。スコープや命令形が適切かは人が確認します。

## 変更履歴を確認する

リポジトリのルートから実行します。最初の行は初回と変更履歴用の依存関係を更新したときに必要です。APK 側のパスは手元の配置に合わせてください。

```sh
npm ci --prefix .github/tce --ignore-scripts
node .github/tce/changelog.mjs
node .github/tce/changelog.mjs --apk ../TizenTubeCobalt
```

`--message "fix(player): Restore playback"` で「再生を復旧する」というコミット案だけを試せます。通常はフォーク時点から、`--since <コミットID>` を付けると指定コミットの次から HEAD までが対象です。未コミットの変更、マージコミット、取得済みの `upstream/main` に含まれるコミットは除きます。本家の変更を取り込んだ場合は先に本家の参照を更新してください。

[Semantic Release の設定](../release.config.mjs) は両リポジトリで共通です。[変更履歴ツール](../.github/tce/changelog.mjs) は `plugins` の解析・履歴生成を使って、結果を Markdown で表示します。`branches` と `dryRun` は CLI 用の設定です。このツールは公開用 CLI を起動せず、本家のタグからの自動採番、タグ作成、公開も行いません。

`--json` を付けると、変更幅と本文を JSON で返します。APK 側の `tools/tce/plan_release.py` が両リポジトリの結果をまとめます。APK 側のルートで `python -B tools/tce/plan_release.py --demo` を実行すると、先行版と正式版の例をビルドせずに確認できます。JS 単独の配信には APK の採番は不要です。

## 件名を検査する

両リポジトリの `.git/hooks/commit-msg` に [件名の検査](../.github/tce/commit-message.cjs)を設定できます。マージ中のコミットは除きます。フックはリポジトリごとにローカルで管理し、Node.js だけで動作します。初回導入時は既存のフックと `core.hooksPath` の設定を確認してください。標準の保存先が空いている場合は、このファイルを各リポジトリの `.git/hooks/commit-msg` に LF 改行でコピーします。検査ルールを変更したときはコピーも更新します。

[TCE / JavaScript checks](../.github/workflows/tce-checks.yml) と APK 側の TCE / APK checks は、ブランチ更新時にテストを実行します。作業ブランチへの push では先頭のコミットの件名も確認します。`main`、`dev`、`chore/sync-upstream` で始まる同期ブランチ、マージコミットは件名の検査対象から外します。

変更履歴ツールのテストはリポジトリのルートで `npm --prefix .github/tce test` を実行します。テレビ用の JS を作り直す必要はありません。
