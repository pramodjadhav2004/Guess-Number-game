import React, { useState, useEffect, useCallback } from 'react';
import { useSocket } from '../context/SocketContext';
import './Notification.css';

const TYPE_META = {
  info:     { icon: 'ℹ️', bg: '#dbeafe', border: '#2563eb', color: '#1d4ed8' },
  warning:  { icon: '⚠️', bg: '#fef3c7', border: '#d97706', color: '#92400e' },
  critical: { icon: '🚨', bg: '#fee2e2', border: '#dc2626', color: '#b91c1c' },
  success:  { icon: '✅', bg: '#dcfce7', border: '#16a34a', color: '#15803d' },
};

let _id = 0;
const nextId = () => ++_id;

export default function Notification() {
  const { socket } = useSocket();
  const [notifications, setNotifications] = useState([]);

  const dismiss = useCallback((id) => {
    setNotifications((prev) => prev.map((n) =>
      n.id === id ? { ...n, dismissing: true } : n
    ));
    setTimeout(() => {
      setNotifications((prev) => prev.filter((n) => n.id !== id));
    }, 300);
  }, []);

  const addNotification = useCallback((data) => {
    const id = nextId();
    const note = { id, type: data.type || 'info', message: data.message, progress: 100 };
    setNotifications((prev) => [note, ...prev].slice(0, 6));

    // Auto-dismiss after 5 seconds
    const start = Date.now();
    const total = 5000;

    const interval = setInterval(() => {
      const elapsed = Date.now() - start;
      const pct = Math.max(0, 100 - (elapsed / total) * 100);
      setNotifications((prev) =>
        prev.map((n) => n.id === id ? { ...n, progress: pct } : n)
      );
      if (elapsed >= total) {
        clearInterval(interval);
        dismiss(id);
      }
    }, 50);
  }, [dismiss]);

  useEffect(() => {
    if (!socket) return;
    socket.on('notification', addNotification);
    return () => socket.off('notification', addNotification);
  }, [socket, addNotification]);

  if (notifications.length === 0) return null;

  return (
    <div className="notification-stack" aria-live="polite">
      {notifications.map((n) => {
        const meta = TYPE_META[n.type] || TYPE_META.info;
        return (
          <div
            key={n.id}
            className={`toast ${n.dismissing ? 'toast-out' : 'toast-in'}`}
            style={{ background: meta.bg, borderLeftColor: meta.border }}
          >
            <div className="toast-content">
              <span className="toast-icon">{meta.icon}</span>
              <p className="toast-message" style={{ color: meta.color }}>{n.message}</p>
              <button
                className="toast-close"
                onClick={() => dismiss(n.id)}
                aria-label="Dismiss"
                style={{ color: meta.color }}
              >
                ✕
              </button>
            </div>
            <div
              className="toast-progress"
              style={{ background: meta.border, width: `${n.progress}%` }}
            />
          </div>
        );
      })}
    </div>
  );
}
