import express from 'express';
import cors from 'cors';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { RoomManager } from './roomManager.js';

const PORT = Number(process.env.PORT) || 3001;
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || '*';

const app = express();
app.use(cors({ origin: CLIENT_ORIGIN }));
app.use(express.json());

const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: CLIENT_ORIGIN,
    methods: ['GET', 'POST'],
  },
});

const rooms = new RoomManager(io);

app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    activeRooms: rooms.rooms.size,
    uptime: Math.round(process.uptime()),
  });
});

function handleAction(socket, ack, fn) {
  try {
    const data = fn();
    if (typeof ack === 'function') {
      ack({ ok: true, data });
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error.';
    socket.emit('error', { message });
    if (typeof ack === 'function') {
      ack({ ok: false, error: message });
    }
  }
}

io.on('connection', (socket) => {
  socket.on('createRoom', (payload = {}, ack) => {
    handleAction(socket, ack, () =>
      rooms.createRoom(socket, payload.playerName, payload.settings),
    );
  });

  socket.on('joinRoom', (payload = {}, ack) => {
    handleAction(socket, ack, () =>
      rooms.joinRoom(socket, payload.roomCode, payload.playerName, payload.sessionToken),
    );
  });

  socket.on('reconnectSession', (payload = {}, ack) => {
    handleAction(socket, ack, () =>
      rooms.reconnectSession(socket, payload.roomCode, payload.sessionToken),
    );
  });

  socket.on('leaveRoom', (_payload = {}, ack) => {
    handleAction(socket, ack, () => {
      rooms.leaveRoom(socket);
      return { left: true };
    });
  });

  socket.on('addBot', (_payload = {}, ack) => {
    handleAction(socket, ack, () => {
      rooms.addBot(socket);
      return { added: true };
    });
  });

  socket.on('removeBot', (payload = {}, ack) => {
    handleAction(socket, ack, () => {
      rooms.removeBot(socket, payload.botId);
      return { removed: true };
    });
  });

  socket.on('updateSettings', (payload = {}, ack) => {
    handleAction(socket, ack, () => {
      rooms.updateSettings(socket, payload.settings ?? payload);
      return { updated: true };
    });
  });

  socket.on('startGame', (_payload = {}, ack) => {
    handleAction(socket, ack, () => {
      rooms.startGame(socket);
      return { started: true };
    });
  });

  socket.on('placeBid', (payload = {}, ack) => {
    handleAction(socket, ack, () => {
      const bid = typeof payload === 'number' ? payload : payload.bid;
      rooms.placeBid(socket, bid);
      return { bid };
    });
  });

  socket.on('playCard', (payload = {}, ack) => {
    handleAction(socket, ack, () => {
      const cardId = typeof payload === 'string' ? payload : payload.cardId;
      rooms.playCard(socket, cardId);
      return { cardId };
    });
  });

  socket.on('nextRound', (_payload = {}, ack) => {
    handleAction(socket, ack, () => {
      rooms.nextRound(socket);
      return { advanced: true };
    });
  });

  socket.on('playAgain', (_payload = {}, ack) => {
    handleAction(socket, ack, () => {
      rooms.playAgain(socket);
      return { restarted: true };
    });
  });

  socket.on('disconnect', () => {
    rooms.handleDisconnect(socket.id);
  });
});

httpServer.listen(PORT, () => {
  console.log(`Call Break server listening on http://localhost:${PORT}`);
});
