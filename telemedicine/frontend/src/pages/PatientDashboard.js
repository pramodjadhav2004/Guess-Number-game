import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import axiosInstance from '../api/axios';
import JoinQueueForm from '../components/JoinQueueForm';
import QueueStatus from './QueueStatus';
import './PatientDashboard.css';

export default function PatientDashboard() {
  const { user } = useAuth();
  const { socket } = useSocket();

  const [queueEntry,     setQueueEntry]     = useState(null);
  const [notifications,  setNotifications]  = useState([]);
  const [urgentModal,    setUrgentModal]    = useState(false);
  const [urgentSymptoms, setUrgentSymptoms] = useState('');
  const [urgentLoading,  setUrgentLoading]  = useState(false);
  const [loadingStatus,  setLoadingStatus]  = useState(true);

  const fetchQueueStatus = useCallback(async () => {
    try {
      const res = await axiosInstance.get('/api/patients/queue-status');
      setQueueEntry(res.data);
    } catch {
      // Patient not in queue yet
      setQueueEntry(null);
    } finally {
      setLoadingStatus(false);
    }
  }, []);

  useEffect(() => {
    fetchQueueStatus();
  }, [fetchQueueStatus]);

  useEffect(() => {
    if (!socket) return;

    const handleQueueUpdated = (data) => {
      if (data.patientId === user?.id) {
        setQueueEntry((prev) => ({ ...prev, ...data }));
      }
      fetchQueueStatus();
    };

    const handleNotification = (data) => {
      const note = { id: Date.now(), ...data };
      setNotifications((prev) => [note, ...prev].slice(0, 10));
    };

    const handleConsultationStarted = (data) => {
      if (data.patientId === user?.id) {
        setNotifications((prev) => [
          { id: Date.now(), type: 'success', message: `Your consultation has started! Mode: ${data.mode}` },
          ...prev,
        ].slice(0, 10));
        fetchQueueStatus();
      }
    };

    socket.on('queueUpdated', handleQueueUpdated);
    socket.on('notification', handleNotification);
    socket.on('consultationStarted', handleConsultationStarted);

    return () => {
      socket.off('queueUpdated', handleQueueUpdated);
      socket.off('notification', handleNotification);
      socket.off('consultationStarted', handleConsultationStarted);
    };
  }, [socket, user, fetchQueueStatus]);

  const handleJoined = (data) => {
    setQueueEntry(data);
  };

  const sendUrgentRequest = () => {
    if (!urgentSymptoms.trim() || !socket) return;
    setUrgentLoading(true);
    socket.emit('urgentRequest', {
      patientId: user?.id,
      patientName: user?.name,
      symptoms: urgentSymptoms.trim(),
    });
    setUrgentLoading(false);
    setUrgentModal(false);
    setUrgentSymptoms('');
    setNotifications((prev) => [
      { id: Date.now(), type: 'info', message: 'Urgent request sent to available doctors.' },
      ...prev,
    ].slice(0, 10));
  };

  const emergencyLevelLabel = (level) => {
    const labels = { 1: 'Minimal Risk', 2: 'Low Risk', 3: 'Moderate Risk', 4: 'High Risk', 5: 'Critical Emergency' };
    return labels[level] || 'Unknown';
  };

  return (
    <div className="patient-dashboard container">
      <div className="dashboard-header">
        <div>
          <h1>Welcome, {user?.name} 👋</h1>
          <p className="text-muted">Manage your virtual consultation queue</p>
        </div>
        <button
          className="btn btn-danger btn-urgent"
          onClick={() => setUrgentModal(true)}
        >
          🚨 URGENT REQUEST
        </button>
      </div>

      {queueEntry?.isCriticalOperation && (
        <div className="alert alert-danger critical-banner">
          <span>🔴</span>
          <strong>CRITICAL CASE ALERT:</strong> You have been flagged as a critical patient. A doctor will attend to you immediately.
        </div>
      )}

      {!queueEntry && !loadingStatus && (
        <div className="card mb-24">
          <div className="card-title">Join the Queue</div>
          <JoinQueueForm onJoined={handleJoined} />
        </div>
      )}

      {loadingStatus && (
        <div className="flex-center" style={{ padding: '48px' }}>
          <span className="spinner" />
        </div>
      )}

      {queueEntry && !loadingStatus && (
        <>
          <div className="card mb-24 triage-card">
            <div className="card-title">Your Queue Information</div>
            <div className="triage-grid">
              <div className="triage-item">
                <span className="triage-label">Queue Position</span>
                <span className="triage-value position-number">#{queueEntry.position}</span>
              </div>
              <div className="triage-item">
                <span className="triage-label">Emergency Level</span>
                <span className={`badge badge-level-${queueEntry.emergencyLevel}`}>
                  {queueEntry.emergencyLevel} – {emergencyLevelLabel(queueEntry.emergencyLevel)}
                </span>
              </div>
              <div className="triage-item">
                <span className="triage-label">Estimated Wait</span>
                <span className="triage-value">{Math.ceil(queueEntry.estimatedWait || 0)} min</span>
              </div>
              <div className="triage-item">
                <span className="triage-label">Assigned Doctor</span>
                <span className="triage-value">{queueEntry.doctorAssigned || '—'}</span>
              </div>
              {queueEntry.predictedDuration && (
                <div className="triage-item">
                  <span className="triage-label">Predicted Duration</span>
                  <span className="triage-value">{queueEntry.predictedDuration} min</span>
                </div>
              )}
            </div>
            <div className="mt-16">
              <QueueStatus embedded queueData={queueEntry} />
            </div>
          </div>
        </>
      )}

      {notifications.length > 0 && (
        <div className="card notifications-panel">
          <div className="card-title">Recent Notifications</div>
          <ul className="notification-list">
            {notifications.map((n) => (
              <li key={n.id} className={`notification-item notification-${n.type || 'info'}`}>
                <span className="notification-dot" />
                <span>{n.message}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Urgent Request Modal */}
      {urgentModal && (
        <div className="modal-overlay" onClick={() => setUrgentModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">🚨 Urgent Medical Request</h3>
              <button className="modal-close" onClick={() => setUrgentModal(false)}>✕</button>
            </div>
            <p style={{ marginBottom: 14, color: '#64748b', fontSize: '0.9rem' }}>
              Describe your emergency symptoms. A doctor will respond immediately.
            </p>
            <div className="form-group">
              <label className="form-label">Describe your symptoms *</label>
              <textarea
                className="form-control"
                rows={5}
                placeholder="Describe your urgent symptoms in detail…"
                value={urgentSymptoms}
                onChange={(e) => setUrgentSymptoms(e.target.value)}
              />
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setUrgentModal(false)}>Cancel</button>
              <button
                className="btn btn-danger"
                onClick={sendUrgentRequest}
                disabled={urgentLoading || !urgentSymptoms.trim()}
              >
                {urgentLoading ? <><span className="spinner spinner-sm" /> Sending…</> : '🚨 Send Urgent Request'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
