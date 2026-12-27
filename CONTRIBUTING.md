# TizenTube Enhanced の開発に参加する

テレビの画面、リモコン操作、再生中の機能は、このリポジトリの [`mods/`](mods/) で開発します。起動や APK のインストール処理は [TizenTube Cobalt Enhanced](https://github.com/naoverse06/TizenTubeCobaltEnhanced) が担当します。

## 不具合を報告する

テレビの機種、Android の版、アプリの版、再現手順、期待した動作、実際の動作を添えてください。特定の設定で起きる場合はその値も役立ちます。画像やログからアカウント名、認証情報、端末 ID などを取り除いてください。

## 変更を試す

1. `dev` を基準に目的別の作業ブランチを作ります。[機能別の早見表](docs/development.md) から変更するファイルと確認方法を探します。
2. Node.js 26.13 以上と npm を用意します。初回と依存関係の変更時に、リポジトリのルートから次を実行します。

   ```sh
   cd mods
   npm ci --ignore-scripts
   npm test
   ```

3. 次回からは `mods/` で `npm test` を実行します。Windows の PowerShell では `npm.cmd` も使えます。画面や再生の変更は[開発版で端末確認](docs/development.md#apk-を作り直さずにテレビで試す)します。テレビが使えない場合は、PC で確認した範囲と残った確認項目を分けてください。
4. [コミットの書式](docs/commits.md)に合わせて、変更の目的、テスト結果、互換性への影響をまとめます。生成物や別件の修正を混ぜず、反映先は `dev` とします。確認後に `main` へ反映します。

## 変更の種類に応じた手順

- **翻訳**　[英語原文と Crowdin](docs/translations.md) を使います。翻訳だけの確認は `mods/` の `npm run test:translations` でできます。
- **変更履歴**　[Semantic Release の設定](release.config.mjs) と[履歴の確認方法](docs/commits.md)を参照してください。履歴用の依存関係は通常の JS 開発には不要です。
- **配信**　[GitHub Pages の手順](docs/js-delivery.md)で公開対象を検証します。ブランチの更新だけでテレビには配信されません。
