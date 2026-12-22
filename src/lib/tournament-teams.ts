// The fictional teams that fill a championship's bracket. No one plays against them. Their
// names are texts (`game.bracket.teams.<id>`); only what is not a text lives here.

/** Each team's crest colour: part of who they are, as a kit is, not a colour of the theme. */
export const TOURNAMENT_TEAMS = {
    f1: { color: '#C0392B' },
    f2: { color: '#7F8C8D' },
    f3: { color: '#2980B9' },
    f4: { color: '#B7950B' },
    f5: { color: '#16A085' },
    f6: { color: '#922B21' },
    f7: { color: '#909497' },
    f8: { color: '#8E44AD' },
    f9: { color: '#34495E' },
    f10: { color: '#E67E22' },
    f11: { color: '#5DADE2' },
} as const

export type TournamentTeamId = keyof typeof TOURNAMENT_TEAMS

export const TOURNAMENT_TEAM_IDS = Object.keys(TOURNAMENT_TEAMS) as TournamentTeamId[]
