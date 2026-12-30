<p align="center">
  <img alt="Chess.Football" src="./assets/cover.png" />
</p>

# @scriptonita/chess-football-ui

Shared, framework-agnostic React UI for **Chess.Football**: board, pieces, scoreboard,
controls, the zustand game store and a small set of UI primitives. Consumed by both the
Next.js app (`futbolajedrez`) and the CrazyGames Vite SPA (`chess-football-crazygames`).

It builds on top of [`@scriptonita/chess-football-engine`](https://www.npmjs.com/package/@scriptonita/chess-football-engine)
(the pure rules engine) and adds the **presentation layer** that was previously duplicated
across both games.

> **Rules source of truth:** the human-readable spec lives at
> [github.com/Scriptonita/chess.football](https://github.com/Scriptonita/chess.football),
> implemented in code by [`@scriptonita/chess-football-engine`](https://www.npmjs.com/package/@scriptonita/chess-football-engine).
> This package is the shared presentation layer on top of it.

## Install

```bash
npm install @scriptonita/chess-football-ui
```

## Design notes

- **Framework-agnostic.** No `next-intl`, no `next/*`, no `"use client"`. Translations are
  injected through `GameI18nProvider` (a `t: (key: string) => string` scoped to the `game`
  namespace), so each app wires its own i18n (`next-intl` or `react-i18next`).
- **Store included.** Unlike the engine (pure), this package owns the zustand game store
  (`useGameStore`, `getInitialBoardState`) so the components are self-contained and the store
  is no longer duplicated per app.
- **Tokens stay per app.** Components use Tailwind utility classes bound to design tokens
  (`bg-bg-surface`, `text-accent-green`, …). Each app must define those tokens and include this
  package's files in its Tailwind `content`/`@source` scan so the classes are generated.

## Host app contract

Two things the package cannot enforce at build time and every consumer must check:

**1. Translation coverage.** `GAME_I18N_KEYS` is the manifest of every `game`-namespace key
the components read. Assert it in each app's test suite — without this, a key added here
surfaces as raw text on the pitch (`⚠ game.offsideWarning`) instead of failing CI:

```ts
import { GAME_I18N_KEYS } from '@scriptonita/chess-football-ui'
import es from './messages/es.json'

const missing = GAME_I18N_KEYS.filter(k => !k.split('.').reduce<any>((o, p) => o?.[p], es.game))
expect(missing).toEqual([])
```

**2. Design tokens.** Components emit Tailwind classes bound to tokens the app defines. A
token that is missing fails silently — Tailwind emits the rule, the variable resolves to
nothing, and the declaration is dropped. That is how `--last-move-highlight` went missing
in the CrazyGames SPA: the last-move highlight and the bot's turn replay never rendered,
with no error anywhere. `REQUIRED_TOKENS` is the manifest; assert it the same way:

```ts
import { REQUIRED_TOKENS } from '@scriptonita/chess-football-ui'

const css = readFileSync('src/index.css', 'utf8')
expect(REQUIRED_TOKENS.filter(t => !css.includes(`${t}:`))).toEqual([])
```

`--field-frame` is new in 0.9.0: the board frame was hardcoded `#1a3317` in three places,
hand-tuned for the webapp's grass and visibly wrong against the CrazyGames pitch.

`--ball-color` joins the contract in 0.10.0: the ball was a hardcoded sky blue, the same
hue as `--pass-highlight`, while both apps defined a `--ball-color` nobody read.

`--ball-holder` joins it in 0.11.0: the ring round the piece that carries the ball was a
raw orange. The selection's pulse now uses `--accent-green-light`.

## Board layout (0.11.0)

`GameLayout` lays out the scoreboard, the board and the panel from the size of its own
container, never the viewport (UX-DR-I2). Side by side (board left, scoreboard over the
panel) when that gives the bigger board; stacked (scoreboard, board, panel) otherwise. The
switch has hysteresis, and between switches the board grows pixel by pixel: no jumps at 720
or 1024 px. In the CrazyGames SPA, measured on the 9 × 12 grid, the board is 359 px wide
at 907 × 510 and 323 px at 821 × 462.

```tsx
<div style={{ height: '100%', padding: 'env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)' }}>
  <GameLayout
    scoreboard={<CompactScoreboard userSide={side} goalTarget={3} />}
    board={<GameBoard userSide={side} toolbar={false} />}
    panel={<MatchPanel back={{ label: 'Menú', onClick: leave }} isMyTurn={mine} onEndTurn={endTurn} userSide={side} />}
  />
</div>
```

- The client gives it a box with a definite height and with the safe areas and any portal
  frame already removed. The layout measures that box with `ResizeObserver` and its layout
  size (`offsetWidth`/`offsetHeight`, so an ancestor's transform does not distort it). A box
  with no area (a hidden frame) decides nothing until it gets one.
- Scoreboard, board and panel are three slots of one grid, always in that order; side and
  top only move them between grid areas, so a rotation never remounts the panel (focus,
  open sheets and the turn's live region survive it). Stacked, the scoreboard and panel are
  `min(width, TOP_COLUMN_MAX)` wide (480 px), whatever the square size.
- `GameBoard` is meant to live inside a `GameLayout`: outside one it has no size of its own.
- The board and what the app lays over it go together in `board`, which has layers of its own
  (`isolate`): the ball is at 50, the choice between moving and passing at 60, so a hint or a
  toast goes at 50, after the board. None of it shows over a dialog.
- `GameBoard` reads its size from the layout and tells it what it draws around the squares
  (toolbar, coordinates), so the twelve rows always fit. The board has no `md:` classes and
  no `100dvh` height.
- In a compact container (shorter side under 480 px) the board leaves out its toolbar.
  `useGameLayout().layout.compact` is the same signal the rival card uses (Story 8.3).
- `CompactScoreboard`: «Tú» and «Rival» as fixed labels with their team colours, and the
  score with the goal target in the centre; `rival` turns «Rival» into «Rival ⓘ» when compact. `score` overrides the board's, for a client
  that settles the deciding goal outside the store. `TurnStatus`: the only turn and AP indicator,
  and the live region that announces the turn.
- `KeyboardShortcutsButton` is the toolbar's "?" popover on its own, for a panel, and
  `BallHolderChip` the toolbar's other half.
- A layout that holds the panel beats one that does not, and squares under `MIN_CELL`
  (20 px) do not count as holding it. If no layout holds the panel, the bigger board
  wins, the column (or the stack) scrolls inside itself, and the result says
  `fits: false` (`data-overflow="true"` on the root). That is a fallback: a panel that
  triggers it should be shortened.

New `game` keys: `scoreboard.you`, `scoreboard.rival`, `scoreboard.firstTo` (`{goals}`),
`scoreboard.summary` (`{you}`, `{rival}`, `{youTeam}`, `{rivalTeam}`, `{goals}`),
`turnStatus.yours` and `turnStatus.rival` (`{n}`).

### Pieces (0.12.0)

`GamePiece` draws each piece on a chip with a shape of its own, so it is told apart before its
figure is read: rook, a square; bishop, a diamond; queen, an octagon (their sides face the way
they move); king, a shield; knight, a circle. The figures are solid. The outlines of the
selection and of the ball's carrier follow the shape. The same chip is in `BallHolderChip`, the
selected piece and the match notice.

A held ball sits on the corner of its carrier instead of over it. A board drawn by the app
places it with `<BallOnSquare held={…} />`, in a positioned box the size of the square, instead
of centring `Football` itself.

### Match panel (0.12.0)

`MatchPanel` is the panel a match screen gives `GameLayout` (Story 8.2, UX-DR-I3, UX-DR-I6).

- First row: the way back named by its destination (`back.label`: «Menú» in practice,
  «Cuadro» in a championship, «Partidas» in a duel), the history and the shortcuts.
  Leaving, looking back and help are there in every size. The way back's accessible name
  is «Volver · Menú» (`back.verb`), which holds the visible text (WCAG 2.5.3).
- Under the board in a compact container (a phone held upright) it starts folded to one row:
  a button that shows the options, the turn with its action points, and End turn (or
  `offTurnAction`, which then goes before the turn: where End turn was there is nothing to
  press). The row keeps its height whatever it says. The board takes the height this frees: at 375 × 640 its squares go from
  23 to 38 px. The button opens the whole panel and another press folds it again; its names
  are `panel.open` and `panel.fold`, two new i18n keys each app must define. Folded, move
  and pass are not missed: a square that allows both asks on the board. Beside the board,
  or in a bigger container, the panel is always whole.
- Then `TurnStatus`, the ball holder and the selected piece (left out when compact), the
  move and pass group, and End turn last, apart from the way back.
- Move and pass are shown, except in a wait with `offTurnNote`, and enabled only when the board would offer that action to
  the selected piece (the engine's `getValidMoves`/`getValidPasses`: a piece that already
  moved or passed gets no button). They set the store's `interactionMode`, and a second
  press clears it. Selecting another piece, or none, clears it too (`setSelectedPieceId`).
  Selecting or deselecting moves no control.
- End turn is one button whatever it offers: off turn it is `aria-disabled` (still
  focusable, so pressing it by keyboard does not drop the focus to the page), or it
  becomes `offTurnAction` (the web's «Reintentar» when the bot's turn failed: retry in
  the same place). `onEndTurn` ends the turn now: the panel asks first (see below).
- `offTurnNote` is for a wait that may be long, as in a duel: off turn, move and pass leave
  and the panel stops asking for a piece. `offTurnAction` (the web's «Ver otras partidas»)
  goes in the place of move and pass, and the note under it, where End turn was: End turn
  pressed by habit falls on the note. The panel keeps its height. Without the note,
  nothing changes.
- `offTurnAction` takes no notice of the second press of a double one, nor of a key held
  down: they belong to the answer that ended the turn.
- `turnError` says, off turn, what went wrong (a bot turn the service failed) in the
  turn row, in the danger colour (`data-tone="danger"`).
- `pendingLabel` says beside the player's turn that what they last did is not confirmed yet
  (the web's «Guardando…» in a duel). It is not announced: it comes and goes with every
  action. Off turn, `waitingLabel` says it in the turn's place; where a match notice covers
  the turn (compact), this one shows beside the notice.
- `offTurnAction.busy` leaves the button in its place, `aria-disabled`, while what it
  started is on its way: pressing it again does nothing.
- Each rival action that reaches the board from outside (`lastChangeOrigin:
  'projection'`: the bot's turn, a duel's rival) is announced once, as the history
  sentence, in a polite live region (`data-testid="rival-actions"`). The player's own
  actions, echoed back by a duel or a resync, are not. What is new is found by the
  identity of the last entry seen, not by length: the engine's history is a 60-entry
  sliding window.
- The history shows its last event folded, as a sentence that says who did it
  (`describeHistoryEntry`: «Rookie interceptó en E6», «Pasaste a E4»), the start of the
  match, or «Saque tras el gol» after a goal (whose kick-off starts the engine's history
  again). Names are bidi-isolated; an empty name reads «Rival».
- Open, the history is a layer over the panel under the turn row: it pushes nothing,
  never covers the board, and what it covers is `inert`. Escape closes it wherever the
  focus is (and returns the focus to its button if it was in the panel or nowhere); a
  press outside or a new turn closes it too.
- `userSide` says whose moves are «yours»; `rivalName` names the rival (default «Rival»).
  With `userSide: null` the teams are named instead.

New `game` keys: `back.verb`, `history.start`, `history.afterGoal`, and
`history.last.{mine,rival}.{move,pass,tackle,goal,interception,offside}` (`{name}`,
`{piece}`, `{from}`, `{to}`). An interception is told by the side that cut the pass (the
engine records it under the passer). Every history type the engine records must have its
sentence: a new one fails to compile in `i18n/index.tsx`.

### Rival card (0.11.0)

Who the player faces, without taking room from the board (Story 8.3, RI-36, UX-DR-I4).

- `RivalView` is the view type a client fills in: `{ kind: 'bot', name, difficulty,
  description?, avatar? }` or `{ kind: 'human', name, avatarUrl?, history?, action? }`. A bot
  comes from the engine's catalog with `botRivalView(getBotById(id), displayName?)`; the
  client composes nothing. A bot's `avatar` is an emoji or a picture's address.
  `history` is how it went before against a human, already translated by the client:
  `short` takes the place of the kind on the card and `text` goes in the dialog, where its
  two lines are kept from the start. Pass a `text` while it is being read, too.
- Pass the same `rival` to `MatchPanel` and `CompactScoreboard`. `GameLayout` decides
  where it goes (`layout.rivalCard`, `data-rival-card`):
  - a `RivalCard` above the panel, between the scoreboard and the actions beside the
    board, or under the board when stacked, where the board's square takes its height;
  - on a phone-sized container (width ≤ 600 or height ≤ 440, either orientation), or
    beside a board whose column has no room for it, no card: the scoreboard's «Rival»
    becomes «Rival ⓘ», a 44 × 44 button. The card never shrinks a board beside it.
    The CrazyGames desktop frames (821 × 462, 800 × 450) keep the card.
- Card and button open the same `RivalDialog`, rendered on `document.body`: kind («Bot ·
  Principiante» or «Duelo en línea»), the whole name (`dir="auto"`, wrapped anywhere)
  and the bot's description. No trophies or human figures for a bot. Escape, its button
  or a press outside close it and give the focus back to the card or the button, even
  when a click did not focus it (Safari). It stays open when a resize swaps the card
  for the button, closes when a goal is scored, and touches nothing of the match.
- The card has one height (48 px): the name truncates there (full name in its `title`
  and in the dialog). A blank name reads «Rival». Its accessible name starts with the
  visible text: «Canterano · Bot · Principiante · Ver ficha».
- `useDialogA11y` takes `returnFocus`, and its dialogs stack: only the last one opened
  answers Tab and Escape. `isModalOpen()` tells other Escape listeners to stand aside.

- A human's `action` (`{ label, onClick }`) is one thing to do about them, like resigning a
  duel: last in the dialog, apart from its close button, in the danger colour. Pressing it
  closes the dialog and then calls `onClick`: the host asks with `ConfirmDialog`, which gets
  the focus and gives it back to the card.

New `game` keys: `rivalCard.viewCard`, `rivalCard.viewData`, `rivalCard.kind.bot`
(`{level}`), `rivalCard.kind.human`, `rivalCard.close` and
`rivalCard.level.{beginner,intermediate,advanced,expert,legendary}` (every difficulty the
engine's catalog uses: a new one fails to compile in `i18n/index.tsx`).

### Selection, ball and destinations (0.11.0)

Story 8.4 (RI-37, UX-DR-I8):

- `SelectedPieceDetail` says the selection and the ball in one message: the selected
  piece and its square, then «Lleva el balón» when it carries it, or where the ball is
  («Balón: Dama · E6», «Balón suelto · C7»), also with nothing selected. It says in
  words what the piece used this turn («Ya se movió», «Ya pasó»). `MatchPanel` no
  longer shows `BallHolderChip` above it; the chip, still used by the board's toolbar,
  now gives the holder's square.
- Destinations come from the engine (`getValidMoves`, `getValidPasses`), only for the
  side to move; any other square does nothing. The store drops the selection and the
  move/pass mode when the turn passes (`endTurn`, or a board of the other turn).
- A square that allows both asks: a group of two 44 px buttons, «Desplazar M» and
  «Pasar P» (`aria-keyshortcuts`), announced to screen readers. The same by touch,
  click or keyboard (Enter, then M or P); a mode chosen in the panel applies without
  asking.

New `game` keys: `selectedPiece.alreadyPassed`, `selectedPiece.ballAt` (`{piece}`,
`{square}`), `selectedPiece.ballLoose` (`{square}`) and `square.chooseIntent`
(`{square}`).

### A pass already used (0.11.0)

Story 8.6 (RI-38): a piece of the player's that already passed (or shot) this turn
is offered no pass, and the board says why when that piece has the ball again, which
is when the player expects to pass.

- On selection, a bubble next to the piece, inside the pitch and in every layout
  (compact included), says «Ya has pasado con esta pieza en este turno: no puede
  volver a pasar», or, when it moved too, «Ya has pasado y movido con esta pieza.
  Elige otra pieza o termina el turno». It lets clicks through and leaves after four
  seconds, so the moves the piece still has show again. A live region says the same.
- Its square's accessible name adds «pase ya usado», for every piece that passed,
  with the ball or without it.
- Trying to pass with it says it again, the same words by every route: the panel's
  Pass (focusable, `aria-disabled`, by pointer, touch or keyboard) and the P key on
  the board (a key held down says it once). Nothing else happens: the board is not
  changed and no AP is spent. A passer without the ball keeps a plain disabled Pass.
- Store: `passUsedNudge` counts those tries and `nudgePassUsed()` adds one.

New `game` keys: `passUsed.passed`, `passUsed.passedAndMoved` and `square.passUsed`.

### Match notices (0.11.0)

Story 8.7 (RI-39): an event that changes the turn or binds the next one is told next to
the turn, in words, not by a floating banner.

- `deriveMatchNotice(prev, next)` reads two boards and returns the event between them:
  `interception` (which piece cut the pass, on which square; the turn changes),
  `offside` (who committed it, from which square; the rival king gets the ball),
  `kingMustPass` (said only as that side's turn begins with its king on the ball) or
  `kingReleased` (the king did not pass in time and let the ball go; a king that passed
  on its last AP is not one). Ordinary moves give `null`.
- `useMatchNotice()` keeps the notice of the store board until the next action: the
  player's own, a board set from scratch, or the turn changing hands
  (`isNextAction`, `isTurnChange`). The rival's actions within its turn, set from
  outside (the bot's turn step by step, a duel's moves), do not end it: the notice says
  why it is the rival's turn while the rival plays it. A selection, a move/pass mode,
  time or an echo of the same board do not end it either.
- `MatchPanel` shows it in the card slot while nothing is selected (`MatchNoticeCard`:
  «Dama · E7» and the sentence); in the compact layout, or with a piece selected, in the
  `TurnStatus` row (`turn-notice`, two lines at most; an error in that row wins). One
  polite `role="status"` region (`match-notice-status`) announces it once; focus does
  not move and nothing asks for confirmation. The rival's actions region leaves
  interceptions and offsides to it, so they are not heard twice.
- `describeMatchNotice(notice, t, userSide, rivalName)` picks the `mine` or `rival`
  sentence; with no user side (a spectator) it uses the `rival` ones.
- `EventToast` keeps goal and tackle only: interception and offside are the notice's
  (goal goes too in Story 8.8, below).

New `game` keys: `notice.{interception,offside,kingMustPass,kingReleased}.{mine,rival}`
(`{name}`, `{square}`, and `{piece}` for an interception, in lower case). Gone:
`eventToast.interception` and `eventToast.offside`.

### The kick-off after a goal (0.11.0)

Story 8.8 (RI-41): after a goal that does not end the match, the panel says who scored
and who kicks off, and the history keeps it, with nothing to confirm.

- `deriveMatchNotice` gives `kickoff` when the score goes up and the board is in its
  kick-off turn (`isKickoffTurn`: `resolveGoal` starts the turn count again at 1), also
  when the kicking side's first actions arrive with it: «Gol del rival. Sacas tú con tu
  dama en E6.» / «¡Gol tuyo! Saca Canterano.». It lasts like any notice; an echo of the
  kick-off board does not say it again. A goal that ends the match gives none: the host
  shows the result.
- The open history starts the period with `describeKickoff(board, t, userSide,
  rivalName)` as its first row (`MoveHistory` `periodLabel`), and the folded history
  says it while the period has no entry: «Gol del rival (0 − 1). Sacas tú.». The side
  that kicked off comes from the turn count (`kickoffSide`), so an End turn with no
  action does not swap it.
- `TurnStatus` says «Tu turno · Saque» (`turnStatus.yoursKickoff`) to the side that
  kicks off, during its kick-off turn.
- `EventToast` keeps the tackle only: the host's goal announcement says who scored.

New `game` keys: `notice.kickoff.{mine,rival}` (`{name}`, `{square}`),
`history.kickoff.{mine,rival}` (`{name}`, `{score}`) and `turnStatus.yoursKickoff`.
Gone: `history.afterGoal` and `eventToast.goal`.

A goal's own board (`lastMove.type === 'goal'`: its celebration, or the result when it
decides the match) tells no kick-off: `isKickoffTurn` and `hasKickoffPeriod` leave it out,
so a deciding goal scored on a kick-off turn says nothing about a kick-off to come.
`isGoalBoard` tells that board.

### Ending the turn with points left (0.11.0)

Story 8.9 (RI-42, UX-DR-I11). With action points left, End turn opens a
`ConfirmDialog` from the panel, in a portal on `document.body`:

- it says how many are lost: `endTurnDialog.remaining.one` for one point,
  `endTurnDialog.remaining.other` (`{n}`) for more;
- «keep playing» (`endTurnDialog.keepPlaying`) comes first, takes the focus and is the
  primary button (`safeDefault`); `endTurnDialog.confirm` ends the turn and calls
  `onEndTurn`;
- Escape, a press outside or «keep playing» close it with nothing changed, and the
  focus goes back to End turn (`returnFocus`, also when a click did not focus it);
- a new turn closes it, and so does a board that jumps to a later turn of the player's
  (the question belongs to its moment: side, turn number and score);
- the second press of a double click on End turn does not close it, and a held Enter
  does not make it flicker.

With no points left the turn has already passed on its own: no question. The hosts no
longer confirm themselves; the panel asks at one point too, which the hosts' «2 or
more» rule let go silently.

`ConfirmDialog` gains `eyebrow` (a short line above the title), `safeDefault` (the
cancel button is the primary one) and `returnFocus`. New `game` keys:
`endTurnDialog.{eyebrow,title,keepPlaying,confirm}` and
`endTurnDialog.remaining.{one,other}`.

### Match context (0.11.0)

`MatchPanel` takes an optional `context` (Story 8.12): one line under the first row that
says what kind of match this is and its state, e.g. «Entrenamiento guardado · Blancas ·
Primero a 3 · 5 PA por turno · Guardado». It is one fixed-height line (`h-5`, no wrap)
whatever it says, so the panel keeps its height. Without it, no row is drawn.

### Retired in 0.11.0

`Scoreboard`, `MiniScoreboard`, `PlayerIdentity`, `TurnBanner`, `ActionPoints`,
`GameControls` and `MobileHistory` are gone: `CompactScoreboard`, `TurnStatus` and
`MatchPanel` replace them (Stories 8.1 and 8.2), and no client used them any more. The
`game` keys only they read leave `GAME_I18N_KEYS`: `endTurnConfirm`,
`endTurnConfirmDescription`, `endTurnConfirmYes`, `endTurnKeepPlaying` (the panel asks
with its own `endTurnDialog.*` keys), `history.close`, `scoreAriaLabel`, `waitingRival` and `yourTurn`.

## Store: authority and the local move event

`useGameStore` rejects every action (`movePiece`, `passBall`, `endTurn`) until the client
declares who decides the match. `reset()` clears it again, so a new match cannot be played
on before its owner is set:

```ts
const store = useGameStore.getState()
store.reset()
store.setBoardState(initialBoard)   // a board from outside: origin 'projection'
store.setAuthority('local')         // guest training, the CrazyGames SPA, own moves in a duel
store.setAuthority(null)            // taken back: nothing plays, by any path, until it is set again
```

Save the player's moves from `onLocalMoveAccepted`, not from every `boardState` change.
The bot's replay frames and a rival's moves also change `boardState` (through
`setBoardState`), and must not be stored as the player's own:

```ts
useEffect(() => onLocalMoveAccepted(({ action, previous, boardState }) => save(boardState)), [])
```

`lastChangeOrigin` says where the current board came from: `local`, `projection` or `reset`.
A listener that throws does not stop the others; its error is reported on its own.

`'local'` authority does not say which side is local: the store accepts an action from the
side on turn. The client offers actions only on the player's turn, and a save listener that
must be sure checks `previous.turn` against the player's side.
`resetTurn` is gone (0.11.0). It reset the turn by hand and missed the pass already used, so
the engine's `applyEndTurn` is the only turn reset.

## Bot turn

`useBotTurn` owns a bot's turn end to end — entry gates (turn, pending goal, match over),
timed replay, cancellation on unmount, and error + retry. The app only says where the
turn comes from, so the same hook serves a local search and a server call:

```tsx
import { useBotTurn } from '@scriptonita/chess-football-ui'
import { playBotTurn } from '@scriptonita/chess-football-engine'

const { phase, error, retry } = useBotTurn({
  boardState, botSide,
  getTurn: (board, side) => playBotTurn(bot, board, side),       // local
  // getTurn: (board) => fetch('/api/turn', …).then(r => r.json()), // server
  onApplyState: setBoardState,
  matchOver: !!matchResult,
  goalPending: !!goalScored,
})
```

Pacing is fixed in one place: `BOT_TURN_START_DELAY_MS` (400) before the first action,
`BOT_TURN_STEP_MS` (900) between actions and `BOT_TURN_SETTLE_MS` (500) for the last one to
land. The closing end-of-turn state takes no step of its own, so a full 5-AP turn lasts 4.5 s.

The turn is played on the board, never skipped (0.11.0, Story 8.5, RI-39):

- `skip` is gone. Neither a tap, a click nor a key hurries the bot: hosts drop their
  `onClickCapture` and their «skip» action.
- `phase` says where the turn is: `thinking` while it is computed (the board keeps the
  last position; say «El rival está pensando…»), `playing` while its states are shown
  (the turn row's own «Turno del rival · n»), `idle` otherwise. `botThinking` is
  `phase !== 'idle'`.
- `onTurnReceived(turn)` is called once the turn has arrived, before it is played: a
  host that keeps the board (the web's guest) can keep what it ends on at once.
- Every state the provider returned is applied once, in order; the last one is the
  authority's. With a goal, that is the board before `resolveGoal`: the kickoff is the
  host's own, later frame.
- A hidden tab holds the sequence before its next state, the first one included; a
  step that ends while hidden starts again when the tab shows. The player comes back
  to the action they left, never to the result.
- Under reduced motion each position is shown without interpolation (`MotionConfig`
  `reducedMotion="user"`), with the same pacing.
- The board's own trail of a rival turn (origin and destination, step by step) now
  replays only actions that reached it together, never the ones it already showed.

The replay is `useStatePlayer(onApplyState)`, exported on its own for any sequence of
engine states (a rival's moves received online, Story 12.4): `play(states, {
closedByEndTurn, stepMs, settleMs })` resolves true once the last state is applied, false
if cancelled (`cancel`, another `play`, unmount); `playing` says it is running. It only
applies what it is given, so its last frame is the authority's (`sameBoardState` from the
engine, 0.8.3, is the equality to check it with).

Removing `skip` changes the package's contract. It rides in 0.11.0, which is not yet
published and already removes other exports (AD-12: a 0.x minor may break).

## First-match hints

`<GameHints userSide seen onSeen />` shows one dismissible sentence the first time each
situation happens (`GAME_HINT_IDS`: last action point, what an action costs, holding the
ball, selecting a piece, finding the piece with the ball, first turn). The texts are
`hints.*` keys of `GAME_I18N_KEYS`. The app decides when to mount it and where `seen` is
stored.

Since 0.11.0 (Story 8.11):

- `ballHolder` opens the first turn: it names the piece with the ball and its square
  (`{piece}`, `{square}`), and the board marks that square (`hint-marker`), because the
  ball covers the piece's symbol. The mark takes no click. `GameHints` sets it through
  the store (`hintAt`, `setHintAt`) and clears it when the hint moves on or unmounts.
- `actionPoints` comes after the first action of a turn, while nothing is selected (a
  selection's own hint goes first): an action costs one point, and `{count}` are left.
- `start` (the objective) only shows while the player has no ball to be pointed at:
  `ballHolder` already says it.
- `placement="auto"`: the hint takes the board's top or bottom edge, whichever covers fewer
  of the player's playable squares (`data-playable` on the cells: `piece` or `target`,
  a destination counting double). Where both edges hold one, the box lets taps through to
  the board (only the close button takes them) and turns translucent. The host then
  positions only the sides (`absolute inset-x-2`). It is measured again on every board,
  selection, text or resize.
- The live region is rendered one pass before its first words, so they are announced.
- The board's mark is white with a dark halo: it reads on every pitch green and is not
  the selection ring. Mount one `GameHints` per board: it owns `hintAt`.
- New keys: `hints.ballHolder`, `hints.actionPoints`. A `seen` list from an earlier version
  still works: the new hints are simply not in it yet.

## Forgiving taps

`<GameBoard forgivingTaps />` resolves a touch on an empty square that borders exactly one
legal target to that target. Opt-in, touch only, never when the tap is ambiguous.

## Championship (0.11.0)

The view contract of the sixteen-player championship. Each app keeps its own save and
serializes it to `TournamentView`: the sixteen `slots` (the player, a bot by its engine id
or a fictional team), the `results` of each round in bracket order, the player's
`currentRound` and the `status`. Ids from before the engine's roster are translated with
the engine's `LEGACY_BOT_ID_MAP` while serializing.

- `nextTournamentMatch(view)`: the round to play now and its rival, or null when the
  player is out or has won.
- `tournamentPath(view)`: the player's match in each round, with its state and score.
- `tournamentRound(view, round)`: every match of a round, in bracket order.

Pairings are derived from the results, never stored. Who plays after the player's current
round, and how it ended, comes back as null even if the app already filled it in: apps
must not reveal a future rival from their own data. In the current round the pairings show,
but no result does until the player has played their own match: the winner of the match next
to theirs is their next rival. An eliminated player sees only their own result, in case they
can retry the round; the app sets `eliminationIsFinal: true` when they cannot, and the rest
shows. A result that contradicts where the player stands is left out.

`<TournamentBracket view playerName botName? drawing? />` shows it one round at a time, open
on the player's:

- Four toggle buttons (`aria-pressed`) pick the round; a focusable region, named after it,
  holds its matches. Two columns at most, so each row holds the matches whose winners meet.
- The player's match says so in words («Tu partido») and tells how it stands; who went
  through carries a tick and a text for screen readers. Nothing depends on colour alone.
- A round after the player's shows its matches undecided, with the place they would take.
- `botName` gives the app's own name for a bot id (default: the engine's). `drawing` brings
  the first round in match by match, with no buttons.
- It needs a `GameI18nProvider`. The way in and out of the bracket is the app's.

The eleven fictional teams are the package's (`TOURNAMENT_TEAMS`, `TOURNAMENT_TEAM_IDS`,
`TournamentTeamId`); their names are `game` keys, so each app has them in its catalogs.

New `game` keys: `bracket.{currentRound,lost,match,next,roundsLabel,through,toBePlayed,
undecided,waiting,won,yourMatch,yourPlace}` (`match` takes `{n}`),
`bracket.rounds.{round16,quarter,semi,final}` and `bracket.teams.{f1…f11}`.

## Peer dependencies

`react`, `react-dom`, `framer-motion`, `lucide-react`.

## Scripts

- `npm run build` — bundle ESM + CJS + `.d.ts` with tsup.
- `npm run typecheck` — `tsc --noEmit`.
