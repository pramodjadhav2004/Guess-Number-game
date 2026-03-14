const axios = require('axios');

const ML_SERVICE_URL = process.env.ML_SERVICE_URL || 'http://localhost:5001';

/**
 * Predict the consultation duration using the Flask ML microservice.
 *
 * @param {Object} params
 * @param {number} params.age
 * @param {number} params.emergencyLevel - 1 to 5
 * @param {number} params.previousVisits
 * @param {string} params.visitType - 'checkup' | 'follow-up'
 * @returns {Promise<number>} Predicted duration in minutes
 */
const predictDuration = async ({ age, emergencyLevel, previousVisits, visitType }) => {
  try {
    const response = await axios.post(
      `${ML_SERVICE_URL}/predict`,
      {
        age,
        emergency_level: emergencyLevel,
        previous_visits: previousVisits,
        visit_type: visitType === 'follow-up' ? 1 : 0,
      },
      { timeout: 5000 }
    );

    const duration = parseFloat(response.data.predictedDuration || response.data.predicted_duration);
    if (!isNaN(duration) && duration > 0) {
      return Math.round(duration);
    }
    throw new Error('Invalid duration value from ML service');
  } catch (err) {
    console.warn('[MLService] ML service unavailable, using fallback estimate:', err.message);
    return fallbackEstimate(emergencyLevel);
  }
};

/**
 * Fallback duration estimate when the ML service is unavailable.
 * Formula: emergencyLevel * 5 + 10
 *
 * emergencyLevel 1 → 15 min
 * emergencyLevel 2 → 20 min
 * emergencyLevel 3 → 25 min
 * emergencyLevel 4 → 30 min
 * emergencyLevel 5 → 35 min
 */
const fallbackEstimate = (emergencyLevel) => {
  return (emergencyLevel || 2) * 5 + 10;
};

module.exports = { predictDuration, fallbackEstimate };
