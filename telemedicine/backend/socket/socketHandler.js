const User = require('../models/User');
const Queue = require('../models/Queue');
const Consultation = require('../models/Consultation');

/**
 * Initialize all Socket.io event handlers.
 * @param {SocketIO.Server} io
 */
const initSocketHandler = (io) => {
  io.on('connection', (socket) => {
    console.log(`[Socket] Client connected: ${socket.id}`);

    // ─── Register user (patient or doctor) with their socket ID ────────────────
    socket.on('register', async ({ userId, role }) => {
      try {
        await User.findByIdAndUpdate(userId, { socketId: socket.id });
        socket.join(`user:${userId}`);
        if (role === 'doctor') socket.join('doctors');
        if (role === 'admin') socket.join('admins');
        console.log(`[Socket] User ${userId} (${role}) registered with socket ${socket.id}`);
      } catch (err) {
        console.error('[Socket] register error:', err.message);
      }
    });

    // ─── Doctor toggles their availability status ───────────────────────────────
    socket.on('doctorStatusChanged', async ({ doctorId, status }) => {
      try {
        const validStatuses = ['active', 'inactive', 'busy'];
        if (!validStatuses.includes(status)) return;

        const doctor = await User.findByIdAndUpdate(
          doctorId,
          { status },
          { new: true }
        ).select('-password');

        io.emit('doctorStatusChanged', {
          doctorId,
          status,
          doctorName: doctor.name,
        });
        console.log(`[Socket] Doctor ${doctorId} status changed to ${status}`);
      } catch (err) {
        console.error('[Socket] doctorStatusChanged error:', err.message);
      }
    });

    // ─── Doctor starts a consultation session ────────────────────────────────────
    socket.on('consultationStarted', async ({ doctorId, queueEntryId, patientId, mode }) => {
      try {
        const [queueEntry, doctor, patient] = await Promise.all([
          Queue.findById(queueEntryId),
          User.findById(doctorId),
          User.findById(patientId),
        ]);

        if (!queueEntry || !doctor) return;

        const now = new Date();
        queueEntry.status = 'in-consultation';
        queueEntry.startedAt = now;
        await queueEntry.save();

        await User.findByIdAndUpdate(doctorId, {
          status: 'busy',
          currentPatient: queueEntryId,
        });

        // Create consultation record
        const consultation = await Consultation.create({
          patientId,
          doctorId,
          queueEntryId,
          mode: mode || 'chat',
          startTime: now,
          predictedDuration: queueEntry.predictedDuration,
          status: 'active',
        });

        io.emit('consultationStarted', {
          queueEntryId,
          patientId,
          doctorId,
          consultationId: consultation._id,
          mode: consultation.mode,
          startTime: now,
        });

        // Notify patient
        if (patient && patient.socketId) {
          io.to(patient.socketId).emit('notification', {
            type: 'consultationStarted',
            message: `Dr. ${doctor.name} is ready to see you now.`,
            consultationId: consultation._id,
            mode: consultation.mode,
          });
        }
      } catch (err) {
        console.error('[Socket] consultationStarted error:', err.message);
      }
    });

    // ─── Doctor ends a consultation session ──────────────────────────────────────
    socket.on('consultationEnded', async ({ doctorId, queueEntryId, consultationId, diagnosis, prescription, notes }) => {
      try {
        const now = new Date();

        const [queueEntry, consultation, doctor] = await Promise.all([
          Queue.findById(queueEntryId),
          Consultation.findById(consultationId),
          User.findById(doctorId),
        ]);

        if (!queueEntry) return;

        const startedAt = queueEntry.startedAt ? new Date(queueEntry.startedAt) : now;
        const actualDuration = Math.round((now - startedAt) / 60000);
        const predictedDuration = queueEntry.predictedDuration || 15;
        const extraMinutes = Math.max(0, actualDuration - predictedDuration);

        queueEntry.status = 'completed';
        queueEntry.completedAt = now;
        queueEntry.actualDuration = actualDuration;
        await queueEntry.save();

        if (consultation) {
          consultation.status = 'completed';
          consultation.endTime = now;
          consultation.actualDuration = actualDuration;
          if (diagnosis) consultation.diagnosis = diagnosis;
          if (prescription) consultation.prescription = prescription;
          if (notes) consultation.notes = notes;
          await consultation.save();
        }

        // Free up the doctor
        await User.findByIdAndUpdate(doctorId, {
          status: 'active',
          currentPatient: null,
          $inc: { queueCount: -1 },
        });

        const patient = await User.findById(queueEntry.patientId);

        io.emit('consultationEnded', {
          queueEntryId,
          consultationId,
          doctorId,
          patientId: queueEntry.patientId,
          actualDuration,
          predictedDuration,
        });

        if (patient && patient.socketId) {
          io.to(patient.socketId).emit('notification', {
            type: 'consultationEnded',
            message: 'Your consultation has ended. Thank you!',
          });
        }

        // Trigger cascade effect if overrun
        if (extraMinutes > 0) {
          const { handleCascadeEffect } = require('../services/queueEngine');
          await handleCascadeEffect(doctorId, extraMinutes, io);
        }

        // Broadcast updated queue
        const updatedQueue = await Queue.find({ status: 'waiting' })
          .populate('patientId', 'name age gender')
          .populate('doctorId', 'name specialization')
          .sort({ priorityScore: -1 });
        io.emit('queueUpdated', { queue: updatedQueue });
      } catch (err) {
        console.error('[Socket] consultationEnded error:', err.message);
      }
    });

    // ─── New patient joined the queue ────────────────────────────────────────────
    socket.on('newPatientJoined', async ({ queueEntryId }) => {
      try {
        const entry = await Queue.findById(queueEntryId)
          .populate('patientId', 'name age gender')
          .populate('doctorId', 'name specialization');

        if (!entry) return;

        io.emit('newPatientJoined', { queueEntry: entry });

        // Check for critical surge (4+ concurrent emergencies)
        const criticalCount = await Queue.countDocuments({
          status: 'waiting',
          emergencyLevel: { $gte: 4 },
        });
        if (criticalCount >= 4) {
          io.emit('criticalAlert', {
            type: 'surgeCritical',
            count: criticalCount,
            message: `ALERT: ${criticalCount} critical patients are currently waiting!`,
          });
        }

        // Alert for critical operations
        if (entry.isCriticalOperation) {
          io.emit('criticalAlert', {
            type: 'criticalOperation',
            queueEntryId,
            patientName: entry.patientId.name,
            message: `CRITICAL OPERATION required for patient ${entry.patientId.name}`,
          });
        }

        // Notify assigned doctor
        if (entry.doctorId && entry.doctorId.socketId) {
          io.to(entry.doctorId.socketId).emit('notification', {
            type: 'newPatient',
            message: `New patient ${entry.patientId.name} joined your queue (Emergency level: ${entry.emergencyLevel})`,
            queueEntry: entry,
          });
        }
      } catch (err) {
        console.error('[Socket] newPatientJoined error:', err.message);
      }
    });

    // ─── Patient presses urgent button ───────────────────────────────────────────
    socket.on('urgentRequest', async ({ queueEntryId, patientId, reason }) => {
      try {
        const queueEntry = await Queue.findById(queueEntryId)
          .populate('patientId', 'name age')
          .populate('doctorId', 'name socketId');

        if (!queueEntry) return;

        queueEntry.urgentRequestAt = new Date();
        // Bump priority score by 20 for urgent request
        queueEntry.priorityScore += 20;
        await queueEntry.save();

        io.emit('urgentRequest', {
          queueEntryId,
          patientId,
          patientName: queueEntry.patientId.name,
          reason: reason || 'No reason provided',
          newPriorityScore: queueEntry.priorityScore,
        });

        // Notify doctor
        if (queueEntry.doctorId && queueEntry.doctorId.socketId) {
          io.to(queueEntry.doctorId.socketId).emit('notification', {
            type: 'urgentRequest',
            message: `URGENT: Patient ${queueEntry.patientId.name} is requesting immediate attention. Reason: ${reason || 'Not specified'}`,
            queueEntryId,
          });
        }

        // Notify admins
        io.to('admins').emit('urgentRequest', {
          queueEntryId,
          patientName: queueEntry.patientId.name,
          reason,
        });
      } catch (err) {
        console.error('[Socket] urgentRequest error:', err.message);
      }
    });

    // ─── Chat messages during consultation ───────────────────────────────────────
    socket.on('chatMessage', async ({ consultationId, senderId, senderRole, message }) => {
      try {
        if (!consultationId || !senderId || !message) return;

        const msgData = { senderId, senderRole, message, timestamp: new Date() };

        await Consultation.findByIdAndUpdate(consultationId, {
          $push: { chatMessages: msgData },
        });

        // Emit to both participants
        io.emit(`chatMessage:${consultationId}`, msgData);
      } catch (err) {
        console.error('[Socket] chatMessage error:', err.message);
      }
    });

    // ─── WebRTC video signaling ───────────────────────────────────────────────────
    socket.on('videoSignal', ({ targetSocketId, signalType, signalData, fromUserId }) => {
      // Forward WebRTC signals (offer / answer / ice-candidate) to target peer
      if (!targetSocketId || !signalType) return;
      io.to(targetSocketId).emit('videoSignal', {
        signalType,
        signalData,
        fromSocketId: socket.id,
        fromUserId,
      });
    });

    // ─── General notification relay ──────────────────────────────────────────────
    socket.on('notification', ({ targetUserId, payload }) => {
      if (targetUserId) {
        io.to(`user:${targetUserId}`).emit('notification', payload);
      }
    });

    // ─── Disconnection cleanup ────────────────────────────────────────────────────
    socket.on('disconnect', async () => {
      try {
        await User.findOneAndUpdate({ socketId: socket.id }, { socketId: null });
        console.log(`[Socket] Client disconnected: ${socket.id}`);
      } catch (err) {
        console.error('[Socket] disconnect cleanup error:', err.message);
      }
    });
  });
};

module.exports = { initSocketHandler };
