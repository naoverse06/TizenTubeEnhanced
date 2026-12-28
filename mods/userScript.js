import initPatches from "./features/standaloneUserscript.js";
if (window.location.hostname === 'localhost') {
    initPatches();
}
import "./features/userAgentSpoofing.js";
import "whatwg-fetch";
import "core-js/proposals/object-getownpropertydescriptors";

import './translations/index.js';
import "./domrect-polyfill";
// Register the player and update listeners before intercepting YouTube responses.
import "./youtube/commandHandler.js";
import "./youtube/jsonHooks.js";
import "./features/sponsorblock.js";
import "./ui/initializeTvUi.js";
import "./ui/theme.js";
import "./ui/disableWhosWatching.js";
import "./features/moreSubtitles.js";
import "./features/captionStylePersistence.js";
import "./features/preferredVideoQuality.js";
import "./features/videoQueuing.js";
import "./features/enableFeatures.js";
import "./ui/playerButtons.js";
import "./ui/ratingCounts.js";
import "./ui/search.js";
import "./ui/customGuideAction.js";
import "./features/autoFrameRate.js";
import "./ui/clock.js";
