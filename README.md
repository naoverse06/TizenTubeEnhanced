# TizenTube Enhanced

<p align="center">
    <img width="600px" src=".github/assets/tce-banner.png" alt="TizenTube Cobalt Enhanced">
</p>

**TizenTube Enhanced** provides the JavaScript for [TizenTube Cobalt Enhanced](https://github.com/naoverse06/TizenTubeCobaltEnhanced) on **Android TV and Google TV only**. The app loads the script automatically.

## Features

- **Hide ads**: Filter out ads in videos, Shorts and the Home feed
- **[AiSList](https://github.com/Override92/AiSList)**: Hide videos from listed channels on Home, in search results and in player suggestions
- **[SponsorBlock](https://sponsor.ajay.app/)**: Skip sponsored segments automatically
- **[DeArrow](https://dearrow.ajay.app/)**: Use community-suggested titles and optional thumbnails
- **[Return YouTube Dislike](https://returnyoutubedislike.com/)**: View likes and estimated dislikes on the player buttons

## Building

With Node.js 26 and npm installed, run these commands from the root of your cloned repository.

```sh
cd mods
npm ci --ignore-scripts
npm run build
npm test
```

`npm run build` writes `dist/userScript.js` at the repository root. `npm test` builds the distribution bundle and runs the tests.

## Contributing

- Create your branch from `dev` and submit your pull request to `dev`.
- Help translate the app on [Crowdin](https://crowdin.com/project/tizentube-cobalt-enhanced).

[![Translation progress on Crowdin](https://badges.crowdin.net/tizentube-cobalt-enhanced/localized.svg)](https://crowdin.com/project/tizentube-cobalt-enhanced)

## Acknowledgments

- [TizenTube](https://github.com/reisxd/TizenTube)
