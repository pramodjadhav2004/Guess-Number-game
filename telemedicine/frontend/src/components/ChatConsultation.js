import React, { useState, useEffect, useRef, useCallback } from 'react';
import './ChatConsultation.css';

export default function ChatConsultation({ socket, roomId, currentUser, otherUser, onEnd }) {
  const [messages,  setMessages]  = useState([]);
  const [inputText, setInputText] = useState('');
  const [typing,    setTyping]    = useState('');
  const [seconds,   setSeconds]   = useState(0);

  const messagesEndRef = useRef(null);
  const typingTimer    = useRef(null);
  const sessionTimer   = useRef(null);

  const formatTime = (s) => {
    const m = Math.floor(s / 60).toString().padStart(2, '0');
    const sec = (s % 60).toString().padStart(2, '0');
    return `${m}:${sec}`;
  };

  // Auto-scroll to bottom
  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, scrollToBottom]);

  // Join room and set up socket listeners
  useEffect(() => {
    if (!socket) return;
    socket.emit('joinConsultationRoom', roomId);

    const onChatMessage = (msg) => {
      setMessages((prev) => [...prev, msg]);
    };

    const onTyping = ({ name }) => {
      setTyping(`${name} is typing…`);
      clearTimeout(typingTimer.current);
      typingTimer.current = setTimeout(() => setTyping(''), 3000);
    };

    socket.on('chatMessage', onChatMessage);
    socket.on('typing', onTyping);

    return () => {
      socket.off('chatMessage', onChatMessage);
      socket.off('typing', onTyping);
      clearTimeout(typingTimer.current);
    };
  }, [socket, roomId]);

  // Session timer
  useEffect(() => {
    sessionTimer.current = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(sessionTimer.current);
  }, []);

  const sendMessage = () => {
    if (!inputText.trim() || !socket) return;
    const msg = {
      roomId,
      senderId:   currentUser?.id,
      senderName: currentUser?.name,
      text:       inputText.trim(),
      timestamp:  new Date().toISOString(),
    };
    socket.emit('chatMessage', msg);
    setMessages((prev) => [...prev, { ...msg, own: true }]);
    setInputText('');
  };

  const handleInputChange = (e) => {
    setInputText(e.target.value);
    socket?.emit('typing', { roomId, name: currentUser?.name });
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const handleEnd = () => {
    socket?.emit('consultationEnded', { roomId, patientId: currentUser?.id });
    clearInterval(sessionTimer.current);
    onEnd?.();
  };

  const formatTimestamp = (ts) => {
    if (!ts) return '';
    try {
      return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch { return ''; }
  };

  return (
    <div className="chat-consultation">
      {/* Header */}
      <div className="chat-header">
        <div className="chat-header-left">
          <div className="chat-avatar">👨‍⚕️</div>
          <div>
            <div className="chat-other-name">
              {otherUser?.name || (currentUser?.role === 'doctor' ? 'Patient' : 'Doctor')}
            </div>
            <div className="chat-online-status">
              <span className="online-dot" /> Online
            </div>
          </div>
        </div>
        <div className="chat-header-right">
          <div className="chat-timer">{formatTime(seconds)}</div>
          <button className="btn btn-danger btn-sm" onClick={handleEnd}>
            End Consultation
          </button>
        </div>
      </div>

      {/* Messages */}
      <div className="chat-messages">
        {messages.length === 0 && (
          <div className="chat-empty">
            <p>Consultation session started. Say hello! 👋</p>
          </div>
        )}

        {messages.map((msg, i) => {
          const isOwn = msg.own || msg.senderId === currentUser?.id;
          return (
            <div key={i} className={`message-row ${isOwn ? 'own' : 'other'}`}>
              {!isOwn && (
                <div className="message-sender-name">{msg.senderName}</div>
              )}
              <div className={`message-bubble ${isOwn ? 'bubble-own' : 'bubble-other'}`}>
                {msg.text}
                <span className="message-time">{formatTimestamp(msg.timestamp)}</span>
              </div>
            </div>
          );
        })}

        {typing && (
          <div className="typing-indicator">
            <span className="typing-dot" /><span className="typing-dot" /><span className="typing-dot" />
            <span className="typing-text">{typing}</span>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Input */}
      <div className="chat-input-area">
        <textarea
          className="chat-input"
          placeholder="Type a message… (Enter to send)"
          value={inputText}
          onChange={handleInputChange}
          onKeyDown={handleKeyDown}
          rows={1}
        />
        <button
          className="btn btn-primary chat-send-btn"
          onClick={sendMessage}
          disabled={!inputText.trim()}
        >
          Send ➤
        </button>
      </div>
    </div>
  );
}
