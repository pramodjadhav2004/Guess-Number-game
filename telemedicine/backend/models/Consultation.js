const mongoose = require('mongoose');

const chatMessageSchema = new mongoose.Schema(
  {
    senderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    senderRole: {
      type: String,
      enum: ['patient', 'doctor'],
      required: true,
    },
    message: {
      type: String,
      required: true,
      maxlength: [5000, 'Message cannot exceed 5000 characters'],
    },
    timestamp: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const consultationSchema = new mongoose.Schema(
  {
    patientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    doctorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    queueEntryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Queue',
      default: null,
    },
    mode: {
      type: String,
      enum: ['chat', 'video'],
      default: 'chat',
    },
    startTime: {
      type: Date,
      default: null,
    },
    endTime: {
      type: Date,
      default: null,
    },
    predictedDuration: {
      type: Number, // minutes
      default: 15,
    },
    actualDuration: {
      type: Number, // minutes
      default: null,
    },
    chatMessages: {
      type: [chatMessageSchema],
      default: [],
    },
    status: {
      type: String,
      enum: ['scheduled', 'active', 'completed', 'cancelled'],
      default: 'scheduled',
    },
    diagnosis: {
      type: String,
      trim: true,
      maxlength: [5000, 'Diagnosis cannot exceed 5000 characters'],
    },
    prescription: {
      type: String,
      trim: true,
      maxlength: [5000, 'Prescription cannot exceed 5000 characters'],
    },
    notes: {
      type: String,
      trim: true,
    },
  },
  {
    timestamps: true,
  }
);

consultationSchema.index({ patientId: 1, status: 1 });
consultationSchema.index({ doctorId: 1, status: 1 });
consultationSchema.index({ startTime: -1 });

module.exports = mongoose.model('Consultation', consultationSchema);
