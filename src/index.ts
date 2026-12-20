// ── Game components ───────────────────────────────────────────────────────────
export { default as GameBoard } from './components/game/game-board'
export { default as GamePiece } from './components/game/game-piece'
export { Football } from './components/game/football'
export { default as Scoreboard } from './components/game/scoreboard'
export { MiniScoreboard } from './components/game/mini-scoreboard'
export { default as GameControls } from './components/game/game-controls'
export { SelectedPieceDetail } from './components/game/selected-piece-detail'
export { MoveHistory } from './components/game/move-history'
export { StaticGameBoard } from './components/game/static-game-board'
export { PlayerIdentity } from './components/game/player-identity'
export { GrassOverlay, PitchMarkings, PitchSurface, pitchSquareClass, isGoalAreaSquare, GOAL_AREA_SHADE_CLASS, PITCH_COLS, PITCH_ROWS } from './components/game/pitch'
export { TurnBanner } from './components/game/turn-banner'
export { EventToast } from './components/game/event-toast'
export { MobileHistory } from './components/game/mobile-history'
export { BallHolderChip } from './components/game/ball-holder-chip'
export { KeyboardShortcutsList, KeyboardShortcutsButton } from './components/game/keyboard-shortcuts'
export { GameHints, GAME_HINT_IDS, type GameHintId } from './components/game/game-hints'

// ── Board layout (Story 8.1) ──────────────────────────────────────────────────
// The package measures the client's container and lays out the scoreboard, the
// board and the panel; the client only gives it a box (safe areas already removed).
export { GameLayout, useGameLayout } from './components/game/game-layout'
export { CompactScoreboard } from './components/game/compact-scoreboard'
export { TurnStatus } from './components/game/turn-status'
export { MatchPanel, describeHistoryEntry, type MatchPanelProps, type MatchPanelAction } from './components/game/match-panel'
export {
  computeGameLayout, boardSize, cellFor,
  type GameLayoutResult, type LayoutMode, type LayoutInput, type BoardChrome,
} from './lib/board-layout'

// ── Bot turn ──────────────────────────────────────────────────────────────────
// One implementation of the bot's turn for every app: gates, timed replay,
// cancellation, error + retry, skip. The app only supplies where the turn comes
// from (the engine's `playBotTurn` locally, or a fetch to its own server).
export {
  useBotTurn, BOT_TURN_START_DELAY_MS, BOT_TURN_STEP_MS, BOT_TURN_SETTLE_MS,
  type UseBotTurnOptions, type UseBotTurnResult, type BotTurnPlayback,
} from './hooks/use-bot-turn'

// ── UI primitives ─────────────────────────────────────────────────────────────
export { ActionPoints } from './components/action-points'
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
export { useDialogA11y } from './lib/use-dialog-a11y'
