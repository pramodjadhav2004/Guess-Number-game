const Queue = require('../models/Queue');
const User = require('../models/User');

/**
 * Calculate priority score for a queue entry.
 * Formula: (emergencyLevel^2 * 10) + (waitingTimeMinutes * 1) + (previousVisits * 2)
 *
 * @param {number} emergencyLevel - 1 to 5
 * @param {number} waitingTimeMinutes
 * @param {number} previousVisits
 * @returns {number}
 */
const calculatePriorityScore = (emergencyLevel, waitingTimeMinutes, previousVisits) => {
  return (
    Math.pow(emergencyLevel, 2) * 10 +
    waitingTimeMinutes * 1 +
    (previousVisits || 0) * 2
  );
};

/**
 * Find the best available doctor for a given specialization.
 *
 * @param {string} specialization
 * @param {Array<string|ObjectId>} excludeDoctorIds - IDs to exclude (e.g. previous doctor)
 * @returns {Promise<User|null>}
 */
const findBestDoctor = async (specialization, excludeDoctorIds = []) => {
  const baseQuery = {
    role: 'doctor',
    status: 'active',
    _id: { $nin: excludeDoctorIds },
  };

  // Prefer exact specialization match with lowest queue
  if (specialization) {
    const matched = await User.find({ ...baseQuery, specialization })
      .sort({ queueCount: 1 })
      .limit(1);
    if (matched.length > 0) return matched[0];
  }

  // Fallback: any active doctor with lowest queue
  const anyDoctor = await User.find(baseQuery).sort({ queueCount: 1 }).limit(1);
  return anyDoctor.length > 0 ? anyDoctor[0] : null;
};

/**
 * Reassign a waiting patient to another doctor.
 * Emits patientReassigned via Socket.io.
 *
 * @param {Queue} queueEntry - Mongoose Queue document
 * @param {SocketIO.Server} io
 * @returns {Promise<boolean>} true if reassigned, false if no doctor available
 */
const reassignPatient = async (queueEntry, io) => {
  const previousDoctorId = queueEntry.doctorId;

  // Find a different doctor
  const newDoctor = await findBestDoctor(
    queueEntry.specialization,
    previousDoctorId ? [previousDoctorId.toString()] : []
  );

  if (!newDoctor) {
    console.warn(`[QueueEngine] No available doctor to reassign patient ${queueEntry.patientId}`);
    return false;
  }

  // Update the queue entry
  queueEntry.reassignedFrom = previousDoctorId;
  queueEntry.doctorId = newDoctor._id;
  queueEntry.status = 'waiting';

  const waitingMinutes = Math.floor((Date.now() - new Date(queueEntry.joinedAt).getTime()) / 60000);
  queueEntry.waitingTimeMinutes = waitingMinutes;
  queueEntry.priorityScore = calculatePriorityScore(
    queueEntry.emergencyLevel,
    waitingMinutes,
    queueEntry.previousVisits
  );
  await queueEntry.save();

  // Decrement old doctor's queue count
  if (previousDoctorId) {
    await User.findByIdAndUpdate(previousDoctorId, { $inc: { queueCount: -1 } });
  }

  // Increment new doctor's queue count
  await User.findByIdAndUpdate(newDoctor._id, { $inc: { queueCount: 1 } });

  const populated = await queueEntry.populate(['patientId', 'doctorId']);

  if (io) {
    io.emit('patientReassigned', {
      queueEntry: populated,
      previousDoctorId,
      newDoctorId: newDoctor._id,
      newDoctorName: newDoctor.name,
    });

    // Notify new doctor
    if (newDoctor.socketId) {
      io.to(newDoctor.socketId).emit('notification', {
        type: 'newAssignment',
        message: `Patient ${populated.patientId.name} has been reassigned to you.`,
        queueEntry: populated,
      });
    }

    // Notify patient
    const patient = await User.findById(queueEntry.patientId);
    if (patient && patient.socketId) {
      io.to(patient.socketId).emit('notification', {
        type: 'reassigned',
        message: `You have been reassigned to Dr. ${newDoctor.name}.`,
        newDoctorName: newDoctor.name,
      });
    }
  }

  console.log(`[QueueEngine] Patient reassigned from doctor ${previousDoctorId} to ${newDoctor._id}`);
  return true;
};

/**
 * Update waiting times and recalculate priority scores for all waiting queue entries.
 * Called every 60 seconds from server.js.
 *
 * @param {SocketIO.Server} io
 */
const updateQueueWaitingTimes = async (io) => {
  try {
    const waitingEntries = await Queue.find({ status: 'waiting' });
    if (waitingEntries.length === 0) return;

    const now = Date.now();
    const bulkOps = waitingEntries.map((entry) => {
      const waitingMinutes = Math.floor((now - new Date(entry.joinedAt).getTime()) / 60000);
      const newScore = calculatePriorityScore(
        entry.emergencyLevel,
        waitingMinutes,
        entry.previousVisits
      );
      return {
        updateOne: {
          filter: { _id: entry._id },
          update: { $set: { waitingTimeMinutes: waitingMinutes, priorityScore: newScore } },
        },
      };
    });

    await Queue.bulkWrite(bulkOps);

    // Broadcast updated queue
    const updatedQueue = await Queue.find({ status: 'waiting' })
      .populate('patientId', 'name age gender')
      .populate('doctorId', 'name specialization')
      .sort({ priorityScore: -1 });

    if (io) {
      io.emit('queueUpdated', { queue: updatedQueue });
    }
  } catch (err) {
    console.error('[QueueEngine] Error updating waiting times:', err.message);
  }
};

/**
 * Handle cascade effect when a consultation exceeds its predicted duration.
 * Adds extra wait time to downstream patients and recalculates their scores.
 *
 * @param {string|ObjectId} doctorId
 * @param {number} extraMinutes - How many extra minutes the consultation ran over
 * @param {SocketIO.Server} io
 */
const handleCascadeEffect = async (doctorId, extraMinutes, io) => {
  try {
    if (!extraMinutes || extraMinutes <= 0) return;

    const affectedEntries = await Queue.find({ doctorId, status: 'waiting' });
    if (affectedEntries.length === 0) return;

    const now = Date.now();
    const bulkOps = affectedEntries.map((entry) => {
      const baseWait = Math.floor((now - new Date(entry.joinedAt).getTime()) / 60000);
      const adjustedWait = baseWait + extraMinutes;
      const newScore = calculatePriorityScore(
        entry.emergencyLevel,
        adjustedWait,
        entry.previousVisits
      );
      return {
        updateOne: {
          filter: { _id: entry._id },
          update: { $set: { waitingTimeMinutes: adjustedWait, priorityScore: newScore } },
        },
      };
    });

    await Queue.bulkWrite(bulkOps);
    console.log(
      `[QueueEngine] Cascade effect applied: ${affectedEntries.length} patients affected for doctor ${doctorId} (+${extraMinutes} min)`
    );

    if (io) {
      io.emit('notification', {
        type: 'cascadeEffect',
        doctorId,
        extraMinutes,
        affectedCount: affectedEntries.length,
        message: `Consultation overran by ${extraMinutes} minute(s). Waiting times updated for ${affectedEntries.length} patient(s).`,
      });
    }
  } catch (err) {
    console.error('[QueueEngine] Error handling cascade effect:', err.message);
  }
};

/**
 * Check for doctor inaction: if a doctor has waiting patients but hasn't started
 * a session within 3 minutes, emit an alert.
 * Called every 180 seconds from server.js.
 *
 * @param {SocketIO.Server} io
 */
const checkDoctorInaction = async (io) => {
  try {
    const THREE_MINUTES_MS = 3 * 60 * 1000;
    const now = Date.now();

    // Find active doctors with at least one waiting patient
    const activeDoctors = await User.find({ role: 'doctor', status: 'active' });

    for (const doctor of activeDoctors) {
      const oldestWaiting = await Queue.findOne({ doctorId: doctor._id, status: 'waiting' })
        .sort({ joinedAt: 1 });

      if (!oldestWaiting) continue;

      const waitDuration = now - new Date(oldestWaiting.joinedAt).getTime();
      if (waitDuration >= THREE_MINUTES_MS) {
        const waitMinutes = Math.floor(waitDuration / 60000);
        console.warn(`[QueueEngine] Inaction alert: Doctor ${doctor.name} has patient waiting ${waitMinutes} min`);

        if (io) {
          // Alert admin
          io.emit('doctorInactionAlert', {
            doctorId: doctor._id,
            doctorName: doctor.name,
            waitingPatientId: oldestWaiting.patientId,
            waitingMinutes: waitMinutes,
            message: `Dr. ${doctor.name} has a patient waiting for ${waitMinutes} minutes without starting a consultation.`,
          });

          // Alert the doctor directly if connected
          if (doctor.socketId) {
            io.to(doctor.socketId).emit('notification', {
              type: 'inactionWarning',
              message: `You have a patient waiting for ${waitMinutes} minutes. Please start your consultation.`,
            });
          }
        }
      }
    }
  } catch (err) {
    console.error('[QueueEngine] Error checking doctor inaction:', err.message);
  }
};

/**
 * Starvation prevention: add 1 to priority score for all waiting patients every 5 minutes.
 * Called every 300 seconds from server.js.
 *
 * @param {SocketIO.Server} io
 */
const checkStarvation = async (io) => {
  try {
    const result = await Queue.updateMany(
      { status: 'waiting' },
      { $inc: { priorityScore: 1 } }
    );

    if (result.modifiedCount > 0) {
      console.log(`[QueueEngine] Starvation prevention: +1 priority for ${result.modifiedCount} patients`);

      const updatedQueue = await Queue.find({ status: 'waiting' })
        .populate('patientId', 'name age gender')
        .populate('doctorId', 'name specialization')
        .sort({ priorityScore: -1 });

      if (io) {
        io.emit('queueUpdated', { queue: updatedQueue });
      }
    }
  } catch (err) {
    console.error('[QueueEngine] Error applying starvation prevention:', err.message);
  }
};

module.exports = {
  calculatePriorityScore,
  findBestDoctor,
  reassignPatient,
  updateQueueWaitingTimes,
  handleCascadeEffect,
  checkDoctorInaction,
  checkStarvation,
};
