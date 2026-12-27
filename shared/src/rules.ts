import {
  ALL_COLOURS,
  ANIM_BLIND_OUT_MS,
  ANIM_CHANGE_CARDS_MS,
  ANIM_CURSE_WAVE_MS,
  ANIM_DUMPSTER_INTRO_MS,
  ANIM_IMPENDING_DEATH_MS,
  ANIM_LIFE_SAVE_MS,
  ANIM_NORMAL_KILL_MS,
  ANIM_QUICK_TRADE_MS,
  CREW_POWERUP_CATALOG,
  CURSE_DURATION_MS,
  DEV_BOT_NAMES,
  DUMPSTER_CARD_TOTAL,
  IMPENDING_DEATH_ELAPSED_MS,
  IMPOSTER_COUNT,
  IMPOSTER_PEEK_MS,
  IMPOSTER_POWERUP_CATALOG,
  KILL_COUNTDOWN_MS,
  KILL_MARK_X_MS,
  KILL_RESUME_COUNTDOWN_MS,
  MAX_CREWMATES,
  MAX_NICKNAME_LENGTH,
  MIN_CREWMATES,
  MIN_PLAYING_MEMBERS,
  QUICK_TRADE_FLASH_MS,
  QUICK_TRADE_PENALTY_MS,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  TURN_AUTO_PASS_MS,
  getMaxLobbyMembers,
} from "./constants.js";
import type {
  ActiveAnimationType,
  CardColour,
  ClientRoomView,
  ColourCard,
  CrewPowerUpType,
  GameMode,
  ImposterPowerUpType,
  PowerUpCard,
  PowerUpLimits,
  RoomMember,
  RoomSettings,
  RoomState,
} from "./types.js";

export type RuleResult<T = void> =
  | { ok: true; value: T }
  | { ok: false; error: string };

let seq = 0;
function nextId(prefix: string): string {
  seq += 1;
  return `${prefix}_${seq.toString(36)}`;
}

export function shuffle<T>(items: T[], rng: () => number = Math.random): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1)) % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function sanitizeNickname(raw: string): string {
  return raw.replace(/\s+/g, " ").trim().slice(0, MAX_NICKNAME_LENGTH);
}

export function normalizeRoomCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, ROOM_CODE_LENGTH);
}

export function isValidRoomCode(raw: string): boolean {
  return normalizeRoomCode(raw).length === ROOM_CODE_LENGTH;
}

export function generateRoomCode(rng: () => number = Math.random): string {
  let code = "";
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    const idx = Math.floor(rng() * ROOM_CODE_ALPHABET.length) % ROOM_CODE_ALPHABET.length;
    code += ROOM_CODE_ALPHABET[idx];
  }
  return code;
}

export function getDefaultSettings(mode: GameMode): RoomSettings {
  return {
    mode,
    passDirection: "CLOCKWISE",
    quickTradeSeconds: 5,
    deathColourRule: "REMOVE_COLOUR",
    imposterPickMode: "RANDOM",
    chosenImposterId: null,
    crewPowerUpLimitDelta: 0,
    imposterPowerUpLimitDelta: 0,
  };
}

export function computePowerUpLimits(
  crewmateCount: number,
  crewDelta: -1 | 0 | 1,
  imposterDelta: -1 | 0 | 1
): PowerUpLimits {
  const clamped = Math.max(MIN_CREWMATES, Math.min(MAX_CREWMATES, crewmateCount || MIN_CREWMATES));
  let crewBase = 4;
  let imposterBase = 2;

  if (clamped >= 7 && clamped <= 8) {
    crewBase = 5;
    imposterBase = 2;
  } else if (clamped >= 9) {
    crewBase = 6;
    imposterBase = 3;
  }

  return {
    crewmates: clamped,
    crewBase,
    crewLimit: Math.max(1, crewBase + crewDelta),
    imposterBase,
    imposterLimit: Math.max(1, imposterBase + imposterDelta),
  };
}

export function getPlayingMembers(state: RoomState): RoomMember[] {
  return state.members
    .filter((m) => m.isPlaying)
    .sort((a, b) => a.seatIndex - b.seatIndex);
}

export function getLivingCrewmates(state: RoomState): RoomMember[] {
  return getPlayingMembers(state).filter((m) => m.role === "CREWMATE" && m.alive);
}

export function getNextLivingCrewmate(
  state: RoomState,
  fromMemberId: string
): RoomMember | null {
  const living = getLivingCrewmates(state);
  if (living.length < 2) return null;
  const idx = living.findIndex((m) => m.id === fromMemberId);
  if (idx === -1) return living[0];
  const step = state.settings.passDirection === "CLOCKWISE" ? 1 : -1;
  return living[(idx + step + living.length) % living.length];
}

/**
 * Option A (anti-loop): During normal colour-card passing, any living Crewmate
 * holding strictly fewer than N (`roundCrewCount`) colour cards is skipped
 * automatically so uneven hands (e.g. 3 vs 7 when N=5) always resolve.
 */
export function resolveNextNormalPasser(
  state: RoomState,
  startingFromId: string | null
): { member: RoomMember | null; skippedNames: string[] } {
  const living = getLivingCrewmates(state);
  if (living.length === 0) return { member: null, skippedNames: [] };
  const target = state.roundCrewCount;
  const startIdx = startingFromId ? living.findIndex((m) => m.id === startingFromId) : 0;
  const baseIdx = startIdx === -1 ? 0 : startIdx;
  const step = state.settings.passDirection === "CLOCKWISE" ? 1 : -1;
  const skippedNames: string[] = [];

  for (let i = 0; i < living.length; i++) {
    const candidate = living[(baseIdx + i * step + living.length * 2) % living.length];
    if (candidate.colourCards.length >= target) {
      return { member: candidate, skippedNames };
    }
    skippedNames.push(candidate.nickname);
  }

  // Defensive fallback (unreachable under card conservation)
  const fallback = living.find((m) => m.colourCards.length > 0) ?? living[0];
  return { member: fallback, skippedNames: [] };
}

export function reindexSeats(state: RoomState): void {
  state.members
    .slice()
    .sort((a, b) => {
      if (!a.isPlaying && b.isPlaying) return -1;
      if (a.isPlaying && !b.isPlaying) return 1;
      return a.joinedAt - b.joinedAt;
    })
    .forEach((member, idx, arr) => {
      member.seatIndex = member.isPlaying
        ? arr.slice(0, idx).filter((m) => m.isPlaying).length
        : -1;
    });
}

function bump(state: RoomState, now: number): void {
  state.updatedAt = now;
  state.version += 1;
}

function resetMemberGameFields(member: RoomMember): void {
  member.alive = true;
  member.assignedColour = null;
  member.colourCards = [];
  member.dumpsterCards = [];
  member.powerUps = [];
  member.lastIncoming = null;
  member.penaltyPulseUntil = null;
  member.ownColourCountAtDeath = null;
}

function logPowerUpUse(
  state: RoomState,
  actor: RoomMember,
  powerUp: PowerUpCard["powerUp"],
  now: number,
  target?: RoomMember,
  secondTarget?: RoomMember
): void {
  state.powerUpLog.push({
    id: nextId("plog"),
    powerUp,
    byMemberId: actor.id,
    byNickname: actor.nickname,
    role: actor.role ?? "CREWMATE",
    elapsedMs: state.gameStartedAt ? Math.max(0, now - state.gameStartedAt) : 0,
    targetNickname: target?.nickname,
    secondTargetNickname: secondTarget?.nickname,
  });
}

function triggerAnimation(
  state: RoomState,
  type: ActiveAnimationType,
  durationMs: number,
  label: string,
  now: number,
  opts?: {
    target?: RoomMember;
    secondTarget?: RoomMember;
  }
): void {
  state.activeAnimation = {
    id: nextId("anim"),
    type,
    startedAt: now,
    endsAt: now + durationMs,
    targetMemberId: opts?.target?.id,
    targetNickname: opts?.target?.nickname,
    secondTargetMemberId: opts?.secondTarget?.id,
    secondTargetNickname: opts?.secondTarget?.nickname,
    label,
  };
}

export function isCountdownFrozen(state: RoomState, now = Date.now()): boolean {
  if (state.phase !== "PLAYING") return true;
  if (state.quickTradeRemainingMs > 0) return true;
  if (state.killSequence !== null) return true;
  if (state.activeAnimation && now < state.activeAnimation.endsAt) return true;
  // NOTE: Dumpster Dive does NOT freeze the kill countdown!
  return false;
}

export function canImposterImpendingDeath(state: RoomState): boolean {
  if (state.phase !== "PLAYING") return false;
  const imp = state.members.find((m) => m.role === "IMPOSTER");
  if (!imp || !imp.powerUps.some((p) => p.powerUp === "IMPENDING_DEATH")) {
    return false;
  }
  // Usable once 5s have elapsed (<= 15s remaining out of 20s) — even during Curse!
  return state.killRemainingMs <= KILL_COUNTDOWN_MS - IMPENDING_DEATH_ELAPSED_MS;
}

export function canImposterNormalKill(state: RoomState): boolean {
  if (state.phase !== "PLAYING") return false;
  if (state.curseRemainingMs > 0) return false;
  if (state.quickTradeRemainingMs > 0) return false;
  // Imposter CAN kill during Dumpster Dive when countdown reaches 0!
  return state.killRemainingMs <= 0;
}

// ---------- Stage 1: Lobby ----------

export function createRoom(params: {
  code: string;
  mode: GameMode;
  creatorNickname: string;
  creatorId: string;
  creatorToken: string;
  now?: number;
}): RuleResult<{ state: RoomState; creator: RoomMember }> {
  const nickname = sanitizeNickname(params.creatorNickname);
  if (!nickname) return { ok: false, error: "Please enter a nickname." };
  const code = normalizeRoomCode(params.code);
  if (!isValidRoomCode(code)) return { ok: false, error: "Invalid room code." };
  const now = params.now ?? Date.now();
  const isPlaying = params.mode === "ONLINE";

  const creator: RoomMember = {
    id: params.creatorId,
    token: params.creatorToken,
    nickname,
    seatIndex: isPlaying ? 0 : -1,
    isHost: true,
    isPlaying,
    isBot: false,
    connected: true,
    alive: true,
    role: isPlaying ? null : "HOST",
    assignedColour: null,
    colourCards: [],
    dumpsterCards: [],
    powerUps: [],
    lastIncoming: null,
    penaltyPulseUntil: null,
    ownColourCountAtDeath: null,
    joinedAt: now,
    lastSeenAt: now,
  };

  const state: RoomState = {
    code,
    phase: "LOBBY",
    settings: getDefaultSettings(params.mode),
    members: [creator],
    crewSelectedPowerUps: [],
    imposterSelectedPowerUps: [],
    imposterPeekEndsAt: null,
    roundCrewCount: 0,
    currentTurnMemberId: null,
    turnDeadlineAt: null,
    lastPassNote: null,
    killRemainingMs: KILL_COUNTDOWN_MS,
    lastTickAt: now,
    curseRemainingMs: 0,
    quickTradeRemainingMs: 0,
    quickTradeFlashEndsAt: null,
    dumpsterDive: null,
    killSequence: null,
    activeAnimation: null,
    removedColours: [],
    previousImposterId: null,
    gameStartedAt: null,
    gameEndedAt: null,
    killLog: [],
    powerUpLog: [],
    winner: null,
    winReason: null,
    createdAt: now,
    updatedAt: now,
    version: 1,
  };

  return { ok: true, value: { state, creator } };
}

export function joinOrReconnectMember(
  state: RoomState,
  params: { nickname: string; token: string; memberId: string; now?: number }
): RuleResult<{ member: RoomMember; reconnected: boolean }> {
  const now = params.now ?? Date.now();
  const existing = state.members.find((m) => m.token === params.token);
  if (existing) {
    existing.connected = true;
    existing.lastSeenAt = now;
    const cleaned = sanitizeNickname(params.nickname);
    if (cleaned && state.phase === "LOBBY") existing.nickname = cleaned;
    bump(state, now);
    return { ok: true, value: { member: existing, reconnected: true } };
  }

  if (state.phase !== "LOBBY") {
    return { ok: false, error: "This game has already started. Wait for the next round to join." };
  }

  const maxMembers = getMaxLobbyMembers(state.settings.mode);
  if (state.members.length >= maxMembers) {
    return {
      ok: false,
      error:
        state.settings.mode === "FRIENDS"
          ? `Lobby is full (max ${maxMembers}: 1 Host + 10 players).`
          : `Lobby is full (max ${maxMembers} players).`,
    };
  }

  const nickname = sanitizeNickname(params.nickname);
  if (!nickname) return { ok: false, error: "Please enter a nickname to join." };

  const taken = state.members.some((m) => m.nickname.toLowerCase() === nickname.toLowerCase());
  if (taken) {
    return { ok: false, error: `Nickname "${nickname}" is already taken in this room.` };
  }

  const member: RoomMember = {
    id: params.memberId,
    token: params.token,
    nickname,
    seatIndex: getPlayingMembers(state).length,
    isHost: false,
    isPlaying: true,
    isBot: false,
    connected: true,
    alive: true,
    role: null,
    assignedColour: null,
    colourCards: [],
    dumpsterCards: [],
    powerUps: [],
    lastIncoming: null,
    penaltyPulseUntil: null,
    ownColourCountAtDeath: null,
    joinedAt: now,
    lastSeenAt: now,
  };

  state.members.push(member);
  reindexSeats(state);
  bump(state, now);
  return { ok: true, value: { member, reconnected: false } };
}

export function addDevBot(
  state: RoomState,
  params: { botId: string; botToken: string; devBotsEnabled: boolean; now?: number }
): RuleResult<RoomMember> {
  if (!params.devBotsEnabled) return { ok: false, error: "Bots are disabled in production builds." };
  if (state.phase !== "LOBBY") return { ok: false, error: "Bots can only be added in the lobby." };
  const maxMembers = getMaxLobbyMembers(state.settings.mode);
  if (state.members.length >= maxMembers) return { ok: false, error: "Lobby is full." };

  const used = new Set(state.members.map((m) => m.nickname.toLowerCase()));
  const baseName =
    DEV_BOT_NAMES.find((n) => !used.has(n.toLowerCase())) ?? `Bot${state.members.length + 1}`;
  const now = params.now ?? Date.now();
  const bot: RoomMember = {
    id: params.botId,
    token: params.botToken,
    nickname: baseName,
    seatIndex: getPlayingMembers(state).length,
    isHost: false,
    isPlaying: true,
    isBot: true,
    connected: true,
    alive: true,
    role: null,
    assignedColour: null,
    colourCards: [],
    dumpsterCards: [],
    powerUps: [],
    lastIncoming: null,
    penaltyPulseUntil: null,
    ownColourCountAtDeath: null,
    joinedAt: now,
    lastSeenAt: now,
  };

  state.members.push(bot);
  reindexSeats(state);
  bump(state, now);
  return { ok: true, value: bot };
}

export function removeMember(
  state: RoomState,
  actorId: string,
  targetMemberId: string,
  now = Date.now()
): RuleResult<RoomMember> {
  const actor = state.members.find((m) => m.id === actorId);
  if (!actor || !actor.isHost) return { ok: false, error: "Only the Host can remove players." };
  if (actorId === targetMemberId) return { ok: false, error: "You cannot remove yourself." };
  const idx = state.members.findIndex((m) => m.id === targetMemberId);
  if (idx === -1) return { ok: false, error: "Player not found." };
  const [removed] = state.members.splice(idx, 1);
  if (state.settings.chosenImposterId === removed.id) state.settings.chosenImposterId = null;
  reindexSeats(state);
  bump(state, now);
  return { ok: true, value: removed };
}

export function updateRoomSettings(
  state: RoomState,
  actorId: string,
  patch: Partial<RoomSettings>,
  now = Date.now()
): RuleResult<RoomSettings> {
  const actor = state.members.find((m) => m.id === actorId);
  if (!actor || !actor.isHost) return { ok: false, error: "Only the Host can change room settings." };
  if (state.phase !== "LOBBY") return { ok: false, error: "Settings can only be changed in the lobby." };

  const next: RoomSettings = { ...state.settings };
  if (patch.mode && patch.mode !== state.settings.mode) {
    const newMax = getMaxLobbyMembers(patch.mode);
    if (state.members.length > newMax) {
      return {
        ok: false,
        error: `Cannot switch to ${patch.mode} mode while ${state.members.length} people are in the lobby (max ${newMax}).`,
      };
    }
    next.mode = patch.mode;
    actor.isPlaying = patch.mode === "ONLINE";
    actor.role = patch.mode === "ONLINE" ? null : "HOST";
    if (!actor.isPlaying && next.chosenImposterId === actor.id) next.chosenImposterId = null;
  }
  if (patch.passDirection === "CLOCKWISE" || patch.passDirection === "ANTICLOCKWISE") {
    next.passDirection = patch.passDirection;
  }
  if (patch.quickTradeSeconds === 2 || patch.quickTradeSeconds === 5 || patch.quickTradeSeconds === 7) {
    next.quickTradeSeconds = patch.quickTradeSeconds;
  }
  if (patch.deathColourRule === "REMOVE_COLOUR" || patch.deathColourRule === "LEAVE_AS_JUNK") {
    next.deathColourRule = patch.deathColourRule;
  }
  if (patch.imposterPickMode === "RANDOM" || patch.imposterPickMode === "HOST_PICK") {
    next.imposterPickMode = patch.imposterPickMode;
    if (next.imposterPickMode === "RANDOM") next.chosenImposterId = null;
  }
  if (patch.chosenImposterId !== undefined) {
    if (patch.chosenImposterId === null) {
      next.chosenImposterId = null;
    } else {
      const candidate = state.members.find((m) => m.id === patch.chosenImposterId && m.isPlaying);
      if (!candidate) return { ok: false, error: "Chosen Imposter must be a playing member." };
      next.chosenImposterId = candidate.id;
      next.imposterPickMode = "HOST_PICK";
    }
  }
  if (patch.crewPowerUpLimitDelta === -1 || patch.crewPowerUpLimitDelta === 0 || patch.crewPowerUpLimitDelta === 1) {
    next.crewPowerUpLimitDelta = patch.crewPowerUpLimitDelta;
  }
  if (patch.imposterPowerUpLimitDelta === -1 || patch.imposterPowerUpLimitDelta === 0 || patch.imposterPowerUpLimitDelta === 1) {
    next.imposterPowerUpLimitDelta = patch.imposterPowerUpLimitDelta;
  }

  state.settings = next;
  reindexSeats(state);
  bump(state, now);
  return { ok: true, value: next };
}

export function getStartEligibility(state: RoomState): { canStart: boolean; reason: string | null } {
  const playing = getPlayingMembers(state);
  if (state.phase !== "LOBBY") return { canStart: false, reason: "Game already started." };
  if (playing.length < MIN_PLAYING_MEMBERS) {
    const need = MIN_PLAYING_MEMBERS - playing.length;
    return {
      canStart: false,
      reason: `Need ${need} more player${need === 1 ? "" : "s"} (min 4 Crewmates + 1 Imposter).`,
    };
  }
  if (playing.length > MAX_CREWMATES + IMPOSTER_COUNT) {
    return { canStart: false, reason: `Maximum ${MAX_CREWMATES + IMPOSTER_COUNT} playing members allowed.` };
  }
  if (
    state.settings.imposterPickMode === "HOST_PICK" &&
    (!state.settings.chosenImposterId || !playing.some((m) => m.id === state.settings.chosenImposterId))
  ) {
    return { canStart: false, reason: "Pick who the Imposter is, or switch to Random." };
  }
  return { canStart: true, reason: null };
}

function pickNextImposter(
  state: RoomState,
  playing: RoomMember[],
  rng: () => number,
  avoidPrevious: boolean
): RoomMember {
  if (
    state.settings.imposterPickMode === "HOST_PICK" &&
    state.settings.chosenImposterId
  ) {
    const manual = playing.find((m) => m.id === state.settings.chosenImposterId);
    if (manual) return manual;
  }
  const pool =
    avoidPrevious && state.previousImposterId && playing.length > 1
      ? playing.filter((m) => m.id !== state.previousImposterId)
      : playing;
  return pool[Math.floor(rng() * pool.length) % pool.length];
}

function resetAndBeginMatch(
  state: RoomState,
  imposter: RoomMember,
  now: number
): void {
  for (const m of state.members) {
    resetMemberGameFields(m);
    if (!m.isPlaying) m.role = "HOST";
    else if (m.id === imposter.id) m.role = "IMPOSTER";
    else m.role = "CREWMATE";
  }

  state.previousImposterId = imposter.id;
  state.roundCrewCount = getPlayingMembers(state).length - IMPOSTER_COUNT;
  state.crewSelectedPowerUps = [];
  state.imposterSelectedPowerUps = [];
  state.imposterPeekEndsAt = null;
  state.currentTurnMemberId = null;
  state.turnDeadlineAt = null;
  state.lastPassNote = null;
  state.killRemainingMs = KILL_COUNTDOWN_MS;
  state.lastTickAt = now;
  state.curseRemainingMs = 0;
  state.quickTradeRemainingMs = 0;
  state.quickTradeFlashEndsAt = null;
  state.dumpsterDive = null;
  state.killSequence = null;
  state.activeAnimation = null;
  state.removedColours = [];
  state.gameStartedAt = null;
  state.gameEndedAt = null;
  state.killLog = [];
  state.powerUpLog = [];
  state.winner = null;
  state.winReason = null;
  state.phase = "CREW_PICK_POWERUPS";
  bump(state, now);
}

export function startLobbyMatch(
  state: RoomState,
  actorId: string,
  rng: () => number = Math.random,
  now = Date.now()
): RuleResult<{ imposter: RoomMember }> {
  const actor = state.members.find((m) => m.id === actorId);
  if (!actor || !actor.isHost) return { ok: false, error: "Only the Host can start the game." };
  const check = getStartEligibility(state);
  if (!check.canStart) return { ok: false, error: check.reason ?? "Cannot start game yet." };

  const playing = getPlayingMembers(state);
  const imposter = pickNextImposter(state, playing, rng, false);
  resetAndBeginMatch(state, imposter, now);
  return { ok: true, value: { imposter } };
}

export function startRematch(
  state: RoomState,
  actorId: string,
  rng: () => number = Math.random,
  now = Date.now()
): RuleResult<{ imposter: RoomMember }> {
  const actor = state.members.find((m) => m.id === actorId);
  if (!actor || !actor.isHost) {
    return { ok: false, error: "Only the Host can start a rematch." };
  }
  const playing = getPlayingMembers(state);
  if (playing.length < MIN_PLAYING_MEMBERS) {
    return { ok: false, error: "Not enough players for a rematch." };
  }
  const imposter = pickNextImposter(state, playing, rng, true);
  resetAndBeginMatch(state, imposter, now);
  return { ok: true, value: { imposter } };
}

export function returnToLobby(state: RoomState, actorId: string, now = Date.now()): RuleResult<void> {
  const actor = state.members.find((m) => m.id === actorId);
  if (!actor || !actor.isHost) return { ok: false, error: "Only the Host can reset to the lobby." };
  state.phase = "LOBBY";
  state.crewSelectedPowerUps = [];
  state.imposterSelectedPowerUps = [];
  state.imposterPeekEndsAt = null;
  state.roundCrewCount = 0;
  state.currentTurnMemberId = null;
  state.turnDeadlineAt = null;
  state.lastPassNote = null;
  state.killRemainingMs = KILL_COUNTDOWN_MS;
  state.curseRemainingMs = 0;
  state.quickTradeRemainingMs = 0;
  state.quickTradeFlashEndsAt = null;
  state.dumpsterDive = null;
  state.killSequence = null;
  state.activeAnimation = null;
  state.removedColours = [];
  state.winner = null;
  state.winReason = null;
  for (const m of state.members) {
    resetMemberGameFields(m);
    m.role = m.isPlaying ? null : "HOST";
  }
  bump(state, now);
  return { ok: true, value: undefined };
}

// ---------- Stage 2: Power-Up Selection → 1s Peek → Dealing ----------

export function validateCrewPowerUpSelection(
  state: RoomState,
  powerUps: CrewPowerUpType[]
): RuleResult<CrewPowerUpType[]> {
  const limits = computePowerUpLimits(
    state.roundCrewCount,
    state.settings.crewPowerUpLimitDelta,
    state.settings.imposterPowerUpLimitDelta
  );
  if (powerUps.length > limits.crewLimit) {
    return { ok: false, error: `Crew can select at most ${limits.crewLimit} power-up(s).` };
  }
  const counts: Record<string, number> = {};
  for (const p of powerUps) {
    if (!(p in CREW_POWERUP_CATALOG)) return { ok: false, error: `Unknown Crew power-up: ${p}` };
    counts[p] = (counts[p] ?? 0) + 1;
    if (counts[p] > CREW_POWERUP_CATALOG[p].maxCount) {
      return { ok: false, error: `At most ${CREW_POWERUP_CATALOG[p].maxCount} ${CREW_POWERUP_CATALOG[p].name} card(s) allowed.` };
    }
  }
  return { ok: true, value: [...powerUps] };
}

export function setCrewPowerUps(
  state: RoomState,
  actorId: string,
  powerUps: CrewPowerUpType[],
  now = Date.now()
): RuleResult<void> {
  if (state.phase !== "CREW_PICK_POWERUPS") return { ok: false, error: "Not in Crew power-up selection phase." };
  const actor = state.members.find((m) => m.id === actorId);
  if (!actor || (actor.role !== "CREWMATE" && !actor.isHost)) {
    return { ok: false, error: "Only Crewmates (or Host) can edit Crew power-ups." };
  }
  const check = validateCrewPowerUpSelection(state, powerUps);
  if (!check.ok) return check;
  state.crewSelectedPowerUps = check.value;
  bump(state, now);
  return { ok: true, value: undefined };
}

export function confirmCrewPowerUps(state: RoomState, actorId: string, now = Date.now()): RuleResult<void> {
  if (state.phase !== "CREW_PICK_POWERUPS") return { ok: false, error: "Not in Crew power-up selection phase." };
  const actor = state.members.find((m) => m.id === actorId);
  if (!actor || (actor.role !== "CREWMATE" && !actor.isHost)) {
    return { ok: false, error: "Only Crewmates (or Host) can lock Crew power-ups." };
  }
  const check = validateCrewPowerUpSelection(state, state.crewSelectedPowerUps);
  if (!check.ok) return check;
  state.phase = "IMPOSTER_PEEK";
  state.imposterPeekEndsAt = now + IMPOSTER_PEEK_MS;
  bump(state, now);
  return { ok: true, value: undefined };
}

export function finishImposterPeek(state: RoomState, now = Date.now()): boolean {
  if (state.phase !== "IMPOSTER_PEEK") return false;
  if (state.imposterPeekEndsAt && now < state.imposterPeekEndsAt) return false;
  state.phase = "IMPOSTER_PICK_POWERUPS";
  state.imposterPeekEndsAt = null;
  bump(state, now);
  return true;
}

export function validateImposterPowerUpSelection(
  state: RoomState,
  powerUps: ImposterPowerUpType[]
): RuleResult<ImposterPowerUpType[]> {
  const limits = computePowerUpLimits(
    state.roundCrewCount,
    state.settings.crewPowerUpLimitDelta,
    state.settings.imposterPowerUpLimitDelta
  );
  if (powerUps.length > limits.imposterLimit) {
    return { ok: false, error: `Imposter can select at most ${limits.imposterLimit} power-up(s).` };
  }
  const seen = new Set<string>();
  for (const p of powerUps) {
    if (!(p in IMPOSTER_POWERUP_CATALOG)) return { ok: false, error: `Unknown Imposter power-up: ${p}` };
    if (seen.has(p)) return { ok: false, error: `Only 1 ${IMPOSTER_POWERUP_CATALOG[p].name} card allowed.` };
    seen.add(p);
  }
  return { ok: true, value: [...powerUps] };
}

export function confirmImposterPowerUpsAndDeal(
  state: RoomState,
  actorId: string,
  powerUps: ImposterPowerUpType[],
  rng: () => number = Math.random,
  now = Date.now()
): RuleResult<void> {
  if (state.phase !== "IMPOSTER_PICK_POWERUPS") return { ok: false, error: "Not in Imposter power-up selection phase." };
  const actor = state.members.find((m) => m.id === actorId);
  if (!actor || actor.role !== "IMPOSTER") {
    return { ok: false, error: "Only the Imposter can choose Imposter power-ups." };
  }
  const check = validateImposterPowerUpSelection(state, powerUps);
  if (!check.ok) return check;
  state.imposterSelectedPowerUps = check.value;
  dealCardsAndStart(state, rng, now);
  return { ok: true, value: undefined };
}

export function dealCardsAndStart(state: RoomState, rng: () => number = Math.random, now = Date.now()): void {
  const crew = getLivingCrewmates(state);
  const imposter = state.members.find((m) => m.role === "IMPOSTER");
  const n = crew.length;
  state.roundCrewCount = n;

  const chosenColours = shuffle(ALL_COLOURS.slice(), rng).slice(0, n);
  crew.forEach((member, idx) => {
    member.assignedColour = chosenColours[idx];
    member.colourCards = [];
    member.dumpsterCards = [];
    member.powerUps = [];
    member.lastIncoming = null;
    member.penaltyPulseUntil = null;
  });

  const deck: ColourCard[] = [];
  for (const colour of chosenColours) {
    for (let i = 0; i < n; i++) deck.push({ id: nextId("c"), kind: "COLOUR", colour });
  }
  shuffle(deck, rng).forEach((card, idx) => crew[idx % n].colourCards.push(card));

  // Prevent instant win on deal
  for (const member of crew) {
    let guard = 0;
    while (hasAllOwnColour(member, n) && guard < 12) {
      guard += 1;
      const myMatchIdx = member.colourCards.findIndex((c) => c.colour === member.assignedColour);
      const other = crew.find(
        (o) => o.id !== member.id && o.colourCards.some((c) => c.colour !== member.assignedColour)
      );
      if (myMatchIdx === -1 || !other) break;
      const otherIdx = other.colourCards.findIndex((c) => c.colour !== member.assignedColour);
      const [give] = member.colourCards.splice(myMatchIdx, 1);
      const [take] = other.colourCards.splice(otherIdx, 1);
      member.colourCards.push(take);
      other.colourCards.push(give);
    }
  }

  // Whenever bots exist alongside real players, give ALL Crew power-ups to non-bot players!
  const humanCrew = crew.filter((m) => !m.isBot);
  const powerUpRecipients = humanCrew.length > 0 ? shuffle(humanCrew, rng) : shuffle(crew, rng);
  state.crewSelectedPowerUps.forEach((pw, idx) => {
    powerUpRecipients[idx % powerUpRecipients.length].powerUps.push({
      id: nextId("p"),
      kind: "POWERUP",
      powerUp: pw,
    });
  });

  if (imposter) {
    imposter.powerUps = state.imposterSelectedPowerUps.map((pw) => ({
      id: nextId("ip"),
      kind: "POWERUP",
      powerUp: pw,
    }));
  }

  if (state.imposterSelectedPowerUps.includes("DUMPSTER_DIVE")) {
    const targets = shuffle(crew, rng);
    for (let i = 0; i < DUMPSTER_CARD_TOTAL; i++) {
      targets[i % n].dumpsterCards.push({ id: nextId("d"), kind: "DUMPSTER" });
    }
  }

  const starter = crew[Math.floor(rng() * n) % n];
  state.phase = "PLAYING";
  state.gameStartedAt = now;
  state.gameEndedAt = null;
  state.killLog = [];
  state.powerUpLog = [];
  state.killRemainingMs = KILL_COUNTDOWN_MS;
  state.lastTickAt = now;
  state.curseRemainingMs = 0;
  state.quickTradeRemainingMs = 0;
  state.quickTradeFlashEndsAt = null;
  state.dumpsterDive = null;
  state.killSequence = null;
  state.activeAnimation = null;
  state.removedColours = [];
  state.currentTurnMemberId = starter?.id ?? null;
  state.turnDeadlineAt = now + TURN_AUTO_PASS_MS;
  state.lastPassNote = starter ? `${starter.nickname} starts passing!` : null;
  bump(state, now);
}

// ---------- Stage 3: Win Conditions, Server Tick & Kills ----------

export function hasAllOwnColour(member: RoomMember, roundCrewCount: number): boolean {
  if (!member.alive || member.role !== "CREWMATE" || !member.assignedColour) return false;
  return member.colourCards.filter((c) => c.colour === member.assignedColour).length >= roundCrewCount;
}

export function checkWinConditions(state: RoomState, now = Date.now()): boolean {
  if (state.phase !== "PLAYING") return false;
  const living = getLivingCrewmates(state);

  if (living.length === 0) {
    state.phase = "ENDED";
    state.winner = "IMPOSTER";
    state.winReason = "All Crewmates have been eliminated!";
    state.gameEndedAt = now;
    state.currentTurnMemberId = null;
    state.turnDeadlineAt = null;
    bump(state, now);
    return true;
  }

  const allComplete = living.every((m) => hasAllOwnColour(m, state.roundCrewCount));
  if (allComplete) {
    state.phase = "ENDED";
    state.winner = "CREW";
    state.winReason = "Every living Crewmate collected all cards of their own colour!";
    state.gameEndedAt = now;
    state.currentTurnMemberId = null;
    state.turnDeadlineAt = null;
    bump(state, now);
    return true;
  }

  return false;
}

function redistributeCardsFewestFirst(survivors: RoomMember[], cards: ColourCard[]): void {
  if (survivors.length === 0 || cards.length === 0) return;
  const pool = [...cards];
  while (pool.length > 0) {
    // Round-robin starting with survivor holding fewest colour cards
    survivors.sort((a, b) => a.colourCards.length - b.colourCards.length || a.seatIndex - b.seatIndex);
    const card = pool.shift()!;
    survivors[0].colourCards.push(card);
  }
}

function eliminateCrewmate(
  state: RoomState,
  target: RoomMember,
  now: number,
  method: "NORMAL_KILL" | "IMPENDING_DEATH"
): void {
  const deadColour = target.assignedColour;
  const deadColourCards = [...target.colourCards];
  const deadDumpsters = [...target.dumpsterCards];
  const progressAtDeath = deadColour
    ? deadColourCards.filter((c) => c.colour === deadColour).length
    : 0;

  target.ownColourCountAtDeath = progressAtDeath;
  state.killLog.push({
    order: state.killLog.length + 1,
    victimId: target.id,
    victimNickname: target.nickname,
    method,
    elapsedMs: state.gameStartedAt ? Math.max(0, now - state.gameStartedAt) : 0,
    colour: deadColour,
    progressAtDeath,
    targetCount: state.roundCrewCount,
  });

  target.alive = false;
  target.colourCards = [];
  target.dumpsterCards = [];
  // Power-ups on killed player are LOST!
  target.powerUps = [];

  const survivors = getLivingCrewmates(state);

  // Move any locked Dumpster cards to living Crewmates so all 6 remain reachable
  if (deadDumpsters.length > 0 && survivors.length > 0) {
    deadDumpsters.forEach((d, idx) => {
      survivors[idx % survivors.length].dumpsterCards.push(d);
    });
  }

  // Death colour option:
  // (a) REMOVE_COLOUR: discard dead player's own colour; redistribute living-colour cards
  // (b) LEAVE_AS_JUNK: redistribute ALL cards (including dead colour as junk, hidden which colour!)
  if (state.settings.deathColourRule === "REMOVE_COLOUR" && deadColour) {
    state.removedColours.push(deadColour);
    const livingCards = deadColourCards.filter((c) => c.colour !== deadColour);
    redistributeCardsFewestFirst(survivors, livingCards);
    // Also sweep dead colour from survivors if present so only living colours remain
    for (const s of survivors) {
      s.colourCards = s.colourCards.filter((c) => c.colour !== deadColour);
    }
  } else {
    redistributeCardsFewestFirst(survivors, deadColourCards);
  }

  // Check if Dumpster Dive target died → cancel dive cleanly and return colour cards
  if (state.dumpsterDive && state.dumpsterDive.targetMemberId === target.id) {
    state.dumpsterDive = null;
  }

  // Restart 20s kill countdown ONLY after a kill!
  state.killRemainingMs = KILL_COUNTDOWN_MS;
  state.curseRemainingMs = 0;

  if (method === "IMPENDING_DEATH") {
    triggerAnimation(
      state,
      "IMPENDING_DEATH",
      ANIM_IMPENDING_DEATH_MS,
      `IMPENDING DEATH shattered ${target.nickname}!`,
      now,
      { target }
    );
    state.lastPassNote = `Impending Death eliminated ${target.nickname}!`;
  } else {
    triggerAnimation(
      state,
      "NORMAL_KILL",
      ANIM_NORMAL_KILL_MS,
      `${target.nickname} was eliminated!`,
      now,
      { target }
    );
    state.lastPassNote = `${target.nickname} was eliminated!`;
  }

  // In a kill event, if only 0 or 1 Crewmate survives (nobody left to pass to),
  // Imposter wins immediately — NEVER hand the lone survivor a bogus auto-win from redistribution!
  if (survivors.length <= 1) {
    state.phase = "ENDED";
    state.winner = "IMPOSTER";
    state.winReason =
      survivors.length === 0
        ? "All Crewmates have been eliminated!"
        : `Only ${survivors[0].nickname} survived with no teammate left to pass to — Imposter wins!`;
    state.gameEndedAt = now;
    state.currentTurnMemberId = null;
    state.turnDeadlineAt = null;
    state.killSequence = null;
    bump(state, now);
    return;
  }

  // Ensure turn sits on a living Crewmate eligible to pass (Option A: >= N cards when not in Dumpster Dive)
  if (state.currentTurnMemberId === target.id || !state.dumpsterDive) {
    const seedId = state.currentTurnMemberId === target.id ? survivors[0]?.id ?? null : state.currentTurnMemberId;
    if (state.dumpsterDive) {
      const next = survivors[0] ?? null;
      state.currentTurnMemberId = next?.id ?? null;
    } else {
      const resolved = resolveNextNormalPasser(state, seedId);
      state.currentTurnMemberId = resolved.member?.id ?? null;
    }
    state.turnDeadlineAt = state.currentTurnMemberId ? now + TURN_AUTO_PASS_MS : null;
  }

  const ended = checkWinConditions(state, now);
  if (!ended) {
    // Pause card sharing & show crimson X mark -> circle shrink -> 3, 2, 1 resume!
    state.killSequence = {
      phase: "MARK_X",
      targetMemberId: target.id,
      targetNickname: target.nickname,
      savedByLife: false,
      phaseEndsAt: now + KILL_MARK_X_MS,
      method,
    };
    state.turnDeadlineAt = null;
  } else {
    state.killSequence = null;
  }
}

export function performKill(
  state: RoomState,
  actorId: string,
  targetMemberId: string,
  now = Date.now()
): RuleResult<{ savedByLife: boolean }> {
  if (state.phase !== "PLAYING") return { ok: false, error: "Game is not active." };
  const actor = state.members.find((m) => m.id === actorId);
  if (!actor || actor.role !== "IMPOSTER") return { ok: false, error: "Only the Imposter can kill." };
  if (state.curseRemainingMs > 0) return { ok: false, error: "Curse is active — only Impending Death can be used!" };
  if (state.quickTradeRemainingMs > 0) return { ok: false, error: "Wait for Quick Trade to end." };
  if (state.killSequence && state.killSequence.phase !== "WAITING_FOR_KILL") {
    return { ok: false, error: "Kill sequence already resolving!" };
  }
  if (state.killRemainingMs > 0) return { ok: false, error: `Kill unlocks in ${Math.ceil(state.killRemainingMs / 1000)}s.` };

  const target = state.members.find((m) => m.id === targetMemberId && m.role === "CREWMATE" && m.alive);
  if (!target) return { ok: false, error: "Select a living Crewmate to kill." };

  // Life triggers automatically on a normal kill!
  const lifeIdx = target.powerUps.findIndex((p) => p.powerUp === "LIFE");
  if (lifeIdx !== -1) {
    target.powerUps.splice(lifeIdx, 1);
    logPowerUpUse(state, target, "LIFE", now, target);
    state.killRemainingMs = KILL_COUNTDOWN_MS;
    state.killSequence = {
      phase: "MARK_X",
      targetMemberId: target.id,
      targetNickname: target.nickname,
      savedByLife: true,
      phaseEndsAt: now + KILL_MARK_X_MS,
      method: "NORMAL_KILL",
    };
    state.turnDeadlineAt = null;
    triggerAnimation(
      state,
      "LIFE_SAVE",
      ANIM_LIFE_SAVE_MS,
      `${target.nickname} — Saved by Life!`,
      now,
      { target }
    );
    state.lastPassNote = `${target.nickname} was SAVED by Life!`;
    bump(state, now);
    return { ok: true, value: { savedByLife: true } };
  }

  eliminateCrewmate(state, target, now, "NORMAL_KILL");
  bump(state, now);
  return { ok: true, value: { savedByLife: false } };
}

// ---------- Stage 4: All 7 Power-Ups ----------

export function usePowerUp(
  state: RoomState,
  actorId: string,
  powerUpId: string,
  opts?: { targetMemberId?: string; secondTargetMemberId?: string },
  rng: () => number = Math.random,
  now = Date.now()
): RuleResult<void> {
  if (state.phase !== "PLAYING") return { ok: false, error: "Game is not active." };
  const actor = state.members.find((m) => m.id === actorId);
  if (!actor || !actor.alive) return { ok: false, error: "Eliminated players cannot use power-ups." };

  const idx = actor.powerUps.findIndex((p) => p.id === powerUpId);
  if (idx === -1) return { ok: false, error: "Power-up card not found." };
  const card = actor.powerUps[idx];

  switch (card.powerUp) {
    case "LIFE":
      return { ok: false, error: "Life triggers automatically when you're hit by a normal kill." };

    case "CURSE": {
      if (actor.role !== "CREWMATE") return { ok: false, error: "Crewmate power-up only." };
      if (state.curseRemainingMs > 0) {
        return { ok: false, error: "A Curse is already active — no stacking!" };
      }
      if (state.killRemainingMs <= 0) {
        return { ok: false, error: "Curse must be played before the countdown reaches 0!" };
      }
      actor.powerUps.splice(idx, 1);
      logPowerUpUse(state, actor, "CURSE", now);
      state.killRemainingMs += CURSE_DURATION_MS;
      state.curseRemainingMs = CURSE_DURATION_MS;
      triggerAnimation(state, "CURSE_WAVE", ANIM_CURSE_WAVE_MS, "CURSE! +10s — Imposter Chained!", now, {
        target: actor,
      });
      state.lastPassNote = `${actor.nickname} played Curse (+10s)!`;
      bump(state, now);
      return { ok: true, value: undefined };
    }

    case "QUICK_TRADE": {
      if (actor.role !== "CREWMATE") return { ok: false, error: "Crewmate power-up only." };
      if (state.quickTradeRemainingMs > 0) return { ok: false, error: "Quick Trade is already active!" };
      if (state.dumpsterDive) return { ok: false, error: "Cannot use Quick Trade during Dumpster Dive." };
      actor.powerUps.splice(idx, 1);
      logPowerUpUse(state, actor, "QUICK_TRADE", now);
      state.quickTradeRemainingMs = state.settings.quickTradeSeconds * 1000;
      state.quickTradeFlashEndsAt = now + QUICK_TRADE_FLASH_MS;
      triggerAnimation(
        state,
        "QUICK_TRADE_OPEN",
        ANIM_QUICK_TRADE_MS,
        `QUICK TRADE — ${state.settings.quickTradeSeconds}s Free Drag!`,
        now,
        { target: actor }
      );
      state.lastPassNote = `Quick Trade active for ${state.settings.quickTradeSeconds}s!`;
      bump(state, now);
      return { ok: true, value: undefined };
    }

    case "IMPENDING_DEATH": {
      if (actor.role !== "IMPOSTER") return { ok: false, error: "Imposter power-up only." };
      if (!canImposterImpendingDeath(state)) {
        return { ok: false, error: "Impending Death unlocks after 5s have elapsed (≤15s remaining)." };
      }
      const target = state.members.find(
        (m) => m.id === opts?.targetMemberId && m.role === "CREWMATE" && m.alive
      );
      if (!target) return { ok: false, error: "Pick a living Crewmate target." };
      actor.powerUps.splice(idx, 1);
      logPowerUpUse(state, actor, "IMPENDING_DEATH", now, target);
      // Unstoppable: ignores Life AND works through Curse!
      eliminateCrewmate(state, target, now, "IMPENDING_DEATH");
      bump(state, now);
      return { ok: true, value: undefined };
    }

    case "BLIND_OUT": {
      if (actor.role !== "IMPOSTER") return { ok: false, error: "Imposter power-up only." };
      if (state.curseRemainingMs > 0) return { ok: false, error: "Chained by Curse — only Impending Death works!" };
      const t1 = state.members.find((m) => m.id === opts?.targetMemberId && m.role === "CREWMATE" && m.alive);
      const t2 = state.members.find(
        (m) => m.id === opts?.secondTargetMemberId && m.role === "CREWMATE" && m.alive && m.id !== t1?.id
      );
      if (!t1 || !t2) return { ok: false, error: "Select 2 different living Crewmates." };

      actor.powerUps.splice(idx, 1);
      logPowerUpUse(state, actor, "BLIND_OUT", now, t1, t2);
      const take = (p: RoomMember) => {
        const pulled: ColourCard[] = [];
        for (let i = 0; i < 2; i++) {
          if (p.colourCards.length > 0) {
            const pick = Math.floor(rng() * p.colourCards.length) % p.colourCards.length;
            pulled.push(p.colourCards.splice(pick, 1)[0]);
          }
        }
        return pulled;
      };
      const a = take(t1);
      const b = take(t2);
      const mixed = shuffle([...a, ...b], rng);
      t1.colourCards.push(...mixed.slice(0, a.length));
      t2.colourCards.push(...mixed.slice(a.length));

      triggerAnimation(state, "BLIND_OUT", ANIM_BLIND_OUT_MS, `BLIND OUT: ${t1.nickname} & ${t2.nickname}`, now, {
        target: t1,
        secondTarget: t2,
      });
      state.lastPassNote = `Blind Out mixed cards between ${t1.nickname} & ${t2.nickname}!`;
      checkWinConditions(state, now);
      bump(state, now);
      return { ok: true, value: undefined };
    }

    case "CHANGE_CARDS": {
      if (actor.role !== "IMPOSTER") return { ok: false, error: "Imposter power-up only." };
      if (state.curseRemainingMs > 0) return { ok: false, error: "Chained by Curse — only Impending Death works!" };
      const t1 = state.members.find((m) => m.id === opts?.targetMemberId && m.role === "CREWMATE" && m.alive);
      const t2 = state.members.find(
        (m) => m.id === opts?.secondTargetMemberId && m.role === "CREWMATE" && m.alive && m.id !== t1?.id
      );
      if (!t1 || !t2) return { ok: false, error: "Select 2 different living Crewmates." };

      actor.powerUps.splice(idx, 1);
      logPowerUpUse(state, actor, "CHANGE_CARDS", now, t1, t2);
      const tmp = t1.colourCards;
      t1.colourCards = t2.colourCards;
      t2.colourCards = tmp;

      triggerAnimation(state, "CHANGE_CARDS", ANIM_CHANGE_CARDS_MS, `CHANGE CARDS: ${t1.nickname} ⇄ ${t2.nickname}`, now, {
        target: t1,
        secondTarget: t2,
      });
      state.lastPassNote = `Change Cards swapped ${t1.nickname} & ${t2.nickname}'s hands!`;
      checkWinConditions(state, now);
      bump(state, now);
      return { ok: true, value: undefined };
    }

    case "DUMPSTER_DIVE": {
      if (actor.role !== "IMPOSTER") return { ok: false, error: "Imposter power-up only." };
      if (state.curseRemainingMs > 0) return { ok: false, error: "Chained by Curse — only Impending Death works!" };
      const others = actor.powerUps.filter((p) => p.powerUp !== "DUMPSTER_DIVE");
      if (others.length > 0) {
        return { ok: false, error: "Use all your other Imposter power-ups before Dumpster Dive!" };
      }
      if (state.dumpsterDive) return { ok: false, error: "Dumpster Dive is already active!" };
      const target = state.members.find(
        (m) => m.id === opts?.targetMemberId && m.role === "CREWMATE" && m.alive
      );
      if (!target) return { ok: false, error: "Pick a living Crewmate target for Dumpster Dive." };

      actor.powerUps.splice(idx, 1);
      logPowerUpUse(state, actor, "DUMPSTER_DIVE", now, target);
      state.dumpsterDive = {
        phase: "INTRO_ZOOM",
        targetMemberId: target.id,
        introEndsAt: now + ANIM_DUMPSTER_INTRO_MS,
      };
      // Set turn to a living Crewmate who holds a Dumpster card (not the target if possible)
      const holder =
        getLivingCrewmates(state).find((m) => m.id !== target.id && m.dumpsterCards.length > 0) ??
        getLivingCrewmates(state).find((m) => m.dumpsterCards.length > 0);
      if (holder) {
        state.currentTurnMemberId = holder.id;
        state.turnDeadlineAt = now + ANIM_DUMPSTER_INTRO_MS + TURN_AUTO_PASS_MS;
      }
      state.lastPassNote = `DUMPSTER DIVE! Target: ${target.nickname} — pass all 6 Dumpster cards!`;
      bump(state, now);
      return { ok: true, value: undefined };
    }
  }
}

// Friends-mode Host anti-talking removal
export function hostRemoveCrewPowerUp(
  state: RoomState,
  hostId: string,
  targetMemberId: string,
  powerUpId: string,
  now = Date.now()
): RuleResult<void> {
  const host = state.members.find((m) => m.id === hostId);
  if (!host || !host.isHost || state.settings.mode !== "FRIENDS") {
    return { ok: false, error: "Only the Friends-mode Host can remove a power-up." };
  }
  const target = state.members.find((m) => m.id === targetMemberId && m.role === "CREWMATE");
  if (!target) return { ok: false, error: "Crewmate not found." };
  const idx = target.powerUps.findIndex((p) => p.id === powerUpId);
  if (idx === -1) return { ok: false, error: "Power-up not found." };
  const [removed] = target.powerUps.splice(idx, 1);
  state.lastPassNote = `Host removed ${CREW_POWERUP_CATALOG[removed.powerUp as CrewPowerUpType]?.name ?? removed.powerUp} from ${target.nickname} (talking penalty)!`;
  bump(state, now);
  return { ok: true, value: undefined };
}

// ---------- Passing (Normal Turn, Quick Trade Free Drag, Dumpster Dive) ----------

export function passCard(
  state: RoomState,
  actorId: string,
  cardId: string,
  targetMemberId?: string,
  now = Date.now()
): RuleResult<{ toMember: RoomMember; won: boolean }> {
  if (state.phase !== "PLAYING") return { ok: false, error: "Game is not active." };
  if (state.killSequence) {
    return { ok: false, error: "Passing paused while Imposter strikes!" };
  }
  const actor = state.members.find((m) => m.id === actorId);
  if (!actor || !actor.alive || actor.role !== "CREWMATE") {
    return { ok: false, error: "Only living Crewmates can pass cards." };
  }

  // Quick Trade: free dragging to ANY living Crewmate!
  if (state.quickTradeRemainingMs > 0) {
    const dest = state.members.find(
      (m) => m.id === targetMemberId && m.role === "CREWMATE" && m.alive && m.id !== actor.id
    );
    if (!dest) return { ok: false, error: "Drag onto any living Crewmate." };
    const idx = actor.colourCards.findIndex((c) => c.id === cardId);
    if (idx === -1) return { ok: false, error: "Colour card not found." };
    const [card] = actor.colourCards.splice(idx, 1);
    dest.colourCards.push(card);
    dest.lastIncoming = {
      fromMemberId: actor.id,
      fromNickname: actor.nickname,
      colour: card.colour,
      kind: "COLOUR",
      receivedAt: now,
    };
    state.lastPassNote = `${actor.nickname} Quick-Traded a card to ${dest.nickname}.`;
    const won = checkWinConditions(state, now);
    if (!won) bump(state, now);
    return { ok: true, value: { toMember: dest, won } };
  }

  // Dumpster Dive Active: pass Dumpster cards one at a time in turn until all 6 reach target!
  if (state.dumpsterDive) {
    if (state.dumpsterDive.phase !== "ACTIVE") {
      return { ok: false, error: "Hold on — Dumpster Dive zooming in!" };
    }
    if (state.currentTurnMemberId !== actor.id) {
      return { ok: false, error: "Wait for your turn to pass a Dumpster card." };
    }
    const dIdx = actor.dumpsterCards.findIndex((d) => d.id === cardId);
    if (dIdx === -1) return { ok: false, error: "Pass a Dumpster card!" };
    const next = getNextLivingCrewmate(state, actor.id);
    if (!next) return { ok: false, error: "No living neighbour." };
    const [dCard] = actor.dumpsterCards.splice(dIdx, 1);
    next.dumpsterCards.push(dCard);
    next.lastIncoming = {
      fromMemberId: actor.id,
      fromNickname: actor.nickname,
      kind: "DUMPSTER",
      receivedAt: now,
    };

    const target = state.members.find((m) => m.id === state.dumpsterDive?.targetMemberId);
    const totalInPlay = getLivingCrewmates(state).reduce((s, m) => s + m.dumpsterCards.length, 0);

    // When ALL remaining Dumpster cards reach the target → remove them, target survives, colours return!
    if (target && target.dumpsterCards.length >= totalInPlay) {
      for (const m of state.members) m.dumpsterCards = [];
      state.dumpsterDive = null;
      const resolved = resolveNextNormalPasser(state, next.id);
      state.currentTurnMemberId = resolved.member?.id ?? null;
      state.turnDeadlineAt = resolved.member ? now + TURN_AUTO_PASS_MS : null;
      state.lastPassNote =
        resolved.skippedNames.length > 0 && resolved.member
          ? `All Dumpster cards reached ${target.nickname} — cleared! ${resolved.skippedNames.join(", ")} skipped (<${state.roundCrewCount}) → ${resolved.member.nickname}'s turn.`
          : `All Dumpster cards reached ${target.nickname} — cleared! Colour cards return.`;
      bump(state, now);
      return { ok: true, value: { toMember: next, won: false } };
    }

    // Advance turn to next living Crewmate who has a Dumpster card (skip target when empty)
    let cursor = next;
    for (let i = 0; i < 10; i++) {
      if (cursor.id !== state.dumpsterDive.targetMemberId && cursor.dumpsterCards.length > 0) break;
      const candidate = getNextLivingCrewmate(state, cursor.id);
      if (!candidate) break;
      cursor = candidate;
    }
    state.currentTurnMemberId = cursor.id;
    state.turnDeadlineAt = now + TURN_AUTO_PASS_MS;
    state.lastPassNote = `${actor.nickname} passed a Dumpster card to ${next.nickname}.`;
    bump(state, now);
    return { ok: true, value: { toMember: next, won: false } };
  }

  // Normal Turn-Based Single-Card Passing
  if (state.currentTurnMemberId !== actor.id) {
    return { ok: false, error: "Wait for your turn to pass a card." };
  }
  if (actor.colourCards.length < state.roundCrewCount) {
    return { ok: false, error: `Holding fewer than ${state.roundCrewCount} cards — pass skipped!` };
  }
  const next = getNextLivingCrewmate(state, actor.id);
  if (!next) return { ok: false, error: "No living neighbour to pass to." };
  const idx = actor.colourCards.findIndex((c) => c.id === cardId);
  if (idx === -1) return { ok: false, error: "Card not found in your hand." };

  const [card] = actor.colourCards.splice(idx, 1);
  next.colourCards.push(card);
  next.lastIncoming = {
    fromMemberId: actor.id,
    fromNickname: actor.nickname,
    colour: card.colour,
    kind: "COLOUR",
    receivedAt: now,
  };
  const resolved = resolveNextNormalPasser(state, next.id);
  state.currentTurnMemberId = resolved.member?.id ?? null;
  state.turnDeadlineAt = resolved.member ? now + TURN_AUTO_PASS_MS : null;
  state.lastPassNote =
    resolved.skippedNames.length > 0 && resolved.member
      ? `${actor.nickname} passed to ${next.nickname}. ${resolved.skippedNames.join(", ")} skipped (<${state.roundCrewCount}) → ${resolved.member.nickname}'s turn!`
      : `${actor.nickname} passed a card to ${next.nickname}.`;

  const won = checkWinConditions(state, now);
  if (!won) bump(state, now);
  return { ok: true, value: { toMember: next, won } };
}

export function autoPassCurrentTurn(
  state: RoomState,
  rng: () => number = Math.random,
  now = Date.now()
): boolean {
  if (state.phase !== "PLAYING" || !state.currentTurnMemberId) return false;
  if (state.quickTradeRemainingMs > 0) return false;
  if (state.killSequence !== null) return false;
  if (state.dumpsterDive && state.dumpsterDive.phase !== "ACTIVE") return false;

  const actor = state.members.find((m) => m.id === state.currentTurnMemberId);
  if (!actor || !actor.alive) {
    const next = getLivingCrewmates(state)[0];
    state.currentTurnMemberId = next?.id ?? null;
    state.turnDeadlineAt = next ? now + TURN_AUTO_PASS_MS : null;
    bump(state, now);
    return true;
  }

  if (state.dumpsterDive?.phase === "ACTIVE") {
    if (actor.dumpsterCards.length === 0) return false;
    return passCard(state, actor.id, actor.dumpsterCards[0].id, undefined, now).ok;
  }

  if (actor.colourCards.length === 0) return false;
  // Option A (anti-loop): if turn ever sits on someone < N cards, skip immediately!
  if (actor.colourCards.length < state.roundCrewCount) {
    const resolved = resolveNextNormalPasser(state, actor.id);
    if (resolved.member && resolved.member.id !== actor.id) {
      state.currentTurnMemberId = resolved.member.id;
      state.turnDeadlineAt = now + TURN_AUTO_PASS_MS;
      state.lastPassNote = `${actor.nickname} skipped (<${state.roundCrewCount} cards) — ${resolved.member.nickname}'s turn!`;
      bump(state, now);
      return true;
    }
  }
  let pickIdx = Math.floor(rng() * actor.colourCards.length) % actor.colourCards.length;
  if (actor.isBot) {
    const nonMatching = actor.colourCards
      .map((c, i) => ({ c, i }))
      .filter((x) => x.c.colour !== actor.assignedColour);
    if (nonMatching.length > 0) {
      pickIdx = nonMatching[Math.floor(rng() * nonMatching.length) % nonMatching.length].i;
    }
  }
  return passCard(state, actor.id, actor.colourCards[pickIdx].id, undefined, now).ok;
}

/**
 * Advances server timers deterministically by elapsed milliseconds.
 * Returns true when state changed enough to broadcast.
 */
export function tickGameTimers(state: RoomState, now = Date.now()): boolean {
  let changed = false;
  const elapsed = Math.max(0, Math.min(2000, now - state.lastTickAt));
  state.lastTickAt = now;

  // Always clear finished animations — even after phase transitions to ENDED!
  if (state.activeAnimation && now >= state.activeAnimation.endsAt) {
    state.activeAnimation = null;
    changed = true;
  }

  if (state.phase === "IMPOSTER_PEEK") {
    return finishImposterPeek(state, now);
  }
  if (state.phase !== "PLAYING") {
    if (changed) bump(state, now);
    return changed;
  }

  // Advance kill sequence: MARK_X -> RESUME_COUNTDOWN (3,2,1) -> Resume passing + fresh 20s timer!
  if (state.killSequence) {
    if (
      state.killSequence.phase === "MARK_X" &&
      state.killSequence.phaseEndsAt &&
      now >= state.killSequence.phaseEndsAt
    ) {
      state.killSequence = {
        ...state.killSequence,
        phase: "RESUME_COUNTDOWN",
        phaseEndsAt: now + KILL_RESUME_COUNTDOWN_MS,
      };
      changed = true;
    } else if (
      state.killSequence.phase === "RESUME_COUNTDOWN" &&
      state.killSequence.phaseEndsAt &&
      now >= state.killSequence.phaseEndsAt
    ) {
      state.killSequence = null;
      state.killRemainingMs = KILL_COUNTDOWN_MS;
      if (!state.dumpsterDive) {
        const resolved = resolveNextNormalPasser(state, state.currentTurnMemberId);
        state.currentTurnMemberId = resolved.member?.id ?? null;
      }
      state.turnDeadlineAt = state.currentTurnMemberId ? now + TURN_AUTO_PASS_MS : null;
      state.lastPassNote = "Round resumed — pass cards!";
      changed = true;
    }
    if (changed) bump(state, now);
    return changed;
  }

  // Advance Dumpster Dive intro zoom → active
  if (state.dumpsterDive?.phase === "INTRO_ZOOM" && now >= state.dumpsterDive.introEndsAt) {
    state.dumpsterDive.phase = "ACTIVE";
    state.turnDeadlineAt = now + TURN_AUTO_PASS_MS;
    changed = true;
  }

  // Quick Trade countdown + 1.5s Crew-only flash peek expiration
  if (state.quickTradeRemainingMs > 0) {
    state.quickTradeRemainingMs = Math.max(0, state.quickTradeRemainingMs - elapsed);
    changed = true;
    if (state.quickTradeFlashEndsAt && now >= state.quickTradeFlashEndsAt) {
      state.quickTradeFlashEndsAt = null;
    }
    if (state.quickTradeRemainingMs === 0) {
      state.quickTradeFlashEndsAt = null;
      // If ANY Crewmate ends with > N colour cards, remove 2s ONCE total + pulse red border!
      const offenders = getLivingCrewmates(state).filter(
        (m) => m.colourCards.length > state.roundCrewCount
      );
      if (offenders.length > 0) {
        state.killRemainingMs = Math.max(0, state.killRemainingMs - QUICK_TRADE_PENALTY_MS);
        for (const o of offenders) o.penaltyPulseUntil = now + 2600;
        state.lastPassNote = `Quick Trade ended — >${state.roundCrewCount} cards penalty! -2s off kill countdown.`;
      } else {
        state.lastPassNote = "Quick Trade ended — kill countdown resumes!";
      }
      if (!state.dumpsterDive) {
        const resolved = resolveNextNormalPasser(state, state.currentTurnMemberId);
        state.currentTurnMemberId = resolved.member?.id ?? null;
        if (resolved.skippedNames.length > 0 && resolved.member) {
          state.lastPassNote += ` ${resolved.skippedNames.join(", ")} skipped (<${state.roundCrewCount}) → ${resolved.member.nickname}'s turn!`;
        }
      }
      state.turnDeadlineAt = state.currentTurnMemberId ? now + TURN_AUTO_PASS_MS : null;
    }
    if (changed) bump(state, now);
    return changed;
  }

  // Curse timer
  if (state.curseRemainingMs > 0) {
    state.curseRemainingMs = Math.max(0, state.curseRemainingMs - elapsed);
    changed = true;
  }

  // Kill countdown (frozen during active animations, Quick Trade & killSequence; RUNS during Dumpster Dive!)
  if (!isCountdownFrozen(state, now) && state.killRemainingMs > 0) {
    const prev = state.killRemainingMs;
    state.killRemainingMs = Math.max(0, state.killRemainingMs - elapsed);
    changed = true;
    // The moment 20s reaches 0s -> STOP card sharing & zoom everyone out until Imposter kills!
    if (prev > 0 && state.killRemainingMs === 0 && state.curseRemainingMs <= 0) {
      state.killSequence = {
        phase: "WAITING_FOR_KILL",
        targetMemberId: null,
        targetNickname: null,
        savedByLife: false,
        phaseEndsAt: null,
        method: null,
      };
      state.turnDeadlineAt = null;
      state.lastPassNote = "0s! Cards paused — waiting for the Imposter to strike!";
    }
  }

  if (changed) bump(state, now);
  return changed;
}

export function setMemberConnection(
  state: RoomState,
  memberId: string,
  connected: boolean,
  now = Date.now()
): void {
  const member = state.members.find((m) => m.id === memberId);
  if (!member) return;
  member.connected = connected;
  member.lastSeenAt = now;
  bump(state, now);
}

// ---------- Strict Per-Socket Hidden-Information Projection ----------

export function projectRoomForMember(
  state: RoomState,
  memberId: string,
  devBotsEnabled: boolean,
  now = Date.now()
): ClientRoomView {
  const self = state.members.find((m) => m.id === memberId);
  const playing = getPlayingMembers(state);
  const crewmateCount =
    state.phase === "LOBBY" ? Math.max(0, playing.length - IMPOSTER_COUNT) : state.roundCrewCount;
  const eligibility = getStartEligibility(state);
  const revealAll = state.phase === "ENDED";
  const isEliminatedCrewSpectator =
    state.phase === "PLAYING" && Boolean(self && self.role === "CREWMATE" && !self.alive);
  // Decision 1B: 1.5s colour flash peek strictly ONLY for Crewmates (NEVER Imposter!)
  const quickTradeFlashActive =
    state.phase === "PLAYING" &&
    state.quickTradeRemainingMs > 0 &&
    Boolean(state.quickTradeFlashEndsAt && now < state.quickTradeFlashEndsAt) &&
    self?.role === "CREWMATE";

  let crewSelectedVisible: CrewPowerUpType[] | null = null;
  if (state.phase === "CREW_PICK_POWERUPS" && (self?.role === "CREWMATE" || self?.isHost)) {
    crewSelectedVisible = [...state.crewSelectedPowerUps];
  } else if (
    state.phase === "IMPOSTER_PEEK" &&
    self?.role === "IMPOSTER" &&
    state.imposterPeekEndsAt &&
    now < state.imposterPeekEndsAt
  ) {
    crewSelectedVisible = [...state.crewSelectedPowerUps];
  }

  const imposterSelectedVisible: ImposterPowerUpType[] | null =
    self?.role === "IMPOSTER" &&
    (state.phase === "IMPOSTER_PICK_POWERUPS" || state.phase === "PLAYING" || revealAll)
      ? [...state.imposterSelectedPowerUps]
      : null;

  const turnMember = state.currentTurnMemberId
    ? state.members.find((m) => m.id === state.currentTurnMemberId)
    : undefined;

  const hostCrewPowerUps =
    state.settings.mode === "FRIENDS" && self?.isHost
      ? state.members
          .filter((m) => m.role === "CREWMATE" && m.alive)
          .map((m) => ({
            memberId: m.id,
            nickname: m.nickname,
            powerUps: m.powerUps.map((p) => ({ ...p })),
          }))
      : null;

  // Privacy-safe aggregate team count ONLY for Crewmates & Host (strictly null for Imposter!)
  let crewTeamPowerUpsRemaining: ClientRoomView["crewTeamPowerUpsRemaining"] = null;
  if (
    state.phase === "PLAYING" &&
    self &&
    (self.role === "CREWMATE" || self.isHost) &&
    self.role !== "IMPOSTER"
  ) {
    const counts: Partial<Record<CrewPowerUpType, number>> = {};
    let total = 0;
    for (const m of state.members) {
      if (m.role !== "CREWMATE" || !m.alive) continue;
      for (const p of m.powerUps) {
        if (p.powerUp in CREW_POWERUP_CATALOG) {
          const t = p.powerUp as CrewPowerUpType;
          counts[t] = (counts[t] ?? 0) + 1;
          total += 1;
        }
      }
    }
    crewTeamPowerUpsRemaining = { total, counts };
  }

  return {
    code: state.code,
    phase: state.phase,
    settings: { ...state.settings },
    members: state.members
      .slice()
      .sort((a, b) => {
        if (!a.isPlaying && b.isPlaying) return -1;
        if (a.isPlaying && !b.isPlaying) return 1;
        return a.seatIndex - b.seatIndex;
      })
      .map((m) => ({
        id: m.id,
        nickname: m.nickname,
        seatIndex: m.seatIndex,
        isHost: m.isHost,
        isPlaying: m.isPlaying,
        isBot: m.isBot,
        connected: m.connected,
        alive: m.alive,
        role: m.role,
        colourCardCount: m.colourCards.length,
        dumpsterCardCount: state.dumpsterDive ? m.dumpsterCards.length : 0,
        penaltyPulseActive: Boolean(m.penaltyPulseUntil && now < m.penaltyPulseUntil),
        ...(revealAll ? { revealedColour: m.assignedColour } : {}),
        ...(isEliminatedCrewSpectator && m.role === "CREWMATE"
          ? {
              spectatorDetails: (() => {
                const colourCounts: Partial<Record<CardColour, number>> = {};
                for (const c of m.colourCards) {
                  colourCounts[c.colour] = (colourCounts[c.colour] ?? 0) + 1;
                }
                const ownColourCount = m.alive
                  ? m.assignedColour
                    ? m.colourCards.filter((c) => c.colour === m.assignedColour).length
                    : 0
                  : m.ownColourCountAtDeath ?? 0;
                return {
                  assignedColour: m.assignedColour,
                  ownColourCount,
                  targetCount: state.roundCrewCount,
                  colourCounts,
                  powerUps: m.powerUps.map((p) => p.powerUp),
                };
              })(),
            }
          : {}),
        ...(quickTradeFlashActive && m.role === "CREWMATE" && m.alive
          ? { quickTradeFlashColour: m.assignedColour }
          : {}),
      })),
    selfId: self?.id ?? "",
    self: {
      id: self?.id ?? "",
      role: self?.role ?? null,
      alive: self?.alive ?? true,
      assignedColour: self?.assignedColour ?? null,
      colourCards: self ? self.colourCards.map((c) => ({ ...c })) : [],
      dumpsterCards: self ? self.dumpsterCards.map((d) => ({ ...d })) : [],
      dumpsterCount: self?.dumpsterCards.length ?? 0,
      powerUps: self ? self.powerUps.map((p) => ({ ...p })) : [],
      lastIncoming: self?.lastIncoming ?? null,
      isMyTurn: Boolean(self && state.currentTurnMemberId === self.id),
      penaltyPulseActive: Boolean(self?.penaltyPulseUntil && now < self.penaltyPulseUntil),
    },
    isRoomController: Boolean(self?.isHost),
    playingCount: playing.length,
    crewmateCount,
    roundCrewCount: state.roundCrewCount,
    maxMembers: getMaxLobbyMembers(state.settings.mode),
    canStart: eligibility.canStart,
    startBlockedReason: eligibility.reason,
    powerUpLimits: computePowerUpLimits(
      crewmateCount || MIN_CREWMATES,
      state.settings.crewPowerUpLimitDelta,
      state.settings.imposterPowerUpLimitDelta
    ),
    devBotsEnabled,
    crewSelectedPowerUps: crewSelectedVisible,
    imposterSelectedPowerUps: imposterSelectedVisible,
    imposterPeekEndsAt: state.phase === "IMPOSTER_PEEK" ? state.imposterPeekEndsAt : null,
    currentTurnMemberId: state.currentTurnMemberId,
    currentTurnNickname: turnMember?.nickname ?? null,
    turnDeadlineAt: state.turnDeadlineAt,
    lastPassNote: state.lastPassNote,
    killRemainingMs: Math.round(state.killRemainingMs),
    killCountdownFrozen: isCountdownFrozen(state, now),
    canNormalKill: canImposterNormalKill(state),
    canImpendingDeath: canImposterImpendingDeath(state),
    curseActive: state.curseRemainingMs > 0,
    curseRemainingMs: Math.round(state.curseRemainingMs),
    quickTradeActive: state.quickTradeRemainingMs > 0,
    quickTradeRemainingMs: Math.round(state.quickTradeRemainingMs),
    quickTradeFlashActive,
    dumpsterDive: state.dumpsterDive
      ? {
          phase: state.dumpsterDive.phase,
          targetMemberId: state.dumpsterDive.targetMemberId,
          targetNickname:
            state.members.find((m) => m.id === state.dumpsterDive?.targetMemberId)?.nickname ?? "",
          introEndsAt: state.dumpsterDive.introEndsAt,
        }
      : null,
    killSequence: state.killSequence ? { ...state.killSequence } : null,
    activeAnimation: state.activeAnimation,
    hostCrewPowerUps,
    crewTeamPowerUpsRemaining,
    winner: state.winner,
    winReason: state.winReason,
    recap:
      revealAll && state.winner
        ? {
            winner: state.winner,
            winReason: state.winReason,
            durationMs:
              state.gameStartedAt && state.gameEndedAt
                ? Math.max(0, state.gameEndedAt - state.gameStartedAt)
                : 0,
            imposterNickname:
              state.members.find((m) => m.role === "IMPOSTER")?.nickname ?? "—",
            kills: [...state.killLog],
            powerUpsUsed: [...state.powerUpLog],
            crewProgress: state.members
              .filter((m) => m.role === "CREWMATE")
              .sort((a, b) => a.seatIndex - b.seatIndex)
              .map((m) => ({
                memberId: m.id,
                nickname: m.nickname,
                colour: m.assignedColour,
                alive: m.alive,
                progress: m.alive
                  ? m.assignedColour
                    ? m.colourCards.filter((c) => c.colour === m.assignedColour).length
                    : 0
                  : m.ownColourCountAtDeath ?? 0,
                target: state.roundCrewCount,
              })),
          }
        : null,
    serverNow: now,
    version: state.version,
  };
}
