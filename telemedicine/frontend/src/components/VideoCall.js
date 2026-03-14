import React, { useEffect, useRef, useState, useCallback } from 'react';
import './VideoCall.css';

const ICE_SERVERS = [{ urls: 'stun:stun.l.google.com:19302' }];

export default function VideoCall({ socket, roomId, isDoctor, onEnd }) {
  const localVideoRef  = useRef(null);
  const remoteVideoRef = useRef(null);
  const pcRef          = useRef(null);
  const localStreamRef = useRef(null);
  const timerRef       = useRef(null);

  const [muted,     setMuted]     = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [seconds,   setSeconds]   = useState(0);
  const [connected, setConnected] = useState(false);
  const [error,     setError]     = useState('');

  const formatTime = (s) => {
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60).toString().padStart(2, '0');
    const sec = (s % 60).toString().padStart(2, '0');
    return h > 0 ? `${h}:${m}:${sec}` : `${m}:${sec}`;
  };

  const cleanup = useCallback(() => {
    clearInterval(timerRef.current);
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    pcRef.current?.close();
    pcRef.current = null;
  }, []);

  const createPeerConnection = useCallback(() => {
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        socket?.emit('videoSignal', { type: 'candidate', candidate: e.candidate, roomId });
      }
    };

    pc.ontrack = (e) => {
      if (remoteVideoRef.current) {
        remoteVideoRef.current.srcObject = e.streams[0];
        setConnected(true);
      }
    };

    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === 'disconnected' || pc.iceConnectionState === 'failed') {
        setConnected(false);
      }
    };

    return pc;
  }, [socket, roomId]);

  useEffect(() => {
    let cancelled = false;

    const start = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        if (cancelled) { stream.getTracks().forEach((t) => t.stop()); return; }

        localStreamRef.current = stream;
        if (localVideoRef.current) localVideoRef.current.srcObject = stream;

        const pc = createPeerConnection();
        pcRef.current = pc;
        stream.getTracks().forEach((t) => pc.addTrack(t, stream));

        if (isDoctor) {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          socket?.emit('videoSignal', { type: 'offer', sdp: offer, roomId });
        }

        timerRef.current = setInterval(() => setSeconds((s) => s + 1), 1000);
      } catch (err) {
        setError('Camera/microphone access denied. ' + err.message);
      }
    };

    start();
    return () => { cancelled = true; cleanup(); };
  }, [isDoctor, socket, roomId, createPeerConnection, cleanup]);

  // Handle incoming signals
  useEffect(() => {
    if (!socket) return;

    const handleSignal = async ({ type, sdp, candidate }) => {
      const pc = pcRef.current;
      if (!pc) return;
      try {
        if (type === 'offer') {
          await pc.setRemoteDescription(new RTCSessionDescription(sdp));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          socket.emit('videoSignal', { type: 'answer', sdp: answer, roomId });
        } else if (type === 'answer') {
          await pc.setRemoteDescription(new RTCSessionDescription(sdp));
        } else if (type === 'candidate' && candidate) {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        }
      } catch (err) {
        console.warn('WebRTC signal error:', err);
      }
    };

    socket.on('videoSignal', handleSignal);
    return () => socket.off('videoSignal', handleSignal);
  }, [socket, roomId]);

  const toggleMute = () => {
    const track = localStreamRef.current?.getAudioTracks()[0];
    if (track) { track.enabled = !track.enabled; setMuted((m) => !m); }
  };

  const toggleCamera = () => {
    const track = localStreamRef.current?.getVideoTracks()[0];
    if (track) { track.enabled = !track.enabled; setCameraOff((c) => !c); }
  };

  const handleEnd = () => {
    cleanup();
    onEnd?.();
  };

  return (
    <div className="video-call">
      {error && <div className="video-error">{error}</div>}

      {/* Remote video (fullscreen) */}
      <video
        ref={remoteVideoRef}
        className="video-remote"
        autoPlay
        playsInline
      />

      {!connected && (
        <div className="video-connecting">
          <div className="spinner" style={{ borderColor: 'rgba(255,255,255,0.3)', borderTopColor: '#fff' }} />
          <p>Connecting…</p>
        </div>
      )}

      {/* Local video (PiP) */}
      <video
        ref={localVideoRef}
        className="video-local"
        autoPlay
        muted
        playsInline
      />

      {/* Timer */}
      <div className="video-timer">{formatTime(seconds)}</div>

      {/* Controls */}
      <div className="video-controls">
        <button
          className={`video-btn ${muted ? 'video-btn-active' : ''}`}
          onClick={toggleMute}
          title={muted ? 'Unmute' : 'Mute'}
        >
          {muted ? '🔇' : '🎤'}
          <span>{muted ? 'Unmute' : 'Mute'}</span>
        </button>

        <button
          className={`video-btn ${cameraOff ? 'video-btn-active' : ''}`}
          onClick={toggleCamera}
          title={cameraOff ? 'Camera On' : 'Camera Off'}
        >
          {cameraOff ? '📷' : '📷'}
          <span>{cameraOff ? 'Camera On' : 'Camera Off'}</span>
        </button>

        <button className="video-btn video-btn-end" onClick={handleEnd} title="End Call">
          🔴
          <span>End Call</span>
        </button>
      </div>
    </div>
  );
}
