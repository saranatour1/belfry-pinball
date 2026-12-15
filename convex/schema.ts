import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  // Passkey players get a row with no fields. Guests, who play without signing in, get a
  // random name and are found by a hash of the secret key their browser keeps.
  users: defineTable({
    name: v.optional(v.string()),
    named: v.optional(v.boolean()),
    guestHash: v.optional(v.string()),
  }).index("by_guest", ["guestHash"]),
  // One row per finished game. The games aggregate counts and sums these.
  games: defineTable({
    userId: v.id("users"),
    score: v.number(),
    bells: v.number(),
  }).index("by_user", ["userId"]),
  // Each player's best game, one row per player. The playerRanks aggregate ranks these.
  bests: defineTable({
    userId: v.id("users"),
    score: v.number(),
    bells: v.number(),
    games: v.number(),
  }).index("by_user", ["userId"]),
});
