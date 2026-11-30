import './style.css';
import { initYandexMetrika } from './analytics';
import { createGame } from './game/config';
import { FONT_PRELOAD_SPEC, FONT_PRELOAD_TIMEOUT_MS } from './game/fonts';
import { startOnlineLeaderboardSync } from './game/leaderboard';

async function boot(): Promise<void> {
  initYandexMetrika();
  startOnlineLeaderboardSync();
  if ('fonts' in document) {
    const loadFonts = Promise.all(FONT_PRELOAD_SPEC.map((spec) => document.fonts.load(spec)));
    await Promise.race([loadFonts, new Promise((resolve) => setTimeout(resolve, FONT_PRELOAD_TIMEOUT_MS))]);
  }
  createGame('game');
}

void boot();
