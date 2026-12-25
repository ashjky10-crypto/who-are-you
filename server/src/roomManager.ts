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
          if (
            room.currentTurnMemberId &&
            room.turnDeadlineAt &&
            room.quickTradeRemainingMs <= 0 &&
            (!room.dumpsterDive || room.dumpsterDive.phase === "ACTIVE")
          ) {
            const active = room.members.find((m) => m.id === room.currentTurnMemberId);
            const shouldAuto = active?.isBot
              ? now >= room.turnDeadlineAt - 2800
              : now >= room.turnDeadlineAt;
            if (shouldAuto && autoPassCurrentTurn(room, Math.random, now)) {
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
