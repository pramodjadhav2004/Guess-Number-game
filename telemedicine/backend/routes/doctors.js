const express = require('express');
const User = require('../models/User');
const Queue = require('../models/Queue');
const Consultation = require('../models/Consultation');
const { protect, restrictTo } = require('../middleware/auth');
const { handleCascadeEffect } = require('../services/queueEngine');

const router = express.Router();

// ─── GET /api/doctors/specializations ───────────────────────────────────────
// Must be before /:id routes
router.get('/specializations', async (req, res) => {
  try {
    const specializations = await User.distinct('specialization', {
      role: 'doctor',
      specialization: { $ne: null, $ne: '' },
    });
    res.json({ success: true, specializations: specializations.sort() });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─── GET /api/doctors ────────────────────────────────────────────────────────
router.get('/', async (req, res) => {
  try {
    const { status, specialization } = req.query;
    const filter = { role: 'doctor' };
    if (status) filter.status = status;
    if (specialization) filter.specialization = specialization;

    const doctors = await User.find(filter)
      .select('-password')
      .sort({ status: 1, queueCount: 1 });

    res.json({ success: true, count: doctors.length, doctors });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─── GET /api/doctors/:id/queue ──────────────────────────────────────────────
router.get('/:id/queue', protect, async (req, res) => {
  try {
    const doctor = await User.findOne({ _id: req.params.id, role: 'doctor' }).select('-password');
    if (!doctor) return res.status(404).json({ success: false, message: 'Doctor not found' });

    const queue = await Queue.find({
      doctorId: req.params.id,
      status: { $in: ['waiting', 'in-consultation'] },
    })
      .populate('patientId', 'name age gender')
      .sort({ priorityScore: -1 });

    res.json({ success: true, doctor, queue, count: queue.length });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─── PUT /api/doctors/:id/status ─────────────────────────────────────────────
router.put('/:id/status', protect, restrictTo('doctor', 'admin'), async (req, res) => {
  try {
    const { status } = req.body;
    const validStatuses = ['active', 'inactive', 'busy'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ success: false, message: `Status must be one of: ${validStatuses.join(', ')}` });
    }

    // Doctors can only update their own status
    if (req.user.role === 'doctor' && req.user._id.toString() !== req.params.id) {
      return res.status(403).json({ success: false, message: 'You can only update your own status' });
    }

    const doctor = await User.findOneAndUpdate(
      { _id: req.params.id, role: 'doctor' },
      { status },
      { new: true }
    ).select('-password');

    if (!doctor) return res.status(404).json({ success: false, message: 'Doctor not found' });

    const io = req.app.get('io');
    if (io) {
      io.emit('doctorStatusChanged', { doctorId: doctor._id, status, doctorName: doctor.name });
    }

    res.json({ success: true, message: `Doctor status updated to ${status}`, doctor });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─── POST /api/doctors/:id/start-session ─────────────────────────────────────
router.post('/:id/start-session', protect, restrictTo('doctor'), async (req, res) => {
  try {
    if (req.user._id.toString() !== req.params.id) {
      return res.status(403).json({ success: false, message: 'You can only start your own sessions' });
    }

    const { mode } = req.body;

    // Get the highest priority waiting patient for this doctor
    const queueEntry = await Queue.findOne({
      doctorId: req.params.id,
      status: 'waiting',
    })
      .populate('patientId', 'name age gender socketId')
      .sort({ priorityScore: -1 });

    if (!queueEntry) {
      return res.status(404).json({ success: false, message: 'No patients waiting in your queue' });
    }

    const now = new Date();
    queueEntry.status = 'in-consultation';
    queueEntry.startedAt = now;
    await queueEntry.save();

    await User.findByIdAndUpdate(req.params.id, {
      status: 'busy',
      currentPatient: queueEntry._id,
    });

    const consultation = await Consultation.create({
      patientId: queueEntry.patientId._id,
      doctorId: req.params.id,
      queueEntryId: queueEntry._id,
      mode: mode || 'chat',
      startTime: now,
      predictedDuration: queueEntry.predictedDuration,
      status: 'active',
    });

    const io = req.app.get('io');
    if (io) {
      io.emit('consultationStarted', {
        queueEntryId: queueEntry._id,
        patientId: queueEntry.patientId._id,
        doctorId: req.params.id,
        consultationId: consultation._id,
        mode: consultation.mode,
        startTime: now,
      });

      const patient = queueEntry.patientId;
      if (patient && patient.socketId) {
        io.to(patient.socketId).emit('notification', {
          type: 'consultationStarted',
          message: `Dr. ${req.user.name} is ready to see you now.`,
          consultationId: consultation._id,
          mode: consultation.mode,
        });
      }
    }

    res.json({
      success: true,
      message: 'Consultation session started',
      consultation,
      queueEntry,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─── POST /api/doctors/:id/end-session ───────────────────────────────────────
router.post('/:id/end-session', protect, restrictTo('doctor'), async (req, res) => {
  try {
    if (req.user._id.toString() !== req.params.id) {
      return res.status(403).json({ success: false, message: 'You can only end your own sessions' });
    }

    const { queueEntryId, consultationId, diagnosis, prescription, notes } = req.body;

    const queueEntry = await Queue.findOne({
      _id: queueEntryId,
      doctorId: req.params.id,
      status: 'in-consultation',
    });

    if (!queueEntry) {
      return res.status(404).json({ success: false, message: 'Active session not found' });
    }

    const now = new Date();
    const startedAt = queueEntry.startedAt ? new Date(queueEntry.startedAt) : now;
    const actualDuration = Math.max(1, Math.round((now - startedAt) / 60000));
    const predictedDuration = queueEntry.predictedDuration || 15;
    const extraMinutes = Math.max(0, actualDuration - predictedDuration);

    queueEntry.status = 'completed';
    queueEntry.completedAt = now;
    queueEntry.actualDuration = actualDuration;
    await queueEntry.save();

    let consultation = null;
    if (consultationId) {
      consultation = await Consultation.findByIdAndUpdate(
        consultationId,
        {
          status: 'completed',
          endTime: now,
          actualDuration,
          ...(diagnosis && { diagnosis }),
          ...(prescription && { prescription }),
          ...(notes && { notes }),
        },
        { new: true }
      );
    }

    await User.findByIdAndUpdate(req.params.id, {
      status: 'active',
      currentPatient: null,
      $inc: { queueCount: -1 },
    });

    const io = req.app.get('io');
    if (io) {
      io.emit('consultationEnded', {
        queueEntryId,
        consultationId,
        doctorId: req.params.id,
        patientId: queueEntry.patientId,
        actualDuration,
        predictedDuration,
      });

      const patient = await User.findById(queueEntry.patientId);
      if (patient && patient.socketId) {
        io.to(patient.socketId).emit('notification', {
          type: 'consultationEnded',
          message: 'Your consultation has ended. Thank you!',
        });
      }

      if (extraMinutes > 0) {
        await handleCascadeEffect(req.params.id, extraMinutes, io);
      }

      const updatedQueue = await Queue.find({ status: 'waiting' })
        .populate('patientId', 'name age gender')
        .populate('doctorId', 'name specialization')
        .sort({ priorityScore: -1 });
      io.emit('queueUpdated', { queue: updatedQueue });
    }

    res.json({
      success: true,
      message: 'Consultation session ended',
      actualDuration,
      predictedDuration,
      extraMinutes,
      consultation,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─── GET /api/doctors/:id ─────────────────────────────────────────────────────
router.get('/:id', async (req, res) => {
  try {
    const doctor = await User.findOne({ _id: req.params.id, role: 'doctor' }).select('-password');
    if (!doctor) return res.status(404).json({ success: false, message: 'Doctor not found' });
    res.json({ success: true, doctor });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;
