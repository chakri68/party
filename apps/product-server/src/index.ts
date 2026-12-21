import { createFetch, RoomBase } from "@games/server/worker";
import { handleAdmin } from "./admin.ts";
import { handleAuth, realDeps } from "./auth.ts";
import { PRODUCT_LIMITS, productGames } from "./catalog.ts";
import { handlePaddle, realPaddleDeps } from "./billing/paddle.ts";
import { handleRazorpay, realRazorpayDeps } from "./billing/razorpay.ts";
import { handleConfig } from "./config.ts";
import { maskProfanity } from "./filter.ts";
import { prune } from "./prune.ts";
import { countGame } from "./counts.ts";
import { handleNotify } from "./notify.ts";
import { handleUpgrade, productPolicy, realRoomDeps, realUpgradeDeps, recordRoom } from "./rooms.ts";

export class Room extends RoomBase {
  protected override games() {
    const env = this.env as unknown as Env;
    return productGames({ blindRally: env.BLIND_RALLY === "1", treasureHunt: env.TREASURE_HUNT === "1" });
  }
  protected override tierLimits() {
    return PRODUCT_LIMITS;
  }
  protected override filterText() {
    return maskProfanity;
  }
  protected override gameStarted(gameId: string) {
    const env = this.env as unknown as Env;
    this.ctx.waitUntil(countGame(env.DB, Date.now(), gameId).catch((err) => console.error("count game:", err)));
  }
}

export default {
  async fetch(request, env, ctx) {
    const auth = await handleAuth(request, env, realDeps(env));
    if (auth) return auth;
    const config = handleConfig(request, env);
    if (config) return config;
    const admin = await handleAdmin(request, env);
    if (admin) return admin;
    const notify = await handleNotify(request, env.DB, Date.now());
    if (notify) return notify;
    const upgrade = await handleUpgrade(request, env, realUpgradeDeps);
    if (upgrade) return upgrade;
    const razorpay = await handleRazorpay(request, env, realRazorpayDeps(env));
    if (razorpay) return razorpay;
    const paddle = await handlePaddle(request, env, realPaddleDeps(env));
    if (paddle) return paddle;
    return createFetch({
      policy: productPolicy(realRoomDeps),
      brand: "CouchParty",
      // Not "/play.html": assets answer that with a 307 to /play (html_handling).
      shellPath: "/play",
      onRoomCreated: recordRoom(env.DB, env.IP_HASH_KEY),
    })(request, env, ctx);
  },
  // wrangler.jsonc "triggers.crons": hourly cleanup of old rows.
  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(prune(env.DB, Date.now()));
  },
} satisfies ExportedHandler<Env>;
