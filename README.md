# TizenTube Enhanced

[TizenTube Cobalt Enhanced](https://github.com/naoverse06/TizenTubeCobaltEnhanced) のテレビ画面と再生機能を担当する JavaScript です。[TizenTube](https://github.com/reisxd/TizenTube) を基にした Android TV・Google TV 向けの非公式フォークです。

**テレビにインストールする APK はまだ公開していません。** 公開後は [Android 側の Releases](https://github.com/naoverse06/TizenTubeCobaltEnhanced/releases) から入手できます。Samsung Tizen 向けの[インストール手順](docs/README.md)は本家版の資料です。

## このリポジトリの役割

| 機能 | 実装 |
| --- | --- |
| 広告のフィルタリング、動画内の提供区間のスキップ | [広告](mods/features/adblock.js)・[SponsorBlock](mods/features/sponsorblock.js) |
| リモコンでの操作と表示 | [リモコン](mods/ui/initializeTvUi.js)・[設定画面](mods/ui/settings/settingsMenu.js)・[再生速度](mods/ui/speedUI.js) |
| アプリの更新通知 | [更新の確認](mods/features/updater.js)・[対象の版の選択](mods/features/releases.js) |

アプリは GitHub Pages から JavaScript を読み込みます。公開前や取得失敗時には APK 同梱版を使います。アプリの設定で先行版（`dev`）を受け取るようにしても、JavaScript の配信先は共通です。

## 開発と翻訳

画面や再生操作の変更は、対応する開発版 APK を使って再ビルドせずに試せます。

- [開発に参加する](CONTRIBUTING.md)・[変更するファイルとテストを探す](docs/development.md)
- [Crowdin で翻訳する](docs/translations.md)・[コミットと変更履歴](docs/commits.md)
- [JavaScript を配信する、前の版に戻す](docs/js-delivery.md)

## クレジットとライセンス

本家の [TizenTube](https://github.com/reisxd/TizenTube) とその貢献者に感謝します。元のロゴ、バナー、README は [@Zyborg777](https://github.com/Zyborg777) によるものです。ライセンスは [GNU GPL v3.0](LICENSE) です。

<details>
<summary>English</summary>

TizenTube Enhanced provides ad filtering, SponsorBlock, playback controls, settings and update prompts for [TizenTube Cobalt Enhanced](https://github.com/naoverse06/TizenTubeCobaltEnhanced). **No APK has been released yet.** Future builds will appear in the [Android repository](https://github.com/naoverse06/TizenTubeCobaltEnhanced/releases).

Both stable and preview builds use the same script from GitHub Pages, with a bundled copy for fallback. Local builds and changes on `dev` stay unpublished. See the [development guide](docs/development.md) and [delivery guide](docs/js-delivery.md).

</details>
