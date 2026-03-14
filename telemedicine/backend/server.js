require('dotenv').config();
const express = require('express');
const http = require('http');
const cors = require('cors');
const mongoose = require('mongoose');
const { Server } = require('socket.io');

const authRoutes = require('./routes/auth');
const patientRoutes = require('./routes/patients');
const doctorRoutes = require('./routes/doctors');
const queueRoutes = require('./routes/queue');
const adminRoutes = require('./routes/admin');
const { authLimiter, apiLimiter } = require('./middleware/rateLimiter');

const { initSocketHandler } = require('./socket/socketHandler');
const { updateQueueWaitingTimes, checkDoctorInaction, checkStarvation } = require('./services/queueEngine');

const app = express();
const server = http.createServer(app);

// ─── Socket.io setup ──────────────────────────────────────────────────────────
const io = new Server(server, {
  cors: {
    origin: process.env.CLIENT_URL || '*',
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
    credentials: true,
  },
});

// Make io accessible in route handlers via req.app.get('io')
app.set('io', io);

// ─── Middleware ───────────────────────────────────────────────────────────────
app.use(
  cors({
    origin: process.env.CLIENT_URL || '*',
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
  })
);
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// ─── Health check ─────────────────────────────────────────────────────────────
app.get('/health', (req, res) => {
  res.json({
    success: true,
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  });
});

// ─── API Routes ───────────────────────────────────────────────────────────────
app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/patients', apiLimiter, patientRoutes);
app.use('/api/doctors', apiLimiter, doctorRoutes);
app.use('/api/queue', apiLimiter, queueRoutes);
app.use('/api/admin', apiLimiter, adminRoutes);

// ─── 404 handler ──────────────────────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({ success: false, message: `Route ${req.originalUrl} not found` });
});

// ─── Global error handler ─────────────────────────────────────────────────────
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error('[Server] Unhandled error:', err);
  const statusCode = err.statusCode || 500;
  res.status(statusCode).json({
    success: false,
    message: err.message || 'Internal server error',
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack }),
  });
});

// ─── Socket.io event handlers ─────────────────────────────────────────────────
initSocketHandler(io);

// ─── Background interval timers ───────────────────────────────────────────────
let intervals = [];

const startIntervals = () => {
  // Every 60 seconds: update waiting times and recalculate priority scores
  intervals.push(
    setInterval(() => {
      updateQueueWaitingTimes(io).catch((err) =>
        console.error('[Interval] updateQueueWaitingTimes error:', err.message)
      );
    }, 60 * 1000)
  );

  // Every 180 seconds: check for doctor inaction
  intervals.push(
    setInterval(() => {
      checkDoctorInaction(io).catch((err) =>
        console.error('[Interval] checkDoctorInaction error:', err.message)
      );
    }, 180 * 1000)
  );

  // Every 300 seconds: starvation prevention (+1 priority for waiting patients)
  intervals.push(
    setInterval(() => {
      checkStarvation(io).catch((err) =>
        console.error('[Interval] checkStarvation error:', err.message)
      );
    }, 300 * 1000)
  );

  console.log('[Server] Background intervals started');
};

const stopIntervals = () => {
  intervals.forEach(clearInterval);
  intervals = [];
};

// ─── MongoDB connection & server startup ──────────────────────────────────────
const connectDB = async () => {
  const uri = process.env.MONGODB_URI || 'mongodb://localhost:27017/telemedicine';
  try {
    await mongoose.connect(uri);
    console.log(`[MongoDB] Connected to ${uri}`);
  } catch (err) {
    console.error('[MongoDB] Connection failed:', err.message);
    process.exit(1);
  }
};

const PORT = parseInt(process.env.PORT, 10) || 5000;

const startServer = async () => {
  await connectDB();

  server.listen(PORT, () => {
    console.log(`[Server] Telemedicine backend running on port ${PORT}`);
    console.log(`[Server] Environment: ${process.env.NODE_ENV || 'development'}`);
    startIntervals();
  });
};

startServer();

// ─── Graceful shutdown ────────────────────────────────────────────────────────
const shutdown = async (signal) => {
  console.log(`[Server] ${signal} received, shutting down gracefully...`);
  stopIntervals();
  server.close(async () => {
    await mongoose.connection.close();
    console.log('[Server] HTTP server and MongoDB connection closed');
    process.exit(0);
  });
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

process.on('unhandledRejection', (reason) => {
  console.error('[Server] Unhandled Promise Rejection:', reason);
});

process.on('uncaughtException', (err) => {
  console.error('[Server] Uncaught Exception:', err);
  process.exit(1);
});

module.exports = { app, server, io };
