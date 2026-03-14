const express = require('express');
const User = require('../models/User');
const Queue = require('../models/Queue');
const { protect, restrictTo } = require('../middleware/auth');
const { analyzeSymptoms } = require('../services/groqService');
const { predictDuration } = require('../services/mlService');
const { calculatePriorityScore, findBestDoctor } = require('../services/queueEngine');

const router = express.Router();

// ─── POST /api/patients/join-queue ───────────────────────────────────────────
// Triggers AI triage + ML prediction + doctor assignment
router.post('/join-queue', protect, restrictTo('patient'), async (req, res) => {
  try {
    const { symptoms, visitType, previousVisits } = req.body;

    if (!symptoms) {
      return res.status(400).json({ success: false, message: 'Symptoms are required' });
    }

    const patient = req.user;

    // Check if patient is already in active queue
    const existing = await Queue.findOne({
      patientId: patient._id,
      status: { $in: ['waiting', 'in-consultation'] },
    });
    if (existing) {
      return res.status(409).json({
        success: false,
        message: 'You are already in the queue',
        queueEntry: existing,
      });
    }

    // 1. AI Triage via Groq
    const triage = await analyzeSymptoms({
      age: patient.age || 30,
      symptoms,
      visitType: visitType || 'checkup',
      previousVisits: previousVisits || 0,
    });

    const emergencyLevel = triage.emergencyLevel;

    // 2. ML duration prediction
    const predictedDuration = await predictDuration({
      age: patient.age || 30,
      emergencyLevel,
      previousVisits: previousVisits || 0,
      visitType: visitType || 'checkup',
    });

    // 3. Calculate initial priority score (0 waiting time at join)
    const priorityScore = calculatePriorityScore(emergencyLevel, 0, previousVisits || 0);

    // 4. Find best doctor
    const doctor = await findBestDoctor(triage.doctorSpecialization, []);

    // 5. Create queue entry
    const queueEntry = await Queue.create({
      patientId: patient._id,
      doctorId: doctor ? doctor._id : null,
      symptoms,
      emergencyLevel,
      priorityScore,
      visitType: visitType || 'checkup',
      previousVisits: previousVisits || 0,
      predictedDuration,
      specialization: triage.doctorSpecialization,
      isCriticalOperation: triage.isCriticalOperationToday,
      aiTriage: triage,
      status: 'waiting',
      joinedAt: new Date(),
    });

    // 6. Increment doctor queue count
    if (doctor) {
      await User.findByIdAndUpdate(doctor._id, { $inc: { queueCount: 1 } });
    }

    // 7. Calculate position in queue
    const position = await Queue.countDocuments({
      doctorId: doctor ? doctor._id : null,
      status: 'waiting',
      priorityScore: { $gt: priorityScore },
    });

    const populated = await queueEntry.populate([
      { path: 'patientId', select: 'name age gender' },
      { path: 'doctorId', select: 'name specialization status' },
    ]);

    // Emit socket event
    const io = req.app.get('io');
    if (io) {
      io.emit('newPatientJoined', { queueEntry: populated });

      // Alert for critical situations
      if (triage.isCriticalOperationToday || emergencyLevel >= 4) {
        io.emit('criticalAlert', {
          type: emergencyLevel >= 4 ? 'highEmergency' : 'criticalOperation',
          queueEntryId: queueEntry._id,
          patientName: patient.name,
          emergencyLevel,
          message: `High priority patient ${patient.name} joined the queue (Level ${emergencyLevel})`,
        });
      }

      const updatedQueue = await Queue.find({ status: 'waiting' })
        .populate('patientId', 'name age gender')
        .populate('doctorId', 'name specialization')
        .sort({ priorityScore: -1 });
      io.emit('queueUpdated', { queue: updatedQueue });
    }

    res.status(201).json({
      success: true,
      message: 'Joined queue successfully',
      queueEntry: populated,
      triage,
      predictedDuration,
      assignedDoctor: doctor ? { id: doctor._id, name: doctor.name, specialization: doctor.specialization } : null,
      position: position + 1,
      estimatedWaitMinutes: position * (predictedDuration || 15),
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─── GET /api/patients/queue-status ─────────────────────────────────────────
router.get('/queue-status', protect, restrictTo('patient'), async (req, res) => {
  try {
    const queueEntry = await Queue.findOne({
      patientId: req.user._id,
      status: { $in: ['waiting', 'in-consultation'] },
    })
      .populate('doctorId', 'name specialization status')
      .sort({ createdAt: -1 });

    if (!queueEntry) {
      return res.status(404).json({ success: false, message: 'You are not currently in the queue' });
    }

    // Calculate position
    const position = await Queue.countDocuments({
      doctorId: queueEntry.doctorId,
      status: 'waiting',
      priorityScore: { $gt: queueEntry.priorityScore },
    });

    const estimatedWaitMinutes = position * (queueEntry.predictedDuration || 15);

    res.json({
      success: true,
      queueEntry,
      position: queueEntry.status === 'in-consultation' ? 0 : position + 1,
      estimatedWaitMinutes: queueEntry.status === 'in-consultation' ? 0 : estimatedWaitMinutes,
      waitingTimeMinutes: queueEntry.waitingTimeMinutes,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─── POST /api/patients/urgent-request ──────────────────────────────────────
router.post('/urgent-request', protect, restrictTo('patient'), async (req, res) => {
  try {
    const { reason } = req.body;

    const queueEntry = await Queue.findOne({
      patientId: req.user._id,
      status: 'waiting',
    });

    if (!queueEntry) {
      return res.status(404).json({ success: false, message: 'You are not currently waiting in the queue' });
    }

    queueEntry.urgentRequestAt = new Date();
    queueEntry.priorityScore += 20;
    await queueEntry.save();

    const io = req.app.get('io');
    if (io) {
      io.emit('urgentRequest', {
        queueEntryId: queueEntry._id,
        patientId: req.user._id,
        patientName: req.user.name,
        reason: reason || 'No reason provided',
        newPriorityScore: queueEntry.priorityScore,
      });
    }

    res.json({
      success: true,
      message: 'Urgent request sent successfully',
      newPriorityScore: queueEntry.priorityScore,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─── GET /api/patients/:id ───────────────────────────────────────────────────
router.get('/:id', protect, async (req, res) => {
  try {
    // Patients can only view their own profile; admins and doctors can view any patient
    if (req.user.role === 'patient' && req.user._id.toString() !== req.params.id) {
      return res.status(403).json({ success: false, message: 'Access denied' });
    }

    const patient = await User.findOne({ _id: req.params.id, role: 'patient' }).select('-password');
    if (!patient) {
      return res.status(404).json({ success: false, message: 'Patient not found' });
    }

    const consultationHistory = await Queue.find({
      patientId: patient._id,
      status: 'completed',
    })
      .populate('doctorId', 'name specialization')
      .sort({ completedAt: -1 })
      .limit(20);

    res.json({ success: true, patient, consultationHistory });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;
