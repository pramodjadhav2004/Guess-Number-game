/**
 * Doctor model is embedded in the User model via the role field.
 * This file provides a virtual/helper layer for doctor-specific queries
 * and keeps a clean separation of concerns.
 *
 * Doctors are identified in the User collection by role === 'doctor'.
 * Doctor-specific fields on the User model:
 *   - specialization: string
 *   - status: 'active' | 'inactive' | 'busy'
 *   - currentPatient: ObjectId ref Queue
 *   - queueCount: number
 *   - socketId: string
 */

const User = require('./User');

/**
 * Find all doctors, optionally filtered by status and/or specialization.
 */
const findDoctors = (filter = {}) =>
  User.find({ role: 'doctor', ...filter }).select('-password');

/**
 * Find a single doctor by ID.
 */
const findDoctorById = (id) =>
  User.findOne({ _id: id, role: 'doctor' }).select('-password');

/**
 * Find the least-loaded active doctor for a given specialization,
 * excluding a set of doctor IDs (e.g., to avoid reassigning back to the same doctor).
 */
const findAvailableDoctor = async (specialization, excludeIds = []) => {
  const query = {
    role: 'doctor',
    status: 'active',
    _id: { $nin: excludeIds },
  };

  if (specialization) {
    // First try exact specialization match
    const exactMatch = await User.find({ ...query, specialization })
      .sort({ queueCount: 1 })
      .select('-password')
      .limit(1);

    if (exactMatch.length > 0) return exactMatch[0];

    // Fallback to any active doctor if no specialization match
  }

  const doctors = await User.find(query)
    .sort({ queueCount: 1 })
    .select('-password')
    .limit(1);

  return doctors.length > 0 ? doctors[0] : null;
};

module.exports = { findDoctors, findDoctorById, findAvailableDoctor };
