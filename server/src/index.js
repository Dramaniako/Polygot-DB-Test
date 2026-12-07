import 'dotenv/config';
import http from 'node:http';
import express from 'express';
import cors from 'cors';
import { Server as SocketIOServer } from 'socket.io';
import { initDatabases } from './config/db.js';
import { createApiRouter } from './routes/api.js';

const PORT = Number(process.env.PORT || 4000);

const app = express();
const server = http.createServer(app);
const io = new SocketIOServer(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
  },
});

app.use(cors());
app.use(express.json());

app.use('/api', createApiRouter(io));

io.on('connection', (socket) => {
  console.log(`[Socket.IO] Client terhubung: ${socket.id}`);
  socket.on('disconnect', () => {
    console.log(`[Socket.IO] Client terputus: ${socket.id}`);
  });
});

async function bootstrap() {
  await initDatabases();
  server.listen(PORT, () => {
    console.log(`[KOSMO API] Server berjalan di http://localhost:${PORT}`);
  });
}

bootstrap();
