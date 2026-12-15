import { useEffect, useId, useState, type ReactNode } from "react";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { useAuthActions } from "@convex-dev/auth/react";
import { useSignInWithUsernamePasskey } from "@convex-dev/auth/methods/username-passkey/react";
import { isRateLimitError } from "@convex-dev/rate-limiter";
import { api } from "../convex/_generated/api";
import { GameView } from "./game/Game";

const GUEST_KEY = "belfry-guest";
const fmt = new Intl.NumberFormat();

function load(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function save(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Private mode: the guest lasts for this visit only.
  }
}

/** A secret key this browser keeps so a guest's games stay theirs. Made on the first game. */
function useGuestKey() {
  const [key, setKey] = useState<string | null>(() => load(GUEST_KEY));
  const ensure = () => {
    if (key) return key;
    const next = crypto.randomUUID();
    save(GUEST_KEY, next);
    setKey(next);
    return next;
  };
  const clear = () => {
    save(GUEST_KEY, null);
    setKey(null);
  };
  return { key, ensure, clear };
}

type GameResult =
  | { status: "saving" }
  | { status: "saved"; rank: number; best: boolean; name: string }
  | { status: "error"; limited: boolean };

export default function App() {
  const submitGame = useMutation(api.scores.submitGame);
  const claimGuest = useMutation(api.scores.claimGuest);
  const { isAuthenticated, isLoading } = useConvexAuth();
  const guest = useGuestKey();
  const guestKey = guest.key ?? undefined;
  const player = useQuery(api.users.player, isLoading ? "skip" : { guestKey });
  const [result, setResult] = useState<GameResult | null>(null);

  // A guest who signs in with a passkey keeps their games: move them onto the account.
  useEffect(() => {
    if (!isAuthenticated || !guest.key) return;
    claimGuest({ guestKey: guest.key }).then(
      () => guest.clear(),
      () => {},
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, guest.key]);

  const onGameEnd = (game: { score: number; bells: number }) => {
    const key = isAuthenticated ? undefined : guest.ensure();
    setResult({ status: "saving" });
    submitGame({ ...game, guestKey: key }).then(
      (r) => setResult({ status: "saved", ...r }),
      (e: unknown) => setResult({ status: "error", limited: isRateLimitError(e) }),
    );
  };

  const afterGame: ReactNode =
    result === null ? null : result.status === "saving" ? (
      <p className="muted">Posting your score...</p>
    ) : result.status === "error" ? (
      <p className="muted">
        {result.limited ? "Too many games too quickly, so this one wasn't posted." : "Couldn't post this score."}
      </p>
    ) : (
      <p>
        {result.best ? "Your best yet. " : ""}
        You're <strong>#{result.rank}</strong> on the board as <strong>{player?.name ?? result.name}</strong>.
      </p>
    );

  return (
    <div className="shell">
      <GameView onGameEnd={onGameEnd} afterGame={afterGame} />
      <aside className="side">
        <header className="brand">
          <BellMark />
          <div>
            <h1>Belfry Pinball</h1>
            <p className="muted">Three balls, three bells, one chapel at midnight.</p>
          </div>
        </header>
        <HowTo />
        {(isAuthenticated || player) && <PlayerBar player={player ?? null} guestKey={guestKey} />}
        <Board guestKey={guestKey} />
      </aside>
    </div>
  );
}

function BellMark() {
  return (
    <svg className="bell-mark" viewBox="0 0 32 32" aria-hidden="true">
      <path d="M13 6 Q16 3 19 6 Q24 9 24 18 Q24 22 28 24 L4 24 Q8 22 8 18 Q8 9 13 6Z" fill="#d7a64a" />
      <circle cx="16" cy="27" r="2.6" fill="#7a5420" />
    </svg>
  );
}

function HowTo() {
  return (
    <section className="card" aria-labelledby="howto-title">
      <h2 id="howto-title">How to play</h2>
      <dl className="keys">
        <dt>Flippers</dt>
        <dd>
          <kbd>Z</kbd> and <kbd>/</kbd>, the arrow keys, or tap either side of the table
        </dd>
        <dt>Launch</dt>
        <dd>
          Hold <kbd>Space</kbd> or <kbd>↓</kbd> and let go, or hold the right side of the table
        </dd>
        <dt>Pause</dt>
        <dd>
          <kbd>P</kbd> or <kbd>Esc</kbd>
        </dd>
      </dl>
      <ul className="rules">
        <li>Each bell is worth 100. Every twelfth toll strikes the hour for 1,200 more.</li>
        <li>Roll through all four top lanes to spell T O L L and raise the bonus up to 5×. The flippers move the lit lanes.</li>
        <li>Knock down the three gargoyle targets to light the chapel, then shoot the chapel for Midnight Toll: a jackpot and a second ball.</li>
      </ul>
    </section>
  );
}

type Player = NonNullable<ReturnType<typeof useQuery<typeof api.users.player>>>;

/** Shown once someone has played: who they are, and how to rename, save or sign out. */
function PlayerBar({ player, guestKey }: { player: Player | null; guestKey: string | undefined }) {
  const { signOut } = useAuthActions();
  const [editing, setEditing] = useState(false);
  if (!player) return null;
  return (
    <section className="card playerbar" aria-label="Your player">
      <div className="playerbar-row">
        <p>
          Playing as <strong>{player.name}</strong>
          {player.guest && <span className="muted"> (guest)</span>}
        </p>
        {player.guest ? (
          <button type="button" className="btn btn-quiet" aria-expanded={editing} onClick={() => setEditing(!editing)}>
            {editing ? "Close" : "Change name or save"}
          </button>
        ) : (
          <button type="button" className="btn btn-quiet" onClick={() => void signOut()}>
            Sign out
          </button>
        )}
      </div>
      {player.guest && editing && guestKey && (
        <NameForm guestKey={guestKey} current={player.name} onDone={() => setEditing(false)} />
      )}
    </section>
  );
}

/** Pick a name for the board, or save it with a passkey to keep it on every device. */
function NameForm({ guestKey, current, onDone }: { guestKey: string; current: string; onDone?: () => void }) {
  const id = useId();
  const rename = useMutation(api.users.renameGuest);
  const { signIn, pending, autofill } = useSignInWithUsernamePasskey(api.auth);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const chosen = name.trim() || current;

  return (
    <form
      className="nameform"
      onSubmit={async (e) => {
        e.preventDefault();
        setError(null);
        const r = await rename({ guestKey, name: chosen });
        if (!r.ok) setError(r.error);
        else onDone?.();
      }}
    >
      <label htmlFor={id}>Your name on the board</label>
      <div className="nameform-row">
        <input
          id={id}
          type="text"
          placeholder={current}
          value={name}
          maxLength={24}
          onChange={(e) => setName(e.target.value)}
          autoComplete="username webauthn"
        />
        <button type="submit" className="btn">
          Keep name
        </button>
        <button
          type="button"
          className="btn btn-quiet"
          onClick={async () => {
            setError(null);
            const r = await signIn({ username: chosen });
            if (r.status !== "complete") setError(describeError(r.userError));
            else onDone?.();
          }}
        >
          {pending ? "Waiting for your passkey..." : "Save with a passkey"}
        </button>
      </div>
      <p className="muted small">
        A passkey keeps your name and scores on every device. Have one already? Type your name and choose the passkey
        button; these games come with you.
      </p>
      {error !== null && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {autofill.lastError !== null && (
        <p role="alert" className="error">
          {describeError(autofill.lastError)}
        </p>
      )}
    </form>
  );
}

function Board({ guestKey }: { guestKey: string | undefined }) {
  const top = useQuery(api.scores.top);
  const stats = useQuery(api.scores.stats, { guestKey });
  const mine = stats?.mine ?? null;
  const mineShown = !!mine && !!top?.rows.some((r) => r.userId === mine.userId);
  return (
    <section className="card" aria-labelledby="board-title">
      <h2 id="board-title">High scores</h2>
      {stats && (
        <p className="muted small">
          {fmt.format(stats.players)} {stats.players === 1 ? "player" : "players"}, {fmt.format(stats.games)}{" "}
          {stats.games === 1 ? "game" : "games"}, averaging {fmt.format(stats.average)} points
        </p>
      )}
      {mine ? (
        <div className="myrank">
          <div>
            <span className="label">My rank</span>
            <strong className="myrank-value">#{mine.rank}</strong>
            <span className="muted small"> top {mine.topPercent}%</span>
          </div>
          <div>
            <span className="label">Best</span>
            <strong>{fmt.format(mine.best)}</strong>
          </div>
          <div>
            <span className="label">Games</span>
            <strong>{fmt.format(mine.games)}</strong>
          </div>
          <p className="muted small myrank-next">
            {mine.next
              ? `${fmt.format(mine.next.gap)} more points to pass ${mine.next.username}.`
              : "You hold the top of the tower."}
          </p>
        </div>
      ) : (
        <p className="muted small">Finish a game to get on the board. No sign-in needed: you get a name you can change.</p>
      )}
      {top === undefined ? (
        <p className="muted">Loading...</p>
      ) : top.rows.length === 0 ? (
        <p className="muted">No scores yet. Ring the first bell.</p>
      ) : (
        <table className="board">
          <caption className="visually-hidden">Top players by best game</caption>
          <thead>
            <tr>
              <th scope="col">#</th>
              <th scope="col">Player</th>
              <th scope="col">Tolls</th>
              <th scope="col">Score</th>
            </tr>
          </thead>
          <tbody>
            {top.rows.map((row) => (
              <tr key={row.userId} className={row.userId === mine?.userId ? "board-me" : undefined}>
                <td>{row.rank}</td>
                <td>{row.username}</td>
                <td>{fmt.format(row.bells)}</td>
                <td className="num">{fmt.format(row.score)}</td>
              </tr>
            ))}
            {mine && !mineShown && (
              <tr className="board-me">
                <td>{mine.rank}</td>
                <td>{mine.username}</td>
                <td>{fmt.format(mine.bells)}</td>
                <td className="num">{fmt.format(mine.best)}</td>
              </tr>
            )}
          </tbody>
        </table>
      )}
    </section>
  );
}

type SignInResult = Awaited<ReturnType<ReturnType<typeof useSignInWithUsernamePasskey>["signIn"]>>;
type UserError = Extract<SignInResult, { status: "error" }>["userError"];

function describeError(userError: UserError): string {
  switch (userError.error) {
    case "USERNAME_TOO_SHORT":
      return "That name is too short.";
    case "USERNAME_TOO_LONG":
      return "That name is too long.";
    case "USERNAME_HAS_SURROUNDING_WHITESPACE":
      return "Remove the spaces at the start or end of your name.";
    case "USERNAME_HAS_INVALID_CHARACTERS":
      return "Use only letters, numbers and simple punctuation.";
    case "USERNAME_TAKEN":
      return "Another player already holds that name.";
    case "UNKNOWN_CREDENTIAL":
      return "That passkey isn't known here. Try another name.";
    case "CHALLENGE_EXPIRED":
      return "The request took too long. Please try again.";
    case "CEREMONY_ABORTED":
      return "Passkey prompt was closed.";
    case "PASSKEY_ALREADY_REGISTERED":
      return "This device already has a passkey for this account.";
    case "WEBAUTHN_UNSUPPORTED":
      return "This browser doesn't support passkeys.";
    case "PROTOCOL_ERROR":
    case "OTHER_ERROR":
      return "Something went wrong. Please try again.";
    case "ALREADY_PENDING":
      return "A sign-in is already in progress.";
    default:
      userError satisfies never;
      return "Something went wrong.";
  }
}
