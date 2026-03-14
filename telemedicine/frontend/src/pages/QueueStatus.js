import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useSocket } from '../context/SocketContext';
import axiosInstance from '../api/axios';
import './QueueStatus.css';

const EMERGENCY_LABEL = {
  1: 'Minimal Risk',
  2: 'Low Risk',
  3: 'Moderate Risk',
  4: 'High Risk',
  5: 'Critical Emergency',
};

export default function QueueStatus({ embedded = false, queueData: propData = null }) {
  const { socket } = useSocket();
  const [queueData, setQueueData] = useState(propData);
  const [totalQueue, setTotalQueue] = useState(0);
  const [displayWait, setDisplayWait] = useState(0);
  const [loading, setLoading] = useState(!propData);
  const countdownRef = useRef(null);

  const fetchStatus = useCallback(async () => {
    try {
      const res = await axiosInstance.get('/api/patients/queue-status');
      setQueueData(res.data);
      setDisplayWait(Math.ceil((res.data.estimatedWait || 0) * 60));
      setTotalQueue(res.data.totalInQueue || 1);
    } catch {
      setQueueData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!propData) {
      fetchStatus();
    } else {
      setQueueData(propData);
      setDisplayWait(Math.ceil((propData.estimatedWait || 0) * 60));
      setTotalQueue(propData.totalInQueue || 1);
    }
  }, [propData, fetchStatus]);

  // Live countdown
  useEffect(() => {
    clearInterval(countdownRef.current);
    if (displayWait > 0) {
      countdownRef.current = setInterval(() => {
        setDisplayWait((prev) => {
          if (prev <= 1) {
            clearInterval(countdownRef.current);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }
    return () => clearInterval(countdownRef.current);
  }, [displayWait]);

  useEffect(() => {
    if (!socket || propData) return;
    const handler = () => fetchStatus();
    socket.on('queueUpdated', handler);
    return () => socket.off('queueUpdated', handler);
  }, [socket, fetchStatus, propData]);

  const formatCountdown = (seconds) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    if (m === 0) return `${s}s`;
    return `${m}m ${s.toString().padStart(2, '0')}s`;
  };

  const progressPct = totalQueue > 1
    ? Math.max(0, Math.min(100, ((totalQueue - (queueData?.position || 1) + 1) / totalQueue) * 100))
    : 100;

  if (loading) {
    return (
      <div className="flex-center" style={{ padding: '32px' }}>
        <span className="spinner" />
      </div>
    );
  }

  if (!queueData) {
    return (
      <div className="queue-status-empty">
        <p className="text-muted">You are not currently in a queue.</p>
      </div>
    );
  }

  if (embedded) {
    return (
      <div className="queue-status-embedded">
        <div className="progress-bar-wrapper">
          <div className="progress-bar-track">
            <div className="progress-bar-fill" style={{ width: `${progressPct}%` }} />
          </div>
          <span className="progress-label">Position {queueData.position} of {totalQueue}</span>
        </div>
        {queueData.position === 1 && (
          <div className="youre-next-badge">🎉 You are next!</div>
        )}
      </div>
    );
  }

  return (
    <div className="queue-status-page container">
      <div className="queue-status-card card">
        <div className="card-title">Queue Status</div>

        {queueData.position === 1 && (
          <div className="alert alert-success you-are-next">
            🎉 <strong>You are next!</strong> Please be ready for your consultation.
          </div>
        )}

        <div className="queue-position-display">
          <span className="queue-pos-label">Your Position</span>
          <span className="queue-pos-number">#{queueData.position}</span>
          <span className="queue-pos-of">of {totalQueue} patients</span>
        </div>

        <div className="progress-bar-wrapper mb-24">
          <div className="progress-bar-track">
            <div className="progress-bar-fill" style={{ width: `${progressPct}%` }} />
          </div>
          <span className="progress-label">{Math.round(progressPct)}% through queue</span>
        </div>

        <div className="queue-info-grid">
          <div className="queue-info-item">
            <span className="queue-info-label">⏱ Estimated Wait</span>
            <span className="queue-info-value countdown">{formatCountdown(displayWait)}</span>
          </div>

          <div className="queue-info-item">
            <span className="queue-info-label">🚦 Emergency Level</span>
            <span className={`badge badge-level-${queueData.emergencyLevel}`}>
              {queueData.emergencyLevel} – {EMERGENCY_LABEL[queueData.emergencyLevel]}
            </span>
          </div>

          {queueData.doctorAssigned && (
            <div className="queue-info-item">
              <span className="queue-info-label">👨‍⚕️ Assigned Doctor</span>
              <span className="queue-info-value">Dr. {queueData.doctorAssigned}</span>
            </div>
          )}

          {queueData.specialization && (
            <div className="queue-info-item">
              <span className="queue-info-label">🏥 Specialization</span>
              <span className="queue-info-value">{queueData.specialization}</span>
            </div>
          )}

          {queueData.predictedDuration && (
            <div className="queue-info-item">
              <span className="queue-info-label">📋 Predicted Duration</span>
              <span className="queue-info-value">{queueData.predictedDuration} min</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
