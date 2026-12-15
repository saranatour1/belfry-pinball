import { HOUR, MINUTE, RateLimiter } from "@convex-dev/rate-limiter";
import { components } from "./_generated/api";

/**
 * Scores come from the browser, so these limits keep one player (or a script) from
 * flooding the board. A real game takes a minute or more, so they are loose for people.
 */
export const rateLimiter = new RateLimiter(components.rateLimiter, {
  // Per player: about 6 games a minute, with a burst of 3.
  submitGame: { kind: "token bucket", rate: 6, period: MINUTE, capacity: 3 },
  // For everyone together: new guest players, since each fresh browser key makes one.
  newGuest: { kind: "token bucket", rate: 300, period: HOUR, capacity: 50 },
});
