import http from "node:http";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import express from "express";
import cors from "cors";
import { Server } from "socket.io";
import type {
  ActionAck,
  CreateRoomPayload,
  HostRemovePowerUpPayload,
  JoinAck,
  JoinRoomPayload,
  KillPayload,
  MemberActionPayload,
  PassCardPayload,
  RoomState,
  SetCrewPowerUpsPayload,
  SetImposterPowerUpsPayload,
  UpdateSettingsPayload,
  UsePowerUpPayload,
} from "../../shared/src/index.js";
import { RoomManager } from "./roomManager.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT ?? 3001);
const isProduction = process.env.NODE_ENV === "production";
const devBotsEnabled =
  !isProduction && process.env.ENABLE_DEV_BOTS !== "false";

const corsOrigin = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(",").map((s) => s.trim())
  : true;

const app = express();
app.use(cors({ origin: corsOrigin, credentials: true }));
app.use(express.json());

function getLanIp(): string | null {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    const entries = nets[name];
    if (!entries) continue;
    for (const net of entries) {
      if (net.family === "IPv4" && !net.internal && !net.address.startsWith("169.254.")) {
        return net.address;
      }
    }
  }
  return null;
}

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    service: "who-are-you-server",
    stage: 4,
    devBotsEnabled,
    lanIp: isProduction ? null : getLanIp(),
  });
});

// Serve built Vite client in production (single Node + Socket.IO service for Render)
const clientDistCandidates = [
  path.resolve(__dirname, "../../client/dist"),
  path.resolve(__dirname, "../../../../client/dist"),
];
const clientDist = clientDistCandidates.find((p) => fs.existsSync(p));
if (clientDist) {
  app.use(express.static(clientDist));
  app.get("*", (req, res) => {
    if (req.path.startsWith("/api/") || req.path.startsWith("/socket.io/")) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    res.sendFile(path.join(clientDist, "index.html"));
  });
}

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: corsOrigin,
    methods: ["GET", "POST"],
    credentials: true,
  },
});

const manager = new RoomManager(devBotsEnabled);

function broadcastRoomState(state: RoomState): void {
  const roomSockets = io.sockets.adapter.rooms.get(state.code);
  if (!roomSockets) return;
  for (const sid of roomSockets) {
    const info = manager.getSocketMember(sid);
    if (!info || info.code !== state.code) continue;
    const view = manager.project(state, info.memberId);
    io.to(sid).emit("room:state", view);
  }
}

manager.setBroadcaster(broadcastRoomState);

io.on("connection", (socket) => {
  socket.on(
    "lobby:create",
    (payload: CreateRoomPayload, ack?: (res: JoinAck) => void) => {
      const res = manager.create(
        socket.id,
        payload?.nickname ?? "",
        payload?.mode === "FRIENDS" ? "FRIENDS" : "ONLINE"
      );
      if (!res.ok) {
        ack?.({ ok: false, error: res.error });
        return;
      }
      void socket.join(res.code);
      const view = manager.project(res.state, res.memberId);
      ack?.({
        ok: true,
        code: res.code,
        token: res.token,
        memberId: res.memberId,
        reconnected: false,
        room: view,
      });
      broadcastRoomState(res.state);
    }
  );

  socket.on(
    "lobby:join",
    (payload: JoinRoomPayload, ack?: (res: JoinAck) => void) => {
      const res = manager.join(
        socket.id,
        payload?.code ?? "",
        payload?.nickname ?? "",
        payload?.token
      );
      if (!res.ok) {
        ack?.({ ok: false, error: res.error });
        return;
      }
      void socket.join(res.code);
      const view = manager.project(res.state, res.memberId);
      ack?.({
        ok: true,
        code: res.code,
        token: res.token,
        memberId: res.memberId,
        reconnected: res.reconnected,
        room: view,
      });
      broadcastRoomState(res.state);
    }
  );

  socket.on(
    "lobby:update_settings",
    (payload: UpdateSettingsPayload, ack?: (res: ActionAck) => void) => {
      const res = manager.updateSettings(
        payload?.code ?? "",
        payload?.token ?? "",
        payload?.patch ?? {}
      );
      if (!res.ok) {
        ack?.({ ok: false, error: res.error });
        return;
      }
      broadcastRoomState(res.state);
      ack?.({ ok: true });
    }
  );

  socket.on(
    "lobby:add_bot",
    (payload: MemberActionPayload, ack?: (res: ActionAck) => void) => {
      const res = manager.addBot(payload?.code ?? "", payload?.token ?? "");
      if (!res.ok) {
        ack?.({ ok: false, error: res.error });
        return;
      }
      broadcastRoomState(res.state);
      ack?.({ ok: true });
    }
  );

  socket.on(
    "lobby:remove_member",
    (payload: MemberActionPayload, ack?: (res: ActionAck) => void) => {
      if (!payload?.targetMemberId) {
        ack?.({ ok: false, error: "Missing target player." });
        return;
      }
      const res = manager.removeMember(
        payload.code ?? "",
        payload.token ?? "",
        payload.targetMemberId
      );
      if (!res.ok) {
        ack?.({ ok: false, error: res.error });
        return;
      }

      const roomSockets = io.sockets.adapter.rooms.get(res.state.code);
      if (roomSockets) {
        for (const sid of roomSockets) {
          const info = manager.getSocketMember(sid);
          if (info && info.memberId === res.removedId) {
            io.to(sid).emit("room:kicked", {
              message: "The Host removed you from the lobby.",
            });
            io.sockets.sockets.get(sid)?.leave(res.state.code);
          }
        }
      }

      broadcastRoomState(res.state);
      ack?.({ ok: true });
    }
  );

  socket.on(
    "lobby:start",
    (payload: MemberActionPayload, ack?: (res: ActionAck) => void) => {
      const res = manager.startMatch(payload?.code ?? "", payload?.token ?? "");
      if (!res.ok) {
        ack?.({ ok: false, error: res.error });
        return;
      }
      broadcastRoomState(res.state);
      ack?.({ ok: true });
    }
  );

  socket.on(
    "lobby:rematch",
    (payload: MemberActionPayload, ack?: (res: ActionAck) => void) => {
      const res = manager.rematch(payload?.code ?? "", payload?.token ?? "");
      if (!res.ok) {
        ack?.({ ok: false, error: res.error });
        return;
      }
      broadcastRoomState(res.state);
      ack?.({ ok: true });
    }
  );

  socket.on(
    "lobby:back",
    (payload: MemberActionPayload, ack?: (res: ActionAck) => void) => {
      const res = manager.backToLobby(payload?.code ?? "", payload?.token ?? "");
      if (!res.ok) {
        ack?.({ ok: false, error: res.error });
        return;
      }
      broadcastRoomState(res.state);
      ack?.({ ok: true });
    }
  );

  // ---------- Stage 2: Power-Up Selection & Turn-Based Passing ----------
  socket.on(
    "game:set_crew_powerups",
    (payload: SetCrewPowerUpsPayload, ack?: (res: ActionAck) => void) => {
      const res = manager.setCrewPowerUps(
        payload?.code ?? "",
        payload?.token ?? "",
        payload?.powerUps ?? []
      );
      if (!res.ok) {
        ack?.({ ok: false, error: res.error });
        return;
      }
      broadcastRoomState(res.state);
      ack?.({ ok: true });
    }
  );

  socket.on(
    "game:confirm_crew_powerups",
    (payload: MemberActionPayload, ack?: (res: ActionAck) => void) => {
      const res = manager.confirmCrewPowerUps(payload?.code ?? "", payload?.token ?? "");
      if (!res.ok) {
        ack?.({ ok: false, error: res.error });
        return;
      }
      broadcastRoomState(res.state);
      ack?.({ ok: true });
    }
  );

  socket.on(
    "game:confirm_imposter_powerups",
    (payload: SetImposterPowerUpsPayload, ack?: (res: ActionAck) => void) => {
      const res = manager.confirmImposterPowerUps(
        payload?.code ?? "",
        payload?.token ?? "",
        payload?.powerUps ?? []
      );
      if (!res.ok) {
        ack?.({ ok: false, error: res.error });
        return;
      }
      broadcastRoomState(res.state);
      ack?.({ ok: true });
    }
  );

  socket.on(
    "game:pass_card",
    (payload: PassCardPayload, ack?: (res: ActionAck) => void) => {
      const res = manager.passCard(
        payload?.code ?? "",
        payload?.token ?? "",
        payload?.cardId ?? "",
        payload?.targetMemberId
      );
      if (!res.ok) {
        ack?.({ ok: false, error: res.error });
        return;
      }
      broadcastRoomState(res.state);
      ack?.({ ok: true });
    }
  );

  // ---------- Stage 3 & 4: Kills, Power-Ups & Host Anti-Talking Penalty ----------
  socket.on(
    "game:kill",
    (payload: KillPayload, ack?: (res: ActionAck) => void) => {
      const res = manager.kill(
        payload?.code ?? "",
        payload?.token ?? "",
        payload?.targetMemberId ?? ""
      );
      if (!res.ok) {
        ack?.({ ok: false, error: res.error });
        return;
      }
      broadcastRoomState(res.state);
      ack?.({ ok: true });
    }
  );

  socket.on(
    "game:use_powerup",
    (payload: UsePowerUpPayload, ack?: (res: ActionAck) => void) => {
      const res = manager.usePowerUp(
        payload?.code ?? "",
        payload?.token ?? "",
        payload?.powerUpId ?? "",
        payload?.targetMemberId,
        payload?.secondTargetMemberId
      );
      if (!res.ok) {
        ack?.({ ok: false, error: res.error });
        return;
      }
      broadcastRoomState(res.state);
      ack?.({ ok: true });
    }
  );

  socket.on(
    "host:remove_powerup",
    (payload: HostRemovePowerUpPayload, ack?: (res: ActionAck) => void) => {
      const res = manager.hostRemovePowerUp(
        payload?.code ?? "",
        payload?.token ?? "",
        payload?.targetMemberId ?? "",
        payload?.powerUpId ?? ""
      );
      if (!res.ok) {
        ack?.({ ok: false, error: res.error });
        return;
      }
      broadcastRoomState(res.state);
      ack?.({ ok: true });
    }
  );

  socket.on("disconnect", () => {
    const info = manager.disconnect(socket.id);
    if (info) {
      broadcastRoomState(info.state);
    }
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(
    `[who-are-you] Socket.IO server listening on http://0.0.0.0:${PORT} (devBots=${devBotsEnabled})`
  );
});
