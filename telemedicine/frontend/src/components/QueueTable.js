import React, { useState } from 'react';
import './QueueTable.css';

const EMERGENCY_LABEL = {
  1: 'Minimal', 2: 'Low', 3: 'Moderate', 4: 'High', 5: 'Critical',
};

const STATUS_BADGE = {
  waiting:       'badge-info',
  'in-progress': 'badge-warning',
  completed:     'badge-success',
};

export default function QueueTable({ queueData = [], showReassign = false, doctors = [], onReassign }) {
  const [reassignMap, setReassignMap] = useState({});

  const sorted = [...queueData].sort((a, b) => (b.priorityScore || 0) - (a.priorityScore || 0));

  const handleDoctorSelect = (patientId, doctorId) => {
    setReassignMap((prev) => ({ ...prev, [patientId]: doctorId }));
  };

  const handleReassign = (patientId) => {
    const doctorId = reassignMap[patientId];
    if (doctorId && onReassign) onReassign(patientId, doctorId);
  };

  if (sorted.length === 0) {
    return (
      <div className="queue-table-empty">
        <span className="queue-empty-icon">🏥</span>
        <p>No patients in queue</p>
      </div>
    );
  }

  return (
    <div className="table-wrapper queue-table-wrapper">
      <table className="queue-table">
        <thead>
          <tr>
            <th>#</th>
            <th>Patient Name</th>
            <th>Emergency Level</th>
            <th>Wait Time</th>
            <th>Priority Score</th>
            <th>Specialization</th>
            <th>Status</th>
            {showReassign && <th>Reassign</th>}
          </tr>
        </thead>
        <tbody>
          {sorted.map((patient, index) => (
            <tr
              key={patient._id || index}
              className={patient.emergencyLevel >= 4 ? 'table-emergency' : ''}
            >
              <td><strong>{index + 1}</strong></td>
              <td>
                <div className="patient-name-cell">
                  {patient.patientName || patient.name}
                  {patient.isCriticalOperation && (
                    <span className="critical-tag">🔴 Critical</span>
                  )}
                </div>
              </td>
              <td>
                <span className={`badge badge-level-${patient.emergencyLevel}`}>
                  {patient.emergencyLevel} – {EMERGENCY_LABEL[patient.emergencyLevel] || '?'}
                </span>
              </td>
              <td>{Math.ceil(patient.estimatedWait || 0)} min</td>
              <td>
                <span className="priority-score">
                  {(patient.priorityScore || 0).toFixed(1)}
                </span>
              </td>
              <td>{patient.specialization || '—'}</td>
              <td>
                <span className={`badge ${STATUS_BADGE[patient.status] || 'badge-gray'}`}>
                  {patient.status || 'waiting'}
                </span>
              </td>
              {showReassign && (
                <td>
                  <div className="reassign-cell">
                    <select
                      className="form-control reassign-select"
                      value={reassignMap[patient._id] || ''}
                      onChange={(e) => handleDoctorSelect(patient._id, e.target.value)}
                    >
                      <option value="">Select doctor</option>
                      {doctors.map((doc) => (
                        <option key={doc._id} value={doc._id}>
                          Dr. {doc.name} ({doc.specialization})
                        </option>
                      ))}
                    </select>
                    <button
                      className="btn btn-primary btn-sm"
                      onClick={() => handleReassign(patient._id)}
                      disabled={!reassignMap[patient._id]}
                    >
                      Reassign
                    </button>
                  </div>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
