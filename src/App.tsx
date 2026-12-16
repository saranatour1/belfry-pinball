import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { useAuthActions } from "@convex-dev/auth/react";
import { useSignInWithUsernamePasskey } from "@convex-dev/auth/methods/username-passkey/react";
import { isRateLimitError } from "@convex-dev/rate-limiter";
import { api } from "../convex/_generated/api";
import { DropGame } from "./drop/DropGame";

const GUEST_KEY = "belfry-guest"; // kept so earlier guests keep their scores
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

  const scoresRef = useRef<HTMLDialogElement>(null);
  const helpRef = useRef<HTMLDialogElement>(null);

  return (
    <>
      <DropGame
        onGameEnd={onGameEnd}
        afterGame={afterGame}
        menu={
          <>
            <button type="button" onClick={() => scoresRef.current?.showModal()}>
              High scores
            </button>
            <button type="button" onClick={() => helpRef.current?.showModal()}>
              How to play
            </button>
          </>
        }
      />
      <dialog ref={scoresRef} className="dialog" aria-labelledby="board-title">
        <CloseButton target={scoresRef} />
        {(isAuthenticated || player) && <PlayerBar player={player ?? null} guestKey={guestKey} />}
        <Board guestKey={guestKey} />
      </dialog>
      <dialog ref={helpRef} className="dialog" aria-labelledby="howto-title">
        <CloseButton target={helpRef} />
        <HowTo />
      </dialog>
    </>
  );
}

function CloseButton({ target }: { target: RefObject<HTMLDialogElement | null> }) {
  return (
    <button type="button" className="dialog-close" onClick={() => target.current?.close()}>
      Close
    </button>
  );
}

/** The top five, under the mission box. */
function HowTo() {
  return (
    <section aria-labelledby="howto-title">
      <h2 id="howto-title">How to play</h2>
      <dl className="keys">
        <dt>Drop or shoot</dt>
        <dd>
          <kbd>M</kbd> or the Drop / Shoot switch. Drop lets the ball fall from the top rail. Shoot fires it from the bottom-right corner.
        </dd>
        <dt>Drop point or angle</dt>
        <dd>
          <kbd>←</kbd> <kbd>→</kbd>, the drop point slider, or drag along the top of the field
        </dd>
        <dt>Speed</dt>
        <dd>
          <kbd>↑</kbd> <kbd>↓</kbd> or the speed slider. Hold <kbd>Shift</kbd> for bigger steps.
        </dd>
        <dt>Drop</dt>
        <dd>
          <kbd>Space</kbd>, <kbd>Enter</kbd> or the Drop button
        </dd>
        <dt>Paddles</dt>
        <dd>
          <kbd>Z</kbd> and <kbd>/</kbd>, the arrow keys once the ball is in play, or tap either half of the field
        </dd>
        <dt>Music and sound</dt>
        <dd>
          The Music and Sound buttons at the top turn each one on or off. Your choice is remembered.
        </dd>
      </dl>
      <ol className="rules">
        <li>
          <strong>Three balls.</strong> Choose where each ball drops from the top rail and how fast. It falls through the blocks, and the two paddles at the bottom keep it in play until it slips between them.
        </li>
        <li>
          <strong>Split tiles.</strong> Each block is cut into one piece per hit it takes. Every hit knocks a piece out, and the last piece is outlined in yellow. Every hit scores, and clearing a block scores more.
        </li>
        <li>
          <strong>Waves.</strong> Crack every block to clear the wave for a bonus. The next wave has a new layout, and the blocks get tougher.
        </li>
        <li>
          <strong>Kick diamonds.</strong> The yellow diamonds throw the ball back harder than it hit.
        </li>
        <li>
          <strong>Gates.</strong> A ball that goes into gate A comes out of gate B on the other side, and the other way around.
        </li>
        <li>
          <strong>Ramps.</strong> Each top corner has a curved ramp lane. Ride one end to end for a big bonus. A strong shot straight up from the corner shooter runs the right ramp.
        </li>
        <li>
          <strong>Windmill and turbines.</strong> The windmill bar at the top and the turbines spin and knock the ball. Each turbine also blows a stream of wind that pushes the ball sideways. The big one on the right is always there, and two or three more turn up at random for each ball. Fans set into the left and right walls blow across the field too, at a new height for each ball.
        </li>
        <li>
          <strong>Slime.</strong> The yellow blobs slow the ball down while it is inside them. One sits by gate B, and more turn up at random.
        </li>
        <li>
          <strong>Glue.</strong> The pale, dripping patches grab the ball and hold it. Mash Space (or tap the field, or the Break free button) as fast as you can to tear it loose. The pull fades quickly between presses, so slow tapping never gets it out.
        </li>
        <li>
          <strong>Wall targets.</strong> Knock down all three yellow targets on the left wall for an extra ball.
        </li>
        <li>
          <strong>SPLIT letters.</strong> Pick up the letters S, P, L, I and T lying around the field. They light up in the title as you get them. All five scores a bonus and doubles your score for the rest of that ball.
        </li>
        <li>
          <strong>Vault.</strong> A square hole that grabs the ball, holds it for a moment, then fires it back out for 750.
        </li>
        <li>
          <strong>Magnets and spinners.</strong> Magnets bend the ball's path toward them. Spinners are flat plates that spin as the ball passes through, scoring every half turn.
        </li>
        <li>
          <strong>Bumpers and ropes.</strong> Round bumpers kick the ball away. Ropes strung between two posts give under the ball and spring it back. They land in new random spots for every ball and every wave.
        </li>
        <li>
          <strong>Twists.</strong> Every ball after the first gets a random twist, shown in the score panel: double score, a light or heavy ball, or a fast or still slider. The harder twists score more.
        </li>
        <li>
          <strong>Steel and the slider.</strong> Steel blocks never break. The white bar above the paddles slides side to side and blocks the ball.
        </li>
      </ol>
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
    <section className="playerbar" aria-label="Your player">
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
    <section aria-labelledby="board-title">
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
              : "You hold the top score."}
          </p>
        </div>
      ) : (
        <p className="muted small">Finish a game to get on the board. No sign-in needed: you get a name you can change.</p>
      )}
      {top === undefined ? (
        <p className="muted">Loading...</p>
      ) : top.rows.length === 0 ? (
        <p className="muted">No scores yet. Be the first.</p>
      ) : (
        <table className="board">
          <caption className="visually-hidden">Top players by best game</caption>
          <thead>
            <tr>
              <th scope="col">#</th>
              <th scope="col">Player</th>
              <th scope="col">Cracked</th>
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
