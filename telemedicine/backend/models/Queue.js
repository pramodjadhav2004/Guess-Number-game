const mongoose = require('mongoose');

const aiTriageSchema = new mongoose.Schema(
  {
    emergencyLevel: { type: Number, min: 1, max: 5 },
    doctorSpecialization: { type: String },
    isCriticalOperationToday: { type: Boolean, default: false },
    rawResponse: { type: String },
  },
  { _id: false }
);

const queueSchema = new mongoose.Schema(
  {
    patientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    doctorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    symptoms: {
      type: String,
      required: [true, 'Symptoms description is required'],
      trim: true,
      maxlength: [2000, 'Symptoms description cannot exceed 2000 characters'],
    },
    emergencyLevel: {
      type: Number,
      required: true,
      min: 1,
      max: 5,
      default: 1,
    },
    priorityScore: {
      type: Number,
      default: 0,
    },
    visitType: {
      type: String,
      enum: ['checkup', 'follow-up'],
      default: 'checkup',
    },
    previousVisits: {
      type: Number,
      default: 0,
      min: 0,
    },
    predictedDuration: {
      type: Number, // minutes
      default: 15,
    },
    actualDuration: {
      type: Number, // minutes
      default: null,
    },
    status: {
      type: String,
      enum: ['waiting', 'in-consultation', 'completed', 'reassigned', 'cancelled'],
      default: 'waiting',
    },
    joinedAt: {
      type: Date,
      default: Date.now,
    },
    startedAt: {
      type: Date,
      default: null,
    },
    completedAt: {
      type: Date,
      default: null,
    },
    specialization: {
      type: String,
      trim: true,
    },
    isCriticalOperation: {
      type: Boolean,
      default: false,
    },
    aiTriage: {
      type: aiTriageSchema,
      default: null,
    },
    waitingTimeMinutes: {
      type: Number,
      default: 0,
    },
    urgentRequestAt: {
      type: Date,
      default: null,
    },
    reassignedFrom: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Index for efficient queue queries
queueSchema.index({ doctorId: 1, status: 1, priorityScore: -1 });
queueSchema.index({ patientId: 1, status: 1 });
queueSchema.index({ status: 1, joinedAt: 1 });

module.exports = mongoose.model('Queue', queueSchema);
