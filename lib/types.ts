export type MatchState = "pre" | "in" | "post" | "other";

export type SportId = "football" | "basketball" | "esports" | "tennis" | "baseball" | "volleyball" | "table_tennis" | "badminton";

export interface PeriodScore {
  label: string;
  home: number | null;
  away: number | null;
}

export interface StatLine {
  label: string;
  home: string;
  away: string;
}

export type OddsFormat = "HK" | "MY" | "EU";

export type RefreshInterval = 10 | 15 | 30 | 60;

export interface TeamSide {
  id: string;
  name: string;
  nameZh: string;
  shortName: string;
  abbr: string;
  logo: string;
  score: number | null;
  corners: number | null;
  yellow: number;
  red: number;
  rank?: number | null;
}

export interface MatchEvent {
  minute: string;
  type: "goal" | "penalty" | "own-goal" | "yellow" | "red" | "sub" | "corner" | "other";
  teamId: string;
  player: string;
  text: string;
  scoring: boolean;
  assist?: string;
  playerOff?: string;
  playerOn?: string;
  playerId?: string;
  playerOnId?: string;
  playerOffId?: string;
  jersey?: string;
  unnamed?: boolean;
}

export interface MatchStats {
  possession: [number | null, number | null];
  shots: [number | null, number | null];
  shotsOnTarget: [number | null, number | null];
  corners: [number | null, number | null];
  fouls: [number | null, number | null];
  attacks?: [number | null, number | null];
  danger?: [number | null, number | null];
  halves?: {
    first: Omit<MatchStats, "halves"> | null;
    second: Omit<MatchStats, "halves"> | null;
  } | null;
}

export interface ReferenceLine {
  source: string;
  handicap: number | null;
  handicapLabel: string;
  overUnder: number | null;
  overUnderLabel: string;
  homeOddsEu: number | null;
  awayOddsEu: number | null;
  overOddsEu: number | null;
  underOddsEu: number | null;
}

export interface SideQuote {
  line: number | null;
  leftEu: number | null;
  rightEu: number | null;
}

export interface MoneyQuote {
  homeEu: number | null;
  drawEu: number | null;
  awayEu: number | null;
}

export type OddsBookId = "crown-bet365" | "bet365" | "sbobet" | "188bet" | "macauslot";

export type MarketFreshness = "current" | "suspended" | "stale";

export interface MarketBook {
  source: "crown" | "bet365" | "sbobet" | "188bet" | "macauslot" | "api-football" | "espn";
  sourceLabel: string;
  provider: string;
  ahOpen: SideQuote | null;
  ahLive: SideQuote | null;
  ouOpen: SideQuote | null;
  ouLive: SideQuote | null;
  mlOpen: MoneyQuote | null;
  mlLive: MoneyQuote | null;
  cornerOpen: SideQuote | null;
  cornerLive: SideQuote | null;
  cornerKind?: "ah" | "ou";
  /** Source add_time, in unix milliseconds, for the latest quote of each market. */
  ahUpdatedAt?: number | null;
  ouUpdatedAt?: number | null;
  mlUpdatedAt?: number | null;
  cornerUpdatedAt?: number | null;
  ahFreshness?: MarketFreshness | null;
  ouFreshness?: MarketFreshness | null;
  mlFreshness?: MarketFreshness | null;
  cornerFreshness?: MarketFreshness | null;
}

export interface OddsHistoryPoint {
  at: number;
  minute: string;
  scoreHome: number | null;
  scoreAway: number | null;
  ahLine: number | null;
  ahHome: number | null;
  ahAway: number | null;
  ouLine: number | null;
  ouOver: number | null;
  ouUnder: number | null;
  mlHome: number | null;
  mlDraw: number | null;
  mlAway: number | null;
}

export interface Match {
  id: string;
  leagueId: string;
  leagueSlug: string;
  leagueName: string;
  leagueNameZh: string;
  leagueColor: string;
  kickoff: string;
  kickoffTime: string;
  singaporeDate: string;
  state: MatchState;
  statusText: string;
  minute: string;
  clockSeconds: number | null;
  clockSyncedAt?: number | null;
  timerRunning?: boolean;
  period: number;
  home: TeamSide;
  away: TeamSide;
  htHome: number | null;
  htAway: number | null;
  finishKind?: "aet" | "ap";
  regularHome?: number | null;
  regularAway?: number | null;
  extraHome?: number | null;
  extraAway?: number | null;
  penaltyHome?: number | null;
  penaltyAway?: number | null;
  penaltyKicks?: { home: Array<"scored" | "missed">; away: Array<"scored" | "missed"> } | null;
  venue: string;
  venueCity?: string;
  events: MatchEvent[];
  stats: MatchStats | null;
  corners?: { home: number; away: number } | null;
  yellowCards?: { home: number; away: number };
  redCards?: { home: number; away: number };
  referenceLine: ReferenceLine | null;
  market?: MarketBook | null;
  betsEventId?: string;
  hasLiveOdds?: boolean;
  demo?: boolean;
  sport?: SportId;
  periods?: PeriodScore[];
  statLines?: StatLine[];
  gameSlug?: string;
  compId?: string;
  stageCcd?: string;
  stageScd?: string;
}

export interface StandingCompare {
  nameZh: string;
  rank: number | null;
  played: number | null;
  win: number | null;
  draw: number | null;
  loss: number | null;
  goalsFor: number | null;
  goalsAgainst: number | null;
  points: number | null;
}

export interface HistoryMatch {
  eventId?: string;
  date: string;
  competition: string;
  homeZh: string;
  awayZh: string;
  homeScore: number;
  awayScore: number;
  htHome?: number | null;
  htAway?: number | null;
  result?: "胜" | "平" | "负";
  handicap?: number | null;
  overUnder?: number | null;
  homeId?: string;
  awayId?: string;
  homeName?: string;
  awayName?: string;
}

export interface TeamForm {
  nameZh: string;
  results: Array<"胜" | "平" | "负">;
  matches: HistoryMatch[];
  wins: number;
  draws: number;
  losses: number;
  over25: number;
}

export interface MatchAnalysis {
  standings: { home: StandingCompare; away: StandingCompare } | null;
  h2h: HistoryMatch[];
  h2hSummary: {
    homeWins: number;
    draws: number;
    awayWins: number;
    avgGoals: number;
    over25Rate: number;
    bttsRate: number;
    played: number;
    over25: number;
    btts: number;
    htPlayed: number;
    htGoals: number;
  } | null;
  formHome: TeamForm | null;
  formAway: TeamForm | null;
}

export interface LineupPlayer {
  name: string;
  jersey: string;
  starter: boolean;
  position: string;
  fp?: string;
  photo?: string;
  subMinute?: string;
  id?: string;
  aid?: string;
  captain?: boolean;
}

export interface ChatMessage {
  id: string;
  matchId: string;
  nickname: string;
  text: string;
  createdAt: string;
  kind?: "text" | "gift";
  giftId?: string;
  giftQty?: number;
  giftTarget?: "all" | "home" | "away";
}

export interface InjuryItem {
  name: string;
  nameZh: string;
  position: string;
  reason: string;
  kind: "injury" | "suspension" | "doubtful";
  returnText: string;
}

export interface ScorerItem {
  name: string;
  nameZh: string;
  team: string;
  teamZh: string;
  goals: number;
}

export interface MatchIntel {
  home: InjuryItem[];
  away: InjuryItem[];
  scorers: ScorerItem[];
  source: string;
}

export interface MatchDetail extends Match {
  commentary: string[];
  analysis?: MatchAnalysis | null;
  analysisPending?: boolean;
  intel?: MatchIntel | null;
  lineups?: {
    homeFormation: string;
    awayFormation: string;
    home: LineupPlayer[];
    away: LineupPlayer[];
  };
}

export interface ScoreboardPayload {
  ok: boolean;
  source: string;
  sourceLabel: string;
  date: string;
  timezone: string;
  fetchedAt: string;
  generatedAt?: string;
  cached: boolean;
  stale?: boolean;
  liveCount: number;
  matches: Match[];
  warning?: string;
  error?: string;
  sport?: SportId;
  unlockHint?: string;
}

export interface CrownTrack {
  matchId: string;
  ahLine: string;
  ahHomeOdds: string;
  ahAwayOdds: string;
  ouLine: string;
  ouOverOdds: string;
  ouUnderOdds: string;
  initialAhLine: string;
  initialOuLine: string;
  updatedAt: string;
}

export interface AlertRule {
  id: string;
  matchId: string;
  goal: boolean;
  halfTime: boolean;
  minuteFrom: number | null;
  minuteTo: number | null;
  scoreHome: number | null;
  scoreAway: number | null;
  enabled: boolean;
}

export type WatchResult = "pending" | "win" | "lose" | "half-win" | "half-lose" | "push";

export interface WatchEntry {
  id: string;
  matchId: string;
  matchLabel: string;
  market: string;
  odds: string;
  stake: string;
  result: WatchResult;
  note: string;
  createdAt: string;
}

export interface AppSettings {
  refreshSec: RefreshInterval;
  sound: boolean;
  notifications: boolean;
  oddsFormat: OddsFormat;
  demoMode: boolean;
  provider: "auto" | "espn" | "api-football" | "custom";
  apiFootballKey: string;
  apiSportsKey: string;
  pandascoreKey: string;
  betsapiToken: string;
  customJsonUrl: string;
  installDismissed: boolean;
  theme: "light" | "dark";
  goalSound: boolean;
  goalPopup: boolean;
  redSound: boolean;
  redPopup: boolean;
  cornerPopup: boolean;
  pinStars: boolean;
  alertsOnlyStars: boolean;
  alertMode: "all" | "stars" | "major" | "mute";
  showYellow: boolean;
  showRank: boolean;
  oddsBook: OddsBookId;
  keepAwake: boolean;
}

export interface LiveTick {
  id: string;
  homeName: string;
  awayName: string;
  homeNameZh?: string;
  awayNameZh?: string;
  homeScore: number | null;
  awayScore: number | null;
  minute: string;
  statusText: string;
  state: MatchState;
  homeYellow: number;
  awayYellow: number;
  homeRed: number;
  awayRed: number;
  homeCorners: number | null;
  awayCorners: number | null;
  clockSeconds?: number | null;
  clockSyncedAt?: number | null;
  timerRunning?: boolean;
  period?: number;
  kickoff?: string;
}

export type PanluAhResult = "赢" | "走" | "输";
export type PanluOuResult = "大" | "走" | "小";

export interface PanluMatchRow {
  eventId?: string;
  date: string;
  competition: string;
  homeZh: string;
  awayZh: string;
  homeScore: number;
  awayScore: number;
  isHome: boolean;
  ahLine: number | null;
  ahResult: PanluAhResult | null;
  ouLine: number | null;
  ouResult: PanluOuResult | null;
  source?: string;
}

export interface PanluTeamSummary {
  nameZh: string;
  sampleCount: number;
  ahChips: PanluAhResult[];
  ouChips: PanluOuResult[];
  ahWin: number;
  ahPush: number;
  ahLoss: number;
  ahWinRate: number | null;
  ouOver: number;
  ouPush: number;
  ouUnder: number;
  ouOverRate: number | null;
  source: string;
  matches: PanluMatchRow[];
}

export interface PanluPayload {
  matchId: string;
  source: string;
  home: PanluTeamSummary | null;
  away: PanluTeamSummary | null;
}
