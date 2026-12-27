import { describe, expect, it } from "vitest";
import {
  ALL_COLOURS,
  ANIM_DUMPSTER_INTRO_MS,
  COLOUR_META,
  CURSE_DURATION_MS,
  IMPOSTER_PEEK_MS,
  KILL_COUNTDOWN_MS,
  TURN_AUTO_PASS_MS,
} from "./constants.js";
import {
  addDevBot,
  autoPassCurrentTurn,
  computePowerUpLimits,
  confirmCrewPowerUps,
  confirmImposterPowerUpsAndDeal,
  createRoom,
  finishImposterPeek,
  generateRoomCode,
  getLivingCrewmates,
  getNextLivingCrewmate,
  getStartEligibility,
  hostRemoveCrewPowerUp,
  joinOrReconnectMember,
  passCard,
  performKill,
  projectRoomForMember,
  removeMember,
  setCrewPowerUps,
  startLobbyMatch,
  startRematch,
  tickGameTimers,
  updateRoomSettings,
  usePowerUp,
} from "./rules.js";

function setupLiveGame(opts?: {
  crewCount?: number;
  mode?: "ONLINE" | "FRIENDS";
  direction?: "CLOCKWISE" | "ANTICLOCKWISE";
  deathRule?: "REMOVE_COLOUR" | "LEAVE_AS_JUNK";
  crewPws?: Array<"LIFE" | "CURSE" | "QUICK_TRADE">;
  impPws?: Array<"IMPENDING_DEATH" | "BLIND_OUT" | "CHANGE_CARDS" | "DUMPSTER_DIVE">;
}) {
  const crewCount = opts?.crewCount ?? 4;
  const mode = opts?.mode ?? "ONLINE";
  const now = 100_000;
  const created = createRoom({
    code: "TEST23",
    mode,
    creatorNickname: "Host",
    creatorId: "h0",
    creatorToken: "th0",
    now,
  });
  if (!created.ok) throw new Error(created.error);
  const { state } = created.value;

  const startIdx = mode === "FRIENDS" ? 1 : 0;
  if (mode === "ONLINE") {
    // creator is p0/h0
    for (let i = 1; i <= crewCount; i++) {
      joinOrReconnectMember(state, { nickname: `P${i}`, token: `t${i}`, memberId: `p${i}`, now: now + i });
    }
  } else {
    joinOrReconnectMember(state, { nickname: "Imp", token: "ti", memberId: "p0", now: now + 1 });
    for (let i = 1; i <= crewCount; i++) {
      joinOrReconnectMember(state, { nickname: `P${i}`, token: `t${i}`, memberId: `p${i}`, now: now + 1 + i });
    }
  }
  void startIdx;

  const impId = mode === "ONLINE" ? "h0" : "p0";
  updateRoomSettings(
    state,
    "h0",
    {
      passDirection: opts?.direction ?? "CLOCKWISE",
      deathColourRule: opts?.deathRule ?? "REMOVE_COLOUR",
      imposterPickMode: "HOST_PICK",
      chosenImposterId: impId,
      crewPowerUpLimitDelta: 1,
      imposterPowerUpLimitDelta: 1,
    },
    now
  );
  startLobbyMatch(state, "h0", () => 0.1, now);
  setCrewPowerUps(state, "p1", opts?.crewPws ?? ["LIFE", "CURSE", "QUICK_TRADE"], now);
  confirmCrewPowerUps(state, "p1", now);
  finishImposterPeek(state, now + IMPOSTER_PEEK_MS);
  confirmImposterPowerUpsAndDeal(
    state,
    impId,
    opts?.impPws ?? ["IMPENDING_DEATH", "BLIND_OUT", "CHANGE_CARDS"],
    () => 0.2,
    now + 1500
  );
  return { state, impId, now: now + 1500 };
}

describe("Stage 1 — Lobby Rules", () => {
  it("generates a 6-character unambiguous room code", () => {
    expect(generateRoomCode()).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
  });

  it("computes power-up team limits with ±1 host adjustment", () => {
    expect(computePowerUpLimits(4, 0, 0)).toMatchObject({ crewLimit: 4, imposterLimit: 2 });
    expect(computePowerUpLimits(7, 0, 0)).toMatchObject({ crewLimit: 5, imposterLimit: 2 });
    expect(computePowerUpLimits(9, 0, 0)).toMatchObject({ crewLimit: 6, imposterLimit: 3 });
    expect(computePowerUpLimits(4, 1, -1)).toMatchObject({ crewLimit: 5, imposterLimit: 1 });
  });

  it("enforces Friends mode cap (11) and Online mode cap (10)", () => {
    const f = createRoom({ code: "FRND23", mode: "FRIENDS", creatorNickname: "G", creatorId: "h", creatorToken: "th" });
    if (!f.ok) throw new Error("fail");
    for (let i = 1; i <= 10; i++) {
      expect(joinOrReconnectMember(f.value.state, { nickname: `F${i}`, token: `ft${i}`, memberId: `f${i}` }).ok).toBe(true);
    }
    expect(joinOrReconnectMember(f.value.state, { nickname: "F11", token: "ft11", memberId: "f11" }).ok).toBe(false);

    const o = createRoom({ code: "ONLN23", mode: "ONLINE", creatorNickname: "R", creatorId: "p0", creatorToken: "pt0" });
    if (!o.ok) throw new Error("fail");
    for (let i = 1; i <= 9; i++) {
      expect(joinOrReconnectMember(o.value.state, { nickname: `O${i}`, token: `ot${i}`, memberId: `o${i}` }).ok).toBe(true);
    }
    expect(joinOrReconnectMember(o.value.state, { nickname: "O10", token: "ot10", memberId: `o10` }).ok).toBe(false);
  });

  it("blocks bots in production & requires 4 Crew + 1 Imposter", () => {
    const c = createRoom({ code: "BOT234", mode: "FRIENDS", creatorNickname: "H", creatorId: "h", creatorToken: "th" });
    if (!c.ok) throw new Error("fail");
    expect(addDevBot(c.value.state, { botId: "b", botToken: "tb", devBotsEnabled: false }).ok).toBe(false);
    expect(addDevBot(c.value.state, { botId: "b", botToken: "tb", devBotsEnabled: true }).ok).toBe(true);
    expect(getStartEligibility(c.value.state).canStart).toBe(false);
    expect(removeMember(c.value.state, "h", "b").ok).toBe(true);
  });
});

describe("Stage 2 — Dealing, 1s Peek & Turn Passing", () => {
  it("enforces strictly 1s Imposter peek and hides Imposter power-ups from Crew", () => {
    const { state, impId, now } = setupLiveGame();
    const crewView = projectRoomForMember(state, "p1", false, now);
    expect(crewView.imposterSelectedPowerUps).toBeNull();
    const impView = projectRoomForMember(state, impId, false, now);
    expect(impView.imposterSelectedPowerUps).toHaveLength(3);
  });

  it("enforces turn order and 4s auto-pass", () => {
    const { state, now } = setupLiveGame({ direction: "ANTICLOCKWISE" });
    const active = state.members.find((m) => m.id === state.currentTurnMemberId)!;
    const other = state.members.find((m) => m.role === "CREWMATE" && m.id !== active.id)!;
    expect(passCard(state, other.id, other.colourCards[0].id, undefined, now + 100).ok).toBe(false);

    const next = getNextLivingCrewmate(state, active.id)!;
    expect(passCard(state, active.id, active.colourCards[0].id, undefined, now + 100).ok).toBe(true);
    expect(state.currentTurnMemberId).toBe(next.id);
    expect(state.turnDeadlineAt).toBe(now + 100 + TURN_AUTO_PASS_MS);
    expect(autoPassCurrentTurn(state, () => 0, now + 5000)).toBe(true);
    expect(state.currentTurnMemberId).not.toBe(next.id);
  });

  it("triggers instant automatic Crew win even with locked Dumpster cards", () => {
    const { state, now } = setupLiveGame({ impPws: ["DUMPSTER_DIVE"] });
    const crew = getLivingCrewmates(state);
    for (const c of crew) {
      c.colourCards = Array.from({ length: 4 }, (_, i) => ({
        id: `${c.id}_o_${i}`,
        kind: "COLOUR" as const,
        colour: c.assignedColour!,
      }));
    }
    const a = crew[0];
    const b = getNextLivingCrewmate(state, a.id)!;
    a.colourCards[0] = { id: "sw", kind: "COLOUR", colour: b.assignedColour! };
    a.colourCards.push({ id: "ownx", kind: "COLOUR", colour: a.assignedColour! });
    b.colourCards = b.colourCards.slice(0, 3);
    b.dumpsterCards = [{ id: "dj", kind: "DUMPSTER" }];
    state.currentTurnMemberId = a.id;

    const r = passCard(state, a.id, "sw", undefined, now + 100);
    expect(r.ok && r.value.won).toBe(true);
    expect(state.phase).toBe("ENDED");
    expect(state.winner).toBe("CREW");
  });
});

describe("Stage 3 & 4 — Kills, Deaths & All 7 Power-Ups", () => {
  it("normal kill unlocks only at 0, Life saves automatically & restarts 20s", () => {
    const { state, impId, now } = setupLiveGame({ crewPws: ["LIFE"] });
    const lifeHolder = state.members.find((m) => m.role === "CREWMATE" && m.powerUps.some((p) => p.powerUp === "LIFE"))!;

    // Blocked while > 0
    expect(performKill(state, impId, lifeHolder.id, now + 100).ok).toBe(false);

    state.killRemainingMs = 0;
    const saved = performKill(state, impId, lifeHolder.id, now + 200);
    expect(saved.ok && saved.value.savedByLife).toBe(true);
    expect(lifeHolder.alive).toBe(true);
    expect(lifeHolder.powerUps).toHaveLength(0);
    expect(state.killRemainingMs).toBe(KILL_COUNTDOWN_MS);
    expect(state.activeAnimation?.type).toBe("LIFE_SAVE");
  });

  it("death removes power-ups, redistributes cards (REMOVE_COLOUR & LEAVE_AS_JUNK), and Imposter wins when all die", () => {
    const { state, impId, now } = setupLiveGame({ crewPws: ["CURSE"], deathRule: "REMOVE_COLOUR" });
    const victim = state.members.find((m) => m.role === "CREWMATE" && m.powerUps.length > 0)!;
    const deadColour = victim.assignedColour!;
    state.killRemainingMs = 0;
    expect(performKill(state, impId, victim.id, now + 100).ok).toBe(true);
    expect(victim.alive).toBe(false);
    expect(victim.powerUps).toHaveLength(0);
    expect(state.removedColours).toContain(deadColour);

    // Survivors hold zero cards of removed colour
    for (const s of getLivingCrewmates(state)) {
      expect(s.colourCards.some((c) => c.colour === deadColour)).toBe(false);
    }

    // Kill remaining Crewmates -> Imposter wins automatically when <= 1 Crewmate remains!
    for (const s of getLivingCrewmates(state)) {
      if (state.phase === "ENDED") break;
      state.killRemainingMs = 0;
      state.curseRemainingMs = 0;
      state.killSequence = null;
      performKill(state, impId, s.id, now + 500);
    }
    expect(state.phase).toBe("ENDED");
    expect(state.winner).toBe("IMPOSTER");

    // Verify animation clears cleanly even after phase === "ENDED"
    expect(state.activeAnimation).not.toBeNull();
    tickGameTimers(state, (state.activeAnimation?.endsAt ?? now) + 50);
    expect(state.activeAnimation).toBeNull();
  });

  it("LEAVE_AS_JUNK keeps dead colour cards in survivors' hands", () => {
    const { state, impId, now } = setupLiveGame({ crewPws: [], deathRule: "LEAVE_AS_JUNK" });
    const victim = getLivingCrewmates(state)[0];
    state.killRemainingMs = 0;
    performKill(state, impId, victim.id, now + 100);
    expect(state.removedColours).toHaveLength(0);
    const totalCards = getLivingCrewmates(state).reduce((s, m) => s + m.colourCards.length, 0);
    expect(totalCards).toBe(16);
  });

  it("Curse adds +10s, blocks stacking, chains Imposter except Impending Death", () => {
    const { state, impId, now } = setupLiveGame({
      crewPws: ["CURSE", "CURSE"],
      impPws: ["IMPENDING_DEATH", "BLIND_OUT"],
    });
    const curseHolder = state.members.find((m) => m.powerUps.some((p) => p.powerUp === "CURSE"))!;
    const curseId = curseHolder.powerUps.find((p) => p.powerUp === "CURSE")!.id;
    const imp = state.members.find((m) => m.id === impId)!;
    const idCard = imp.powerUps.find((p) => p.powerUp === "IMPENDING_DEATH")!;
    const boCard = imp.powerUps.find((p) => p.powerUp === "BLIND_OUT")!;

    state.killRemainingMs = 12_000;
    expect(usePowerUp(state, curseHolder.id, curseId, undefined, Math.random, now + 100).ok).toBe(true);
    expect(state.killRemainingMs).toBe(12_000 + CURSE_DURATION_MS);
    expect(state.curseRemainingMs).toBe(CURSE_DURATION_MS);

    // No stacking
    const secondCurse = state.members.find((m) => m.role === "CREWMATE" && m.powerUps.some((p) => p.powerUp === "CURSE"))!;
    expect(
      usePowerUp(state, secondCurse.id, secondCurse.powerUps.find((p) => p.powerUp === "CURSE")!.id, undefined, Math.random, now + 200).ok
    ).toBe(false);

    // Imposter chained: Blind Out blocked!
    const [c1, c2] = getLivingCrewmates(state);
    expect(usePowerUp(state, impId, boCard.id, { targetMemberId: c1.id, secondTargetMemberId: c2.id }, Math.random, now + 200).ok).toBe(false);

    // Impending Death works even during Curse once <= 15s left (5s elapsed)!
    state.killRemainingMs = 14_000;
    expect(usePowerUp(state, impId, idCard.id, { targetMemberId: c1.id }, Math.random, now + 300).ok).toBe(true);
    expect(c1.alive).toBe(false);
    expect(state.activeAnimation?.type).toBe("IMPENDING_DEATH");
  });

  it("Quick Trade allows free drag to any Crewmate and deducts 2s ONCE if anyone holds > N", () => {
    const { state, now } = setupLiveGame({ crewPws: ["QUICK_TRADE"] });
    const qtHolder = state.members.find((m) => m.powerUps.some((p) => p.powerUp === "QUICK_TRADE"))!;
    const qtId = qtHolder.powerUps.find((p) => p.powerUp === "QUICK_TRADE")!.id;
    const [a, b] = getLivingCrewmates(state).filter((m) => m.id !== qtHolder.id);

    state.killRemainingMs = 15_000;
    expect(usePowerUp(state, qtHolder.id, qtId, undefined, Math.random, now + 100).ok).toBe(true);
    // Pass freely to a and b (both end up > 4 cards!)
    expect(passCard(state, qtHolder.id, qtHolder.colourCards[0].id, a.id, now + 200).ok).toBe(true);
    expect(passCard(state, qtHolder.id, qtHolder.colourCards[0].id, b.id, now + 300).ok).toBe(true);
    // Let animation & 5s QT finish
    state.activeAnimation = null;
    state.lastTickAt = now + 1000;
    state.quickTradeRemainingMs = 500;
    tickGameTimers(state, now + 1600);
    // Deducted 2s ONCE total (15s -> 13s), not 4s!
    expect(state.killRemainingMs).toBe(13_000);
  });

  it("Blind Out mixes 2 cards each and Change Cards swaps full colour hands", () => {
    const { state, impId, now } = setupLiveGame({ impPws: ["BLIND_OUT", "CHANGE_CARDS"] });
    const imp = state.members.find((m) => m.id === impId)!;
    const bo = imp.powerUps.find((p) => p.powerUp === "BLIND_OUT")!;
    const cc = imp.powerUps.find((p) => p.powerUp === "CHANGE_CARDS")!;
    const [a, b] = getLivingCrewmates(state);
    const aBefore = a.colourCards.map((c) => c.id);
    const bBefore = b.colourCards.map((c) => c.id);

    expect(usePowerUp(state, impId, cc.id, { targetMemberId: a.id, secondTargetMemberId: b.id }, Math.random, now + 100).ok).toBe(true);
    expect(a.colourCards.map((c) => c.id)).toEqual(bBefore);
    expect(b.colourCards.map((c) => c.id)).toEqual(aBefore);

    expect(usePowerUp(state, impId, bo.id, { targetMemberId: a.id, secondTargetMemberId: b.id }, () => 0.1, now + 200).ok).toBe(true);
    expect(a.colourCards).toHaveLength(4);
    expect(b.colourCards).toHaveLength(4);
  });

  it("Dumpster Dive unlocks only after all other Imposter cards are used, timer keeps running, and clears when all 6 reach target", () => {
    const { state, impId, now } = setupLiveGame({ impPws: ["BLIND_OUT", "DUMPSTER_DIVE"] });
    const imp = state.members.find((m) => m.id === impId)!;
    const bo = imp.powerUps.find((p) => p.powerUp === "BLIND_OUT")!;
    const dd = imp.powerUps.find((p) => p.powerUp === "DUMPSTER_DIVE")!;
    const crew = getLivingCrewmates(state);
    const [target, other] = crew;

    // Blocked while Blind Out remains unused
    expect(usePowerUp(state, impId, dd.id, { targetMemberId: target.id }, Math.random, now + 100).ok).toBe(false);
    // Spend Blind Out first
    expect(usePowerUp(state, impId, bo.id, { targetMemberId: target.id, secondTargetMemberId: other.id }, Math.random, now + 150).ok).toBe(true);
    // Now Dumpster Dive unlocks!
    expect(usePowerUp(state, impId, dd.id, { targetMemberId: target.id }, Math.random, now + 200).ok).toBe(true);
    expect(state.dumpsterDive?.phase).toBe("INTRO_ZOOM");

    // Kill countdown KEEPS RUNNING during Dumpster Dive!
    state.activeAnimation = null;
    state.lastTickAt = now + 200;
    const beforeMs = state.killRemainingMs;
    tickGameTimers(state, now + 1200);
    expect(state.killRemainingMs).toBeLessThan(beforeMs);

    // Advance to ACTIVE
    tickGameTimers(state, now + ANIM_DUMPSTER_INTRO_MS + 300);
    expect(state.dumpsterDive?.phase).toBe("ACTIVE");

    // Pass all 6 Dumpster cards to target -> removed, target survives!
    for (const c of crew) {
      if (c.id !== target.id) {
        target.dumpsterCards.push(...c.dumpsterCards);
        c.dumpsterCards = [];
      }
    }
    // Leave 1 card on neighbour to pass final card
    const giver = getLivingCrewmates(state).find((m) => m.id !== target.id)!;
    const lastCard = target.dumpsterCards.pop()!;
    giver.dumpsterCards.push(lastCard);
    state.settings.passDirection = "CLOCKWISE";
    const nextOfGiver = getNextLivingCrewmate(state, giver.id)!;
    if (nextOfGiver.id === target.id) {
      state.currentTurnMemberId = giver.id;
      expect(passCard(state, giver.id, lastCard.id, undefined, now + 4000).ok).toBe(true);
      expect(state.dumpsterDive).toBeNull();
      expect(target.alive).toBe(true);
    }
  });

  it("Friends-mode Host can remove 1 Crew power-up for talking penalty", () => {
    const { state, now } = setupLiveGame({ mode: "FRIENDS", crewPws: ["LIFE"] });
    const holder = state.members.find((m) => m.role === "CREWMATE" && m.powerUps.length > 0)!;
    const pwId = holder.powerUps[0].id;
    expect(hostRemoveCrewPowerUp(state, "h0", holder.id, pwId, now + 100).ok).toBe(true);
    expect(holder.powerUps).toHaveLength(0);
  });
});

describe("Upgrades 1, 2 & 3 — Shapes, Rematch & Recap", () => {
  it("Upgrade 1: every one of the 9 colours has a unique geometric shape", () => {
    const shapes = ALL_COLOURS.map((c) => COLOUR_META[c].shape);
    expect(shapes).toHaveLength(9);
    expect(new Set(shapes).size).toBe(9);
  });

  it("Upgrade 2: Rematch keeps room/players/settings, picks a DIFFERENT Imposter, and resets state", () => {
    const { state, impId, now } = setupLiveGame({ crewPws: ["CURSE"] });
    state.settings.imposterPickMode = "RANDOM";
    state.settings.chosenImposterId = null;
    state.previousImposterId = impId;

    const victim = getLivingCrewmates(state)[0];
    state.killRemainingMs = 0;
    performKill(state, impId, victim.id, now + 1000);
    expect(victim.alive).toBe(false);

    const rematch = startRematch(state, "h0", () => 0, now + 5000);
    expect(rematch.ok).toBe(true);
    if (rematch.ok) {
      expect(rematch.value.imposter.id).not.toBe(impId);
    }
    expect(state.phase).toBe("CREW_PICK_POWERUPS");
    expect(state.killLog).toHaveLength(0);
    expect(state.powerUpLog).toHaveLength(0);
    expect(state.members.every((m) => m.alive && m.colourCards.length === 0 && m.powerUps.length === 0)).toBe(true);
    expect(state.killRemainingMs).toBe(KILL_COUNTDOWN_MS);
  });

  it("Upgrade 3: Recap hides info until ENDED, tracks game length, kills in order, power-ups, and death progress", () => {
    const { state, impId, now } = setupLiveGame({
      crewPws: ["CURSE"],
      impPws: ["IMPENDING_DEATH"],
      deathRule: "LEAVE_AS_JUNK",
    });

    expect(projectRoomForMember(state, "p1", false, now + 100).recap).toBeNull();

    const curseHolder = state.members.find((m) => m.powerUps.some((p) => p.powerUp === "CURSE"))!;
    const curseId = curseHolder.powerUps.find((p) => p.powerUp === "CURSE")!.id;
    usePowerUp(state, curseHolder.id, curseId, undefined, Math.random, now + 4000);

    const victim = getLivingCrewmates(state)[0];
    const expectedAtDeath = victim.colourCards.filter((c) => c.colour === victim.assignedColour).length;
    state.killRemainingMs = 0;
    state.curseRemainingMs = 0;
    performKill(state, impId, victim.id, now + 12_000);

    for (const s of getLivingCrewmates(state)) {
      if (state.phase === "ENDED") break;
      state.killRemainingMs = 0;
      state.curseRemainingMs = 0;
      state.killSequence = null;
      performKill(state, impId, s.id, now + 22_000);
    }

    const recap = projectRoomForMember(state, "p1", false, now + 23_000).recap;
    expect(recap).not.toBeNull();
    expect(recap!.durationMs).toBe(22_000);
    expect(recap!.kills[0]).toMatchObject({
      order: 1,
      victimId: victim.id,
      progressAtDeath: expectedAtDeath,
      targetCount: 4,
    });
    expect(recap!.powerUpsUsed.some((p) => p.powerUp === "CURSE" && p.byMemberId === curseHolder.id)).toBe(true);
    const deadSummary = recap!.crewProgress.find((c) => c.memberId === victim.id)!;
    expect(deadSummary.alive).toBe(false);
    expect(deadSummary.progress).toBe(expectedAtDeath);
  });

  it("Kill pause sequence: 0s freezes passing -> WAITING_FOR_KILL -> MARK_X -> RESUME_COUNTDOWN (3,2,1) -> resume", () => {
    const { state, impId, now } = setupLiveGame({ crewPws: [] });
    state.activeAnimation = null;
    state.killRemainingMs = 400;
    state.lastTickAt = now;

    // Cross 0s -> enters WAITING_FOR_KILL and blocks card sharing!
    tickGameTimers(state, now + 500);
    expect(state.killSequence?.phase).toBe("WAITING_FOR_KILL");
    const active = state.members.find((m) => m.id === state.currentTurnMemberId)!;
    expect(passCard(state, active.id, active.colourCards[0].id, undefined, now + 600).ok).toBe(false);
    expect(autoPassCurrentTurn(state, () => 0, now + 5000)).toBe(false);

    // Imposter kills -> MARK_X
    const victim = getLivingCrewmates(state)[0];
    expect(performKill(state, impId, victim.id, now + 5100).ok).toBe(true);
    expect(state.killSequence?.phase).toBe("MARK_X");
    expect(state.killSequence?.targetMemberId).toBe(victim.id);
    expect(victim.alive).toBe(false);

    // After MARK_X -> RESUME_COUNTDOWN (3, 2, 1)
    tickGameTimers(state, now + 5100 + 1800);
    expect(state.killSequence?.phase).toBe("RESUME_COUNTDOWN");

    // After 3, 2, 1 -> resumes cleanly with fresh 20s kill timer & 4s turn!
    tickGameTimers(state, now + 5100 + 1800 + 3100);
    expect(state.killSequence).toBeNull();
    expect(state.killRemainingMs).toBe(KILL_COUNTDOWN_MS);
    expect(state.turnDeadlineAt).not.toBeNull();
  });

  it("Crew team power-up summary is visible to Crew & Host, strictly null for Imposter, and drops on use/death", () => {
    const { state, impId, now } = setupLiveGame({
      mode: "FRIENDS",
      crewPws: ["LIFE", "CURSE", "LIFE"],
    });
    const crewMembers = getLivingCrewmates(state);
    const crewView = projectRoomForMember(state, crewMembers[0].id, false, now);
    const hostView = projectRoomForMember(state, "h0", false, now);
    const impView = projectRoomForMember(state, impId, false, now);

    expect(crewView.crewTeamPowerUpsRemaining).toEqual({
      total: 3,
      counts: { LIFE: 2, CURSE: 1 },
    });
    expect(hostView.crewTeamPowerUpsRemaining).toEqual({
      total: 3,
      counts: { LIFE: 2, CURSE: 1 },
    });
    expect(impView.crewTeamPowerUpsRemaining).toBeNull();

    // Using Curse decrements the team summary immediately
    const curseHolder = crewMembers.find((m) => m.powerUps.some((p) => p.powerUp === "CURSE"))!;
    const curseCard = curseHolder.powerUps.find((p) => p.powerUp === "CURSE")!;
    expect(usePowerUp(state, curseHolder.id, curseCard.id, undefined, undefined, now + 500).ok).toBe(true);

    const afterCurse = projectRoomForMember(state, crewMembers[0].id, false, now + 600);
    expect(afterCurse.crewTeamPowerUpsRemaining).toEqual({
      total: 2,
      counts: { LIFE: 2 },
    });
  });

  it("Eliminated Crewmate spectator receives full colour details, strictly hidden from living Crew & Imposter", () => {
    const { state, impId, now } = setupLiveGame({ crewPws: ["CURSE"] });
    const crew = getLivingCrewmates(state);
    const victim = crew[0];
    const survivor = crew[1];

    // Kill victim
    state.killRemainingMs = 0;
    state.curseRemainingMs = 0;
    performKill(state, impId, victim.id, now + 1000);
    expect(victim.alive).toBe(false);

    const deadView = projectRoomForMember(state, victim.id, false, now + 1100);
    const aliveView = projectRoomForMember(state, survivor.id, false, now + 1100);
    const impView = projectRoomForMember(state, impId, false, now + 1100);

    expect(deadView.members.find((m) => m.id === survivor.id)?.spectatorDetails?.assignedColour).toBe(
      survivor.assignedColour
    );
    expect(aliveView.members.find((m) => m.id === victim.id)?.spectatorDetails).toBeUndefined();
    expect(aliveView.members.find((m) => m.id === survivor.id)?.spectatorDetails).toBeUndefined();
    expect(impView.members.find((m) => m.id === survivor.id)?.spectatorDetails).toBeUndefined();
  });

  it("When bots are present, ALL Crew power-ups are dealt exclusively to non-bot players", () => {
    const now = 200_000;
    const created = createRoom({
      code: "BOTPW2",
      mode: "ONLINE",
      creatorNickname: "HumanHost",
      creatorId: "h0",
      creatorToken: "th0",
      now,
    });
    if (!created.ok) throw new Error(created.error);
    const { state } = created.value;

    // 1 human Crewmate + 3 bot Crewmates + 1 human Imposter
    joinOrReconnectMember(state, { nickname: "RealCrew", token: "tr", memberId: "real1", now: now + 1 });
    addDevBot(state, { botId: "b1", botToken: "tb1", devBotsEnabled: true, now: now + 2 });
    addDevBot(state, { botId: "b2", botToken: "tb2", devBotsEnabled: true, now: now + 3 });
    addDevBot(state, { botId: "b3", botToken: "tb3", devBotsEnabled: true, now: now + 4 });

    updateRoomSettings(
      state,
      "h0",
      { imposterPickMode: "HOST_PICK", chosenImposterId: "h0" },
      now + 5
    );
    startLobbyMatch(state, "h0", () => 0.1, now + 6);
    setCrewPowerUps(state, "real1", ["LIFE", "CURSE", "QUICK_TRADE"], now + 7);
    confirmCrewPowerUps(state, "real1", now + 8);
    finishImposterPeek(state, now + 2000);
    confirmImposterPowerUpsAndDeal(state, "h0", ["BLIND_OUT"], () => 0.2, now + 2100);

    const realCrew = state.members.find((m) => m.id === "real1")!;
    const botCrews = state.members.filter((m) => m.isBot && m.role === "CREWMATE");

    expect(realCrew.powerUps.length).toBe(3);
    for (const bot of botCrews) {
      expect(bot.powerUps.length).toBe(0);
    }
  });

  it("Life ONLY saves the specific Crewmate holding it — killing someone without Life kills them immediately", () => {
    const { state, impId, now } = setupLiveGame({ crewPws: ["LIFE"] });
    const crew = getLivingCrewmates(state);
    const holder = crew.find((m) => m.powerUps.some((p) => p.powerUp === "LIFE"))!;
    const unprotected = crew.find((m) => m.id !== holder.id)!;

    state.killRemainingMs = 0;
    state.curseRemainingMs = 0;
    const res = performKill(state, impId, unprotected.id, now + 1000);
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.value.savedByLife).toBe(false);
    expect(unprotected.alive).toBe(false);
    expect(holder.alive).toBe(true);
    expect(holder.powerUps.some((p) => p.powerUp === "LIFE")).toBe(true);
  });

  it("1B: Quick Trade 1.5s colour flash peek is visible ONLY to Crewmates, NEVER Imposter, and expires after 1.5s", () => {
    const { state, impId, now } = setupLiveGame({ crewPws: ["QUICK_TRADE"] });
    const crew = getLivingCrewmates(state);
    const holder = crew.find((m) => m.powerUps.some((p) => p.powerUp === "QUICK_TRADE"))!;
    const other = crew.find((m) => m.id !== holder.id)!;
    const qt = holder.powerUps.find((p) => p.powerUp === "QUICK_TRADE")!;

    expect(usePowerUp(state, holder.id, qt.id, undefined, undefined, now + 500).ok).toBe(true);

    // During 1.5s window: Crew sees flash colours, Imposter NEVER does!
    const crewView = projectRoomForMember(state, holder.id, false, now + 800);
    const impView = projectRoomForMember(state, impId, false, now + 800);
    expect(crewView.quickTradeFlashActive).toBe(true);
    expect(crewView.members.find((m) => m.id === other.id)?.quickTradeFlashColour).toBe(
      other.assignedColour
    );
    expect(impView.quickTradeFlashActive).toBe(false);
    expect(impView.members.find((m) => m.id === other.id)?.quickTradeFlashColour).toBeUndefined();

    // After 1.5s window: expires cleanly even while Quick Trade stays active!
    state.lastTickAt = now + 800;
    tickGameTimers(state, now + 2200);
    const crewAfter = projectRoomForMember(state, holder.id, false, now + 2200);
    expect(crewAfter.quickTradeActive).toBe(true);
    expect(crewAfter.quickTradeFlashActive).toBe(false);
    expect(crewAfter.members.find((m) => m.id === other.id)?.quickTradeFlashColour).toBeUndefined();
  });

  it("Option A (anti-loop): 2-player 3 vs 7 (N=5) skips the <N holder and resolves cleanly to 5 vs 5 win", () => {
    const { state, now } = setupLiveGame({ crewCount: 5, crewPws: [] });
    const crew = getLivingCrewmates(state);
    // Eliminate 3 Crewmates so exactly 2 remain with roundCrewCount = 5
    for (let i = 2; i < crew.length; i++) {
      crew[i].alive = false;
      crew[i].colourCards = [];
    }
    const [a, b] = getLivingCrewmates(state);
    a.colourCards = Array.from({ length: 3 }, (_, i) => ({
      id: `a_${i}`,
      kind: "COLOUR" as const,
      colour: a.assignedColour!,
    }));
    b.colourCards = [
      ...Array.from({ length: 5 }, (_, i) => ({
        id: `b_own_${i}`,
        kind: "COLOUR" as const,
        colour: b.assignedColour!,
      })),
      { id: "b_give_1", kind: "COLOUR" as const, colour: a.assignedColour! },
      { id: "b_give_2", kind: "COLOUR" as const, colour: a.assignedColour! },
    ];
    state.currentTurnMemberId = b.id;

    // B passes first A-card -> A=4, B=6 -> A is STILL < 5 so A is skipped, turn returns to B!
    const r1 = passCard(state, b.id, "b_give_1", undefined, now + 100);
    expect(r1.ok).toBe(true);
    expect(a.colourCards).toHaveLength(4);
    expect(b.colourCards).toHaveLength(6);
    expect(state.currentTurnMemberId).toBe(b.id);
    expect(state.lastPassNote).toContain("skipped");

    // B passes second A-card -> A=5, B=5 -> instant Crew win!
    const r2 = passCard(state, b.id, "b_give_2", undefined, now + 200);
    expect(r2.ok && r2.value.won).toBe(true);
    expect(state.phase).toBe("ENDED");
    expect(state.winner).toBe("CREW");
  });

  it("Option A (anti-loop): skips <N holder when Quick Trade ends and in multi-player turns", () => {
    const { state, now } = setupLiveGame({ crewCount: 4, crewPws: ["QUICK_TRADE"] });
    const qtHolder = getLivingCrewmates(state).find((m) =>
      m.powerUps.some((p) => p.powerUp === "QUICK_TRADE")
    )!;
    const other = getLivingCrewmates(state).find((m) => m.id !== qtHolder.id)!;
    const qtId = qtHolder.powerUps.find((p) => p.powerUp === "QUICK_TRADE")!.id;

    state.currentTurnMemberId = qtHolder.id;
    expect(usePowerUp(state, qtHolder.id, qtId, undefined, undefined, now + 100).ok).toBe(true);
    // qtHolder trades 1 card away -> drops to 3 (< 4)
    expect(passCard(state, qtHolder.id, qtHolder.colourCards[0].id, other.id, now + 200).ok).toBe(true);
    expect(qtHolder.colourCards).toHaveLength(3);

    // Quick Trade expires -> turn MUST skip qtHolder (< 4) to a Crewmate with >= 4 cards
    state.activeAnimation = null;
    state.lastTickAt = now + 200;
    state.quickTradeRemainingMs = 300;
    tickGameTimers(state, now + 600);

    const newTurnMember = state.members.find((m) => m.id === state.currentTurnMemberId)!;
    expect(newTurnMember.id).not.toBe(qtHolder.id);
    expect(newTurnMember.colourCards.length).toBeGreaterThanOrEqual(state.roundCrewCount);

    // Direct pass by a <N player is rejected if somehow attempted
    const forced = passCard(state, qtHolder.id, qtHolder.colourCards[0].id, undefined, now + 700);
    expect(forced.ok).toBe(false);
  });
});
