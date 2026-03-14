const express = require('express');
const Queue = require('../models/Queue');
const User = require('../models/User');
const { protect, restrictTo } = require('../middleware/auth');
const { calculatePriorityScore, findBestDoctor, reassignPatient } = require('../services/queueEngine');

const router = express.Router();

// ─── GET /api/queue ───────────────────────────────────────────────────────────
router.get('/', protect, async (req, res) => {
  try {
    const { status, specialization } = req.query;
    const filter = {};
    if (status) filter.status = status;
    else filter.status = { $in: ['waiting', 'in-consultation'] };
    if (specialization) filter.specialization = specialization;

    const queue = await Queue.find(filter)
      .populate('patientId', 'name age gender')
      .populate('doctorId', 'name specialization status')
      .sort({ priorityScore: -1, joinedAt: 1 });

    res.json({ success: true, count: queue.length, queue });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─── GET /api/queue/stats ─────────────────────────────────────────────────────
router.get('/stats', protect, async (req, res) => {
  try {
    const [
      totalWaiting,
      inConsultation,
      completedToday,
      criticalWaiting,
      avgWaitResult,
      avgDurationResult,
    ] = await Promise.all([
      Queue.countDocuments({ status: 'waiting' }),
      Queue.countDocuments({ status: 'in-consultation' }),
      Queue.countDocuments({
        status: 'completed',
        completedAt: { $gte: new Date(new Date().setHours(0, 0, 0, 0)) },
      }),
      Queue.countDocuments({ status: 'waiting', emergencyLevel: { $gte: 4 } }),
      Queue.aggregate([
        { $match: { status: 'waiting' } },
        { $group: { _id: null, avg: { $avg: '$waitingTimeMinutes' } } },
      ]),
      Queue.aggregate([
        { $match: { status: 'completed', actualDuration: { $ne: null } } },
        { $group: { _id: null, avg: { $avg: '$actualDuration' } } },
      ]),
    ]);

    const emergencyDistribution = await Queue.aggregate([
      { $match: { status: 'waiting' } },
      { $group: { _id: '$emergencyLevel', count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]);

    res.json({
      success: true,
      stats: {
        totalWaiting,
        inConsultation,
        completedToday,
        criticalWaiting,
        averageWaitTimeMinutes: Math.round(avgWaitResult[0]?.avg || 0),
        averageConsultationMinutes: Math.round(avgDurationResult[0]?.avg || 0),
        emergencyDistribution,
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─── POST /api/queue/recalculate ─────────────────────────────────────────────
router.post('/recalculate', protect, restrictTo('admin', 'doctor'), async (req, res) => {
  try {
    const waitingEntries = await Queue.find({ status: 'waiting' });
    if (waitingEntries.length === 0) {
      return res.json({ success: true, message: 'No waiting entries to recalculate', updated: 0 });
    }

    const now = Date.now();
    const bulkOps = waitingEntries.map((entry) => {
      const waitingMinutes = Math.floor((now - new Date(entry.joinedAt).getTime()) / 60000);
      const newScore = calculatePriorityScore(entry.emergencyLevel, waitingMinutes, entry.previousVisits);
      return {
        updateOne: {
          filter: { _id: entry._id },
          update: { $set: { waitingTimeMinutes: waitingMinutes, priorityScore: newScore } },
        },
      };
    });

    await Queue.bulkWrite(bulkOps);

    const updatedQueue = await Queue.find({ status: 'waiting' })
      .populate('patientId', 'name age gender')
      .populate('doctorId', 'name specialization')
      .sort({ priorityScore: -1 });

    const io = req.app.get('io');
    if (io) io.emit('queueUpdated', { queue: updatedQueue });

    res.json({
      success: true,
      message: `Priority scores recalculated for ${waitingEntries.length} entries`,
      updated: waitingEntries.length,
      queue: updatedQueue,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─── POST /api/queue/:id/reassign ────────────────────────────────────────────
router.post('/:id/reassign', protect, restrictTo('admin'), async (req, res) => {
  try {
    const queueEntry = await Queue.findOne({
      _id: req.params.id,
      status: 'waiting',
    });
    if (!queueEntry) {
      return res.status(404).json({ success: false, message: 'Waiting queue entry not found' });
    }

    const io = req.app.get('io');
    const reassigned = await reassignPatient(queueEntry, io);

    if (!reassigned) {
      return res.status(503).json({ success: false, message: 'No available doctors for reassignment' });
    }

    const updated = await Queue.findById(req.params.id)
      .populate('patientId', 'name age gender')
      .populate('doctorId', 'name specialization');

    res.json({ success: true, message: 'Patient reassigned successfully', queueEntry: updated });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─── GET /api/queue/:doctorId ─────────────────────────────────────────────────
router.get('/:doctorId', protect, async (req, res) => {
  try {
    const doctor = await User.findOne({ _id: req.params.doctorId, role: 'doctor' });
    if (!doctor) {
      return res.status(404).json({ success: false, message: 'Doctor not found' });
    }

    const queue = await Queue.find({
      doctorId: req.params.doctorId,
      status: { $in: ['waiting', 'in-consultation'] },
    })
      .populate('patientId', 'name age gender')
      .sort({ priorityScore: -1, joinedAt: 1 });

    res.json({ success: true, doctor: { id: doctor._id, name: doctor.name, specialization: doctor.specialization }, count: queue.length, queue });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;
