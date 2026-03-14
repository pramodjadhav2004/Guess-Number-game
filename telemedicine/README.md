# 🏥 Telemedicine Queue Optimization System

A smart telemedicine hospital platform with AI-based symptom triage, ML consultation time prediction, real-time queue optimization, video/chat consultations, emergency prioritization, and doctor load balancing.

---

## 🗂 Folder Structure

```
telemedicine/
├── backend/          Node.js + Express + Socket.io + MongoDB
├── frontend/         React.js + Socket.io-client + WebRTC + Chart.js
└── ml-service/       Python Flask + scikit-learn RandomForestRegressor
```

---

## 🧠 Tech Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React.js (JSX), Plain CSS, React Router v6, Axios, Socket.io-client, Chart.js, WebRTC |
| **Backend** | Node.js, Express.js, Socket.io, JWT Authentication |
| **Database** | MongoDB + Mongoose |
| **ML Service** | Python Flask, scikit-learn, pandas, numpy |
| **AI Service** | Groq API (llama3-8b-8192) for symptom triage |

---

## 🚀 Setup & Run Locally

### Prerequisites

- Node.js >= 18
- Python >= 3.9
- MongoDB (running locally on port 27017 or use MongoDB Atlas)
- Groq API key (free at https://console.groq.com)

---

### 1. Backend Setup

```bash
cd telemedicine/backend
cp .env.example .env
# Edit .env and fill in your values:
#   MONGODB_URI=mongodb://localhost:27017/telemedicine
#   JWT_SECRET=your_secret_here
#   GROQ_API_KEY=your_groq_api_key_here
#   ML_SERVICE_URL=http://localhost:5001

npm install
npm run dev    # starts on http://localhost:5000
```

### 2. ML Service Setup

```bash
cd telemedicine/ml-service
pip install -r requirements.txt
python app.py   # starts on http://localhost:5001
# The model auto-trains on first startup (takes ~5 seconds)
```

### 3. Frontend Setup

```bash
cd telemedicine/frontend
npm install
npm start   # starts on http://localhost:3000
```

---

## 🔑 Default Accounts (seed via API)

Register accounts via `POST /api/auth/register`:

| Role | Example |
|---|---|
| Patient | `{ "name": "John Doe", "email": "patient@demo.com", "password": "password123", "role": "patient", "age": 35, "gender": "male" }` |
| Doctor | `{ "name": "Dr. Smith", "email": "doctor@demo.com", "password": "password123", "role": "doctor", "age": 45, "gender": "male", "specialization": "Cardiologist" }` |
| Admin | `{ "name": "Admin", "email": "admin@demo.com", "password": "password123", "role": "admin", "age": 30, "gender": "female" }` |

---

## 🤖 AI + ML Pipeline

### Step 1 — AI Triage (Groq API)

Patient symptoms → LLM analysis → structured output:

```json
{
  "emergencyLevel": 5,
  "doctorSpecialization": "Cardiologist",
  "isCriticalOperationToday": true
}
```

### Step 2 — ML Prediction (Flask)

Patient data → RandomForestRegressor → consultation duration:

```json
{ "predictedDuration": 14 }
```

---

## ⚙ Queue Optimization Algorithm

```
PriorityScore = (emergencyLevel² × 10) + (waitingTimeMinutes × 1) + (previousVisits × 2)
```

- **Starvation Prevention**: Every 5 minutes, waiting patients gain +1 priority
- **Load Balancing**: Patients auto-assigned to doctor with lowest queue and matching specialization
- **Cascade Effect**: If consultation exceeds predicted time, downstream wait times are recalculated and broadcast via socket

---

## 🔌 Socket.io Events

| Event | Direction | Description |
|---|---|---|
| `queueUpdated` | Server → Client | New queue state broadcast |
| `doctorStatusChanged` | Server → Client | Doctor toggled active/inactive |
| `consultationStarted` | Server → Client | Doctor starts session |
| `consultationEnded` | Server → Client | Consultation ended |
| `newPatientJoined` | Server → Client | Patient added to queue |
| `patientReassigned` | Server → Client | Patient moved to different doctor |
| `criticalAlert` | Server → Client | 4+ concurrent emergencies |
| `urgentRequest` | Client → Server | Patient presses urgent button |
| `notification` | Server → Client | General toast notification |
| `chatMessage` | Bidirectional | Chat consultation messages |
| `videoSignal` | Bidirectional | WebRTC signaling (offer/answer/ICE) |
| `doctorInactionAlert` | Server → Client | Doctor inactive >3 min |

---

## 🌐 API Endpoints

### Auth
| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/auth/register` | Register user |
| POST | `/api/auth/login` | Login, get JWT |
| GET | `/api/auth/me` | Current user |

### Patients
| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/patients/join-queue` | Join queue (AI triage + ML prediction + assignment) |
| GET | `/api/patients/queue-status` | Patient's queue position |
| POST | `/api/patients/urgent-request` | Send urgent request |

### Doctors
| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/doctors` | All doctors with status |
| PUT | `/api/doctors/:id/status` | Toggle active/inactive |
| POST | `/api/doctors/:id/start-session` | Start consultation |
| POST | `/api/doctors/:id/end-session` | End consultation |

### Queue
| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/queue` | Full queue |
| GET | `/api/queue/stats` | Queue statistics |
| GET | `/api/queue/:doctorId` | Doctor-specific queue |

### Admin
| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/admin/dashboard` | Stats overview |
| GET | `/api/admin/analytics` | Wait times, throughput |
| GET | `/api/admin/queue-comparison` | FIFO vs Optimized comparison |
| POST | `/api/admin/create-doctor` | Create doctor account |

---

## 📊 Admin Dashboard Charts (Chart.js)

- **Bar Chart**: Average wait time per doctor
- **Line Chart**: Patient throughput over time
- **Pie Chart**: Queue distribution by emergency level
- **Comparison Bar**: FIFO Queue vs Optimized Priority Queue wait times

---

## 🚨 Emergency Features

- **Critical Operation Bypass**: AI-flagged critical patients skip booking and enter live queue at Emergency Level 5
- **Load Balancing**: 4 concurrent emergencies → auto-reassign to same specialization or General Physician
- **Doctor Inaction**: If doctor doesn't start session within 3 minutes → notify + alert admin + auto-reassign
- **Doctor Offline**: All waiting patients auto-reassigned when doctor goes inactive

---

## 💬 Consultation Modes

When doctor starts a session, patient chooses:
- **💬 Chat**: Real-time Socket.io chat
- **📹 Video Call**: WebRTC peer-to-peer video with camera/mic controls
