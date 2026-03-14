import React from 'react';
import './ConsultationModal.css';

export default function ConsultationModal({ isOpen, onClose, onChoose, patientName, consultationType }) {
  if (!isOpen) return null;

  return (
    <div className="modal-overlay consultation-overlay" onClick={onClose}>
      <div className="modal consultation-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 className="modal-title">
            {consultationType === 'doctor-choosing' ? '🎯 Start Consultation' : '📋 Consultation Ready'}
          </h3>
          <button className="modal-close" onClick={onClose} aria-label="Close">✕</button>
        </div>

        <div className="consultation-modal-body">
          {patientName && (
            <p className="consultation-patient-name">
              Patient: <strong>{patientName}</strong>
            </p>
          )}

          {consultationType === 'doctor-choosing' ? (
            <>
              <p className="consultation-prompt">
                Choose the consultation mode to begin the session:
              </p>
              <div className="consultation-choices">
                <button
                  className="choice-btn choice-chat"
                  onClick={() => onChoose('chat')}
                >
                  <span className="choice-icon">💬</span>
                  <span className="choice-label">Start Chat</span>
                  <span className="choice-desc">Text-based consultation</span>
                </button>

                <button
                  className="choice-btn choice-video"
                  onClick={() => onChoose('video')}
                >
                  <span className="choice-icon">📹</span>
                  <span className="choice-label">Start Video Call</span>
                  <span className="choice-desc">Face-to-face consultation</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="consultation-prompt">
                Your doctor is ready. Choose how to connect:
              </p>
              <div className="consultation-choices">
                <button
                  className="choice-btn choice-chat"
                  onClick={() => onChoose('chat')}
                >
                  <span className="choice-icon">💬</span>
                  <span className="choice-label">Join Chat</span>
                  <span className="choice-desc">Text-based consultation</span>
                </button>

                <button
                  className="choice-btn choice-video"
                  onClick={() => onChoose('video')}
                >
                  <span className="choice-icon">📹</span>
                  <span className="choice-label">Join Video Call</span>
                  <span className="choice-desc">Face-to-face consultation</span>
                </button>
              </div>
            </>
          )}
        </div>

        <div className="modal-footer" style={{ justifyContent: 'center' }}>
          <button className="btn btn-secondary" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </div>
  );
}
