// SPDX-License-Identifier: GPL-3.0-only

import { startPictureInPicture } from './features/pictureInPicture.js';
import { startUpdateChecks } from './features/updater.js';
import { startAiChannelFilter } from './features/aiChannelFilter.js';
import { filterStartupShorts } from './features/videoLists.js';
import { startSpeedControls } from './ui/speedUI.js';
import { watchGuideSettings } from './ui/customGuideAction.js';
import { installResponseHooks } from './youtube/jsonHooks.js';

// These listeners must be ready for the first response, before a video exists.
// initializeTvUi installs the command handler once YouTube creates the player.
startPictureInPicture();
startUpdateChecks();
startAiChannelFilter();
startSpeedControls();
installResponseHooks();
filterStartupShorts();
watchGuideSettings();
