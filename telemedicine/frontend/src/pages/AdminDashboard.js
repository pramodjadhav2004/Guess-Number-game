import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import axiosInstance from '../api/axios';
import AnalyticsCharts from '../components/AnalyticsCharts';
import QueueTable from '../components/QueueTable';
import './AdminDashboard.css';

export default function AdminDashboard() {
  const { user } = useAuth();
  const { socket } = useSocket();

  const [stats,   setStats]   = useState({ activeDoctors: 0, offlineDoctors: 0, patientsInQueue: 0, emergencyPatients: 0 });
  const [doctors, setDoctors] = useState([]);
  const [queue,   setQueue]   = useState([]);
  const [loading, setLoading] = useState(true);

  const EMERGENCY_THRESHOLD = 3;

  const fetchData = useCallback(async () => {
    try {
      const [statsRes, doctorsRes, queueRes] = await Promise.all([
        axiosInstance.get('/api/admin/stats'),
        axiosInstance.get('/api/admin/doctors'),
        axiosInstance.get('/api/admin/queue'),
      ]);
      setStats(statsRes.data);
      setDoctors(doctorsRes.data || []);
      setQueue(queueRes.data || []);
    } catch (err) {
      console.error('Admin data fetch error:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 30000);
    return () => clearInterval(interval);
  }, [fetchData]);

  useEffect(() => {
    if (!socket) return;
    const refresh = () => fetchData();
    socket.on('queueUpdated', refresh);
    socket.on('consultationStarted', refresh);
    socket.on('consultationEnded', refresh);
    socket.on('urgentRequest', refresh);
    return () => {
      socket.off('queueUpdated', refresh);
      socket.off('consultationStarted', refresh);
      socket.off('consultationEnded', refresh);
      socket.off('urgentRequest', refresh);
    };
  }, [socket, fetchData]);

  const toggleDoctorStatus = async (doctor) => {
    try {
      await axiosInstance.put(`/api/doctors/${doctor._id}/status`, { isActive: !doctor.isActive });
      fetchData();
    } catch (err) {
      console.error('Toggle doctor status error:', err);
    }
  };

  const handleReassign = async (patientId, newDoctorId) => {
    try {
      await axiosInstance.put('/api/admin/reassign', { patientId, doctorId: newDoctorId });
      fetchData();
    } catch (err) {
      console.error('Reassign error:', err);
    }
  };

  if (loading) return <div className="loading-screen"><span className="spinner" /><p>Loading admin dashboard…</p></div>;

  const surgeCritical = stats.emergencyPatients >= EMERGENCY_THRESHOLD;

  return (
    <div className="admin-dashboard container">
      <div className="section-header mb-24">
        <h2>Admin Dashboard</h2>
        <p>System overview – auto-refreshes every 30 seconds</p>
      </div>

      {surgeCritical && (
        <div className="alert alert-danger surge-alert mb-24">
          🚨 <strong>CRITICAL SURGE ALERT:</strong> {stats.emergencyPatients} emergency patients currently in queue.
          Immediate action required.
        </div>
      )}

      {/* Stats Cards */}
      <div className="stats-grid mb-24">
        <div className="stats-card" style={{ borderColor: '#16a34a' }}>
          <span className="stat-value" style={{ color: '#16a34a' }}>{stats.activeDoctors}</span>
          <span className="stat-label">🟢 Active Doctors</span>
        </div>
        <div className="stats-card" style={{ borderColor: '#94a3b8' }}>
          <span className="stat-value" style={{ color: '#94a3b8' }}>{stats.offlineDoctors}</span>
          <span className="stat-label">⚫ Offline Doctors</span>
        </div>
        <div className="stats-card" style={{ borderColor: '#2563eb' }}>
          <span className="stat-value" style={{ color: '#2563eb' }}>{stats.patientsInQueue}</span>
          <span className="stat-label">🔵 Patients in Queue</span>
        </div>
        <div className="stats-card" style={{ borderColor: '#dc2626' }}>
          <span className="stat-value" style={{ color: '#dc2626' }}>{stats.emergencyPatients}</span>
          <span className="stat-label">🔴 Emergency Patients</span>
        </div>
      </div>

      {/* Analytics */}
      <div className="card mb-24">
        <div className="card-title">Analytics Overview</div>
        <AnalyticsCharts />
      </div>

      {/* Doctors Table */}
      <div className="card mb-24">
        <div className="card-title">Doctors Management ({doctors.length})</div>
        <div className="table-wrapper">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Specialization</th>
                <th>Status</th>
                <th>Queue Count</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {doctors.length === 0 ? (
                <tr><td colSpan={5} className="text-center text-muted" style={{ padding: '24px' }}>No doctors registered</td></tr>
              ) : (
                doctors.map((doc) => (
                  <tr key={doc._id}>
                    <td><strong>Dr. {doc.name}</strong></td>
                    <td>{doc.specialization}</td>
                    <td>
                      <span className={`badge ${doc.isActive ? 'badge-success' : 'badge-gray'}`}>
                        {doc.isActive ? '🟢 Active' : '⚫ Offline'}
                      </span>
                    </td>
                    <td>{doc.queueCount || 0}</td>
                    <td>
                      <button
                        className={`btn btn-sm ${doc.isActive ? 'btn-danger' : 'btn-success'}`}
                        onClick={() => toggleDoctorStatus(doc)}
                      >
                        {doc.isActive ? 'Deactivate' : 'Activate'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Full Queue */}
      <div className="card">
        <div className="card-title">Full Patient Queue ({queue.length})</div>
        <QueueTable
          queueData={queue}
          showReassign={true}
          doctors={doctors.filter((d) => d.isActive)}
          onReassign={handleReassign}
        />
      </div>
    </div>
  );
}
