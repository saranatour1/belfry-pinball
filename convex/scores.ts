import { TableAggregate } from "@convex-dev/aggregate";
import { getAuthUserId } from "@convex-dev/auth/server";
import { v } from "convex/values";
import { components, internal } from "./_generated/api";
import type { DataModel, Doc, Id } from "./_generated/dataModel";
import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { rateLimiter } from "./limits";
import { currentPlayer, ensurePlayer, findGuest, nameOf } from "./players";

const MAX_SCORE = 50_000_000;
const MAX_BELLS = 100_000;
/** Rows touched per mutation when moving or removing a player's games; the rest is scheduled. */
const BATCH = 200;

/** Every game, sorted by score: total games and the average score. */
const games = new TableAggregate<{ Key: number; DataModel: DataModel; TableName: "games" }>(
  components.gameStats,
  { sortKey: (doc) => doc.score, sumValue: (doc) => doc.score },
);

/** Each player's best game, sorted by score: the public ranking. */
const players = new TableAggregate<{ Key: number; DataModel: DataModel; TableName: "bests" }>(
  components.playerRanks,
  { sortKey: (doc) => doc.score },
);

/** Players with a strictly higher best, plus one. Ties share a rank. */
async function playerRank(ctx: QueryCtx, score: number) {
  return (await players.count(ctx, { bounds: { lower: { key: score, inclusive: false } } })) + 1;
}

async function bestOf(ctx: QueryCtx, userId: Id<"users">) {
  return await ctx.db
    .query("bests")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .unique();
}

/** Insert or raise a player's best and add to their game count. Returns whether the best went up. */
async function recordBest(
  ctx: MutationCtx,
  game: { userId: Id<"users">; score: number; bells: number; games: number },
) {
  const current = await bestOf(ctx, game.userId);
  if (!current) {
    const id = await ctx.db.insert("bests", game);
    await players.insert(ctx, (await ctx.db.get(id))!);
    return true;
  }
  const count = current.games + game.games;
  if (game.score <= current.score) {
    // The ranking key is unchanged, so the aggregate needs no update.
    await ctx.db.patch(current._id, { games: count });
    return false;
  }
  await ctx.db.patch(current._id, { score: game.score, bells: game.bells, games: count });
  await players.replace(ctx, current, (await ctx.db.get(current._id))!);
  return true;
}

export const submitGame = mutation({
  args: { score: v.number(), bells: v.number(), guestKey: v.optional(v.string()) },
  returns: v.object({ rank: v.number(), best: v.boolean(), name: v.string() }),
  handler: async (ctx, { guestKey, score, bells }) => {
    if (!Number.isInteger(score) || score < 0 || score > MAX_SCORE) throw new Error("Invalid score");
    if (!Number.isInteger(bells) || bells < 0 || bells > MAX_BELLS) throw new Error("Invalid bells");
    const userId = await ensurePlayer(ctx, guestKey);
    await rateLimiter.limit(ctx, "submitGame", { key: userId, throws: true });
    const id = await ctx.db.insert("games", { userId, score, bells });
    await games.insert(ctx, (await ctx.db.get(id))!);
    const best = await recordBest(ctx, { userId, score, bells, games: 1 });
    const mine = await bestOf(ctx, userId);
    return { rank: await playerRank(ctx, mine!.score), best, name: await nameOf(ctx, userId) };
  },
});

const row = v.object({
  rank: v.number(),
  userId: v.id("users"),
  username: v.string(),
  score: v.number(),
  bells: v.number(),
});

/** The public leaderboard: top ten players by best game. No sign-in needed. */
export const top = query({
  args: {},
  returns: v.object({ players: v.number(), rows: v.array(row) }),
  handler: async (ctx) => {
    const { page } = await players.paginate(ctx, { order: "desc", pageSize: 10 });
    const rows = [];
    for (const item of page) {
      const doc = (await ctx.db.get(item.id)) as Doc<"bests"> | null;
      if (!doc) continue;
      rows.push({
        rank: await playerRank(ctx, doc.score),
        userId: doc.userId,
        username: await nameOf(ctx, doc.userId),
        score: doc.score,
        bells: doc.bells,
      });
    }
    return { players: await players.count(ctx), rows };
  },
});

/** Totals for everyone, and the current player's own rank. */
export const stats = query({
  args: { guestKey: v.optional(v.string()) },
  returns: v.object({
    games: v.number(),
    players: v.number(),
    average: v.number(),
    mine: v.union(
      v.null(),
      v.object({
        userId: v.id("users"),
        username: v.string(),
        best: v.number(),
        bells: v.number(),
        rank: v.number(),
        games: v.number(),
        topPercent: v.number(),
        next: v.union(v.null(), v.object({ username: v.string(), gap: v.number() })),
      }),
    ),
  }),
  handler: async (ctx, { guestKey }) => {
    const total = await games.count(ctx);
    const totalPlayers = await players.count(ctx);
    const average = total === 0 ? 0 : Math.round((await games.sum(ctx)) / total);
    const base = { games: total, players: totalPlayers, average };
    const userId = await currentPlayer(ctx, guestKey);
    if (userId === null) return { ...base, mine: null };
    const best = await bestOf(ctx, userId);
    if (!best) return { ...base, mine: null };
    const rank = await playerRank(ctx, best.score);
    // The closest best above mine is the one to beat.
    const above = await players.paginate(ctx, {
      bounds: { lower: { key: best.score, inclusive: false } },
      order: "asc",
      pageSize: 1,
    });
    let next = null;
    if (above.page.length) {
      const doc = (await ctx.db.get(above.page[0].id)) as Doc<"bests"> | null;
      if (doc) next = { username: await nameOf(ctx, doc.userId), gap: doc.score - best.score + 1 };
    }
    return {
      ...base,
      mine: {
        userId,
        username: await nameOf(ctx, userId),
        best: best.score,
        bells: best.bells,
        rank,
        games: best.games,
        topPercent: Math.max(1, Math.ceil((rank / Math.max(1, totalPlayers)) * 100)),
        next,
      },
    };
  },
});

/** After a guest signs in with a passkey, move the guest's games and best onto the account. */
export const claimGuest = mutation({
  args: { guestKey: v.string() },
  returns: v.number(),
  handler: async (ctx, { guestKey }) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) throw new Error("Sign in first.");
    const guest = await findGuest(ctx, guestKey);
    if (!guest || guest._id === userId) return 0;
    const moved = await moveBatch(ctx, guest._id, userId);
    if (moved === BATCH) await ctx.scheduler.runAfter(0, internal.scores.moveGames, { from: guest._id, to: userId });
    const best = await bestOf(ctx, guest._id);
    if (best) {
      await players.delete(ctx, best);
      await ctx.db.delete(best._id);
      await recordBest(ctx, { userId, score: best.score, bells: best.bells, games: best.games });
    }
    await ctx.db.delete(guest._id);
    return moved;
  },
});

async function moveBatch(ctx: MutationCtx, from: Id<"users">, to: Id<"users">) {
  const batch = await ctx.db
    .query("games")
    .withIndex("by_user", (q) => q.eq("userId", from))
    .take(BATCH);
  for (const game of batch) {
    await ctx.db.patch(game._id, { userId: to });
    await games.replace(ctx, game, (await ctx.db.get(game._id))!);
  }
  return batch.length;
}

/** Follow-up for claimGuest: keeps moving games until none are left. */
export const moveGames = internalMutation({
  args: { from: v.id("users"), to: v.id("users") },
  returns: v.null(),
  handler: async (ctx, { from, to }) => {
    if ((await moveBatch(ctx, from, to)) === BATCH) {
      await ctx.scheduler.runAfter(0, internal.scores.moveGames, { from, to });
    }
    return null;
  },
});

/** Moderation: take a player and all their games off the board (run from the dashboard or CLI). */
export const removePlayer = internalMutation({
  args: { userId: v.id("users") },
  returns: v.number(),
  handler: async (ctx, { userId }) => {
    const batch = await ctx.db
      .query("games")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .take(BATCH);
    for (const game of batch) {
      await games.delete(ctx, game);
      await ctx.db.delete(game._id);
    }
    if (batch.length === BATCH) {
      await ctx.scheduler.runAfter(0, internal.scores.removePlayer, { userId });
      return batch.length;
    }
    const best = await bestOf(ctx, userId);
    if (best) {
      await players.delete(ctx, best);
      await ctx.db.delete(best._id);
    }
    const user = await ctx.db.get(userId);
    if (user?.guestHash) await ctx.db.delete(userId);
    return batch.length;
  },
});
