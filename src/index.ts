// ── Game components ───────────────────────────────────────────────────────────
export { default as GameBoard } from './components/game/game-board'
export { default as GamePiece } from './components/game/game-piece'
export { Football, BallOnSquare } from './components/game/football'
export { SelectedPieceDetail } from './components/game/selected-piece-detail'
export { MoveHistory } from './components/game/move-history'
export { StaticGameBoard } from './components/game/static-game-board'
export { GrassOverlay, PitchMarkings, PitchSurface, pitchSquareClass, isGoalAreaSquare, GOAL_AREA_SHADE_CLASS, PITCH_COLS, PITCH_ROWS } from './components/game/pitch'
export { EventToast } from './components/game/event-toast'
export { BallHolderChip } from './components/game/ball-holder-chip'
export { KeyboardShortcutsList, KeyboardShortcutsButton } from './components/game/keyboard-shortcuts'
export { GameHints, GAME_HINT_IDS, type GameHintId } from './components/game/game-hints'

// ── Board layout (Story 8.1) ──────────────────────────────────────────────────
// The package measures the client's container and lays out the scoreboard, the
// board and the panel; the client only gives it a box (safe areas already removed).
export { GameLayout, useGameLayout } from './components/game/game-layout'
export { CompactScoreboard } from './components/game/compact-scoreboard'
export { TurnStatus } from './components/game/turn-status'
export { MatchPanel, describeHistoryEntry, describeKickoff, type MatchPanelProps, type MatchPanelAction } from './components/game/match-panel'
export { RivalCard, RivalDialog, RivalInfoButton, botRivalView, type RivalView, type BotDifficulty } from './components/game/rival'
export {
  computeGameLayout, boardSize, cellFor,
  type GameLayoutResult, type LayoutMode, type LayoutInput, type BoardChrome,
} from './lib/board-layout'

// ── Bot turn ──────────────────────────────────────────────────────────────────
// One implementation of the bot's turn for every app: gates, timed replay,
// cancellation, error + retry; played on the board, never skipped. The app only
// supplies where the turn comes from (the engine's `playBotTurn` locally, or a
// fetch to its own server).
export {
  useBotTurn, BOT_TURN_START_DELAY_MS, BOT_TURN_STEP_MS, BOT_TURN_SETTLE_MS,
  type UseBotTurnOptions, type UseBotTurnResult, type BotTurnPlayback, type BotTurnPhase,
} from './hooks/use-bot-turn'
// The turn player under it, for any sequence of engine states (a rival's moves
// received online, Story 12.4).
export { useStatePlayer, type StatePlayer, type PlayStatesOptions } from './hooks/use-state-player'
export { useMatchNotice, describeMatchNotice } from './hooks/use-match-notice'
export { deriveMatchNotice, isKickoffTurn, isGoalBoard, hasKickoffPeriod, isNextAction, isTurnChange, kickoffSide, type MatchNotice, type MatchNoticeKind } from './lib/match-notice'

// ── Championship ──────────────────────────────────────────────────────────────
// The view contract: each app serializes its own save to it, and who meets whom and
// what may be revealed comes out of here, as does the bracket that shows it.
export { TournamentBracket, type TournamentBracketProps } from './components/tournament/tournament-bracket'
export { TOURNAMENT_TEAMS, TOURNAMENT_TEAM_IDS, type TournamentTeamId } from './lib/tournament-teams'
export {
  TOURNAMENT_ROUNDS, nextTournamentMatch, tournamentPath, tournamentRound,
  type TournamentView, type TournamentRound, type TournamentStatus, type TournamentParticipant,
  type TournamentResult, type TournamentMatch, type TournamentPathStep,
} from './lib/tournament-view'

// ── UI primitives ─────────────────────────────────────────────────────────────
export { Button, type ButtonProps } from './components/ui/button'
export { Avatar, AvatarImage, AvatarFallback } from './components/ui/avatar'
export { ConfirmDialog } from './components/ui/confirm-dialog'

// ── Store ─────────────────────────────────────────────────────────────────────
// Exported from the dedicated, framework-pure `./store` subpath instead — it must
// stay free of client-only React APIs so server code (e.g. Next.js route handlers
// calling getInitialBoardState) can import it without pulling in the client bundle.
// See ./store/use-game-store.

// ── Design-token contract ─────────────────────────────────────────────────────
// The visual counterpart to GAME_I18N_KEYS: a token the app fails to define
// makes the rule vanish silently. Assert it in each consumer.
export { REQUIRED_TOKENS, type RequiredToken } from './tokens'

// ── i18n injection ────────────────────────────────────────────────────────────
export { GameI18nProvider, useGameT, GAME_I18N_KEYS, type GameTranslator, type GameI18nKey } from './i18n'

// ── Utilities ─────────────────────────────────────────────────────────────────
export { cn } from './lib/utils'
// Apps render their own modals (end-of-match overlays, sheets). They get the
// same focus contract as the package's dialogs instead of reimplementing it —
// which is how those overlays ended up with no focus management at all.
export { useDialogA11y, isModalOpen } from './lib/use-dialog-a11y'
