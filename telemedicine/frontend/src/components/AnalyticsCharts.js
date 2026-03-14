import React, { useState, useEffect } from 'react';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  LineElement,
  PointElement,
  ArcElement,
  Title,
  Tooltip,
  Legend,
} from 'chart.js';
import { Bar, Line, Pie } from 'react-chartjs-2';
import axiosInstance from '../api/axios';
import './AnalyticsCharts.css';

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  LineElement,
  PointElement,
  ArcElement,
  Title,
  Tooltip,
  Legend,
);

const CHART_OPTIONS_BASE = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: { position: 'bottom', labels: { padding: 16, font: { size: 12 } } },
    tooltip: { mode: 'index', intersect: false },
  },
};

const BAR_OPTIONS = {
  ...CHART_OPTIONS_BASE,
  scales: {
    y: {
      beginAtZero: true,
      grid: { color: '#f0f4f8' },
      ticks: { font: { size: 11 } },
    },
    x: { grid: { display: false }, ticks: { font: { size: 11 } } },
  },
};

const MOCK_DATA = {
  waitTimeByDoctor: {
    labels: ['Dr. Smith', 'Dr. Patel', 'Dr. Chen', 'Dr. Adams', 'Dr. Lee'],
    data:   [12, 8, 15, 10, 7],
  },
  throughput: {
    labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    data:   [24, 31, 28, 35, 29, 18, 22],
  },
  emergencyDistribution: {
    labels: ['Level 1 – Minimal', 'Level 2 – Low', 'Level 3 – Moderate', 'Level 4 – High', 'Level 5 – Critical'],
    data:   [30, 25, 20, 15, 10],
  },
  fifoVsOptimized: {
    labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
    fifo:   [20, 25, 22, 28, 24],
    opt:    [12, 14, 11, 16, 13],
  },
};

export default function AnalyticsCharts() {
  const [chartData, setChartData] = useState(null);
  const [loading,   setLoading]   = useState(true);

  useEffect(() => {
    const fetchAnalytics = async () => {
      try {
        const res = await axiosInstance.get('/api/admin/analytics');
        setChartData(res.data);
      } catch {
        // Use mock data if API unavailable
        setChartData(MOCK_DATA);
      } finally {
        setLoading(false);
      }
    };
    fetchAnalytics();
  }, []);

  if (loading) {
    return (
      <div className="charts-loading">
        <span className="spinner" />
        <p>Loading analytics…</p>
      </div>
    );
  }

  const d = chartData || MOCK_DATA;

  const waitTimeData = {
    labels: d.waitTimeByDoctor?.labels || MOCK_DATA.waitTimeByDoctor.labels,
    datasets: [{
      label: 'Avg Wait Time (min)',
      data:  d.waitTimeByDoctor?.data  || MOCK_DATA.waitTimeByDoctor.data,
      backgroundColor: 'rgba(37,99,235,0.7)',
      borderColor:     '#2563eb',
      borderWidth: 1.5,
      borderRadius: 6,
    }],
  };

  const throughputData = {
    labels: d.throughput?.labels || MOCK_DATA.throughput.labels,
    datasets: [{
      label: 'Patients Seen',
      data:  d.throughput?.data  || MOCK_DATA.throughput.data,
      borderColor:     '#7c3aed',
      backgroundColor: 'rgba(124,58,237,0.1)',
      pointBackgroundColor: '#7c3aed',
      fill: true,
      tension: 0.4,
      borderWidth: 2,
    }],
  };

  const emergencyData = {
    labels: d.emergencyDistribution?.labels || MOCK_DATA.emergencyDistribution.labels,
    datasets: [{
      data:            d.emergencyDistribution?.data || MOCK_DATA.emergencyDistribution.data,
      backgroundColor: ['#dcfce7', '#dbeafe', '#fef3c7', '#ffedd5', '#fee2e2'],
      borderColor:     ['#16a34a', '#2563eb', '#d97706', '#ea580c', '#dc2626'],
      borderWidth: 2,
    }],
  };

  const fifoOptData = {
    labels: d.fifoVsOptimized?.labels || MOCK_DATA.fifoVsOptimized.labels,
    datasets: [
      {
        label: 'FIFO Wait (min)',
        data:  d.fifoVsOptimized?.fifo || MOCK_DATA.fifoVsOptimized.fifo,
        backgroundColor: 'rgba(59,130,246,0.7)',
        borderRadius: 4,
      },
      {
        label: 'Optimized Wait (min)',
        data:  d.fifoVsOptimized?.opt  || MOCK_DATA.fifoVsOptimized.opt,
        backgroundColor: 'rgba(22,163,74,0.7)',
        borderRadius: 4,
      },
    ],
  };

  return (
    <div className="charts-grid">
      <div className="chart-card">
        <h4 className="chart-title">⏱ Avg Wait Time per Doctor</h4>
        <div className="chart-container">
          <Bar data={waitTimeData} options={BAR_OPTIONS} />
        </div>
      </div>

      <div className="chart-card">
        <h4 className="chart-title">📈 Patient Throughput (7 days)</h4>
        <div className="chart-container">
          <Line data={throughputData} options={CHART_OPTIONS_BASE} />
        </div>
      </div>

      <div className="chart-card">
        <h4 className="chart-title">🚦 Queue by Emergency Level</h4>
        <div className="chart-container chart-container-pie">
          <Pie data={emergencyData} options={CHART_OPTIONS_BASE} />
        </div>
      </div>

      <div className="chart-card">
        <h4 className="chart-title">⚖️ FIFO vs Optimized Queue</h4>
        <div className="chart-container">
          <Bar data={fifoOptData} options={{ ...BAR_OPTIONS, plugins: { ...BAR_OPTIONS.plugins, tooltip: { mode: 'index' } } }} />
        </div>
      </div>
    </div>
  );
}
