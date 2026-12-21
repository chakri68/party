import type { AnyGameDefinition } from "@games/game-core";
import type { TierLimits } from "@games/server/policy";
import { gamesFor, type GameFlags } from "@games/server/games";
import { FREE_MAX_PLAYERS, PASS_GAMES_FREE_FOR_NOW, PREMIUM_GAME_IDS, PRODUCT_NAMES } from "./catalog-data.ts";

/** What a free room can't do. While the Host Pass games are free for now, only the seat cap. */
export const PRODUCT_LIMITS: TierLimits = { premiumGameIds: PASS_GAMES_FREE_FOR_NOW ? [] : PREMIUM_GAME_IDS, freeMaxPlayers: FREE_MAX_PLAYERS };

/** The shared games with product names. Renamed ones are copies; the shared definitions stay as they are. */
export function productGames(flags: GameFlags): Record<string, AnyGameDefinition> {
  const games = gamesFor(flags);
  for (const [id, name] of Object.entries(PRODUCT_NAMES)) {
    const def = games[id];
    if (def) games[id] = { ...def, manifest: { ...def.manifest, name } };
  }
  return games;
}
