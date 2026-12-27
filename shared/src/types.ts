export type GameMode = "FRIENDS" | "ONLINE";

export type PassDirection = "CLOCKWISE" | "ANTICLOCKWISE";

export type DeathColourRule = "REMOVE_COLOUR" | "LEAVE_AS_JUNK";

export type ImposterPickMode = "RANDOM" | "HOST_PICK";

export type QuickTradeDuration = 2 | 5 | 7;

export type RoomPhase =
  | "LOBBY"
  | "CREW_PICK_POWERUPS"
  | "IMPOSTER_PEEK"
  | "IMPOSTER_PICK_POWERUPS"
  | "PLAYING"
  | "ENDED";

export type PlayerRole = "HOST" | "CREWMATE" | "IMPOSTER";

export type CardColour =
  | "CRIMSON"
  | "COBALT"
  | "EMERALD"
  | "AMBER"
  | "VIOLET"
  | "CORAL"
  | "CYAN"
  | "ROSE"
  | "LIME";

export type CrewPowerUpType = "LIFE" | "CURSE" | "QUICK_TRADE";

export type ImposterPowerUpType =
  | "IMPENDING_DEATH"
  | "BLIND_OUT"
  | "CHANGE_CARDS"
  | "DUMPSTER_DIVE";

export type PowerUpType = CrewPowerUpType | ImposterPowerUpType;

export interface ColourCard {
  id: string;
  kind: "COLOUR";
  colour: CardColour;
}

export interface DumpsterCard {
  id: string;
  kind: "DUMPSTER";
}

export interface PowerUpCard {
  id: string;
  kind: "POWERUP";
  powerUp: PowerUpType;
}

export interface IncomingCardInfo {
  fromMemberId: string;
  fromNickname: string;
  colour?: CardColour;
  kind: "COLOUR" | "DUMPSTER";
  receivedAt: number;
}

export type ActiveAnimationType =
  | "NORMAL_KILL"
  | "LIFE_SAVE"
  | "CURSE_WAVE"
  | "QUICK_TRADE_OPEN"
  | "IMPENDING_DEATH"
  | "BLIND_OUT"
  | "CHANGE_CARDS";

export interface ActiveAnimation {
  id: string;
  type: ActiveAnimationType;
  startedAt: number;
  endsAt: number;
  targetMemberId?: string;
  targetNickname?: string;
  secondTargetMemberId?: string;
  secondTargetNickname?: string;
  label: string;
}

export interface DumpsterDiveState {
  phase: "INTRO_ZOOM" | "ACTIVE";
  targetMemberId: string;
  introEndsAt: number;
}

export type KillSequencePhase =
  | "WAITING_FOR_KILL"
  | "MARK_X"
  | "RESUME_COUNTDOWN";

export interface KillSequenceState {
  phase: KillSequencePhase;
  targetMemberId: string | null;
  targetNickname: string | null;
  savedByLife: boolean;
  phaseEndsAt: number | null;
  method: "NORMAL_KILL" | "IMPENDING_DEATH" | null;
}

export interface RoomSettings {
  mode: GameMode;
  passDirection: PassDirection;
  quickTradeSeconds: QuickTradeDuration;
  deathColourRule: DeathColourRule;
  imposterPickMode: ImposterPickMode;
  chosenImposterId: string | null;
  crewPowerUpLimitDelta: -1 | 0 | 1;
  imposterPowerUpLimitDelta: -1 | 0 | 1;
}

export interface RoomMember {
  id: string;
  token: string;
  nickname: string;
  seatIndex: number;
  isHost: boolean;
  isPlaying: boolean;
  isBot: boolean;
  connected: boolean;
  alive: boolean;
  role: PlayerRole | null;
  assignedColour: CardColour | null;
  colourCards: ColourCard[];
  dumpsterCards: DumpsterCard[];
  powerUps: PowerUpCard[];
  lastIncoming: IncomingCardInfo | null;
  /** Red border pulse after Quick Trade >N penalty */
  penaltyPulseUntil: number | null;
  /** Captured at moment of death for end-of-game recap */
  ownColourCountAtDeath: number | null;
  joinedAt: number;
  lastSeenAt: number;
}

export interface KillLogEntry {
  order: number;
  victimId: string;
  victimNickname: string;
  method: "NORMAL_KILL" | "IMPENDING_DEATH";
  elapsedMs: number;
  colour: CardColour | null;
  progressAtDeath: number;
  targetCount: number;
}

export interface PowerUpLogEntry {
  id: string;
  powerUp: PowerUpType;
  byMemberId: string;
  byNickname: string;
  role: PlayerRole;
  elapsedMs: number;
  targetNickname?: string;
  secondTargetNickname?: string;
}

export interface CrewProgressSummary {
  memberId: string;
  nickname: string;
  colour: CardColour | null;
  alive: boolean;
  progress: number;
  target: number;
}

export interface EndGameRecap {
  winner: "CREW" | "IMPOSTER";
  winReason: string | null;
  durationMs: number;
  imposterNickname: string;
  kills: KillLogEntry[];
  powerUpsUsed: PowerUpLogEntry[];
  crewProgress: CrewProgressSummary[];
}

export interface PowerUpLimits {
  crewmates: number;
  crewBase: number;
  crewLimit: number;
  imposterBase: number;
  imposterLimit: number;
}

export interface RoomState {
  code: string;
  phase: RoomPhase;
  settings: RoomSettings;
  members: RoomMember[];
  // Setup
  crewSelectedPowerUps: CrewPowerUpType[];
  imposterSelectedPowerUps: ImposterPowerUpType[];
  imposterPeekEndsAt: number | null;
  roundCrewCount: number;
  // Turn state
  currentTurnMemberId: string | null;
  turnDeadlineAt: number | null;
  lastPassNote: string | null;
  // Stage 3: Kill Countdown
  killRemainingMs: number;
  lastTickAt: number;
  // Stage 4: Active Power-Up states
  curseRemainingMs: number;
  quickTradeRemainingMs: number;
  quickTradeFlashEndsAt: number | null;
  dumpsterDive: DumpsterDiveState | null;
  killSequence: KillSequenceState | null;
  activeAnimation: ActiveAnimation | null;
  // Track which colours were removed on death (never leaked in LEAVE_AS_JUNK mode!)
  removedColours: CardColour[];
  // Upgrade 2 & 3: Rematch memory & end-of-game recap tracking
  previousImposterId: string | null;
  gameStartedAt: number | null;
  gameEndedAt: number | null;
  killLog: KillLogEntry[];
  powerUpLog: PowerUpLogEntry[];
  // Win state
  winner: "CREW" | "IMPOSTER" | null;
  winReason: string | null;
  createdAt: number;
  updatedAt: number;
  version: number;
}

export interface SpectatorMemberDetails {
  assignedColour: CardColour | null;
  ownColourCount: number;
  targetCount: number;
  colourCounts: Partial<Record<CardColour, number>>;
  powerUps: PowerUpType[];
}

export interface PublicMemberView {
  id: string;
  nickname: string;
  seatIndex: number;
  isHost: boolean;
  isPlaying: boolean;
  isBot: boolean;
  connected: boolean;
  alive: boolean;
  role: PlayerRole | null;
  colourCardCount: number;
  dumpsterCardCount: number;
  penaltyPulseActive: boolean;
  revealedColour?: CardColour | null;
  /** Strictly populated ONLY for eliminated Crewmate spectators during PLAYING */
  spectatorDetails?: SpectatorMemberDetails;
  /** Decision 1B: Strictly populated ONLY for Crewmates during the 1.5s Quick Trade flash peek */
  quickTradeFlashColour?: CardColour | null;
}

export interface SelfPrivateView {
  id: string;
  role: PlayerRole | null;
  alive: boolean;
  assignedColour: CardColour | null;
  colourCards: ColourCard[];
  dumpsterCards: DumpsterCard[];
  dumpsterCount: number;
  powerUps: PowerUpCard[];
  lastIncoming: IncomingCardInfo | null;
  isMyTurn: boolean;
  penaltyPulseActive: boolean;
}

export interface ClientRoomView {
  code: string;
  phase: RoomPhase;
  settings: RoomSettings;
  members: PublicMemberView[];
  selfId: string;
  self: SelfPrivateView;
  isRoomController: boolean;
  playingCount: number;
  crewmateCount: number;
  roundCrewCount: number;
  maxMembers: number;
  canStart: boolean;
  startBlockedReason: string | null;
  powerUpLimits: PowerUpLimits;
  devBotsEnabled: boolean;
  // Setup visibility (strict secrecy!)
  crewSelectedPowerUps: CrewPowerUpType[] | null;
  imposterSelectedPowerUps: ImposterPowerUpType[] | null;
  imposterPeekEndsAt: number | null;
  // Turn state
  currentTurnMemberId: string | null;
  currentTurnNickname: string | null;
  turnDeadlineAt: number | null;
  lastPassNote: string | null;
  // Stage 3 & 4 public timers & state
  killRemainingMs: number;
  killCountdownFrozen: boolean;
  canNormalKill: boolean;
  canImpendingDeath: boolean;
  curseActive: boolean;
  curseRemainingMs: number;
  quickTradeActive: boolean;
  quickTradeRemainingMs: number;
  quickTradeFlashActive: boolean;
  dumpsterDive: {
    phase: "INTRO_ZOOM" | "ACTIVE";
    targetMemberId: string;
    targetNickname: string;
    introEndsAt: number;
  } | null;
  killSequence: KillSequenceState | null;
  activeAnimation: ActiveAnimation | null;
  // Host-only list of Crew power-ups for Friends-mode anti-talking removal
  hostCrewPowerUps: Array<{
    memberId: string;
    nickname: string;
    powerUps: PowerUpCard[];
  }> | null;
  /** Aggregate team remaining Crew power-ups (strictly null for Imposter — never leaks holders!) */
  crewTeamPowerUpsRemaining: {
    total: number;
    counts: Partial<Record<CrewPowerUpType, number>>;
  } | null;
  // Win state
  winner: "CREW" | "IMPOSTER" | null;
  winReason: string | null;
  /** Revealed strictly ONLY when phase === "ENDED" */
  recap: EndGameRecap | null;
  serverNow: number;
  version: number;
}

// Socket.IO event contracts
export interface ActionAck {
  ok: boolean;
  error?: string;
}

export interface JoinAck extends ActionAck {
  code?: string;
  token?: string;
  memberId?: string;
  reconnected?: boolean;
  room?: ClientRoomView;
}

export interface CreateRoomPayload {
  nickname: string;
  mode: GameMode;
}

export interface JoinRoomPayload {
  code: string;
  nickname: string;
  token?: string;
}

export interface UpdateSettingsPayload {
  code: string;
  token: string;
  patch: Partial<RoomSettings>;
}

export interface MemberActionPayload {
  code: string;
  token: string;
  targetMemberId?: string;
}

export interface SetCrewPowerUpsPayload {
  code: string;
  token: string;
  powerUps: CrewPowerUpType[];
}

export interface SetImposterPowerUpsPayload {
  code: string;
  token: string;
  powerUps: ImposterPowerUpType[];
}

export interface PassCardPayload {
  code: string;
  token: string;
  cardId: string;
  /** Required only during Quick Trade */
  targetMemberId?: string;
}

export interface KillPayload {
  code: string;
  token: string;
  targetMemberId: string;
}

export interface UsePowerUpPayload {
  code: string;
  token: string;
  powerUpId: string;
  targetMemberId?: string;
  secondTargetMemberId?: string;
}

export interface HostRemovePowerUpPayload {
  code: string;
  token: string;
  targetMemberId: string;
  powerUpId: string;
}
