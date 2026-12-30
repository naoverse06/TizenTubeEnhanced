import "./features/userAgentSpoofing.js";

import './translations/index.js';
import "./startup.js";
import "./features/sponsorblock.js";
import "./ui/initializeTvUi.js";
import "./ui/disableWhosWatching.js";
import "./features/moreSubtitles.js";
import "./features/captionStylePersistence.js";
import "./features/preferredVideoQuality.js";
import { startVideoQueue } from "./features/videoQueuing.js";
import "./features/enableFeatures.js";
import "./ui/playerButtons.js";
import "./ui/ratingCounts.js";
import "./ui/search.js";
import "./features/autoFrameRate.js";
import "./ui/clock.js";

startVideoQueue();
