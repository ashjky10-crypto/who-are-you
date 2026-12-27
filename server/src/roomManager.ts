import crypto from "node:crypto";
import {
  IMPOSTER_POWERUP_CATALOG,
  addDevBot,
  autoPassCurrentTurn,
  computePowerUpLimits,
  confirmCrewPowerUps,
  confirmImposterPowerUpsAndDeal,
  createRoom,
  finishImposterPeek,
  generateRoomCode,
  hostRemoveCrewPowerUp,
  joinOrReconnectMember,
  normalizeRoomCode,
  passCard,
  performKill,
  projectRoomForMember,
  removeMember,
  returnToLobby,
  setCrewPowerUps,
  setMemberConnection,
  startLobbyMatch,
  startRematch,
  tickGameTimers,
  updateRoomSettings,
  usePowerUp,
  type ClientRoomView,
  type CrewPowerUpType,
  type GameMode,
  type ImposterPowerUpType,
  type RoomSettings,
  type RoomState,
} from "../../shared/src/index.js";

const ROOM_TTL_MS = 1000 * 60 * 60 * 4;

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString("hex")}`;
}

function makeToken(): string {
  return crypto.randomBytes(20).toString("hex");
}

export class RoomManager {
  private rooms = new Map<string, RoomState>();
  private socketMembers = new Map<string, { code: string; memberId: string }>();
  private peekTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private botPickTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private botKillDueAt = new Map<string, number>();
  private botQuickTradeLastAt = new Map<string, number>();
  public readonly devBotsEnabled: boolean;
  private onRoomChanged: ((state: RoomState) => void) | null = null;

  constructor(devBotsEnabled: boolean) {
    this.devBotsEnabled = devBotsEnabled;

    // Authoritative 250ms loop: kill countdown, curse, QT, animations, 4s auto-pass, dev bots
    const timer = setInterval(() => {
      const now = Date.now();
      for (const [code, room] of this.rooms.entries()) {
        const anyConnected = room.members.some((m) => !m.isBot && m.connected);
        if (!anyConnected && now - room.updatedAt > ROOM_TTL_MS) {
          this.clearRoomTimers(code);
          this.rooms.delete(code);
          continue;
        }

        let dirty = false;

        if (room.phase === "IMPOSTER_PEEK") {
          if (finishImposterPeek(room, now)) {
            this.scheduleBotImposterPickIfNeeded(room);
            dirty = true;
          }
        } else if (room.phase === "PLAYING") {
          if (tickGameTimers(room, now)) {
            dirty = true;
          }

          // Dev Bot Imposter AI: smart target selection (closest Crewmate to winning!)
          if (this.devBotsEnabled) {
            const imp = room.members.find((m) => m.role === "IMPOSTER");
            if (imp?.isBot) {
              // At 0:00 kill pause, wait 1.1s then kill the Crewmate closest to winning
              if (room.killSequence?.phase === "WAITING_FOR_KILL" && room.curseRemainingMs <= 0) {
                const due = this.botKillDueAt.get(code);
                if (due === undefined) {
                  this.botKillDueAt.set(code, now + 1100);
                } else if (now >= due) {
                  this.botKillDueAt.delete(code);
                  const targets = room.members.filter(
                    (m) => m.isPlaying && m.role === "CREWMATE" && m.alive
                  );
                  if (targets.length > 0) {
                    const ranked = targets
                      .map((m) => ({
                        m,
                        score: m.assignedColour
                          ? m.colourCards.filter((c) => c.colour === m.assignedColour).length
                          : 0,
                        jitter: Math.random(),
                      }))
                      .sort((a, b) => b.score - a.score || b.jitter - a.jitter);
                    const killRes = performKill(room, imp.id, ranked[0].m.id, now);
                    if (killRes.ok) dirty = true;
                  }
                }
              } else {
                this.botKillDueAt.delete(code);
              }

              // Mid-round: use Impending Death once unlocked if any Crewmate is 1 card from winning!
              const impDeathCard = imp.powerUps.find((p) => p.powerUp === "IMPENDING_DEATH");
              if (
                impDeathCard &&
                !room.killSequence &&
                !room.activeAnimation &&
                room.killRemainingMs > 2000 &&
                room.killRemainingMs <= 15_000
              ) {
                const threats = room.members.filter(
                  (m) =>
                    m.isPlaying &&
                    m.role === "CREWMATE" &&
                    m.alive &&
                    m.assignedColour &&
                    m.colourCards.filter((c) => c.colour === m.assignedColour).length >=
                      room.roundCrewCount - 1
                );
                if (threats.length > 0) {
                  const res = usePowerUp(
                    room,
                    imp.id,
                    impDeathCard.id,
                    { targetMemberId: threats[0].id },
                    Math.random,
                    now
                  );
                  if (res.ok) dirty = true;
                }
              }
            }
          }

          // Smart Bot Crewmates during Quick Trade: pass a non-matching card to someone < N cards!
          if (this.devBotsEnabled && room.quickTradeRemainingMs > 500 && !room.killSequence) {
            const last = this.botQuickTradeLastAt.get(code) ?? 0;
            if (now - last >= 1100) {
              const botCrews = room.members.filter(
                (m) => m.isPlaying && m.role === "CREWMATE" && m.alive && m.isBot
              );
              const receivers = room.members.filter(
                (m) =>
                  m.isPlaying &&
                  m.role === "CREWMATE" &&
                  m.alive &&
                  m.colourCards.length < room.roundCrewCount
              );
              for (const bot of botCrews) {
                const nonMatch = bot.colourCards.find((c) => c.colour !== bot.assignedColour);
                const dest = receivers.find((r) => r.id !== bot.id);
                if (nonMatch && dest) {
                  const res = passCard(room, bot.id, nonMatch.id, dest.id, now);
                  if (res.ok) {
                    this.botQuickTradeLastAt.set(code, now);
                    dirty = true;
                    break;
                  }
                }
              }
            }
          } else {
            this.botQuickTradeLastAt.delete(code);
          }

          // Smart turn passing: bot Crewmates keep matches & pass junk / Dumpster cards!
          if (
            room.currentTurnMemberId &&
            room.turnDeadlineAt &&
            room.quickTradeRemainingMs <= 0 &&
            !room.killSequence &&
            (!room.dumpsterDive || room.dumpsterDive.phase === "ACTIVE")
          ) {
            const active = room.members.find((m) => m.id === room.currentTurnMemberId);
            if (active?.isBot) {
              if (now >= room.turnDeadlineAt - 2800) {
                let smartPassed = false;
                if (room.dumpsterDive?.phase === "ACTIVE" && active.dumpsterCards.length > 0) {
                  smartPassed = passCard(room, active.id, active.dumpsterCards[0].id, undefined, now).ok;
                } else if (active.colourCards.length > 0) {
                  const nonMatch = active.colourCards.find((c) => c.colour !== active.assignedColour);
                  const chosen = nonMatch ?? active.colourCards[0];
                  smartPassed = passCard(room, active.id, chosen.id, undefined, now).ok;
                }
                if (smartPassed || autoPassCurrentTurn(room, Math.random, now)) {
                  dirty = true;
                }
              }
            } else if (now >= room.turnDeadlineAt && autoPassCurrentTurn(room, Math.random, now)) {
              dirty = true;
            }
          }
        }

        if (dirty) {
          this.onRoomChanged?.(room);
        }
      }
    }, 250);
    if (typeof timer.unref === "function") timer.unref();
  }

  setBroadcaster(fn: (state: RoomState) => void): void {
    this.onRoomChanged = fn;
  }

  private clearRoomTimers(code: string): void {
    const pt = this.peekTimers.get(code);
    if (pt) clearTimeout(pt);
    this.peekTimers.delete(code);
    const bt = this.botPickTimers.get(code);
    if (bt) clearTimeout(bt);
    this.botPickTimers.delete(code);
    this.botKillDueAt.delete(code);
    this.botQuickTradeLastAt.delete(code);
  }

  private scheduleExactPeekEnd(room: RoomState): void {
    const existing = this.peekTimers.get(room.code);
    if (existing) clearTimeout(existing);
    if (room.phase !== "IMPOSTER_PEEK" || !room.imposterPeekEndsAt) return;
    const delay = Math.max(0, room.imposterPeekEndsAt - Date.now());
    const tid = setTimeout(() => {
      this.peekTimers.delete(room.code);
      if (finishImposterPeek(room, Date.now())) {
        this.scheduleBotImposterPickIfNeeded(room);
        this.onRoomChanged?.(room);
      }
    }, delay);
    if (typeof tid.unref === "function") tid.unref();
    this.peekTimers.set(room.code, tid);
  }

  private scheduleBotImposterPickIfNeeded(room: RoomState): void {
    if (!this.devBotsEnabled || room.phase !== "IMPOSTER_PICK_POWERUPS") return;
    const imp = room.members.find((m) => m.role === "IMPOSTER");
    if (!imp || !imp.isBot) return;

    const existing = this.botPickTimers.get(room.code);
    if (existing) clearTimeout(existing);

    const tid = setTimeout(() => {
      this.botPickTimers.delete(room.code);
      if (room.phase !== "IMPOSTER_PICK_POWERUPS") return;
      const limits = computePowerUpLimits(
        room.roundCrewCount,
        room.settings.crewPowerUpLimitDelta,
        room.settings.imposterPowerUpLimitDelta
      );
      const allOptions = Object.keys(IMPOSTER_POWERUP_CATALOG) as ImposterPowerUpType[];
      const pick = allOptions.slice(0, limits.imposterLimit);
      confirmImposterPowerUpsAndDeal(room, imp.id, pick, Math.random, Date.now());
      this.onRoomChanged?.(room);
    }, 900);
    if (typeof tid.unref === "function") tid.unref();
    this.botPickTimers.set(room.code, tid);
  }

  private getRoom(rawCode: string): RoomState | undefined {
    return this.rooms.get(normalizeRoomCode(rawCode));
  }

  create(socketId: string, nickname: string, mode: GameMode) {
    let code = generateRoomCode();
    while (this.rooms.has(code)) code = generateRoomCode();
    const creatorId = makeId("m");
    const creatorToken = makeToken();
    const res = createRoom({ code, mode, creatorNickname: nickname, creatorId, creatorToken });
    if (!res.ok) return res;
    this.rooms.set(code, res.value.state);
    this.socketMembers.set(socketId, { code, memberId: creatorId });
    return { ok: true as const, code, token: creatorToken, memberId: creatorId, state: res.value.state };
  }

  join(socketId: string, rawCode: string, nickname: string, existingToken?: string) {
    const room = this.getRoom(rawCode);
    if (!room) return { ok: false as const, error: "Room not found. Check the 6-character code." };
    const token = existingToken?.trim() || makeToken();
    const memberId = makeId("m");
    const res = joinOrReconnectMember(room, { nickname, token, memberId });
    if (!res.ok) return res;
    this.socketMembers.set(socketId, { code: room.code, memberId: res.value.member.id });
    return {
      ok: true as const,
      code: room.code,
      token,
      memberId: res.value.member.id,
      reconnected: res.value.reconnected,
      state: room,
    };
  }

  private resolveActor(rawCode: string, token: string) {
    const room = this.getRoom(rawCode);
    if (!room) return { ok: false as const, error: "Room not found." };
    const member = room.members.find((m) => m.token === token);
    if (!member) return { ok: false as const, error: "Session expired. Please rejoin." };
    return { ok: true as const, room, member };
  }

  updateSettings(rawCode: string, token: string, patch: Partial<RoomSettings>) {
    const resolved = this.resolveActor(rawCode, token);
    if (!resolved.ok) return resolved;
    const res = updateRoomSettings(resolved.room, resolved.member.id, patch);
    return res.ok ? { ok: true as const, state: resolved.room } : res;
  }

  addBot(rawCode: string, token: string) {
    const resolved = this.resolveActor(rawCode, token);
    if (!resolved.ok) return resolved;
    if (!resolved.member.isHost) return { ok: false as const, error: "Only the Host can add dev bots." };
    const res = addDevBot(resolved.room, {
      botId: makeId("bot"),
      botToken: `bot_${makeToken()}`,
      devBotsEnabled: this.devBotsEnabled,
    });
    return res.ok ? { ok: true as const, state: resolved.room } : res;
  }

  removeMember(rawCode: string, token: string, targetMemberId: string) {
    const resolved = this.resolveActor(rawCode, token);
    if (!resolved.ok) return resolved;
    const res = removeMember(resolved.room, resolved.member.id, targetMemberId);
    return res.ok ? { ok: true as const, state: resolved.room, removedId: targetMemberId } : res;
  }

  startMatch(rawCode: string, token: string) {
    const resolved = this.resolveActor(rawCode, token);
    if (!resolved.ok) return resolved;
    const res = startLobbyMatch(resolved.room, resolved.member.id);
    return res.ok ? { ok: true as const, state: resolved.room } : res;
  }

  rematch(rawCode: string, token: string) {
    const resolved = this.resolveActor(rawCode, token);
    if (!resolved.ok) return resolved;
    this.clearRoomTimers(resolved.room.code);
    const res = startRematch(resolved.room, resolved.member.id);
    return res.ok ? { ok: true as const, state: resolved.room } : res;
  }

  setCrewPowerUps(rawCode: string, token: string, powerUps: CrewPowerUpType[]) {
    const resolved = this.resolveActor(rawCode, token);
    if (!resolved.ok) return resolved;
    const res = setCrewPowerUps(resolved.room, resolved.member.id, powerUps);
    return res.ok ? { ok: true as const, state: resolved.room } : res;
  }

  confirmCrewPowerUps(rawCode: string, token: string) {
    const resolved = this.resolveActor(rawCode, token);
    if (!resolved.ok) return resolved;
    const res = confirmCrewPowerUps(resolved.room, resolved.member.id);
    if (!res.ok) return res;
    this.scheduleExactPeekEnd(resolved.room);
    return { ok: true as const, state: resolved.room };
  }

  confirmImposterPowerUps(rawCode: string, token: string, powerUps: ImposterPowerUpType[]) {
    const resolved = this.resolveActor(rawCode, token);
    if (!resolved.ok) return resolved;
    const res = confirmImposterPowerUpsAndDeal(resolved.room, resolved.member.id, powerUps);
    return res.ok ? { ok: true as const, state: resolved.room } : res;
  }

  passCard(rawCode: string, token: string, cardId: string, targetMemberId?: string) {
    const resolved = this.resolveActor(rawCode, token);
    if (!resolved.ok) return resolved;
    const res = passCard(resolved.room, resolved.member.id, cardId, targetMemberId);
    return res.ok ? { ok: true as const, state: resolved.room } : res;
  }

  kill(rawCode: string, token: string, targetMemberId: string) {
    const resolved = this.resolveActor(rawCode, token);
    if (!resolved.ok) return resolved;
    const res = performKill(resolved.room, resolved.member.id, targetMemberId);
    return res.ok ? { ok: true as const, state: resolved.room } : res;
  }

  usePowerUp(
    rawCode: string,
    token: string,
    powerUpId: string,
    targetMemberId?: string,
    secondTargetMemberId?: string
  ) {
    const resolved = this.resolveActor(rawCode, token);
    if (!resolved.ok) return resolved;
    const res = usePowerUp(resolved.room, resolved.member.id, powerUpId, {
      targetMemberId,
      secondTargetMemberId,
    });
    return res.ok ? { ok: true as const, state: resolved.room } : res;
  }

  hostRemovePowerUp(rawCode: string, token: string, targetMemberId: string, powerUpId: string) {
    const resolved = this.resolveActor(rawCode, token);
    if (!resolved.ok) return resolved;
    const res = hostRemoveCrewPowerUp(resolved.room, resolved.member.id, targetMemberId, powerUpId);
    return res.ok ? { ok: true as const, state: resolved.room } : res;
  }

  backToLobby(rawCode: string, token: string) {
    const resolved = this.resolveActor(rawCode, token);
    if (!resolved.ok) return resolved;
    this.clearRoomTimers(resolved.room.code);
    const res = returnToLobby(resolved.room, resolved.member.id);
    return res.ok ? { ok: true as const, state: resolved.room } : res;
  }

  disconnect(socketId: string): { code: string; state: RoomState } | null {
    const entry = this.socketMembers.get(socketId);
    if (!entry) return null;
    this.socketMembers.delete(socketId);
    const room = this.rooms.get(entry.code);
    if (!room) return null;
    const stillConnected = Array.from(this.socketMembers.values()).some(
      (other) => other.code === entry.code && other.memberId === entry.memberId
    );
    if (!stillConnected) setMemberConnection(room, entry.memberId, false);
    return { code: entry.code, state: room };
  }

  getSocketMember(socketId: string) {
    return this.socketMembers.get(socketId);
  }

  project(state: RoomState, memberId: string): ClientRoomView {
    return projectRoomForMember(state, memberId, this.devBotsEnabled);
  }
}
