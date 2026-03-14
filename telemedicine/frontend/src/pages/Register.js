import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import './Register.css';

const SPECIALIZATIONS = [
  'General Physician', 'Cardiologist', 'Neurologist', 'Orthopedic',
  'Dermatologist', 'Pediatrician', 'Psychiatrist', 'Gynecologist',
  'ENT Specialist', 'Ophthalmologist',
];

const roleHome = { patient: '/patient', doctor: '/doctor', admin: '/admin' };

export default function Register() {
  const { register } = useAuth();
  const navigate      = useNavigate();

  const [form, setForm] = useState({
    name: '', email: '', password: '', confirmPassword: '',
    role: 'patient', age: '', gender: '', specialization: '',
  });
  const [error,   setError]   = useState('');
  const [loading, setLoading] = useState(false);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  const validate = () => {
    const { name, email, password, confirmPassword, role, age, gender, specialization } = form;
    if (!name.trim())  return 'Name is required.';
    if (!email.trim()) return 'Email is required.';
    if (!password)     return 'Password is required.';
    if (password.length < 6) return 'Password must be at least 6 characters.';
    if (password !== confirmPassword) return 'Passwords do not match.';
    if (!age || isNaN(age) || +age < 1 || +age > 120) return 'Age must be between 1 and 120.';
    if (!gender)       return 'Gender is required.';
    if (!role)         return 'Role is required.';
    if (role === 'doctor' && !specialization) return 'Specialization is required for doctors.';
    return null;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const validationError = validate();
    if (validationError) { setError(validationError); return; }

    setLoading(true);
    try {
      const payload = {
        name: form.name.trim(),
        email: form.email.trim(),
        password: form.password,
        role: form.role,
        age: Number(form.age),
        gender: form.gender,
        ...(form.role === 'doctor' && { specialization: form.specialization }),
      };
      const user = await register(payload);
      navigate(roleHome[user.role] || '/');
    } catch (err) {
      setError(err.response?.data?.message || 'Registration failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="register-page">
      <div className="register-card">
        <div className="register-header">
          <span className="register-logo">🏥</span>
          <h1>TeleMed</h1>
          <p>Create your account</p>
        </div>

        {error && (
          <div className="alert alert-danger">
            <span>⚠️</span> {error}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate>
          <div className="form-row">
            <div className="form-group">
              <label className="form-label" htmlFor="name">Full Name</label>
              <input id="name" name="name" type="text" className="form-control"
                placeholder="John Doe" value={form.name} onChange={handleChange} disabled={loading} />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="email">Email Address</label>
              <input id="email" name="email" type="email" className="form-control"
                placeholder="you@example.com" value={form.email} onChange={handleChange} disabled={loading} />
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label className="form-label" htmlFor="password">Password</label>
              <input id="password" name="password" type="password" className="form-control"
                placeholder="Min 6 characters" value={form.password} onChange={handleChange} disabled={loading} />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="confirmPassword">Confirm Password</label>
              <input id="confirmPassword" name="confirmPassword" type="password" className="form-control"
                placeholder="Repeat password" value={form.confirmPassword} onChange={handleChange} disabled={loading} />
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label className="form-label" htmlFor="role">Role</label>
              <select id="role" name="role" className="form-control" value={form.role} onChange={handleChange} disabled={loading}>
                <option value="patient">Patient</option>
                <option value="doctor">Doctor</option>
                <option value="admin">Admin</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="gender">Gender</label>
              <select id="gender" name="gender" className="form-control" value={form.gender} onChange={handleChange} disabled={loading}>
                <option value="">Select gender</option>
                <option value="male">Male</option>
                <option value="female">Female</option>
                <option value="other">Other</option>
              </select>
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label className="form-label" htmlFor="age">Age</label>
              <input id="age" name="age" type="number" className="form-control"
                placeholder="1–120" min="1" max="120" value={form.age} onChange={handleChange} disabled={loading} />
            </div>

            {form.role === 'doctor' && (
              <div className="form-group">
                <label className="form-label" htmlFor="specialization">Specialization</label>
                <select id="specialization" name="specialization" className="form-control"
                  value={form.specialization} onChange={handleChange} disabled={loading}>
                  <option value="">Select specialization</option>
                  {SPECIALIZATIONS.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={loading}>
            {loading ? (
              <><span className="spinner spinner-sm" /> Creating account…</>
            ) : 'Create Account'}
          </button>
        </form>

        <p className="register-footer">
          Already have an account? <Link to="/">Sign in</Link>
        </p>
      </div>
    </div>
  );
}
