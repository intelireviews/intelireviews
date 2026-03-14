import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import API_BASE_URL from './config/api';
import { getAuthHeaders } from './utils/auth';
import { buildModuleAccess, canViewTab, getFirstAllowedTab } from './utils/permissionUtils';
import './App.css';
import Documents from './components/Documents';
import Submittals from './components/Submittals';
import Schedule from './components/Schedule';
import ScheduleUnified from './components/ScheduleUnified';
import Capacity from './components/Capacity';
import ActualHours from './components/ActualHours';
import EngineeringCapacity from './components/EngineeringCapacity';
import KPIs from './components/KPIs';
import Tasks from './components/Tasks';
import Projects from './components/Projects';
import DocumentType from './components/DocumentType';
import ContractSections from './components/ContractSections';
import WBS from './components/WBS';
import Groups from './components/Groups';
import Functions from './components/Functions';
import ProductType from './components/ProductType';
import RFI from './components/RFI';
import RFIKPIs from './components/RFIKPIs';
import SubmittalKPIs from './components/SubmittalKPIs';
import SubmittalStatuses from './components/SubmittalStatuses';
import SubmittalType from './components/SubmittalType';
import SubmittalStatusMgmt from './components/SubmittalStatusMgmt';
import DocumentStatusMgmt from './components/DocumentStatusMgmt';
import EcrStatusMgmt from './components/EcrStatusMgmt';
import TaskTypeMgmt from './components/TaskTypeMgmt';
import CompanyManagement from './components/CompanyManagement';
import Members from './components/Members';
import Letters from './components/Letters';
import EngineeringChangeRequest from './components/EngineeringChangeRequest';
import LetterStatusMgmt from './components/LetterStatusMgmt';
import LetterKPIs from './components/LetterKPIs';
import DocumentRevisionKPIs from './components/DocumentRevisionKPIs';
import ECRKPIs from './components/ECRKPIs';
import NotificationBell from './components/NotificationBell';
import ActionItemsList from './components/ActionItemsList';
import SubscriptionGate from './components/SubscriptionGate';
import { TimeControlFilterProvider } from './context/TimeControlFilterContext';
import SystemMonitor from './components/SystemMonitor';
import PDFViewer from './components/PDFViewer';
import DesignReviews from './components/DesignReviews';
import DesignReviewTypes from './components/DesignReviewTypes';
import { MsalProvider, AuthenticatedTemplate, UnauthenticatedTemplate, useMsal } from '@azure/msal-react';
import LoginButton from './components/LoginButton';
import { AppBarComponent } from '@syncfusion/ej2-react-navigations';
import { ButtonComponent } from '@syncfusion/ej2-react-buttons';
import { BarChart2, Calendar, TrendingUp, Network, Activity } from 'lucide-react';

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
      <div className="login-brand-panel">
        <div className="login-brand-content">
          <img src={`${process.env.PUBLIC_URL}/logo-icon.png`} alt="" className="login-brand-logo" />
          <h2 className="login-brand-title">Inteli Management System</h2>
          <p className="login-brand-tagline">A complete engineering and project management platform for power, energy, and industrial projects.</p>
          <div className="login-brand-features">
            <div className="login-feature"><span className="login-feature-icon">&#9679;</span>Engineering document control &amp; revision tracking</div>
            <div className="login-feature"><span className="login-feature-icon">&#9679;</span>Submittal creation, routing &amp; approval workflows</div>
            <div className="login-feature"><span className="login-feature-icon">&#9679;</span>RFI tracking with due dates &amp; status management</div>
            <div className="login-feature"><span className="login-feature-icon">&#9679;</span>Letters &amp; correspondence log</div>
            <div className="login-feature"><span className="login-feature-icon">&#9679;</span>Engineering schedule &amp; resource capacity planning</div>
            <div className="login-feature"><span className="login-feature-icon">&#9679;</span>Project, submittal &amp; RFI KPI dashboards</div>
          </div>
        </div>
        <div className="login-brand-footer">&copy; {new Date().getFullYear()} Inteli Solutions LLC</div>
      </div>
      <div className="login-form-panel">
        <div className="login-form-wrapper">
          <img src={`${process.env.PUBLIC_URL}/logo-icon.png`} alt="Inteli Solutions" className="login-form-logo" />
          <div className="login-form-brand">
            <span className="login-form-brand-inteli">INTELI</span>
            <span className="login-form-brand-solutions">Solutions LLC</span>
          </div>
          <h1 className="login-title">Welcome back</h1>
          <p className="login-subtitle">Sign in with your Microsoft account to access your projects</p>
          <button className="login-screen-btn" onClick={handleLogin}>
            <svg className="login-ms-icon" viewBox="0 0 21 21" xmlns="http://www.w3.org/2000/svg">
              <rect x="1" y="1" width="9" height="9" fill="#f25022"/>
              <rect x="11" y="1" width="9" height="9" fill="#7fba00"/>
              <rect x="1" y="11" width="9" height="9" fill="#00a4ef"/>
              <rect x="11" y="11" width="9" height="9" fill="#ffb900"/>
            </svg>
            Sign In with Microsoft
          </button>
          <p className="login-help-text">Need access? Contact your company administrator.</p>
        </div>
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
  const [projectsError, setProjectsError] = useState(null);
  const [expandedLetter, setExpandedLetter] = useState(null);
  const [initialRfiId, setInitialRfiId] = useState(null);
  const [initialSubmittalId, setInitialSubmittalId] = useState(null);
  const [ecrFilterDocId, setEcrFilterDocId] = useState(null);
  const [ecrAutoEditId, setEcrAutoEditId] = useState(null);
  const [pdfViewerDocId, setPdfViewerDocId] = useState(null);
  const [pdfViewerDocTitle, setPdfViewerDocTitle] = useState(null);
  const [documentUrlParams, setDocumentUrlParams] = useState(null);
  const [rfiUrlParams, setRfiUrlParams] = useState(null);
  const [meData, setMeData] = useState(null);
  const [meLoading, setMeLoading] = useState(true);

  const handleNavigateToEcr = useCallback((docId, autoEditId) => {
    setEcrFilterDocId(docId || null);
    setEcrAutoEditId(autoEditId || null);
    setActiveTab('ecr');
  }, []);

  const handleClearEcrFilter = useCallback(() => {
    setEcrFilterDocId(null);
    setEcrAutoEditId(null);
  }, []);

  const handleEcrAutoEditConsumed = useCallback(() => {
    setEcrAutoEditId(null);
  }, []);

  const handleOpenEcrFromKpis = useCallback((ecrId) => {
    setEcrFilterDocId(null);
    setEcrAutoEditId(ecrId || null);
    setActiveTab('ecr');
  }, []);

  const handleOpenPdfViewer = useCallback((docId, docTitle) => {
    setPdfViewerDocId(docId);
    setPdfViewerDocTitle(docTitle || null);
    setActiveTab('pdfviewer');
  }, []);

  const [expandedSections, setExpandedSections] = useState({
    workContent: true,
    submittals: true,
    projectManagement: true,
    engineering: true,
    kpisSection: true,
    projectSetup: true,
    systemManagement: true,
    companyManagement: false,
    monitoring: false
  });
  const sidebarRef = useRef(null);
  const projectSelectorRef = useRef(null);

  // Check for rfiId and workflow params in URL (from email deep links)
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const rfiId = urlParams.get('rfiId');
    const workflowId = urlParams.get('workflowId');
    const workflowStepId = urlParams.get('workflowStepId');
    const showRejection = urlParams.get('showRejection') === '1';
    if (rfiId) {
      const projectIdFromPath = (window.location.pathname.match(/\/projects\/(\d+)/) || [])[1];
      if (projectIdFromPath && projectIdFromPath !== String(selectedProject)) {
        setSelectedProject(parseInt(projectIdFromPath, 10));
      }
      setActiveTab('rfis');
      setInitialRfiId(parseInt(rfiId, 10));
      if (workflowId || workflowStepId || showRejection) {
        setRfiUrlParams({
          rfiId: parseInt(rfiId, 10),
          workflowId: workflowId ? parseInt(workflowId, 10) : null,
          workflowStepId: workflowStepId ? parseInt(workflowStepId, 10) : null,
          showRejection,
        });
      }
      if (typeof window !== 'undefined' && window.history.replaceState) {
        const u = new URL(window.location.href);
        u.searchParams.delete('rfiId');
        u.searchParams.delete('workflowId');
        u.searchParams.delete('workflowStepId');
        u.searchParams.delete('showRejection');
        window.history.replaceState({}, '', u.pathname + u.search);
      }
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
    setProjectsError(null);
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`${API_BASE_URL}/api/projects`, { headers });
      if (response.ok) {
        const data = await response.json();
        setProjects(data);
        if (data.length > 0 && !selectedProject) {
          setSelectedProject(data[0].Id);
        }
      } else {
        const msg = response.status === 401 ? 'Sign-in may have expired.' : `Projects failed (${response.status}).`;
        setProjectsError(msg);
      }
    } catch (err) {
      setProjectsError('Cannot reach the server. Is the backend running on port 5000?');
    }
  };

  // Fetch projects on mount
  useEffect(() => {
    fetchProjects();
  }, []);

  // Fetch current member and permissions for role-based UI visibility
  useEffect(() => {
    let cancelled = false;
    setMeLoading(true);
    (async () => {
      try {
        const headers = await getAuthHeaders();
        const res = await fetch(`${API_BASE_URL}/api/members/me`, { headers });
        if (cancelled) return;
        if (res.ok) {
          const data = await res.json();
          setMeData(data);
        } else {
          setMeData(null);
        }
      } catch (_) {
        if (!cancelled) setMeData(null);
      } finally {
        if (!cancelled) setMeLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const isAccountAdmin = Boolean(meData?.member?.AccountRole === 'account_admin');
  const moduleAccess = useMemo(
    () => buildModuleAccess(meData?.permissions ?? null, selectedProject),
    [meData?.permissions, selectedProject]
  );
  const canView = useCallback((tabKey) => canViewTab(tabKey, moduleAccess, isAccountAdmin), [moduleAccess, isAccountAdmin]);

  // Redirect to first allowed tab when current tab is not allowed (e.g. after permissions load or project change)
  useEffect(() => {
    if (meLoading) return;
    if (!canView(activeTab)) {
      const first = getFirstAllowedTab(moduleAccess, isAccountAdmin, 'documents');
      setActiveTab(first);
    }
  }, [meLoading, activeTab, canView, moduleAccess, isAccountAdmin]);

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
      <TimeControlFilterProvider projectId={selectedProject}>
      <div className="app">
        <AppBarComponent colorMode="Light" cssClass="custom-appbar">
          <ButtonComponent cssClass="e-inherit" iconCss="e-icons e-menu" onClick={toggleSidebar} />
          <img src={`${process.env.PUBLIC_URL}/logo-icon.png`} alt="Inteli" className="top-bar-logo" />
          <span className="regular top-bar-title">Inteli Management System</span>
          <div className="e-appbar-spacer"></div>
          <NotificationBell selectedProject={selectedProject} onNavigateToEntity={(entityType, entityId, projectId, options) => {
            if (projectId && projectId !== selectedProject) {
              setSelectedProject(projectId);
            }
            if (entityType === 'ECR') {
              setEcrFilterDocId(null);
              setEcrAutoEditId(entityId);
              setActiveTab('ecr');
            } else if (entityType === 'RFI') {
              setInitialRfiId(entityId);
              setRfiUrlParams(options?.workflowId || options?.workflowStepId ? {
                rfiId: entityId,
                workflowId: options?.workflowId || null,
                workflowStepId: options?.workflowStepId || null,
                showRejection: options?.showRejection || false,
              } : null);
              setActiveTab('rfis');
              if (options?.workflowId || options?.workflowStepId) {
                if (typeof window !== 'undefined' && window.history.replaceState) {
                  const u = new URL(window.location.href);
                  u.searchParams.set('rfiId', String(entityId));
                  if (options?.workflowId) u.searchParams.set('workflowId', String(options.workflowId));
                  if (options?.workflowStepId) u.searchParams.set('workflowStepId', String(options.workflowStepId));
                  if (options?.showRejection) u.searchParams.set('showRejection', '1');
                  window.history.replaceState({}, '', u.pathname + u.search);
                }
              }
            } else if (entityType === 'Submittal') {
              setInitialSubmittalId(entityId);
              setActiveTab('submittals');
            } else if (entityType === 'Document') {
              setActiveTab('documents');
              setDocumentUrlParams({ approveDoc: entityId, showRejection: options?.showRejection, workflowId: options?.workflowId, workflowStepId: options?.workflowStepId });
              if (typeof window !== 'undefined' && window.history.replaceState) {
                const u = new URL(window.location.href);
                u.searchParams.set('approveDoc', String(entityId));
                if (options?.showRejection) u.searchParams.set('showRejection', '1');
                if (options?.workflowId) u.searchParams.set('workflowId', String(options.workflowId));
                if (options?.workflowStepId) u.searchParams.set('workflowStepId', String(options.workflowStepId));
                window.history.replaceState({}, '', u.pathname + u.search);
              }
            } else if (entityType === 'Letter') {
              setActiveTab('letters');
            } else if (entityType === 'DesignReview') {
              setActiveTab('designreviews');
            }
          }} />
          <div className="e-appbar-separator"></div>
          <ButtonComponent cssClass="e-inherit" iconCss="e-icons e-circle-info" title="Help" />
          <div className="e-appbar-separator"></div>
          <LoginButton />
        </AppBarComponent>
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
            {projectsError && (
              <div className="projects-error-banner" style={{ margin: '8px 15px', padding: '8px', background: '#fee', color: '#c00', borderRadius: '4px', fontSize: '13px' }}>
                {projectsError} <button type="button" onClick={fetchProjects} style={{ marginLeft: '8px', padding: '2px 8px' }}>Retry</button>
              </div>
            )}
            <div className="sidebar-divider" style={{ margin: '0 15px' }}></div>
            <div className="sidebar-nav">
                  <div className="nav-section">
                    {/* My Tasks - gated by tasks */}
                    {canView('mytasks') && (
                      <button
                        className={`nav-item ${activeTab === 'mytasks' ? 'active' : ''}`}
                        onClick={() => setActiveTab('mytasks')}
                        style={{ marginBottom: '4px' }}
                      >
                        <span className="e-icons e-check-box nav-sf-icon"></span>
                        <span className="nav-label">My Tasks</span>
                      </button>
                    )}

                    {/* Work Content Section */}
                    {(canView('documents') || canView('tasks') || canView('actualHours') || canView('ecr') || canView('designreviews')) && (
                      <div className="nav-dropdown-section">
                        <button 
                          className="nav-dropdown-header"
                          onClick={() => toggleSection('workContent')}
                        >
                          <span className={`e-icons ${expandedSections.workContent ? 'e-chevron-down' : 'e-chevron-right'} nav-dropdown-sf-icon`}></span>
                          <span className="nav-dropdown-title">Engineering Plan</span>
                        </button>
                        {expandedSections.workContent && (
                          <div className="nav-dropdown-items">
                            {canView('documents') && (
                              <button 
                                className={`nav-item ${activeTab === 'documents' ? 'active' : ''}`}
                                onClick={() => setActiveTab('documents')}
                              >
                                <span className="e-icons e-file-document nav-sf-icon"></span>
                                <span className="nav-label">Documents</span>
                              </button>
                            )}
                            {canView('tasks') && (
                              <button 
                                className={`nav-item ${activeTab === 'tasks' ? 'active' : ''}`}
                                onClick={() => setActiveTab('tasks')}
                              >
                                <span className="e-icons e-check nav-sf-icon"></span>
                                <span className="nav-label">Engineering Budget</span>
                              </button>
                            )}
                            {canView('actualHours') && (
                              <button 
                                className={`nav-item ${activeTab === 'actualHours' ? 'active' : ''}`}
                                onClick={() => setActiveTab('actualHours')}
                              >
                                <BarChart2 size={14} className="nav-icon-svg" />
                                <span className="nav-label">Time Control</span>
                              </button>
                            )}
                            {canView('ecr') && (
                              <button
                                className={`nav-item ${activeTab === 'ecr' ? 'active' : ''}`}
                                onClick={() => setActiveTab('ecr')}
                              >
                                <span className="e-icons e-edit nav-sf-icon"></span>
                                <span className="nav-label">Eng. Change Requests</span>
                              </button>
                            )}
                            {canView('designreviews') && (
                              <button
                                className={`nav-item ${activeTab === 'designreviews' ? 'active' : ''}`}
                                onClick={() => setActiveTab('designreviews')}
                              >
                                <span className="e-icons e-review nav-sf-icon"></span>
                                <span className="nav-label">Design Reviews</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Submittals Section */}
                    {(canView('submittals') || canView('contracts')) && (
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
                            {canView('submittals') && (
                              <button 
                                className={`nav-item ${activeTab === 'submittals' ? 'active' : ''}`}
                                onClick={() => setActiveTab('submittals')}
                              >
                                <span className="e-icons e-export nav-sf-icon"></span>
                                <span className="nav-label">Submittals</span>
                              </button>
                            )}
                            {canView('contracts') && (
                              <button 
                                className={`nav-item ${activeTab === 'contracts' ? 'active' : ''}`}
                                onClick={() => setActiveTab('contracts')}
                              >
                                <span className="e-icons e-paste nav-sf-icon"></span>
                                <span className="nav-label">Contract Sections</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Project Management Section */}
                    {(canView('rfis') || canView('letters')) && (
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
                            {canView('rfis') && (
                              <button 
                                className={`nav-item ${activeTab === 'rfis' ? 'active' : ''}`}
                                onClick={() => setActiveTab('rfis')}
                              >
                                <span className="e-icons e-description nav-sf-icon"></span>
                                <span className="nav-label">RFIs</span>
                              </button>
                            )}
                            {canView('letters') && (
                              <button 
                                className={`nav-item ${activeTab === 'letters' ? 'active' : ''}`}
                                onClick={() => setActiveTab('letters')}
                              >
                                <span className="e-icons e-mail nav-sf-icon"></span>
                                <span className="nav-label">Letters</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Engineering Section */}
                    {(canView('schedule') || canView('capacity') || canView('scheduleUnified') || canView('engineeringCapacity')) && (
                      <div className="nav-dropdown-section">
                        <button 
                          className="nav-dropdown-header"
                          onClick={() => toggleSection('engineering')}
                        >
                          <span className={`e-icons ${expandedSections.engineering ? 'e-chevron-down' : 'e-chevron-right'} nav-dropdown-sf-icon`}></span>
                          <span className="nav-dropdown-title">Engineering</span>
                        </button>
                        {expandedSections.engineering && (
                          <div className="nav-dropdown-items">
                            {canView('schedule') && (
                              <button 
                                className={`nav-item ${activeTab === 'schedule' ? 'active' : ''}`}
                                onClick={() => setActiveTab('schedule')}
                              >
                                <Calendar size={14} className="nav-icon-svg" />
                                <span className="nav-label">Engineering Schedule</span>
                              </button>
                            )}
                            {canView('capacity') && (
                              <button 
                                className={`nav-item ${activeTab === 'capacity' ? 'active' : ''}`}
                                onClick={() => setActiveTab('capacity')}
                              >
                                <BarChart2 size={14} className="nav-icon-svg" />
                                <span className="nav-label">Obsolete</span>
                              </button>
                            )}
                            {canView('scheduleUnified') && (
                              <button 
                                className={`nav-item ${activeTab === 'scheduleUnified' ? 'active' : ''}`}
                                onClick={() => setActiveTab('scheduleUnified')}
                              >
                                <Calendar size={14} className="nav-icon-svg" />
                                <span className="nav-label">Unified Schedule</span>
                              </button>
                            )}
                            {canView('engineeringCapacity') && (
                              <button 
                                className={`nav-item ${activeTab === 'engineeringCapacity' ? 'active' : ''}`}
                                onClick={() => setActiveTab('engineeringCapacity')}
                              >
                                <BarChart2 size={14} className="nav-icon-svg" />
                                <span className="nav-label">Engineering Capacity</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* KPIs Section */}
                    {(canView('kpis') || canView('rfikpis') || canView('submittalkpis') || canView('letterkpis') || canView('documentrevisionkpis') || canView('ecrkpis')) && (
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
                            {canView('kpis') && (
                              <button 
                                className={`nav-item ${activeTab === 'kpis' ? 'active' : ''}`}
                                onClick={() => setActiveTab('kpis')}
                              >
                                <TrendingUp size={14} className="nav-icon-svg" />
                                <span className="nav-label">Project KPIs</span>
                              </button>
                            )}
                            {canView('rfikpis') && (
                              <button 
                                className={`nav-item ${activeTab === 'rfikpis' ? 'active' : ''}`}
                                onClick={() => setActiveTab('rfikpis')}
                              >
                                <TrendingUp size={14} className="nav-icon-svg" />
                                <span className="nav-label">RFI KPIs</span>
                              </button>
                            )}
                            {canView('submittalkpis') && (
                              <button 
                                className={`nav-item ${activeTab === 'submittalkpis' ? 'active' : ''}`}
                                onClick={() => setActiveTab('submittalkpis')}
                              >
                                <TrendingUp size={14} className="nav-icon-svg" />
                                <span className="nav-label">Submittal KPIs</span>
                              </button>
                            )}
                            {canView('letterkpis') && (
                              <button 
                                className={`nav-item ${activeTab === 'letterkpis' ? 'active' : ''}`}
                                onClick={() => setActiveTab('letterkpis')}
                              >
                                <TrendingUp size={14} className="nav-icon-svg" />
                                <span className="nav-label">Letter KPIs</span>
                              </button>
                            )}
                            {canView('documentrevisionkpis') && (
                              <button 
                                className={`nav-item ${activeTab === 'documentrevisionkpis' ? 'active' : ''}`}
                                onClick={() => setActiveTab('documentrevisionkpis')}
                              >
                                <TrendingUp size={14} className="nav-icon-svg" />
                                <span className="nav-label">Document Revision KPIs</span>
                              </button>
                            )}
                            {canView('ecrkpis') && (
                              <button 
                                className={`nav-item ${activeTab === 'ecrkpis' ? 'active' : ''}`}
                                onClick={() => setActiveTab('ecrkpis')}
                              >
                                <TrendingUp size={14} className="nav-icon-svg" />
                                <span className="nav-label">ECR KPIs</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Project Setup Section */}
                    {(canView('tasktypemgmt') || canView('wbs') || canView('groups') || canView('functions') || canView('submittalstatuses') || canView('submittaltype') || canView('designreviewtypes') || canView('letterstatusmgmt')) && (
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
                            {canView('tasktypemgmt') && (
                              <button 
                                className={`nav-item ${activeTab === 'tasktypemgmt' ? 'active' : ''}`}
                                onClick={() => setActiveTab('tasktypemgmt')}
                              >
                                <span className="e-icons e-check nav-sf-icon"></span>
                                <span className="nav-label">Task Types</span>
                              </button>
                            )}
                            {canView('wbs') && (
                              <button 
                                className={`nav-item ${activeTab === 'wbs' ? 'active' : ''}`}
                                onClick={() => setActiveTab('wbs')}
                              >
                                <Network size={14} className="nav-icon-svg" />
                                <span className="nav-label">WBS Items</span>
                              </button>
                            )}
                            {canView('groups') && (
                              <button 
                                className={`nav-item ${activeTab === 'groups' ? 'active' : ''}`}
                                onClick={() => setActiveTab('groups')}
                              >
                                <span className="e-icons e-grid-view nav-sf-icon"></span>
                                <span className="nav-label">Groups</span>
                              </button>
                            )}
                            {canView('functions') && (
                              <button 
                                className={`nav-item ${activeTab === 'functions' ? 'active' : ''}`}
                                onClick={() => setActiveTab('functions')}
                              >
                                <span className="e-icons e-people nav-sf-icon"></span>
                                <span className="nav-label">Functions</span>
                              </button>
                            )}
                            {canView('submittalstatuses') && (
                              <button 
                                className={`nav-item ${activeTab === 'submittalstatuses' ? 'active' : ''}`}
                                onClick={() => setActiveTab('submittalstatuses')}
                              >
                                <span className="e-icons e-undo nav-sf-icon"></span>
                                <span className="nav-label">Submittal Return Status</span>
                              </button>
                            )}
                            {canView('submittaltype') && (
                              <button 
                                className={`nav-item ${activeTab === 'submittaltype' ? 'active' : ''}`}
                                onClick={() => setActiveTab('submittaltype')}
                              >
                                <span className="e-icons e-list-unordered nav-sf-icon"></span>
                                <span className="nav-label">Submittal Type</span>
                              </button>
                            )}
                            {canView('designreviewtypes') && (
                              <button 
                                className={`nav-item ${activeTab === 'designreviewtypes' ? 'active' : ''}`}
                                onClick={() => setActiveTab('designreviewtypes')}
                              >
                                <span className="e-icons e-list-unordered nav-sf-icon"></span>
                                <span className="nav-label">Design Review Types</span>
                              </button>
                            )}
                            {canView('letterstatusmgmt') && (
                              <button 
                                className={`nav-item ${activeTab === 'letterstatusmgmt' ? 'active' : ''}`}
                                onClick={() => setActiveTab('letterstatusmgmt')}
                              >
                                <span className="e-icons e-circle-check nav-sf-icon"></span>
                                <span className="nav-label">Letter Status</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Divider before System Management */}
                    {(canView('projects') || canView('documenttype') || canView('producttype') || canView('submittalstatusmgmt') || canView('documentstatusmgmt') || canView('ecrstatusmgmt')) && (
                      <div className="sidebar-divider system-divider"></div>
                    )}

                    {/* System Management Section */}
                    {(canView('projects') || canView('documenttype') || canView('producttype') || canView('submittalstatusmgmt') || canView('documentstatusmgmt') || canView('ecrstatusmgmt')) && (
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
                            {canView('projects') && (
                              <button 
                                className={`nav-item ${activeTab === 'projects' ? 'active' : ''}`}
                                onClick={() => setActiveTab('projects')}
                              >
                                <span className="e-icons e-folder nav-sf-icon"></span>
                                <span className="nav-label">Projects</span>
                              </button>
                            )}
                            {canView('documenttype') && (
                              <button 
                                className={`nav-item ${activeTab === 'documenttype' ? 'active' : ''}`}
                                onClick={() => setActiveTab('documenttype')}
                              >
                                <span className="e-icons e-copy nav-sf-icon"></span>
                                <span className="nav-label">Document Type</span>
                              </button>
                            )}
                            {canView('producttype') && (
                              <button 
                                className={`nav-item ${activeTab === 'producttype' ? 'active' : ''}`}
                                onClick={() => setActiveTab('producttype')}
                              >
                                <span className="e-icons e-settings nav-sf-icon"></span>
                                <span className="nav-label">Product Type</span>
                              </button>
                            )}
                            {canView('submittalstatusmgmt') && (
                              <button 
                                className={`nav-item ${activeTab === 'submittalstatusmgmt' ? 'active' : ''}`}
                                onClick={() => setActiveTab('submittalstatusmgmt')}
                              >
                                <span className="e-icons e-circle-check nav-sf-icon"></span>
                                <span className="nav-label">Submittal Status</span>
                              </button>
                            )}
                            {canView('documentstatusmgmt') && (
                              <button 
                                className={`nav-item ${activeTab === 'documentstatusmgmt' ? 'active' : ''}`}
                                onClick={() => setActiveTab('documentstatusmgmt')}
                              >
                                <span className="e-icons e-circle-check nav-sf-icon"></span>
                                <span className="nav-label">Document Status</span>
                              </button>
                            )}
                            {canView('ecrstatusmgmt') && (
                              <button 
                                className={`nav-item ${activeTab === 'ecrstatusmgmt' ? 'active' : ''}`}
                                onClick={() => setActiveTab('ecrstatusmgmt')}
                              >
                                <span className="e-icons e-circle-check nav-sf-icon"></span>
                                <span className="nav-label">ECR Status</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Company Management Section */}
                    {(canView('companies') || canView('members')) && (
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
                            {canView('companies') && (
                              <button 
                                className={`nav-item ${activeTab === 'companies' ? 'active' : ''}`}
                                onClick={() => setActiveTab('companies')}
                              >
                                <span className="e-icons e-organisation-chart nav-sf-icon"></span>
                                <span className="nav-label">Companies</span>
                              </button>
                            )}
                            {canView('members') && (
                              <button 
                                className={`nav-item ${activeTab === 'members' ? 'active' : ''}`}
                                onClick={() => setActiveTab('members')}
                              >
                                <span className="e-icons e-people nav-sf-icon"></span>
                                <span className="nav-label">Members</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Monitoring Section */}
                    {canView('systemmonitor') && (
                      <div className="nav-dropdown-section">
                        <button 
                          className="nav-dropdown-header"
                          onClick={() => toggleSection('monitoring')}
                        >
                          <span className={`e-icons ${expandedSections.monitoring ? 'e-chevron-down' : 'e-chevron-right'} nav-dropdown-sf-icon`}></span>
                          <span className="nav-dropdown-title">Monitoring</span>
                        </button>
                        {expandedSections.monitoring && (
                          <div className="nav-dropdown-items">
                            <button 
                              className={`nav-item ${activeTab === 'systemmonitor' ? 'active' : ''}`}
                              onClick={() => setActiveTab('systemmonitor')}
                            >
                              <Activity size={14} className="nav-icon-svg" />
                              <span className="nav-label">System Status</span>
                            </button>
                          </div>
                        )}
                      </div>
                    )}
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
                  {activeTab === 'letters' && 'Letters'}
                  {activeTab === 'letterstatusmgmt' && 'Letter Status'}
                  {activeTab === 'submittals' && 'Submittals'}
                  {activeTab === 'schedule' && 'Engineering Schedule'}
                  {activeTab === 'actualHours' && 'Time Control'}
                  {activeTab === 'capacity' && 'Obsolete'}
                  {activeTab === 'scheduleUnified' && 'Unified Schedule'}
                  {activeTab === 'engineeringCapacity' && 'Engineering Capacity'}
                  {activeTab === 'kpis' && 'Project KPIs'}
                  {activeTab === 'rfikpis' && 'RFI KPIs'}
                  {activeTab === 'submittalkpis' && 'Submittal KPIs'}
                  {activeTab === 'letterkpis' && 'Letter KPIs'}
                  {activeTab === 'documentrevisionkpis' && 'Document Revision KPIs'}
                  {activeTab === 'ecrkpis' && 'ECR KPIs'}
                  {activeTab === 'submittalstatuses' && 'Submittal Return Status'}
                  {activeTab === 'tasks' && 'Engineering Budget'}
                  {activeTab === 'mytasks' && 'My Tasks'}
                  {activeTab === 'ecr' && 'Engineering Change Requests'}
                  {activeTab === 'designreviews' && 'Design Reviews'}
                  {activeTab === 'designreviewtypes' && 'Design Review Types'}
                  {activeTab === 'projects' && 'Projects'}
                  {activeTab === 'documenttype' && 'Document Type'}
                  {activeTab === 'tasktypemgmt' && 'Task Type'}
                  {activeTab === 'contracts' && 'Contract Sections'}
                  {activeTab === 'wbs' && 'WBS Items'}
                  {activeTab === 'groups' && 'Groups'}
                  {activeTab === 'functions' && 'Functions'}
                  {activeTab === 'producttype' && 'Product Type'}
                  {activeTab === 'submittaltype' && 'Submittal Type'}
                  {activeTab === 'submittalstatusmgmt' && 'Submittal Status'}
                  {activeTab === 'documentstatusmgmt' && 'Document Status'}
                  {activeTab === 'ecrstatusmgmt' && 'ECR Status'}
                  {activeTab === 'companies' && 'Companies'}
                  {activeTab === 'members' && 'Members'}
                  {activeTab === 'users' && 'Users (Legacy)'}
                  {activeTab === 'usercontrol' && 'User Control (Legacy)'}
                  {activeTab === 'systemmonitor' && 'System Status'}
                  {activeTab === 'pdfviewer' && 'PDF Viewer'}
                </h1>
          </div>
          <div className="content-body">
            {!canView(activeTab) ? (
              <div style={{ padding: '2rem', color: '#666' }}>{meLoading ? 'Loading permissions...' : 'You do not have access to this section.'}</div>
            ) : (
              <>
            {activeTab === 'documents' && <Documents projectId={selectedProject} documentNumberPrefix={selectedProjectData?.DocumentNumberPrefix} documentUrlParams={documentUrlParams} onClearDocumentUrlParams={() => setDocumentUrlParams(null)} onNavigateToEcr={handleNavigateToEcr} onOpenPdfViewer={handleOpenPdfViewer} />}
            {activeTab === 'pdfviewer' && <PDFViewer documentId={pdfViewerDocId} documentTitle={pdfViewerDocTitle} onBack={() => setActiveTab('documents')} />}
            {activeTab === 'rfis' && <RFI key={selectedProject} projectId={selectedProject} currentMemberId={meData?.member?.Id} isAccountAdmin={isAccountAdmin} hasRfisAdmin={moduleAccess?.rfis === 'admin'} initialRfiId={initialRfiId} rfiUrlParams={rfiUrlParams} onRfiOpened={() => setInitialRfiId(null)} onRfiUrlParamsConsumed={() => {
              setRfiUrlParams(null);
              if (typeof window !== 'undefined' && window.history.replaceState) {
                const u = new URL(window.location.href);
                u.searchParams.delete('rfiId');
                u.searchParams.delete('workflowId');
                u.searchParams.delete('workflowStepId');
                u.searchParams.delete('showRejection');
                window.history.replaceState({}, '', u.pathname + u.search);
              }
            }} />}
            {activeTab === 'letters' && <Letters key={selectedProject} selectedProject={selectedProjectData} />}
            {activeTab === 'letterstatusmgmt' && <LetterStatusMgmt />}
            {activeTab === 'submittals' && <Submittals projectId={selectedProject} initialSubmittalId={initialSubmittalId} onSubmittalOpened={() => setInitialSubmittalId(null)} />}
            {activeTab === 'schedule' && <Schedule projectId={selectedProject} />}
            {activeTab === 'actualHours' && <ActualHours projectId={selectedProject} />}
            {activeTab === 'capacity' && <Capacity projectId={selectedProject} />}
            {activeTab === 'scheduleUnified' && <ScheduleUnified projectId={selectedProject} project={selectedProjectData} />}
            {activeTab === 'engineeringCapacity' && <EngineeringCapacity projectId={selectedProject} />}
            {activeTab === 'kpis' && <KPIs />}
            {activeTab === 'rfikpis' && <RFIKPIs projectId={selectedProject} />}
            {activeTab === 'submittalkpis' && <SubmittalKPIs projectId={selectedProject} />}
            {activeTab === 'letterkpis' && <LetterKPIs projectId={selectedProject} />}
            {activeTab === 'documentrevisionkpis' && <DocumentRevisionKPIs projectId={selectedProject} />}
            {activeTab === 'ecrkpis' && <ECRKPIs projectId={selectedProject} onOpenEcr={handleOpenEcrFromKpis} />}
            {activeTab === 'submittalstatuses' && <SubmittalStatuses key={selectedProject} projectId={selectedProject} />}
            {activeTab === 'tasks' && <Tasks projectId={selectedProject} />}
            {activeTab === 'mytasks' && <ActionItemsList onNavigateToEntity={(entityType, entityId, projectId, options) => {
              if (projectId && projectId !== selectedProject) setSelectedProject(projectId);
              if (entityType === 'ECR') {
                setEcrFilterDocId(null);
                setEcrAutoEditId(entityId);
                setActiveTab('ecr');
              } else if (entityType === 'Document') {
                setActiveTab('documents');
                setDocumentUrlParams({ approveDoc: entityId, showRejection: options?.showRejection, workflowId: options?.workflowId, workflowStepId: options?.workflowStepId });
                if (typeof window !== 'undefined' && window.history.replaceState) {
                  const u = new URL(window.location.href);
                  u.searchParams.set('approveDoc', String(entityId));
                  if (options?.showRejection) u.searchParams.set('showRejection', '1');
                  if (options?.workflowId) u.searchParams.set('workflowId', String(options.workflowId));
                  if (options?.workflowStepId) u.searchParams.set('workflowStepId', String(options.workflowStepId));
                  window.history.replaceState({}, '', u.pathname + u.search);
                }
              } else if (entityType === 'RFI') {
                setInitialRfiId(entityId);
                setRfiUrlParams(options?.workflowId || options?.workflowStepId ? {
                  rfiId: entityId,
                  workflowId: options?.workflowId || null,
                  workflowStepId: options?.workflowStepId || null,
                  showRejection: options?.showRejection || false,
                } : null);
                setActiveTab('rfis');
                if (options?.workflowId || options?.workflowStepId) {
                  if (typeof window !== 'undefined' && window.history.replaceState) {
                    const u = new URL(window.location.href);
                    u.searchParams.set('rfiId', String(entityId));
                    if (options?.workflowId) u.searchParams.set('workflowId', String(options.workflowId));
                    if (options?.workflowStepId) u.searchParams.set('workflowStepId', String(options.workflowStepId));
                    if (options?.showRejection) u.searchParams.set('showRejection', '1');
                    window.history.replaceState({}, '', u.pathname + u.search);
                  }
                }
              } else if (entityType === 'Submittal') {
                setInitialSubmittalId(entityId);
                setActiveTab('submittals');
              } else if (entityType === 'DesignReview') {
                setActiveTab('designreviews');
              }
            }} />}
            {activeTab === 'ecr' && <EngineeringChangeRequest projectId={selectedProject} filterDocId={ecrFilterDocId} autoEditEcrId={ecrAutoEditId} onClearFilter={handleClearEcrFilter} onAutoEditConsumed={handleEcrAutoEditConsumed} />}
            {activeTab === 'designreviews' && <DesignReviews key={selectedProject} projectId={selectedProject} />}
            {activeTab === 'designreviewtypes' && <DesignReviewTypes key={selectedProject} projectId={selectedProject} />}
            {activeTab === 'projects' && <Projects />}
            {activeTab === 'documenttype' && <DocumentType />}
            {activeTab === 'tasktypemgmt' && <TaskTypeMgmt projectId={selectedProject} />}
            {activeTab === 'contracts' && <ContractSections key={selectedProject} projectId={selectedProject} />}
            {activeTab === 'wbs' && <WBS projectId={selectedProject} />}
            {activeTab === 'groups' && <Groups projectId={selectedProject} />}
            {activeTab === 'functions' && <Functions key={selectedProject} projectId={selectedProject} />}
            {activeTab === 'producttype' && <ProductType />}
            {activeTab === 'submittaltype' && <SubmittalType key={selectedProject} projectId={selectedProject} />}
            {activeTab === 'submittalstatusmgmt' && <SubmittalStatusMgmt />}
            {activeTab === 'documentstatusmgmt' && <DocumentStatusMgmt />}
            {activeTab === 'ecrstatusmgmt' && <EcrStatusMgmt />}
            {activeTab === 'companies' && <CompanyManagement />}
            {activeTab === 'members' && <Members projectId={selectedProject} />}
            {activeTab === 'systemmonitor' && <SystemMonitor />}
              </>
            )}
          </div>
        </div>
      </div>
      </div>
      </TimeControlFilterProvider>
      </SubscriptionGate>
      </AuthenticatedTemplate>
    </MsalProvider>
  );
}

export default App;
