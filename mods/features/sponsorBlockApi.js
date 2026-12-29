// SPDX-License-Identifier: GPL-3.0-only

import sha256 from '../tiny-sha256.js';
import { skipCategories } from './sponsorBlockCategories.js';

const API_URL = 'https://sponsor.ajay.app/api';
const requestedCategories = [...skipCategories.map(category => category.id), 'poi_highlight'];

export async function fetchSegments(videoID) {
  const videoHash = sha256(videoID).substring(0, 4);
  const categories = encodeURIComponent(JSON.stringify(requestedCategories));
  let results;
  try {
    const response = await fetch(`${API_URL}/skipSegments/${videoHash}?categories=${categories}`);
    if (!response.ok) return [];
    results = await response.json();
  } catch {
    // Playback can continue without segments when offline or given invalid JSON.
    return [];
  }

  if (!Array.isArray(results)) return [];
  const match = results.find(video => video?.videoID === videoID);
  return Array.isArray(match?.segments) ? match.segments.filter(isValidSegment) : [];
}

function isValidSegment(item) {
  if (!Array.isArray(item?.segment) || !requestedCategories.includes(item.category)) return false;
  const [start, end] = item.segment;
  // A highlight can mark a single instant.
  return Number.isFinite(start) && start >= 0 && Number.isFinite(end) && end >= start;
}
