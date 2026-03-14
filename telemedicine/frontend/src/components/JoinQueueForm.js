import React, { useState } from 'react';
import axiosInstance from '../api/axios';
import './JoinQueueForm.css';

const EMERGENCY_META = {
  1: { label: 'Minimal Risk',        color: 'badge-level-1', icon: '🟢' },
  2: { label: 'Low Risk',            color: 'badge-level-2', icon: '🔵' },
  3: { label: 'Moderate Risk',       color: 'badge-level-3', icon: '🟡' },
  4: { label: 'High Risk',           color: 'badge-level-4', icon: '🟠' },
  5: { label: 'Critical Emergency',  color: 'badge-level-5', icon: '🔴' },
};

export default function JoinQueueForm({ onJoined }) {
  const [visitType,          setVisitType]          = useState('checkup');
  const [previousVisitCount, setPreviousVisitCount] = useState(1);
  const [symptoms,           setSymptoms]           = useState('');
  const [loading,            setLoading]            = useState(false);
  const [error,              setError]              = useState('');
  const [result,             setResult]             = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!symptoms.trim()) {
      setError('Please describe your symptoms.');
      return;
    }

    setLoading(true);
    try {
      const payload = {
        visitType,
        symptoms: symptoms.trim(),
        ...(visitType === 'follow-up' && { previousVisitCount: Number(previousVisitCount) }),
      };
      const res = await axiosInstance.post('/api/patients/join-queue', payload);
      setResult(res.data);
      onJoined?.(res.data);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to join queue. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  if (result) {
    const meta = EMERGENCY_META[result.emergencyLevel] || EMERGENCY_META[1];
    return (
      <div className="triage-result">
        <div className="triage-result-header">
          <span className="triage-icon">✅</span>
          <h3>You've joined the queue!</h3>
          <p>AI triage has analyzed your symptoms.</p>
        </div>

        {result.isCriticalOperation && (
          <div className="alert alert-danger critical-warning">
            ⚠️ <strong>CRITICAL CASE</strong> – You have been assigned priority status. A doctor will see you immediately.
          </div>
        )}

        <div className="triage-result-grid">
          <div className="triage-result-item">
            <span className="triage-result-label">Emergency Level</span>
            <span className={`badge ${meta.color}`}>
              {meta.icon} {result.emergencyLevel} – {meta.label}
            </span>
          </div>

          <div className="triage-result-item">
            <span className="triage-result-label">Assigned Specialization</span>
            <span className="triage-result-value">{result.specialization || 'General Physician'}</span>
          </div>

          {result.predictedDuration && (
            <div className="triage-result-item">
              <span className="triage-result-label">Predicted Duration</span>
              <span className="triage-result-value">{result.predictedDuration} minutes</span>
            </div>
          )}

          {result.position && (
            <div className="triage-result-item">
              <span className="triage-result-label">Queue Position</span>
              <span className="triage-result-value position">#{result.position}</span>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <form className="join-queue-form" onSubmit={handleSubmit} noValidate>
      {error && (
        <div className="alert alert-danger">
          <span>⚠️</span> {error}
        </div>
      )}

      <div className="form-group">
        <label className="form-label" htmlFor="visitType">Visit Type</label>
        <select
          id="visitType"
          className="form-control"
          value={visitType}
          onChange={(e) => setVisitType(e.target.value)}
          disabled={loading}
        >
          <option value="checkup">General Check-up</option>
          <option value="follow-up">Follow-up Visit</option>
        </select>
      </div>

      {visitType === 'follow-up' && (
        <div className="form-group">
          <label className="form-label" htmlFor="previousVisitCount">Number of Previous Visits</label>
          <input
            id="previousVisitCount"
            type="number"
            className="form-control"
            min={1}
            value={previousVisitCount}
            onChange={(e) => setPreviousVisitCount(e.target.value)}
            disabled={loading}
          />
        </div>
      )}

      <div className="form-group">
        <label className="form-label" htmlFor="symptoms">Describe Your Symptoms *</label>
        <textarea
          id="symptoms"
          className="form-control"
          rows={5}
          placeholder="Please describe your symptoms in detail. E.g. chest pain, shortness of breath, fever…"
          value={symptoms}
          onChange={(e) => setSymptoms(e.target.value)}
          disabled={loading}
        />
      </div>

      <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={loading}>
        {loading ? (
          <>
            <span className="spinner spinner-sm" />
            ⏳ Analyzing symptoms with AI…
          </>
        ) : '🏥 Join Queue'}
      </button>
    </form>
  );
}
