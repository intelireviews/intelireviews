import React from 'react';
import './LandingPage.css';

function LandingPage() {
  return (
    <div className="landing-page">
      <div className="hero-section">
        <h1>Welcome to Your Dashboard</h1>
        <p className="hero-subtitle">
          Manage your data efficiently with our powerful grid system and analytics tools.
        </p>
        <div className="hero-actions">
          <button className="btn-primary">Get Started</button>
          <button className="btn-secondary">Learn More</button>
        </div>
      </div>
      
      <div className="features-grid">
        <div className="feature-card">
          <div className="feature-icon">📊</div>
          <h3>Data Management</h3>
          <p>View and edit your data with our advanced grid component featuring sorting, filtering, and inline editing.</p>
        </div>
        
        <div className="feature-card">
          <div className="feature-icon">📈</div>
          <h3>Analytics</h3>
          <p>Generate comprehensive reports and visualize your data with interactive charts and graphs.</p>
        </div>
        
        <div className="feature-card">
          <div className="feature-icon">⚡</div>
          <h3>Performance</h3>
          <p>Built with modern React and Syncfusion components for optimal performance and user experience.</p>
        </div>
        
        <div className="feature-card">
          <div className="feature-icon">🔒</div>
          <h3>Security</h3>
          <p>Enterprise-grade security features to keep your data safe and secure at all times.</p>
        </div>
      </div>
      
      <div className="stats-section">
        <div className="stat-item">
          <div className="stat-number">10,000+</div>
          <div className="stat-label">Records Processed</div>
        </div>
        <div className="stat-item">
          <div className="stat-number">99.9%</div>
          <div className="stat-label">Uptime</div>
        </div>
        <div className="stat-item">
          <div className="stat-number">24/7</div>
          <div className="stat-label">Support</div>
        </div>
      </div>
    </div>
  );
}

export default LandingPage;
