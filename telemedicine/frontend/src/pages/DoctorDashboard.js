import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import axiosInstance from '../api/axios';
import ConsultationModal from '../components/ConsultationModal';
import ChatConsultation from '../components/ChatConsultation';
import VideoCall from '../components/VideoCall';
import './DoctorDashboard.css';

const EMERGENCY_LABEL = { 1: 'Minimal', 2: 'Low', 3: 'Moderate', 4: 'High', 5: 'Critical' };

export default function DoctorDashboard() {
  const { user } = useAuth();
  const { socket } = useSocket();

  const [doctorInfo,     setDoctorInfo]     = useState(null);
  const [isActive,       setIsActive]       = useState(false);
  const [currentPatient, setCurrentPatient] = useState(null);
  const [queue,          setQueue]          = useState([]);
  const [urgentPopup,    setUrgentPopup]    = useState(null);
  const [countdown,      setCountdown]      = useState(30);
  const [consultModal,   setConsultModal]   = useState(false);
  const [consultMode,    setConsultMode]    = useState(null);
  const [roomId,         setRoomId]         = useState(null);
  const [sessionSeconds, setSessionSeconds] = useState(0);
  const [loading,        setLoading]        = useState(true);
  const [togglingStatus, setTogglingStatus] = useState(false);

  const sessionTimer  = useRef(null);
  const countdownTimer = useRef(null);

  const fetchDoctorData = useCallback(async () => {
    try {
      const [meRes, queueRes] = await Promise.all([
        axiosInstance.get('/api/doctors/me'),
        axiosInstance.get('/api/doctors/queue'),
      ]);
      setDoctorInfo(meRes.data);
      setIsActive(meRes.data.isActive);
      setCurrentPatient(meRes.data.currentPatient || null);
      setQueue(queueRes.data || []);
    } catch (err) {
      console.error('Failed to fetch doctor data:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDoctorData();
  }, [fetchDoctorData]);

  // Session timer
  useEffect(() => {
    if (currentPatient && !sessionTimer.current) {
      sessionTimer.current = setInterval(() => {
        setSessionSeconds((s) => s + 1);
      }, 1000);
    }
    if (!currentPatient) {
      clearInterval(sessionTimer.current);
      sessionTimer.current = null;
      setSessionSeconds(0);
    }
    return () => clearInterval(sessionTimer.current);
  }, [currentPatient]);

  // Urgent popup countdown
  useEffect(() => {
    if (urgentPopup) {
      setCountdown(30);
      countdownTimer.current = setInterval(() => {
        setCountdown((c) => {
          if (c <= 1) {
            clearInterval(countdownTimer.current);
            setUrgentPopup(null);
            return 0;
          }
          return c - 1;
        });
      }, 1000);
    }
    return () => clearInterval(countdownTimer.current);
  }, [urgentPopup]);

  // Socket events
  useEffect(() => {
    if (!socket) return;

    const onQueueUpdated = () => fetchDoctorData();
    const onConsultationEnded = () => {
      setCurrentPatient(null);
      setConsultMode(null);
      setRoomId(null);
      fetchDoctorData();
    };
    const onUrgentRequest = (data) => setUrgentPopup(data);

    socket.on('queueUpdated', onQueueUpdated);
    socket.on('consultationEnded', onConsultationEnded);
    socket.on('urgentRequest', onUrgentRequest);

    return () => {
      socket.off('queueUpdated', onQueueUpdated);
      socket.off('consultationEnded', onConsultationEnded);
      socket.off('urgentRequest', onUrgentRequest);
    };
  }, [socket, fetchDoctorData]);

  const toggleStatus = async () => {
    if (!doctorInfo || togglingStatus) return;
    setTogglingStatus(true);
    try {
      const newStatus = !isActive;
      await axiosInstance.put(`/api/doctors/${doctorInfo._id}/status`, { isActive: newStatus });
      setIsActive(newStatus);
      socket?.emit('doctorStatusChanged', { doctorId: doctorInfo._id, isActive: newStatus });
    } catch (err) {
      console.error('Failed to toggle status:', err);
    } finally {
      setTogglingStatus(false);
    }
  };

  const handleStartSession = () => setConsultModal(true);

  const handleChooseMode = (mode) => {
    const room = `room-${user?.id}-${currentPatient?._id}-${Date.now()}`;
    setRoomId(room);
    setConsultMode(mode);
    setConsultModal(false);
    socket?.emit('startConsultation', {
      roomId: room,
      mode,
      patientId: currentPatient?._id,
      doctorId: user?.id,
    });
  };

  const handleEndSession = async () => {
    try {
      await axiosInstance.post('/api/consultations/end', {
        patientId: currentPatient?._id,
        doctorId: user?.id,
        duration: sessionSeconds,
      });
      socket?.emit('consultationEnded', { roomId, patientId: currentPatient?._id });
      setCurrentPatient(null);
      setConsultMode(null);
      setRoomId(null);
      fetchDoctorData();
    } catch (err) {
      console.error('Failed to end session:', err);
    }
  };

  const handleAcceptUrgent = () => {
    clearInterval(countdownTimer.current);
    socket?.emit('urgentRequestAccepted', { patientId: urgentPopup.patientId, doctorId: user?.id });
    setUrgentPopup(null);
    fetchDoctorData();
  };

  const formatTime = (s) => {
    const m = Math.floor(s / 60).toString().padStart(2, '0');
    const sec = (s % 60).toString().padStart(2, '0');
    return `${m}:${sec}`;
  };

  if (loading) return <div className="loading-screen"><span className="spinner" /><p>Loading dashboard…</p></div>;

  if (consultMode === 'video' && roomId) {
    return (
      <VideoCall
        socket={socket}
        roomId={roomId}
        isDoctor
        onEnd={handleEndSession}
      />
    );
  }

  if (consultMode === 'chat' && roomId) {
    return (
      <ChatConsultation
        socket={socket}
        roomId={roomId}
        currentUser={user}
        otherUser={currentPatient}
        onEnd={handleEndSession}
      />
    );
  }

  return (
    <div className="doctor-dashboard container">
      {/* Header */}
      <div className="doctor-header card mb-24">
        <div className="doctor-info">
          <div className="doctor-avatar">👨‍⚕️</div>
          <div>
            <h1>Dr. {doctorInfo?.name || user?.name}</h1>
            <p className="text-muted">{doctorInfo?.specialization || 'General Physician'}</p>
          </div>
        </div>
        <div className="doctor-status-control">
          <span className={`status-dot ${isActive ? 'active' : 'inactive'}`} />
          <span className="status-text">{isActive ? 'Active' : 'Inactive'}</span>
          <button
            className={`btn ${isActive ? 'btn-danger' : 'btn-success'}`}
            onClick={toggleStatus}
            disabled={togglingStatus}
          >
            {togglingStatus ? <span className="spinner spinner-sm" /> : isActive ? '🔴 Go Offline' : '🟢 Go Online'}
          </button>
        </div>
      </div>

      {/* Current Patient */}
      {currentPatient ? (
        <div className="card mb-24 current-patient-card">
          <div className="card-title">Current Patient</div>
          {currentPatient.isCriticalOperation && (
            <div className="alert alert-danger mb-16">
              🔴 <strong>CRITICAL CASE ALERT</strong> – This patient requires immediate attention.
            </div>
          )}
          <div className="patient-details">
            <div className="patient-detail-item">
              <span className="detail-label">Name</span>
              <span className="detail-value">{currentPatient.name}</span>
            </div>
            <div className="patient-detail-item">
              <span className="detail-label">Age</span>
              <span className="detail-value">{currentPatient.age}</span>
            </div>
            <div className="patient-detail-item">
              <span className="detail-label">Gender</span>
              <span className="detail-value" style={{ textTransform: 'capitalize' }}>{currentPatient.gender}</span>
            </div>
            <div className="patient-detail-item">
              <span className="detail-label">Emergency Level</span>
              <span className={`badge badge-level-${currentPatient.emergencyLevel}`}>
                {currentPatient.emergencyLevel} – {EMERGENCY_LABEL[currentPatient.emergencyLevel]}
              </span>
            </div>
            {currentPatient.predictedDuration && (
              <div className="patient-detail-item">
                <span className="detail-label">Predicted Duration</span>
                <span className="detail-value">{currentPatient.predictedDuration} min</span>
              </div>
            )}
            <div className="patient-detail-item">
              <span className="detail-label">Session Time</span>
              <span className="detail-value session-timer">{formatTime(sessionSeconds)}</span>
            </div>
          </div>
          {currentPatient.symptoms && (
            <div className="symptoms-block">
              <span className="detail-label">Symptoms</span>
              <p>{currentPatient.symptoms}</p>
            </div>
          )}
          <div className="patient-actions">
            <button className="btn btn-primary" onClick={handleStartSession}>
              🎯 Start Session
            </button>
            <button className="btn btn-danger" onClick={handleEndSession}>
              ✅ End Session
            </button>
          </div>
        </div>
      ) : (
        <div className="card mb-24 no-patient-card">
          <p className="text-muted text-center">No active patient assigned. Waiting for queue…</p>
        </div>
      )}

      {/* Queue */}
      <div className="card mb-24">
        <div className="card-title">Your Patient Queue ({queue.length})</div>
        {queue.length === 0 ? (
          <p className="text-muted text-center" style={{ padding: '24px 0' }}>Queue is empty</p>
        ) : (
          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Patient Name</th>
                  <th>Emergency Level</th>
                  <th>Wait Time</th>
                  <th>Priority Score</th>
                </tr>
              </thead>
              <tbody>
                {[...queue]
                  .sort((a, b) => (b.priorityScore || 0) - (a.priorityScore || 0))
                  .map((p, i) => (
                    <tr key={p._id || i} className={p.emergencyLevel >= 4 ? 'table-emergency' : ''}>
                      <td><strong>{i + 1}</strong></td>
                      <td>{p.patientName || p.name}</td>
                      <td>
                        <span className={`badge badge-level-${p.emergencyLevel}`}>
                          {p.emergencyLevel} – {EMERGENCY_LABEL[p.emergencyLevel]}
                        </span>
                      </td>
                      <td>{Math.ceil(p.estimatedWait || 0)} min</td>
                      <td><strong>{(p.priorityScore || 0).toFixed(1)}</strong></td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ConsultationModal */}
      <ConsultationModal
        isOpen={consultModal}
        onClose={() => setConsultModal(false)}
        onChoose={handleChooseMode}
        patientName={currentPatient?.name}
        consultationType="doctor-choosing"
      />

      {/* Urgent Request Popup */}
      {urgentPopup && (
        <div className="urgent-popup">
          <div className="urgent-popup-header">
            <span>🚨 URGENT REQUEST</span>
            <span className="urgent-countdown">{countdown}s</span>
          </div>
          <div className="urgent-popup-body">
            <p><strong>Patient:</strong> {urgentPopup.patientName}</p>
            <p><strong>Symptoms:</strong> {urgentPopup.symptoms}</p>
          </div>
          <div className="urgent-popup-footer">
            <button className="btn btn-secondary btn-sm" onClick={() => setUrgentPopup(null)}>Dismiss</button>
            <button className="btn btn-danger" onClick={handleAcceptUrgent}>✅ Accept</button>
          </div>
          <div className="urgent-progress">
            <div
              className="urgent-progress-bar"
              style={{ width: `${(countdown / 30) * 100}%` }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
