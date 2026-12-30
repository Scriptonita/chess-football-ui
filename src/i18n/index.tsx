import { createContext, useContext, type ReactNode } from 'react'
import { MotionConfig } from 'framer-motion'
import { SHORT_KEY, LONG_KEY, type PieceShortKey, type PieceLongKey, type MoveHistoryType, type BotPersona } from '@scriptonita/chess-football-engine'
import { TOURNAMENT_ROUNDS, type TournamentRound } from '../lib/tournament-view'
import { TOURNAMENT_TEAM_IDS, type TournamentTeamId } from '../lib/tournament-teams'

/**
 * A translator scoped to the `game` namespace: `t('yourTurn')`, `t('move')`, …
 * Each host app supplies one bound to its own i18n library:
 *   - Next.js (next-intl):   const t = useTranslations('game')
 *   - Vite (react-i18next):  (key) => t(`game.${key}`)
 */
export type GameTranslator = (key: string, values?: Record<string, unknown>) => string

/**
 * Static leaf keys the package's components read via `useGameT` with a literal `t('…')` call.
 * Keep in sync with those call sites — recipe:
 *   grep -rhoE "t\('[a-zA-Z0-9_.]+'" src/components | sed -E "s/t\('//;s/'//" | sort -u
 * (the dynamic `pieces.*` / `eventToast.*` families are derived separately below;
 * `hints.*` is read through a template literal in `game-hints.tsx`, one key per `GameHintId`).
 */
const STATIC_I18N_KEYS = [
  'actionPointsAriaLabel',
  'actionPointsShort',
  'back.verb',
  'ballHolder',
  'boardAriaLabel',
  'bracket.currentRound',
  'bracket.lost',
  'bracket.match',
  'bracket.next',
  'bracket.roundsLabel',
  'bracket.through',
  'bracket.toBePlayed',
  'bracket.undecided',
  'bracket.waiting',
  'bracket.won',
  'bracket.yourMatch',
  'bracket.yourPlace',
  'endTurn',
  'endTurnDialog.confirm',
  'endTurnDialog.eyebrow',
  'endTurnDialog.keepPlaying',
  'endTurnDialog.remaining.one',
  'endTurnDialog.remaining.other',
  'endTurnDialog.title',
  'hints.actionPoints',
  'hints.ballHolder',
  'hints.dismiss',
  'hints.hasBall',
  'hints.lastActionPoint',
  'hints.selectPiece',
  'hints.start',
  'history.empty',
  'history.goal',
  'history.interception',
  'history.kickoff.mine',
  'history.kickoff.rival',
  'history.move',
  'history.offside',
  'history.pass',
  'history.start',
  'history.tackle',
  'history.title',
  'history.turn',
  'history.viewAll',
  'move',
  'notice.interception.mine',
  'notice.interception.rival',
  'notice.kickoff.mine',
  'notice.kickoff.rival',
  'notice.kingMustPass.mine',
  'notice.kingMustPass.rival',
  'notice.kingReleased.mine',
  'notice.kingReleased.rival',
  'notice.offside.mine',
  'notice.offside.rival',
  'offsideWarning',
  'pass',
  'passUsed.passed',
  'passUsed.passedAndMoved',
  'panel.fold',
  'panel.open',
  'rivalCard.close',
  'rivalCard.kind.bot',
  'rivalCard.kind.human',
  'rivalCard.viewCard',
  'rivalCard.viewData',
  'scoreboard.firstTo',
  'scoreboard.rival',
  'scoreboard.summary',
  'scoreboard.you',
  'selectedPiece.alreadyMoved',
  'selectedPiece.alreadyPassed',
  'selectedPiece.alreadyMovedAndPassed',
  'selectedPiece.atSquare',
  'selectedPiece.ballAt',
  'selectedPiece.ballLoose',
  'selectedPiece.empty',
  'selectedPiece.hasBall',
  'shortcuts.arrows',
  'shortcuts.buttonLabel',
  'shortcuts.cancel',
  'shortcuts.move',
  'shortcuts.pass',
  'shortcuts.select',
  'shortcuts.title',
  'square.chooseIntent',
  'square.empty',
  'square.emptyWithBall',
  'square.moveOrPassTarget',
  'square.moveTarget',
  'square.passTarget',
  'square.passUsed',
  'square.piece',
  'square.pieceWithBall',
  'square.selected',
  'teamBlack',
  'teamWhite',
  'turnStatus.rival',
  'turnStatus.yours',
  'turnStatus.yoursKickoff',
] as const

/** `pieces.*` — one key per short and long piece label the engine exposes (move-history, selected-piece-detail). */
type PieceI18nKey = `pieces.${PieceShortKey | PieceLongKey}`
const PIECE_I18N_KEYS: PieceI18nKey[] = [...Object.values(SHORT_KEY), ...Object.values(LONG_KEY)].map(
  (label) => `pieces.${label}` as PieceI18nKey,
)

/** `eventToast.*` — one key per toastable event (see `ToastEvent` in `event-toast.tsx`). */
type EventToastI18nKey = `eventToast.${'tackle'}`
const EVENT_TOAST_I18N_KEYS: EventToastI18nKey[] = [
  'eventToast.tackle',
]

/**
 * `history.last.*` — the folded history's sentence, one per history entry type, told
 * from the player («Pasaste a E4») or the rival («Rookie pasó a E4») (`match-panel.tsx`).
 */
const HISTORY_TYPES = ['move', 'pass', 'tackle', 'goal', 'interception', 'offside'] as const satisfies readonly MoveHistoryType[]
// Every type the engine records has its sentence: a new one fails to compile here.
const HISTORY_TYPES_COVER_ENGINE: [Exclude<MoveHistoryType, (typeof HISTORY_TYPES)[number]>] extends [never] ? true : never = true
void HISTORY_TYPES_COVER_ENGINE
type HistoryLastI18nKey = `history.last.${'mine' | 'rival'}.${(typeof HISTORY_TYPES)[number]}`
const HISTORY_LAST_I18N_KEYS: HistoryLastI18nKey[] = (['mine', 'rival'] as const).flatMap(
  (who) => HISTORY_TYPES.map((type) => `history.last.${who}.${type}` as HistoryLastI18nKey),
)

/** `rivalCard.level.*` — one per bot difficulty the engine's catalog uses (`rival.tsx`). */
const RIVAL_LEVELS = ['beginner', 'intermediate', 'advanced', 'expert', 'legendary'] as const satisfies readonly BotPersona['difficulty'][]
const RIVAL_LEVELS_COVER_ENGINE: [Exclude<BotPersona['difficulty'], (typeof RIVAL_LEVELS)[number]>] extends [never] ? true : never = true
void RIVAL_LEVELS_COVER_ENGINE
type RivalLevelI18nKey = `rivalCard.level.${(typeof RIVAL_LEVELS)[number]}`
const RIVAL_LEVEL_I18N_KEYS: RivalLevelI18nKey[] = RIVAL_LEVELS.map((level) => `rivalCard.level.${level}` as RivalLevelI18nKey)

/** `bracket.rounds.*` and `bracket.teams.*` — the championship's rounds and its fictional teams (`tournament-bracket.tsx`). */
type BracketI18nKey = `bracket.rounds.${TournamentRound}` | `bracket.teams.${TournamentTeamId}`
const BRACKET_I18N_KEYS: BracketI18nKey[] = [
  ...TOURNAMENT_ROUNDS.map((round) => `bracket.rounds.${round}` as const),
  ...TOURNAMENT_TEAM_IDS.map((id) => `bracket.teams.${id}` as const),
]

/** Union of every `game`-namespace key the package reads. */
export type GameI18nKey = (typeof STATIC_I18N_KEYS)[number] | PieceI18nKey | EventToastI18nKey | HistoryLastI18nKey | RivalLevelI18nKey | BracketI18nKey

/**
 * Manifest of every `game`-namespace key the package's components read via `useGameT`.
 * Host apps use it to assert their translation catalogs cover the package (AD-4).
 * The `pieces.*` family is derived from the engine's `SHORT_KEY`/`LONG_KEY` so it can't
 * drift when a piece is added; static keys and `eventToast.*` are listed above.
 * No key names an automated-opponent brand — the roster owns opponent identity.
 */
export const GAME_I18N_KEYS: readonly GameI18nKey[] = [
  ...STATIC_I18N_KEYS,
  ...PIECE_I18N_KEYS,
  ...EVENT_TOAST_I18N_KEYS,
  ...HISTORY_LAST_I18N_KEYS,
  ...RIVAL_LEVEL_I18N_KEYS,
  ...BRACKET_I18N_KEYS,
]

/**
 * Identity fallback: renders the key itself when the host app has no catalog
 * entry for it. It shouts in development because a missing key is invisible in
 * production until a player screenshots `⚠ game.offsideWarning` on the pitch.
 * `GAME_I18N_KEYS` exists so a test catches this before a human does.
 */
const nodeEnv = (globalThis as { process?: { env?: { NODE_ENV?: string } } }).process?.env?.NODE_ENV

const fallback: GameTranslator = (key) => {
  if (nodeEnv && nodeEnv !== 'production') {
    console.warn(`[chess-football-ui] missing game i18n key: "${key}" (no GameI18nProvider?)`)
  }
  return key
}

const GameI18nContext = createContext<GameTranslator>(fallback)

export function GameI18nProvider({ t, children }: { t: GameTranslator; children: ReactNode }) {
  return (
    <GameI18nContext.Provider value={t}>
      <MotionConfig reducedMotion="user">
        {children}
      </MotionConfig>
    </GameI18nContext.Provider>
  )
}

/** Returns the `game`-scoped translator provided by the host app (identity fallback). */
export function useGameT(): GameTranslator {
  return useContext(GameI18nContext)
}
