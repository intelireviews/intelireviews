import React, { useState, useRef, useEffect } from 'react';
import API_BASE_URL from './config/api';
import { getAuthHeaders } from './utils/auth';
import './App.css';
import DataGrid from './components/DataGrid';
import Submittals from './components/Submittals';
import Schedule from './components/Schedule';
import Capacity from './components/Capacity';
import KPIs from './components/KPIs';
import Tasks from './components/Tasks';
import Projects from './components/Projects';
import DocumentType from './components/DocumentType';
import ContractSections from './components/ContractSections';
import WBS from './components/WBS';
import Groups from './components/Groups';
import ProductType from './components/ProductType';
import RFI from './components/RFI';
import RFIStatusMgmt from './components/RFIStatusMgmt';
import RFIKPIs from './components/RFIKPIs';
import SubmittalKPIs from './components/SubmittalKPIs';
import SubmittalStatuses from './components/SubmittalStatuses';
import SubmittalType from './components/SubmittalType';
import SubmittalStatusMgmt from './components/SubmittalStatusMgmt';
import DocumentStatusMgmt from './components/DocumentStatusMgmt';
import TaskTypeMgmt from './components/TaskTypeMgmt';
import Companies from './components/Companies';
import Users from './components/Users';
import UserControl from './components/UserControl';
import SubscriptionManagement from './components/SubscriptionManagement';
import SubscriptionGate from './components/SubscriptionGate';
import { MsalProvider, AuthenticatedTemplate, UnauthenticatedTemplate, useMsal } from '@azure/msal-react';
import LoginButton from './components/LoginButton';
import { BarChart2, Calendar, TrendingUp, Network } from 'lucide-react';

/**
 * Login screen shown to unauthenticated users.
 * Uses useMsal() hook so it shares the same MSAL instance as MsalProvider.
 */
function LoginScreen() {
  const { instance } = useMsal();

  const handleLogin = async () => {
    try {
      // Clear any stale interaction state before starting a new login
      const keys = Object.keys(localStorage);
      keys.forEach((key) => {
        if (key.startsWith('msal.interaction')) {
          localStorage.removeItem(key);
        }
      });
      await instance.loginRedirect({ scopes: ['User.Read'] });
    } catch (err) {
      console.warn('Login redirect failed:', err?.message);
    }
  };

  return (
    <div className="login-screen">
      <div className="login-card">
        <div className="login-logo">
          <div className="login-logo-img" aria-hidden="true">
            <svg viewBox="0 0 120 40" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ height: '48px', width: 'auto' }}>
              <rect width="40" height="40" rx="8" fill="#1976d2"/>
              <text x="20" y="28" fontFamily="Arial, sans-serif" fontSize="22" fontWeight="bold" fill="white" textAnchor="middle">I</text>
              <text x="52" y="28" fontFamily="Arial, sans-serif" fontSize="20" fontWeight="600" fill="#333">Inteli</text>
            </svg>
          </div>
        </div>
        <h1 className="login-title">Inteli Management System</h1>
        <p className="login-subtitle">Sign in with your Microsoft account to continue</p>
        <button className="login-screen-btn" onClick={handleLogin}>
          <svg className="login-ms-icon" viewBox="0 0 21 21" xmlns="http://www.w3.org/2000/svg">
            <rect x="1" y="1" width="9" height="9" fill="#f25022"/>
            <rect x="11" y="1" width="9" height="9" fill="#7fba00"/>
            <rect x="1" y="11" width="9" height="9" fill="#00a4ef"/>
            <rect x="11" y="11" width="9" height="9" fill="#ffb900"/>
          </svg>
          Sign In with Microsoft
        </button>
      </div>
    </div>
  );
}

function App({ instance }) {
  const [sidebarVisible, setSidebarVisible] = useState(true);
  const [sidebarWidth, setSidebarWidth] = useState(250);
  const [isResizing, setIsResizing] = useState(false);
  const [activeTab, setActiveTab] = useState('documents');
  const [selectedProject, setSelectedProject] = useState(null);
  const [showProjectDropdown, setShowProjectDropdown] = useState(false);
  const [projects, setProjects] = useState([]);
  const [expandedLetter, setExpandedLetter] = useState(null);
  const [initialRfiId, setInitialRfiId] = useState(null);
  const [initialSubmittalId, setInitialSubmittalId] = useState(null);
  const [expandedSections, setExpandedSections] = useState({
    workContent: true,
    submittals: true,
    projectManagement: true,
    kpisSection: true,
    projectSetup: true,
    systemManagement: true,
    companyManagement: false
  });
  const sidebarRef = useRef(null);
  const projectSelectorRef = useRef(null);

  // Check for rfiId URL parameter to open RFI directly
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const rfiId = urlParams.get('rfiId');
    if (rfiId) {
      setActiveTab('rfis');
      setInitialRfiId(parseInt(rfiId, 10));
      // Clear the URL parameter without reloading
      window.history.replaceState({}, document.title, window.location.pathname);
    }
    // Check for submittalId URL parameter to open Submittal directly
    const submittalId = urlParams.get('submittalId');
    if (submittalId) {
      setActiveTab('submittals');
      setInitialSubmittalId(parseInt(submittalId, 10));
      // Clear the URL parameter without reloading
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, []);

  const toggleSection = (section) => {
    setExpandedSections(prev => ({
      ...prev,
      [section]: !prev[section]
    }));
  };

  const fetchProjects = async () => {
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`${API_BASE_URL}/api/projects`, { headers });
      if (response.ok) {
        const data = await response.json();
        setProjects(data);
        if (data.length > 0 && !selectedProject) {
          setSelectedProject(data[0].Id);
        }
      }
    } catch (err) {
      // Project fetch failed
    }
  };

  // Fetch projects on mount
  useEffect(() => {
    fetchProjects();
  }, []);

  const selectedProjectData = projects.find(p => p.Id === selectedProject);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (projectSelectorRef.current && !projectSelectorRef.current.contains(event.target)) {
        setShowProjectDropdown(false);
      }
    };

    if (showProjectDropdown) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [showProjectDropdown]);

  const toggleSidebar = () => {
    setSidebarVisible(!sidebarVisible);
  };

  const handleProjectSelect = (projectId) => {
    setSelectedProject(projectId);
    setShowProjectDropdown(false);
  };

  const toggleProjectDropdown = () => {
    if (!showProjectDropdown) {
      fetchProjects();
      if (selectedProjectData) {
        setExpandedLetter((selectedProjectData.Plant || '?')[0].toUpperCase());
      }
    }
    setShowProjectDropdown(!showProjectDropdown);
  };

  const handleMouseDown = (e) => {
    setIsResizing(true);
    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  };

  const handleMouseMove = (e) => {
    if (isResizing) {
      const newWidth = e.clientX;
      if (newWidth >= 200 && newWidth <= 400) {
        setSidebarWidth(newWidth);
      }
    }
  };

  const handleMouseUp = () => {
    setIsResizing(false);
    document.removeEventListener('mousemove', handleMouseMove);
    document.removeEventListener('mouseup', handleMouseUp);
  };

  return (
    <MsalProvider instance={instance}>
      <UnauthenticatedTemplate>
        <LoginScreen />
      </UnauthenticatedTemplate>
      <AuthenticatedTemplate>
      <SubscriptionGate>
      <div className="app">
        <div className="top-bar">
          <button className="toggle-btn" onClick={toggleSidebar}>
            ☰
          </button>
          <h1 className="top-bar-title">Inteli Management System</h1>
          <LoginButton />
        </div>
      <div className="main-layout">
        {sidebarVisible && (
          <div className="sidebar" style={{ width: `${sidebarWidth}px` }}>
            <div className="sidebar-header">
              <h2>Menu</h2>
            </div>
            <div className="project-selector" ref={projectSelectorRef}>
              <button className="project-selector-btn" onClick={toggleProjectDropdown}>
                <span className="e-icons e-folder-open nav-sf-icon"></span>
                <span className="project-text">
                  {selectedProjectData ? (
                    <>
                      <span className="project-text-name">{selectedProjectData.Plant}</span>
                      <span className="project-text-number">{selectedProjectData.ProjectNumber}</span>
                    </>
                  ) : 'Select Project'}
                </span>
                <span className="e-icons e-chevron-down dropdown-sf-icon"></span>
              </button>
              {showProjectDropdown && (
                <div className="project-dropdown">
                  {(() => {
                    const sorted = [...projects].sort((a, b) => (a.Plant || '').localeCompare(b.Plant || ''));
                    const grouped = {};
                    sorted.forEach(project => {
                      const letter = (project.Plant || '?')[0].toUpperCase();
                      if (!grouped[letter]) grouped[letter] = [];
                      grouped[letter].push(project);
                    });
                    return Object.keys(grouped).sort().map(letter => (
                      <div key={`group-${letter}`}>
                        <div
                          className={`project-group-letter ${expandedLetter === letter ? 'expanded' : ''}`}
                          onClick={() => setExpandedLetter(expandedLetter === letter ? null : letter)}
                        >
                          <span className="e-icons e-chevron-right project-group-arrow"></span>
                          <span>{letter}</span>
                          <span className="project-group-count">{grouped[letter].length}</span>
                        </div>
                        {expandedLetter === letter && grouped[letter].map(project => (
                          <button
                            key={project.Id}
                            className={`project-option ${selectedProject === project.Id ? 'selected' : ''}`}
                            onClick={() => handleProjectSelect(project.Id)}
                          >
                            <span className="project-option-name">{project.Plant}</span>
                            <span className="project-option-number">{project.ProjectNumber}</span>
                          </button>
                        ))}
                      </div>
                    ));
                  })()}
                </div>
              )}
            </div>
            <div className="sidebar-divider" style={{ margin: '0 15px' }}></div>
            <div className="sidebar-nav">
                  <div className="nav-section">
                    {/* Work Content Section */}
                    <div className="nav-dropdown-section">
                      <button 
                        className="nav-dropdown-header"
                        onClick={() => toggleSection('workContent')}
                      >
                        <span className={`e-icons ${expandedSections.workContent ? 'e-chevron-down' : 'e-chevron-right'} nav-dropdown-sf-icon`}></span>
                        <span className="nav-dropdown-title">Work Content</span>
                      </button>
                      {expandedSections.workContent && (
                        <div className="nav-dropdown-items">
                          <button 
                            className={`nav-item ${activeTab === 'documents' ? 'active' : ''}`}
                            onClick={() => setActiveTab('documents')}
                          >
                            <span className="e-icons e-file-document nav-sf-icon"></span>
                            <span className="nav-label">Documents</span>
                          </button>
                          <button 
                            className={`nav-item ${activeTab === 'tasks' ? 'active' : ''}`}
                            onClick={() => setActiveTab('tasks')}
                          >
                            <span className="e-icons e-check nav-sf-icon"></span>
                            <span className="nav-label">Tasks</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Submittals Section */}
                    <div className="nav-dropdown-section">
                      <button 
                        className="nav-dropdown-header"
                        onClick={() => toggleSection('submittals')}
                      >
                        <span className={`e-icons ${expandedSections.submittals ? 'e-chevron-down' : 'e-chevron-right'} nav-dropdown-sf-icon`}></span>
                        <span className="nav-dropdown-title">Contract & Submittals</span>
                      </button>
                      {expandedSections.submittals && (
                        <div className="nav-dropdown-items">
                          <button 
                            className={`nav-item ${activeTab === 'submittals' ? 'active' : ''}`}
                            onClick={() => setActiveTab('submittals')}
                          >
                            <span className="e-icons e-export nav-sf-icon"></span>
                            <span className="nav-label">Submittals</span>
                          </button>
                          <button 
                            className={`nav-item ${activeTab === 'contracts' ? 'active' : ''}`}
                            onClick={() => setActiveTab('contracts')}
                          >
                            <span className="e-icons e-paste nav-sf-icon"></span>
                            <span className="nav-label">Contract Sections</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Project Management Section */}
                    <div className="nav-dropdown-section">
                      <button 
                        className="nav-dropdown-header"
                        onClick={() => toggleSection('projectManagement')}
                      >
                        <span className={`e-icons ${expandedSections.projectManagement ? 'e-chevron-down' : 'e-chevron-right'} nav-dropdown-sf-icon`}></span>
                        <span className="nav-dropdown-title">Project Management</span>
                      </button>
                      {expandedSections.projectManagement && (
                        <div className="nav-dropdown-items">
                          <button 
                            className={`nav-item ${activeTab === 'rfis' ? 'active' : ''}`}
                            onClick={() => setActiveTab('rfis')}
                          >
                            <span className="e-icons e-description nav-sf-icon"></span>
                            <span className="nav-label">RFIs</span>
                          </button>
                          <button 
                            className={`nav-item ${activeTab === 'schedule' ? 'active' : ''}`}
                            onClick={() => setActiveTab('schedule')}
                          >
                            <Calendar size={14} className="nav-icon-svg" />
                            <span className="nav-label">Schedule</span>
                          </button>
                          <button 
                            className={`nav-item ${activeTab === 'capacity' ? 'active' : ''}`}
                            onClick={() => setActiveTab('capacity')}
                          >
                            <BarChart2 size={14} className="nav-icon-svg" />
                            <span className="nav-label">Capacity</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {/* KPIs Section */}
                    <div className="nav-dropdown-section">
                      <button 
                        className="nav-dropdown-header"
                        onClick={() => toggleSection('kpisSection')}
                      >
                        <span className={`e-icons ${expandedSections.kpisSection ? 'e-chevron-down' : 'e-chevron-right'} nav-dropdown-sf-icon`}></span>
                        <span className="nav-dropdown-title">KPIs</span>
                      </button>
                      {expandedSections.kpisSection && (
                        <div className="nav-dropdown-items">
                          <button 
                            className={`nav-item ${activeTab === 'kpis' ? 'active' : ''}`}
                            onClick={() => setActiveTab('kpis')}
                          >
                            <TrendingUp size={14} className="nav-icon-svg" />
                            <span className="nav-label">Project KPIs</span>
                          </button>
                          <button 
                            className={`nav-item ${activeTab === 'rfikpis' ? 'active' : ''}`}
                            onClick={() => setActiveTab('rfikpis')}
                          >
                            <TrendingUp size={14} className="nav-icon-svg" />
                            <span className="nav-label">RFI KPIs</span>
                          </button>
                          <button 
                            className={`nav-item ${activeTab === 'submittalkpis' ? 'active' : ''}`}
                            onClick={() => setActiveTab('submittalkpis')}
                          >
                            <TrendingUp size={14} className="nav-icon-svg" />
                            <span className="nav-label">Submittal KPIs</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Project Setup Section */}
                    <div className="nav-dropdown-section">
                      <button 
                        className="nav-dropdown-header"
                        onClick={() => toggleSection('projectSetup')}
                      >
                        <span className={`e-icons ${expandedSections.projectSetup ? 'e-chevron-down' : 'e-chevron-right'} nav-dropdown-sf-icon`}></span>
                        <span className="nav-dropdown-title">Project Setup</span>
                      </button>
                      {expandedSections.projectSetup && (
                        <div className="nav-dropdown-items">
                          <button 
                            className={`nav-item ${activeTab === 'tasktypemgmt' ? 'active' : ''}`}
                            onClick={() => setActiveTab('tasktypemgmt')}
                          >
                            <span className="e-icons e-check nav-sf-icon"></span>
                            <span className="nav-label">Task Types</span>
                          </button>
                          <button 
                            className={`nav-item ${activeTab === 'wbs' ? 'active' : ''}`}
                            onClick={() => setActiveTab('wbs')}
                          >
                            <Network size={14} className="nav-icon-svg" />
                            <span className="nav-label">WBS Items</span>
                          </button>
                          <button 
                            className={`nav-item ${activeTab === 'groups' ? 'active' : ''}`}
                            onClick={() => setActiveTab('groups')}
                          >
                            <span className="e-icons e-grid-view nav-sf-icon"></span>
                            <span className="nav-label">Groups</span>
                          </button>
                          <button 
                            className={`nav-item ${activeTab === 'submittalstatuses' ? 'active' : ''}`}
                            onClick={() => setActiveTab('submittalstatuses')}
                          >
                            <span className="e-icons e-undo nav-sf-icon"></span>
                            <span className="nav-label">Submittal Return Status</span>
                          </button>
                          <button 
                            className={`nav-item ${activeTab === 'submittaltype' ? 'active' : ''}`}
                            onClick={() => setActiveTab('submittaltype')}
                          >
                            <span className="e-icons e-list-unordered nav-sf-icon"></span>
                            <span className="nav-label">Submittal Type</span>
                          </button>
                          <button 
                            className={`nav-item ${activeTab === 'rfistatusmgmt' ? 'active' : ''}`}
                            onClick={() => setActiveTab('rfistatusmgmt')}
                          >
                            <span className="e-icons e-circle-check nav-sf-icon"></span>
                            <span className="nav-label">RFI Status</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Divider before System Management */}
                    <div className="sidebar-divider system-divider"></div>

                    {/* System Management Section */}
                    <div className="nav-dropdown-section">
                      <button 
                        className="nav-dropdown-header"
                        onClick={() => toggleSection('systemManagement')}
                      >
                        <span className={`e-icons ${expandedSections.systemManagement ? 'e-chevron-down' : 'e-chevron-right'} nav-dropdown-sf-icon`}></span>
                        <span className="nav-dropdown-title">System Management</span>
                      </button>
                      {expandedSections.systemManagement && (
                        <div className="nav-dropdown-items">
                          <button 
                            className={`nav-item ${activeTab === 'projects' ? 'active' : ''}`}
                            onClick={() => setActiveTab('projects')}
                          >
                            <span className="e-icons e-folder nav-sf-icon"></span>
                            <span className="nav-label">Projects</span>
                          </button>
                          <button 
                            className={`nav-item ${activeTab === 'documenttype' ? 'active' : ''}`}
                            onClick={() => setActiveTab('documenttype')}
                          >
                            <span className="e-icons e-copy nav-sf-icon"></span>
                            <span className="nav-label">Document Type</span>
                          </button>
                          <button 
                            className={`nav-item ${activeTab === 'producttype' ? 'active' : ''}`}
                            onClick={() => setActiveTab('producttype')}
                          >
                            <span className="e-icons e-settings nav-sf-icon"></span>
                            <span className="nav-label">Product Type</span>
                          </button>
                          <button 
                            className={`nav-item ${activeTab === 'submittalstatusmgmt' ? 'active' : ''}`}
                            onClick={() => setActiveTab('submittalstatusmgmt')}
                          >
                            <span className="e-icons e-circle-check nav-sf-icon"></span>
                            <span className="nav-label">Submittal Status</span>
                          </button>
                          <button 
                            className={`nav-item ${activeTab === 'documentstatusmgmt' ? 'active' : ''}`}
                            onClick={() => setActiveTab('documentstatusmgmt')}
                          >
                            <span className="e-icons e-circle-check nav-sf-icon"></span>
                            <span className="nav-label">Document Status</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Company Management Section */}
                    <div className="nav-dropdown-section">
                      <button 
                        className="nav-dropdown-header"
                        onClick={() => toggleSection('companyManagement')}
                      >
                        <span className={`e-icons ${expandedSections.companyManagement ? 'e-chevron-down' : 'e-chevron-right'} nav-dropdown-sf-icon`}></span>
                        <span className="nav-dropdown-title">Company Management</span>
                      </button>
                      {expandedSections.companyManagement && (
                        <div className="nav-dropdown-items">
                          <button 
                            className={`nav-item ${activeTab === 'companies' ? 'active' : ''}`}
                            onClick={() => setActiveTab('companies')}
                          >
                            <span className="e-icons e-organisation-chart nav-sf-icon"></span>
                            <span className="nav-label">Companies</span>
                          </button>
                          <button 
                            className={`nav-item ${activeTab === 'users' ? 'active' : ''}`}
                            onClick={() => setActiveTab('users')}
                          >
                            <span className="e-icons e-people nav-sf-icon"></span>
                            <span className="nav-label">Users</span>
                          </button>
                          <button 
                            className={`nav-item ${activeTab === 'usercontrol' ? 'active' : ''}`}
                            onClick={() => setActiveTab('usercontrol')}
                          >
                            <span className="e-icons e-user nav-sf-icon"></span>
                            <span className="nav-label">User Control</span>
                          </button>
                          <button 
                            className={`nav-item ${activeTab === 'subscriptions' ? 'active' : ''}`}
                            onClick={() => setActiveTab('subscriptions')}
                          >
                            <span className="e-icons e-receipt nav-sf-icon"></span>
                            <span className="nav-label">Subscriptions</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
            </div>
            <div className="resize-handle" onMouseDown={handleMouseDown}></div>
          </div>
        )}
        <div className="main-content">
          <div className="content-header">
                <h1>
                  {activeTab === 'documents' && 'Documents'}
                  {activeTab === 'rfis' && 'RFIs'}
                  {activeTab === 'rfistatusmgmt' && 'RFI Status'}
                  {activeTab === 'submittals' && 'Submittals'}
                  {activeTab === 'schedule' && 'Schedule'}
                  {activeTab === 'capacity' && 'Capacity'}
                  {activeTab === 'kpis' && 'Project KPIs'}
                  {activeTab === 'rfikpis' && 'RFI KPIs'}
                  {activeTab === 'submittalkpis' && 'Submittal KPIs'}
                  {activeTab === 'submittalstatuses' && 'Submittal Return Status'}
                  {activeTab === 'tasks' && 'Project Tasks'}
                  {activeTab === 'projects' && 'Projects'}
                  {activeTab === 'documenttype' && 'Document Type'}
                  {activeTab === 'tasktypemgmt' && 'Task Type'}
                  {activeTab === 'contracts' && 'Contract Sections'}
                  {activeTab === 'wbs' && 'WBS Items'}
                  {activeTab === 'groups' && 'Groups'}
                  {activeTab === 'producttype' && 'Product Type'}
                  {activeTab === 'submittaltype' && 'Submittal Type'}
                  {activeTab === 'submittalstatusmgmt' && 'Submittal Status'}
                  {activeTab === 'documentstatusmgmt' && 'Document Status'}
                  {activeTab === 'companies' && 'Companies'}
                  {activeTab === 'users' && 'Users'}
                  {activeTab === 'usercontrol' && 'User Control'}
                  {activeTab === 'subscriptions' && 'Subscriptions'}
                </h1>
          </div>
          <div className="content-body">
            {activeTab === 'documents' && <DataGrid projectId={selectedProject} />}
            {activeTab === 'rfis' && <RFI key={selectedProject} projectId={selectedProject} initialRfiId={initialRfiId} onRfiOpened={() => setInitialRfiId(null)} />}
            {activeTab === 'rfistatusmgmt' && <RFIStatusMgmt key={selectedProject} projectId={selectedProject} />}
            {activeTab === 'submittals' && <Submittals projectId={selectedProject} initialSubmittalId={initialSubmittalId} onSubmittalOpened={() => setInitialSubmittalId(null)} />}
            {activeTab === 'schedule' && <Schedule projectId={selectedProject} />}
            {activeTab === 'capacity' && <Capacity />}
            {activeTab === 'kpis' && <KPIs />}
            {activeTab === 'rfikpis' && <RFIKPIs projectId={selectedProject} />}
            {activeTab === 'submittalkpis' && <SubmittalKPIs projectId={selectedProject} />}
            {activeTab === 'submittalstatuses' && <SubmittalStatuses key={selectedProject} projectId={selectedProject} />}
            {activeTab === 'tasks' && <Tasks projectId={selectedProject} />}
            {activeTab === 'projects' && <Projects />}
            {activeTab === 'documenttype' && <DocumentType />}
            {activeTab === 'tasktypemgmt' && <TaskTypeMgmt projectId={selectedProject} />}
            {activeTab === 'contracts' && <ContractSections key={selectedProject} projectId={selectedProject} />}
            {activeTab === 'wbs' && <WBS projectId={selectedProject} />}
            {activeTab === 'groups' && <Groups projectId={selectedProject} />}
            {activeTab === 'producttype' && <ProductType />}
            {activeTab === 'submittaltype' && <SubmittalType key={selectedProject} projectId={selectedProject} />}
            {activeTab === 'submittalstatusmgmt' && <SubmittalStatusMgmt />}
            {activeTab === 'documentstatusmgmt' && <DocumentStatusMgmt />}
            {activeTab === 'companies' && <Companies />}
            {activeTab === 'users' && <Users />}
            {activeTab === 'usercontrol' && <UserControl />}
            {activeTab === 'subscriptions' && <SubscriptionManagement />}
          </div>
        </div>
      </div>
      </div>
      </SubscriptionGate>
      </AuthenticatedTemplate>
    </MsalProvider>
  );
}

export default App;
