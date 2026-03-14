import React, { useRef, useState, useEffect, useCallback } from 'react';
import {
  GridComponent, ColumnsDirective, ColumnDirective,
  Sort, Inject, Toolbar, Filter, Edit, Resize, Selection, Group,
} from '@syncfusion/ej2-react-grids';
import { DropDownList } from '@syncfusion/ej2-dropdowns';
import API_BASE_URL from '../config/api';
import { getAuthHeaders } from '../utils/auth';
import { safeParseJson } from '../utils/fetchHelpers';
import DesignReviewViewerModal from './DesignReviewViewerModal';
import DesignReviewChecklistTemplatesMgmt from './DesignReviewChecklistTemplatesMgmt';
import { ChevronDown, ChevronRight, Search, X, UserPlus, FileText, CheckCircle, XCircle, MinusCircle } from 'lucide-react';
import './DesignReviews.css';

const DR_API = `${API_BASE_URL}/api/design-reviews`;
const DR_DOCS_API = `${API_BASE_URL}/api/design-review-documents`;
const DR_MEMBERS_API = `${API_BASE_URL}/api/design-review-members`;
const DR_COMMENTS_API = `${API_BASE_URL}/api/design-review-comments`;
const DR_ISSUES_API = `${API_BASE_URL}/api/design-review-issues`;
const DR_TYPES_API = `${API_BASE_URL}/api/design-review-types`;
const DR_CHECKLIST_TEMPLATES_API = `${API_BASE_URL}/api/design-review-checklist-templates`;
const DR_CHECKLIST_RESPONSES_API = `${API_BASE_URL}/api/design-review-checklist-responses`;
const UPLOAD_API = `${API_BASE_URL}/api/upload`;
const GROUPS_API = `${API_BASE_URL}/api/groups`;
const MEMBERS_API = `${API_BASE_URL}/api/members`;
const MEMBERS_ME_API = `${API_BASE_URL}/api/members/me`;

const REVIEW_LEVELS = ['Level I', 'Level II', 'Level III'];

function normalizeMembers(data) {
  if (!Array.isArray(data)) return [];
  return data.map(m => ({
    Id: m.MemberId || m.Id,
    DisplayName: m.MemberName || m.DisplayName || m.Email || m.MemberEmail || '(unknown)',
    Email: m.MemberEmail || m.Email || '',
    RoleName: m.RoleName || null,
  })).filter(m => m.Id);
}

function getInitials(name) {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

const AVATAR_COLORS = ['#1976d2', '#388e3c', '#e65100', '#7b1fa2', '#c62828', '#00838f', '#4527a0', '#2e7d32', '#d84315', '#1565c0'];
function avatarColor(id) { return AVATAR_COLORS[(id || 0) % AVATAR_COLORS.length]; }

function normalizeIssueDueDate(val) {
  if (val == null || val === '') return null;
  if (typeof val === 'string') return val.substring(0, 10);
  try {
    const d = new Date(val);
    return isNaN(d.getTime()) ? null : d.toISOString().substring(0, 10);
  } catch {
    return null;
  }
}
const STATUS_LIST = ['Draft', 'In Review', 'Closed', 'Cancelled', 'Obsolete'];
const MIN_SEARCH_CHARS = 2;

function DesignReviews({ projectId }) {
  const gridRef = useRef(null);
  const checklistGridRef = useRef(null);
  const issueGridRef = useRef(null);
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [initialLoadDone, setInitialLoadDone] = useState(false);
  const [error, setError] = useState(null);
  const [notification, setNotification] = useState(null);
  const [isEditing, setIsEditing] = useState(false);

  // Modal state
  const [showModal, setShowModal] = useState(false);
  const [selectedReview, setSelectedReview] = useState(null);
  const [modalTab, setModalTab] = useState('details');
  const [modalExpanded, setModalExpanded] = useState(false);

  // Modal data
  const [reviewDocs, setReviewDocs] = useState([]);
  const [reviewMembers, setReviewMembers] = useState([]);
  const [reviewComments, setReviewComments] = useState([]);
  const [reviewIssues, setReviewIssues] = useState([]);
  const [reviewTypes, setReviewTypes] = useState([]);
  const [projectMembers, setProjectMembers] = useState([]);
  const [currentMember, setCurrentMember] = useState(null);
  const [showObsolete, setShowObsolete] = useState(false);
  const [groups, setGroups] = useState([]);
  const [checklistTemplates, setChecklistTemplates] = useState([]);
  const [checklistData, setChecklistData] = useState(null);
  const [showChecklistTemplatesMgmt, setShowChecklistTemplatesMgmt] = useState(false);
  const [checklistGroupVersion, setChecklistGroupVersion] = useState(0);
  const [groupChecklistByCategory, setGroupChecklistByCategory] = useState(true);

  // Form state for new/edit
  const [formData, setFormData] = useState({});
  const [saving, setSaving] = useState(false);
  const [newComment, setNewComment] = useState('');
  const [reviewerSearch, setReviewerSearch] = useState('');
  const [addingMemberId, setAddingMemberId] = useState(null);
  const reviewerSearchRef = useRef(null);

  // PDF viewer
  const [viewerDoc, setViewerDoc] = useState(null);
  const [historyExpandedIds, setHistoryExpandedIds] = useState(new Set());

  // Upload state
  const [uploadingDocId, setUploadingDocId] = useState(null);
  const [uploadProgress, setUploadProgress] = useState({ current: 0, total: 0 });
  const [viewLoadingDocId, setViewLoadingDocId] = useState(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [showReviewersWarningModal, setShowReviewersWarningModal] = useState(false);
  const [incompleteReviewers, setIncompleteReviewers] = useState([]);
  const fileInputRef = useRef(null);
  const replaceFileInputRef = useRef(null);
  const designOfRecordInputRef = useRef(null);
  const dropJustHandledRef = useRef(false);
  const [uploadingDesignOfRecord, setUploadingDesignOfRecord] = useState(false);

  const showNotification = (msg, type = 'error') => {
    setNotification({ message: msg, type });
    setTimeout(() => setNotification(null), 6000);
  };

  const fetchReviews = useCallback(async () => {
    if (!projectId) return;
    try {
      setLoading(true);
      setError(null);
      const res = await fetch(`${DR_API}?projectId=${projectId}`, { headers: await getAuthHeaders() });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setReviews(await res.json());
      if (!initialLoadDone) setInitialLoadDone(true);
      setTimeout(() => { if (gridRef.current) gridRef.current.refresh(); }, 50);
    } catch (err) {
      setError(err.message);
      if (!initialLoadDone) setInitialLoadDone(true);
    } finally {
      setLoading(false);
    }
  }, [projectId, initialLoadDone]);

  const fetchReviewTypes = useCallback(async () => {
    if (!projectId) return;
    try {
      const res = await fetch(`${DR_TYPES_API}?projectId=${projectId}`, { headers: await getAuthHeaders() });
      if (res.ok) setReviewTypes(await res.json());
    } catch (_) {}
  }, [projectId]);

  const fetchGroups = useCallback(async () => {
    if (!projectId) return;
    try {
      const res = await fetch(`${GROUPS_API}?projectId=${projectId}`, { headers: await getAuthHeaders() });
      if (res.ok) setGroups(await res.json());
    } catch (_) {}
  }, [projectId]);

  const fetchCurrentMember = useCallback(async () => {
    try {
      const res = await fetch(MEMBERS_ME_API, { headers: await getAuthHeaders() });
      if (res.ok) setCurrentMember(await res.json());
    } catch (_) {}
  }, []);

  const fetchChecklistTemplates = useCallback(async () => {
    if (!projectId) return;
    try {
      const res = await fetch(`${DR_CHECKLIST_TEMPLATES_API}?projectId=${projectId}`, { headers: await getAuthHeaders() });
      if (res.ok) setChecklistTemplates(await safeParseJson(res) || []);
    } catch (_) {}
  }, [projectId]);

  const loadChecklistData = useCallback(async (reviewId) => {
    if (!reviewId) return;
    try {
      const res = await fetch(`${DR_CHECKLIST_RESPONSES_API}/by-review/${reviewId}`, { headers: await getAuthHeaders() });
      if (res.ok) setChecklistData(await safeParseJson(res));
      else setChecklistData(null);
    } catch (_) {
      setChecklistData(null);
    }
  }, []);

  useEffect(() => {
    fetchReviews();
    fetchReviewTypes();
    fetchGroups();
    fetchCurrentMember();
    fetchChecklistTemplates();
  }, [fetchReviews, fetchReviewTypes, fetchGroups, fetchCurrentMember, fetchChecklistTemplates]);

  useEffect(() => {
    const interval = setInterval(() => { if (!isEditing && !showModal) fetchReviews(); }, 30000);
    return () => clearInterval(interval);
  }, [fetchReviews, isEditing, showModal]);

  // Fetch modal data when a review is selected
  const loadReviewDetails = useCallback(async (reviewId) => {
    try {
      const headers = await getAuthHeaders();
      const [reviewRes, docsRes, membersRes, commentsRes, issuesRes, pmRes] = await Promise.all([
        fetch(`${DR_API}/${reviewId}`, { headers }),
        fetch(`${DR_DOCS_API}/by-review/${reviewId}`, { headers }),
        fetch(`${DR_MEMBERS_API}/by-review/${reviewId}`, { headers }),
        fetch(`${DR_COMMENTS_API}/by-review/${reviewId}`, { headers }),
        fetch(`${DR_ISSUES_API}/by-review/${reviewId}`, { headers }),
        fetch(`${MEMBERS_API}/by-project/${projectId}`, { headers }),
      ]);
      if (reviewRes.ok) {
        const fullReview = await reviewRes.json();
        setSelectedReview(prev => prev && prev.Id === reviewId ? { ...prev, ...fullReview, documents: undefined, members: undefined } : prev);
      }
      if (docsRes.ok) setReviewDocs(await docsRes.json());
      if (membersRes.ok) setReviewMembers(await membersRes.json());
      if (commentsRes.ok) setReviewComments(await commentsRes.json());
      if (issuesRes.ok) {
        const raw = await issuesRes.json();
        setReviewIssues((Array.isArray(raw) ? raw : []).map(issue => ({
          ...issue,
          DueDate: issue.DueDate != null ? (typeof issue.DueDate === 'string' ? issue.DueDate.substring(0, 10) : new Date(issue.DueDate).toISOString().substring(0, 10)) : null,
        })));
      }
      if (pmRes.ok) setProjectMembers(normalizeMembers(await pmRes.json()));
    } catch (_) {}
  }, [projectId]);

  const openReviewModal = (review) => {
    setSelectedReview(review);
    setFormData({
      Title: review.Title || '',
      Description: review.Description || '',
      ReviewTypeId: review.ReviewTypeId || '',
      ReviewLevel: review.ReviewLevel || '',
      DueDate: review.DueDate ? review.DueDate.substring(0, 10) : '',
      GroupId: review.GroupId || '',
      DesignReviewChecklistTemplateId: review.DesignReviewChecklistTemplateId || '',
    });
    setModalTab('details');
    setShowModal(true);
    loadReviewDetails(review.Id);
    setChecklistData(null);
  };

  const openNewReviewModal = () => {
    setSelectedReview(null);
    setFormData({ Title: '', Description: '', ReviewTypeId: '', ReviewLevel: '', DueDate: '', GroupId: '' });
    setReviewDocs([]);
    setReviewMembers([]);
    setReviewComments([]);
    setReviewIssues([]);
    setModalTab('details');
    setShowModal(true);
    (async () => {
      try {
        const headers = await getAuthHeaders();
        const pmRes = await fetch(`${MEMBERS_API}/by-project/${projectId}`, { headers });
        if (pmRes.ok) setProjectMembers(normalizeMembers(await pmRes.json()));
      } catch (_) {}
    })();
  };

  const closeModal = () => {
    setShowModal(false);
    setModalExpanded(false);
    setSelectedReview(null);
    fetchReviews();
  };

  const handleSaveReview = async () => {
    const missing = [];
    if (!formData.Title) missing.push('Title');
    if (!formData.GroupId) missing.push('Group');
    if (!formData.ReviewTypeId) missing.push('Review Type');
    if (!formData.ReviewLevel) missing.push('Review Level');
    if (!formData.DueDate) missing.push('Due Date');
    if (missing.length > 0) { showNotification(`Required fields: ${missing.join(', ')}`); return; }
    setSaving(true);
    try {
      const payload = {
        ProjectId: projectId,
        Title: formData.Title,
        Description: formData.Description,
        ReviewTypeId: formData.ReviewTypeId || null,
        ReviewLevel: formData.ReviewLevel || null,
        DueDate: formData.DueDate || null,
        GroupId: formData.GroupId || null,
        DesignReviewChecklistTemplateId: formData.DesignReviewChecklistTemplateId || null,
      };
      let res;
      if (selectedReview) {
        res = await fetch(`${DR_API}/${selectedReview.Id}`, {
          method: 'PUT', headers: await getAuthHeaders(), body: JSON.stringify(payload),
        });
      } else {
        res = await fetch(DR_API, {
          method: 'POST', headers: await getAuthHeaders(), body: JSON.stringify(payload),
        });
      }
      if (!res.ok) { const e = await res.json(); throw new Error(e.error || 'Save failed'); }
      const saved = await res.json();
      showNotification(selectedReview ? 'Review updated' : 'Review created', 'success');
      setSelectedReview(saved);
      loadReviewDetails(saved.Id);
      if (modalTab === 'checklist') loadChecklistData(saved.Id);
    } catch (err) {
      showNotification(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleChecklistTemplateChange = async (templateId) => {
    if (!selectedReview) return;
    setSaving(true);
    try {
      const payload = {
        GroupId: formData.GroupId || null,
        ReviewTypeId: formData.ReviewTypeId || null,
        ReviewLevel: formData.ReviewLevel || null,
        Title: formData.Title,
        Description: formData.Description || null,
        DueDate: formData.DueDate || null,
        DesignReviewChecklistTemplateId: templateId || null,
      };
      const res = await fetch(`${DR_API}/${selectedReview.Id}`, {
        method: 'PUT', headers: await getAuthHeaders(),
        body: JSON.stringify(payload),
      });
      if (!res.ok) { const e = await safeParseJson(res) || {}; throw new Error(e.error || 'Failed'); }
      setFormData(prev => ({ ...prev, DesignReviewChecklistTemplateId: templateId || '' }));
      setSelectedReview(prev => prev ? { ...prev, DesignReviewChecklistTemplateId: templateId || null } : prev);
      loadReviewDetails(selectedReview.Id);
      loadChecklistData(selectedReview.Id);
      fetchChecklistTemplates();
      showNotification('Checklist template assigned', 'success');
    } catch (err) {
      showNotification(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleChecklistItemUpdate = async (templateItemId, updates) => {
    if (!selectedReview) return;
    if (updates.status === 0 && (!updates.comments || !String(updates.comments).trim())) {
      showNotification('Remark is required when item fails.');
      return;
    }
    try {
      const res = await fetch(`${DR_CHECKLIST_RESPONSES_API}/by-review/${selectedReview.Id}/item/${templateItemId}`, {
        method: 'PUT', headers: await getAuthHeaders(),
        body: JSON.stringify(updates),
      });
      if (!res.ok) { const e = await safeParseJson(res) || {}; throw new Error(e.error || 'Failed'); }
      const updated = await safeParseJson(res);
      setChecklistData(prev => {
        if (!prev) return prev;
        return {
          ...prev,
          items: prev.items.map(it =>
            it.templateItemId === templateItemId
              ? { ...it, ...updated }
              : it
          ),
        };
      });
      if (updated.createdIssue || (updated.clearedIssues && updated.clearedIssues.length > 0)) {
        if (updated.createdIssue) {
          showNotification(`Issue #${updated.createdIssue.issueNumber} created from failed checklist item`, 'success');
        } else {
          const clearedCount = updated.clearedIssues.length;
          showNotification(
            clearedCount === 1
              ? 'Linked issue removed after checklist status changed from Fail.'
              : `${clearedCount} linked issues removed after checklist status changed from Fail.`,
            'success'
          );
        }
        loadReviewDetails(selectedReview.Id);
      }
    } catch (err) {
      showNotification(err.message);
    }
  };

  const handleChecklistCustomItemUpdate = async (customItemId, updates) => {
    if (!selectedReview) return;
    if (updates.status === 0 && (!updates.comments || !String(updates.comments).trim())) {
      showNotification('Remark is required when item fails.');
      return;
    }
    try {
      const res = await fetch(`${DR_CHECKLIST_RESPONSES_API}/by-review/${selectedReview.Id}/custom-items/${customItemId}`, {
        method: 'PUT', headers: await getAuthHeaders(),
        body: JSON.stringify(updates),
      });
      if (!res.ok) { const e = await safeParseJson(res) || {}; throw new Error(e.error || 'Failed'); }
      const updated = await safeParseJson(res);
      setChecklistData(prev => {
        if (!prev) return prev;
        return {
          ...prev,
          items: prev.items.map(it =>
            it.customItemId === customItemId
              ? { ...it, ...updated }
              : it
          ),
        };
      });
      if (updated.createdIssue || (updated.clearedIssues && updated.clearedIssues.length > 0)) {
        if (updated.createdIssue) {
          showNotification(`Issue #${updated.createdIssue.issueNumber} created from failed checklist item`, 'success');
        } else {
          const clearedCount = updated.clearedIssues.length;
          showNotification(
            clearedCount === 1
              ? 'Linked issue removed after checklist status changed from Fail.'
              : `${clearedCount} linked issues removed after checklist status changed from Fail.`,
            'success'
          );
        }
        loadReviewDetails(selectedReview.Id);
      }
    } catch (err) {
      showNotification(err.message);
    }
  };

  const handleChecklistToolbarClick = (args) => {
    const grid = checklistGridRef.current;
    if (args.item.id === 'checklistAddRow') {
      handleAddChecklistCustomItem();
    } else if (args.item.id === 'checklistDeleteRow') {
      if (!grid) return;
      const selected = grid.getSelectedRecords();
      if (!selected || selected.length === 0) {
        showNotification('Select rows to delete.');
        return;
      }
      const customRows = selected.filter(r => r.isCustom);
      if (customRows.length === 0) {
        showNotification('Only custom rows can be deleted. Template items cannot be removed.');
        return;
      }
      if (!window.confirm(`Delete ${customRows.length} custom row(s)?`)) return;
      customRows.forEach(r => {
        handleDeleteChecklistCustomItem(r.customItemId, true);
      });
    } else if (args.item.id === 'checklistClear') {
      handleClearChecklist();
    }
  };

  const handleChecklistActionBegin = (args) => {
    if (args.requestType === 'save') {
      args.cancel = true;
      const d = args.data;
      if (!d || !selectedReview) return;
      (async () => {
        try {
          const headers = await getAuthHeaders();
          let data;
          if (d.isCustom) {
            const res = await fetch(`${DR_CHECKLIST_RESPONSES_API}/by-review/${selectedReview.Id}/custom-items/${d.customItemId}`, {
              method: 'PUT',
              headers,
              body: JSON.stringify({
                category: (d.category ?? '').toString().trim() || null,
                itemText: (d.itemText ?? '').toString().trim() || 'New item',
                comments: (d.comments ?? '').toString().trim() || null,
                status: d.status,
              }),
            });
            data = await safeParseJson(res);
            if (!res.ok) throw new Error((data && data.error) || 'Failed');
            setChecklistData(prev => prev ? { ...prev, items: prev.items.map(it => it.customItemId === d.customItemId ? { ...it, ...data, category: d.category, itemText: (d.itemText ?? '').toString().trim() || 'New item', comments: (d.comments ?? '').toString().trim() || '' } : it) } : prev);
            setChecklistGroupVersion(v => v + 1);
          } else {
            const res = await fetch(`${DR_CHECKLIST_RESPONSES_API}/by-review/${selectedReview.Id}/item/${d.templateItemId}`, {
              method: 'PUT',
              headers,
              body: JSON.stringify({ status: d.status, comments: (d.comments ?? '').toString().trim() || null }),
            });
            data = await safeParseJson(res);
            if (!res.ok) throw new Error((data && data.error) || 'Failed');
            setChecklistData(prev => prev ? { ...prev, items: prev.items.map(it => it.templateItemId === d.templateItemId ? { ...it, ...data } : it) } : prev);
          }
          checklistGridRef.current?.closeEdit();
          if (data?.createdIssue || (data?.clearedIssues && data.clearedIssues.length > 0)) {
            if (data.createdIssue) {
              showNotification(`Issue #${data.createdIssue.issueNumber} created from failed checklist item`, 'success');
            } else {
              const clearedCount = data.clearedIssues.length;
              showNotification(
                clearedCount === 1
                  ? 'Linked issue removed after checklist status changed from Fail.'
                  : `${clearedCount} linked issues removed after checklist status changed from Fail.`,
                'success'
              );
            }
            loadReviewDetails(selectedReview.Id);
          } else {
            showNotification('Changes saved', 'success');
          }
        } catch (err) {
          showNotification(err.message || 'Failed to save', 'error');
        }
      })();
    }
    if (args.requestType === 'beginEdit' && !isEditable) {
      args.cancel = true;
    }
  };

  const handleAddChecklistCustomItem = async () => {
    if (!selectedReview || !checklistData?.templateId) return;
    try {
      const res = await fetch(`${DR_CHECKLIST_RESPONSES_API}/by-review/${selectedReview.Id}/custom-items`, {
        method: 'POST',
        headers: await getAuthHeaders(),
        body: JSON.stringify({ itemText: 'New item' }),
      });
      if (!res.ok) { const e = await safeParseJson(res) || {}; throw new Error(e.error || 'Failed'); }
      const created = await safeParseJson(res);
      setChecklistData(prev => prev ? { ...prev, items: [...(prev.items || []), created] } : prev);
      showNotification('Row added', 'success');
    } catch (err) {
      showNotification(err.message);
    }
  };

  const handleClearChecklist = async () => {
    if (!selectedReview || !window.confirm('Clear all checklist items and unassign the template? You will be able to load a different template.')) return;
    setSaving(true);
    try {
      const res = await fetch(`${DR_CHECKLIST_RESPONSES_API}/by-review/${selectedReview.Id}/clear`, {
        method: 'POST', headers: await getAuthHeaders(),
      });
      if (!res.ok) { const e = await safeParseJson(res) || {}; throw new Error(e.error || 'Failed'); }
      setFormData(prev => ({ ...prev, DesignReviewChecklistTemplateId: '' }));
      setSelectedReview(prev => prev ? { ...prev, DesignReviewChecklistTemplateId: null } : prev);
      setChecklistData(null);
      loadReviewDetails(selectedReview.Id);
      fetchChecklistTemplates();
      showNotification('Checklist cleared. You can now select a different template.', 'success');
    } catch (err) {
      showNotification(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteChecklistCustomItem = async (customItemId, skipConfirm) => {
    if (!selectedReview || (!skipConfirm && !window.confirm('Delete this row?'))) return;
    try {
      const res = await fetch(`${DR_CHECKLIST_RESPONSES_API}/by-review/${selectedReview.Id}/custom-items/${customItemId}`, {
        method: 'DELETE',
        headers: await getAuthHeaders(),
      });
      if (!res.ok) { const e = await safeParseJson(res) || {}; throw new Error(e.error || 'Failed'); }
      setChecklistData(prev => prev ? { ...prev, items: prev.items.filter(it => it.customItemId !== customItemId) } : prev);
      showNotification('Row deleted', 'success');
    } catch (err) {
      showNotification(err.message);
    }
  };

  const handleNewRevision = async () => {
    if (!selectedReview || !canCreateNewRevision) return;
    const notCompleted = reviewMembers.filter(m => m.Status !== 'Completed');
    if (notCompleted.length > 0) {
      setIncompleteReviewers(notCompleted.map(m => m.DisplayName || m.Email || 'Unknown'));
      setShowReviewersWarningModal(true);
      return;
    }
    if (!window.confirm('Create a new revision? The current review will be marked Obsolete and open issues will be copied to the new revision.')) return;
    performNewRevision();
  };

  const performNewRevision = async () => {
    if (!selectedReview) return;
    setSaving(true);
    try {
      const res = await fetch(`${DR_API}/${selectedReview.Id}/new-revision`, {
        method: 'POST', headers: await getAuthHeaders(),
      });
      if (!res.ok) { const e = await res.json(); throw new Error(e.error || 'Failed'); }
      const newReview = await res.json();
      showNotification('New revision created', 'success');
      setSelectedReview(newReview);
      loadReviewDetails(newReview.Id);
      fetchReviews();
      setShowReviewersWarningModal(false);
    } catch (err) {
      showNotification(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRevision = async () => {
    if (!selectedReview || !canDeleteRevision) return;
    if (!window.confirm('Delete this revision? This cannot be undone.')) return;
    setSaving(true);
    try {
      const res = await fetch(`${DR_API}/${selectedReview.Id}`, {
        method: 'DELETE', headers: await getAuthHeaders(),
      });
      if (!res.ok) { const e = await res.json(); throw new Error(e.error || 'Failed'); }
      showNotification('Revision deleted', 'success');
      closeModal();
      fetchReviews();
    } catch (err) {
      showNotification(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleLifecycleAction = async (action) => {
    if (!selectedReview) return;
    if (action === 'start' && (!reviewMembers || reviewMembers.length === 0)) {
      showNotification('A review cannot start without reviewers. Please add at least one reviewer in the Reviewers tab.');
      return;
    }
    if (action === 'close' && selectedReview.DesignReviewChecklistTemplateId) {
      try {
        const chRes = await fetch(`${DR_CHECKLIST_RESPONSES_API}/by-review/${selectedReview.Id}`, { headers: await getAuthHeaders() });
        if (chRes.ok) {
          const ch = await chRes.json();
          const items = ch.items || [];
          if (items.length > 0) {
            const pending = items.some(it => it.status !== 0 && it.status !== 1 && it.status !== 2);
            if (pending) {
              showNotification('Cannot close review: all checklist items must have a Pass, Fail, or N/A status.');
              return;
            }
          }
        }
      } catch (_) {}
    }
    setSaving(true);
    try {
      const res = await fetch(`${DR_API}/${selectedReview.Id}/${action}`, {
        method: 'POST', headers: await getAuthHeaders(),
      });
      if (!res.ok) { const e = await res.json(); throw new Error(e.error || `${action} failed`); }
      const updated = await res.json();
      showNotification(`Review ${action === 'start' ? 'started' : action === 'close' ? 'closed' : 'cancelled'}`, 'success');
      setSelectedReview(updated.review || { ...selectedReview, Status: updated.status || (action === 'start' ? 'In Review' : action === 'close' ? 'Closed' : 'Cancelled') });
      loadReviewDetails(selectedReview.Id);
    } catch (err) {
      showNotification(err.message);
    } finally {
      setSaving(false);
    }
  };

  // Document management (standalone uploads, no link to Documents table)
  const handleUploadDocument = (e) => {
    if (dropJustHandledRef.current || uploadProgress.total > 0) return;
    e?.preventDefault?.();
    fileInputRef.current?.click();
  };

  const uploadFiles = async (files) => {
    if (!selectedReview || !files?.length) return;
    const pdfs = Array.from(files).filter(f => f.type === 'application/pdf');
    const invalid = Array.from(files).filter(f => f.type !== 'application/pdf');
    if (invalid.length > 0) {
      showNotification('Only PDF files are allowed. Non-PDFs were skipped.', 'error');
    }
    if (pdfs.length === 0) return;
    const existingNames = new Set((reviewDocs || []).map(d => (d.FileName || '').toLowerCase()));
    const duplicates = pdfs.filter(f => existingNames.has((f.name || '').toLowerCase()));
    const toUpload = pdfs.filter(f => !existingNames.has((f.name || '').toLowerCase()));
    if (duplicates.length > 0) {
      const names = duplicates.map(f => f.name).join(', ');
      showNotification(
        duplicates.length === pdfs.length
          ? `Cannot add documents: all selected files are already in this review (${names}).`
          : `The following file(s) are already in this review and were skipped: ${names}`,
        'error'
      );
    }
    if (toUpload.length === 0) return;
    const total = toUpload.length;
    setUploadProgress({ current: 0, total });
    try {
      const headers = await getAuthHeaders();
      delete headers['Content-Type'];
      let ok = 0;
      let fail = 0;
      for (let i = 0; i < toUpload.length; i++) {
        setUploadProgress({ current: i, total });
        const file = toUpload[i];
        try {
          const fd = new FormData();
          fd.append('file', file);
          const res = await fetch(`${DR_DOCS_API}/upload/${selectedReview.Id}`, {
            method: 'POST', headers, body: fd,
          });
          if (res.ok) ok++; else fail++;
        } catch (_) { fail++; }
      }
      setUploadProgress({ current: total, total });
      if (ok > 0) {
        const msg = duplicates.length > 0
          ? `${ok} document(s) uploaded. ${duplicates.length} duplicate file(s) skipped: ${duplicates.map(f => f.name).join(', ')}`
          : ok === 1 ? 'Document uploaded' : `${ok} documents uploaded`;
        showNotification(msg, duplicates.length > 0 ? 'error' : 'success');
        loadReviewDetails(selectedReview.Id);
      }
      if (fail > 0) showNotification(`Failed to upload ${fail} file(s)`, 'error');
    } finally {
      setUploadProgress({ current: 0, total: 0 });
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleFileSelected = (e) => {
    const files = e.target.files;
    if (files?.length) uploadFiles(files);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
    if (!selectedReview || !isEditable) return;
    const files = e.dataTransfer?.files;
    if (!files?.length) return;
    dropJustHandledRef.current = true;
    setTimeout(() => { dropJustHandledRef.current = false; }, 300);
    uploadFiles(files);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (selectedReview && isEditable) setIsDragOver(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
  };

  const handleReplaceDocument = (drDocId) => {
    setUploadingDocId(drDocId);
    setTimeout(() => replaceFileInputRef.current?.click(), 50);
  };

  const handleReplaceFileSelected = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !uploadingDocId) return;
    if (file.type !== 'application/pdf') {
      showNotification('Only PDF files are allowed', 'error');
      return;
    }
    try {
      const fd = new FormData();
      fd.append('file', file);
      const headers = await getAuthHeaders();
      delete headers['Content-Type'];
      const res = await fetch(`${DR_DOCS_API}/replace/${uploadingDocId}`, {
        method: 'PUT', headers, body: fd,
      });
      if (!res.ok) { const er = await res.json(); throw new Error(er.error || 'Replace failed'); }
      showNotification('Document replaced', 'success');
      loadReviewDetails(selectedReview.Id);
    } catch (err) {
      showNotification(err.message);
    } finally {
      setUploadingDocId(null);
      if (replaceFileInputRef.current) replaceFileInputRef.current.value = '';
    }
  };

  const handleDeleteDocument = async (drDocId) => {
    if (!window.confirm('Remove this document from the review?')) return;
    try {
      const res = await fetch(`${DR_DOCS_API}/${drDocId}`, {
        method: 'DELETE', headers: await getAuthHeaders(),
      });
      if (!res.ok) { const e = await res.json(); throw new Error(e.error || 'Failed'); }
      showNotification('Document removed', 'success');
      loadReviewDetails(selectedReview.Id);
    } catch (err) {
      showNotification(err.message);
    }
  };

  const handleViewDocument = async (doc) => {
    if (viewLoadingDocId) return;
    const url = `${UPLOAD_API}/design-review-document/${selectedReview.Id}/${doc.Id}/download`;
    setViewLoadingDocId(doc.Id);
    const ac = new AbortController();
    const timeoutId = setTimeout(() => ac.abort(), 120000);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(url, { headers, signal: ac.signal });
      clearTimeout(timeoutId);
      if (!res.ok) throw new Error('Failed to load PDF');
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      window.open(objectUrl, '_blank');
    } catch (err) {
      clearTimeout(timeoutId);
      const isTimeout = err?.name === 'AbortError';
      showNotification(isTimeout ? 'Loading timed out. The file may be large.' : (err?.message || 'Failed to load PDF'));
    } finally {
      setViewLoadingDocId(null);
    }
  };

  const handleAnnotateDocument = (doc) => {
    setViewerDoc({
      drDocId: doc.Id,
      documentId: doc.Id,
      docNumber: doc.FileName,
      docTitle: doc.FileName,
      docRev: null,
      hasPdf: !!doc.PdfBlobUrl,
    });
  };

  // Design of record (PowerPoint/PDF)
  const designOfRecordDownloadUrl = `${UPLOAD_API}/design-review`;
  const allowedDoRMimes = ['application/pdf', 'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'];
  const uploadDesignOfRecordFile = async (file) => {
    if (!file || !selectedReview) return;
    if (!allowedDoRMimes.includes(file.type)) {
      showNotification('Only PDF and PowerPoint (.ppt, .pptx) files are allowed');
      return;
    }
    setUploadingDesignOfRecord(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const headers = await getAuthHeaders();
      delete headers['Content-Type'];
      const res = await fetch(`${UPLOAD_API}/design-review/${selectedReview.Id}/design-of-record/upload`, {
        method: 'POST', headers, body: fd,
      });
      if (!res.ok) { const e = await safeParseJson(res, 'design of record upload') || {}; throw new Error(e.error || 'Upload failed'); }
      const updated = await safeParseJson(res, 'design of record upload');
      setSelectedReview(prev => prev ? { ...prev, DesignOfRecordFileName: updated.DesignOfRecordFileName, DesignOfRecordBlobUrl: updated.DesignOfRecordBlobUrl } : prev);
      showNotification('Design of record uploaded', 'success');
      loadReviewDetails(selectedReview.Id);
      fetchReviews();
    } catch (err) {
      showNotification(err.message);
    } finally {
      setUploadingDesignOfRecord(false);
      if (designOfRecordInputRef.current) designOfRecordInputRef.current.value = '';
    }
  };

  const handleUploadDesignOfRecord = (e) => {
    const file = e?.target?.files?.[0];
    if (file) uploadDesignOfRecordFile(file);
  };

  const handleReplaceDesignOfRecord = () => {
    if (!isEditable || uploadingDesignOfRecord) return;
    designOfRecordInputRef.current?.click();
  };

  const handleDeleteDesignOfRecord = async () => {
    if (!selectedReview || !window.confirm('Remove the design of record file?')) return;
    try {
      const res = await fetch(`${DR_API}/${selectedReview.Id}/design-of-record`, {
        method: 'DELETE', headers: await getAuthHeaders(),
      });
      if (!res.ok) { const e = await safeParseJson(res, 'design of record delete') || {}; throw new Error(e.error || 'Failed'); }
      setSelectedReview(prev => prev ? { ...prev, DesignOfRecordFileName: null, DesignOfRecordBlobUrl: null } : prev);
      showNotification('Design of record removed', 'success');
      loadReviewDetails(selectedReview.Id);
      fetchReviews();
    } catch (err) {
      showNotification(err.message);
    }
  };

  const handleOpenDesignOfRecord = async () => {
    if (!selectedReview?.DesignOfRecordBlobUrl) return;
    const url = `${designOfRecordDownloadUrl}/${selectedReview.Id}/design-of-record/download`;
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(url, { headers });
      if (!res.ok) {
        const ct = res.headers.get('content-type') || '';
        const msg = ct.includes('application/json')
          ? (await res.json().catch(() => ({}))).error || `HTTP ${res.status}`
          : `Failed to load file (HTTP ${res.status})`;
        throw new Error(msg);
      }
      const blob = await res.blob();
      const ct = (blob.type || '').toLowerCase();
      if (ct.includes('text/html')) {
        throw new Error('Received an HTML page instead of the file. Check that the API URL is correct.');
      }
      const objectUrl = URL.createObjectURL(blob);
      window.open(objectUrl, '_blank');
    } catch (err) {
      showNotification(err.message || 'Failed to open file');
    }
  };

  const handleOpenDesignOfRecordFromGrid = async (reviewId) => {
    const url = `${designOfRecordDownloadUrl}/${reviewId}/design-of-record/download`;
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(url, { headers });
      if (!res.ok) {
        const ct = res.headers.get('content-type') || '';
        const msg = ct.includes('application/json')
          ? (await res.json().catch(() => ({}))).error || `HTTP ${res.status}`
          : `Failed to load file (HTTP ${res.status})`;
        throw new Error(msg);
      }
      const blob = await res.blob();
      const ct = (blob.type || '').toLowerCase();
      if (ct.includes('text/html')) {
        throw new Error('Received an HTML page instead of the file. Check that the API URL is correct.');
      }
      const objectUrl = URL.createObjectURL(blob);
      window.open(objectUrl, '_blank');
    } catch (err) {
      showNotification(err.message || 'Failed to open file');
    }
  };

  // Reviewer management
  const handleAddMember = async (memberId) => {
    if (!memberId || !selectedReview) return;
    if (addingMemberId) return;
    setAddingMemberId(memberId);
    try {
      const res = await fetch(DR_MEMBERS_API, {
        method: 'POST', headers: await getAuthHeaders(),
        body: JSON.stringify({ DesignReviewId: selectedReview.Id, MemberId: parseInt(memberId) }),
      });
      if (!res.ok) { const e = await res.json(); throw new Error(e.error || 'Failed'); }
      setReviewerSearch('');
      loadReviewDetails(selectedReview.Id);
    } catch (err) {
      showNotification(err.message);
    } finally {
      setAddingMemberId(null);
    }
  };

  const handleRemoveMember = async (membRecordId) => {
    try {
      const res = await fetch(`${DR_MEMBERS_API}/${membRecordId}`, {
        method: 'DELETE', headers: await getAuthHeaders(),
      });
      if (!res.ok) { const e = await res.json(); throw new Error(e.error || 'Failed'); }
      loadReviewDetails(selectedReview.Id);
    } catch (err) {
      showNotification(err.message);
    }
  };

  const handleMarkComplete = async (membRecordId) => {
    try {
      const res = await fetch(`${DR_MEMBERS_API}/${membRecordId}/complete`, {
        method: 'POST', headers: await getAuthHeaders(),
        body: JSON.stringify({}),
      });
      if (!res.ok) { const e = await res.json(); throw new Error(e.error || 'Failed'); }
      const result = await res.json();
      showNotification('Review marked as complete', 'success');
      if (result.reviewAutoClose) {
        showNotification('All reviewers completed — review auto-closed', 'success');
      }
      loadReviewDetails(selectedReview.Id);
      fetchReviews();
    } catch (err) {
      showNotification(err.message);
    }
  };

  // Comments
  const handleAddComment = async () => {
    if (!newComment.trim() || !selectedReview) return;
    try {
      const res = await fetch(DR_COMMENTS_API, {
        method: 'POST', headers: await getAuthHeaders(),
        body: JSON.stringify({ DesignReviewId: selectedReview.Id, CommentText: newComment.trim() }),
      });
      if (!res.ok) { const e = await res.json(); throw new Error(e.error || 'Failed'); }
      setNewComment('');
      loadReviewDetails(selectedReview.Id);
    } catch (err) {
      showNotification(err.message);
    }
  };

  const handleDeleteComment = async (commentId) => {
    try {
      const res = await fetch(`${DR_COMMENTS_API}/${commentId}`, {
        method: 'DELETE', headers: await getAuthHeaders(),
      });
      if (!res.ok) { const e = await res.json(); throw new Error(e.error || 'Failed'); }
      loadReviewDetails(selectedReview.Id);
    } catch (err) {
      showNotification(err.message);
    }
  };

  const handleDeleteIssues = async (idsToDelete) => {
    const ids = Array.isArray(idsToDelete) ? idsToDelete : (idsToDelete != null ? [idsToDelete] : []);
    if (!selectedReview || ids.length === 0) return;
    try {
      for (const id of ids) {
        const res = await fetch(`${DR_ISSUES_API}/${id}`, {
          method: 'DELETE', headers: await getAuthHeaders(),
        });
        if (!res.ok) { const e = await safeParseJson(res) || {}; throw new Error(e.error || 'Failed'); }
      }
      loadReviewDetails(selectedReview.Id);
      showNotification('Issue(s) deleted', 'success');
    } catch (err) {
      showNotification(err.message);
    }
  };

  const handleIssueToolbarClick = (args) => {
    if (args.item.id === 'issueAddRow') {
      issueGridRef.current?.addRecord();
    } else if (args.item.id === 'edit') {
      const selected = issueGridRef.current?.getSelectedRecords() || [];
      if (selected.length === 0) {
        showNotification('Select an issue to edit.');
        return;
      }
      if (selected.length > 1) {
        showNotification('Select only one issue to edit.');
        return;
      }
      issueGridRef.current?.startEdit();
    } else if (args.item.id === 'update') {
      issueGridRef.current?.endEdit();
    } else if (args.item.id === 'cancel') {
      issueGridRef.current?.closeEdit();
    } else if (args.item.id === 'issueDeleteRow') {
      const selected = issueGridRef.current?.getSelectedRecords() || [];
      if (selected.length === 0) {
        showNotification('Select issue(s) to delete.');
        return;
      }
      handleDeleteIssues(selected.map(r => r.Id));
    }
  };

  const handleIssueActionBegin = async (args) => {
    if (args.requestType === 'save') {
      args.cancel = true;
      const d = args.data;
      if (!selectedReview) return;
      try {
        const headers = await getAuthHeaders();
        if (args.action === 'add') {
          const res = await fetch(DR_ISSUES_API, {
            method: 'POST',
            headers,
            body: JSON.stringify({
              DesignReviewId: selectedReview.Id,
              Description: d.Description || null,
              ResponsibleId: d.ResponsibleId != null && d.ResponsibleId !== '' ? (typeof d.ResponsibleId === 'number' ? d.ResponsibleId : parseInt(d.ResponsibleId, 10)) : null,
              DueDate: normalizeIssueDueDate(d.DueDate),
              Remarks: d.Remarks || null,
              Status: d.Status || 'Open',
            }),
          });
          if (!res.ok) { const e = await safeParseJson(res) || {}; throw new Error(e.error || 'Failed'); }
          issueGridRef.current?.closeEdit();
          loadReviewDetails(selectedReview.Id);
          showNotification('Issue added', 'success');
        } else if (args.action === 'edit') {
          const res = await fetch(`${DR_ISSUES_API}/${d.Id}`, {
            method: 'PUT',
            headers,
            body: JSON.stringify({
              Description: d.Description,
              ResponsibleId: d.ResponsibleId != null && d.ResponsibleId !== '' ? (typeof d.ResponsibleId === 'number' ? d.ResponsibleId : parseInt(d.ResponsibleId, 10)) : null,
              DueDate: normalizeIssueDueDate(d.DueDate),
              Remarks: d.Remarks,
              Status: d.Status || 'Open',
            }),
          });
          if (!res.ok) { const e = await safeParseJson(res) || {}; throw new Error(e.error || 'Failed'); }
          issueGridRef.current?.closeEdit();
          loadReviewDetails(selectedReview.Id);
          showNotification('Issue updated', 'success');
        }
      } catch (err) {
        showNotification(err.message);
      }
    }
    if (args.requestType === 'beginEdit' && !isEditable) {
      args.cancel = true;
    }
  };

  const issueResponsibleEdit = {
    create: () => document.createElement('input'),
    read: (el) => {
      const v = el?.ej2_instances?.[0]?.value;
      return v != null && v !== '' ? (typeof v === 'number' ? v : parseInt(v, 10)) : null;
    },
    destroy: (el) => { if (el?.ej2_instances?.[0]) el.ej2_instances[0].destroy(); },
    write: (args) => {
      const ds = (projectMembers || []).map(m => ({ Id: m.Id, DisplayName: m.DisplayName || '' }));
      new DropDownList({
        dataSource: ds,
        fields: { text: 'DisplayName', value: 'Id' },
        value: args.rowData?.ResponsibleId ?? null,
        placeholder: 'Select',
        floatLabelType: 'Never',
        popupHeight: '200px',
      }).appendTo(args.element);
    },
  };

  const issueStatusEdit = {
    create: () => document.createElement('input'),
    read: (el) => el?.ej2_instances?.[0]?.value || 'Open',
    destroy: (el) => { if (el?.ej2_instances?.[0]) el.ej2_instances[0].destroy(); },
    write: (args) => {
      const ddl = new DropDownList({
        dataSource: ['Open', 'Closed'],
        value: args.rowData?.Status || 'Open',
        floatLabelType: 'Never',
        change: async (e) => {
          const rowData = args.rowData;
          if (!rowData?.Id || !selectedReview) return;
          const newStatus = (e && e.value !== undefined) ? e.value : 'Open';
          try {
            const headers = await getAuthHeaders();
            const dueVal = normalizeIssueDueDate(rowData.DueDate);
            const res = await fetch(`${DR_ISSUES_API}/${rowData.Id}`, {
              method: 'PUT',
              headers,
              body: JSON.stringify({
                Description: rowData.Description,
                ResponsibleId: rowData.ResponsibleId != null && rowData.ResponsibleId !== '' ? (typeof rowData.ResponsibleId === 'number' ? rowData.ResponsibleId : parseInt(rowData.ResponsibleId, 10)) : null,
                DueDate: dueVal,
                Remarks: rowData.Remarks,
                Status: newStatus,
              }),
            });
            if (!res.ok) { const err = await safeParseJson(res) || {}; throw new Error(err.error || 'Failed'); }
            rowData.Status = newStatus;
            issueGridRef.current?.closeEdit();
            loadReviewDetails(selectedReview.Id);
            showNotification('Status saved', 'success');
          } catch (err) {
            showNotification(err.message);
          }
        },
      });
      ddl.appendTo(args.element);
    },
  };

  const issueDueDateEdit = {
    create: () => document.createElement('input'),
    read: (el) => {
      const v = el?.value;
      return (v && v.trim()) ? v.trim().substring(0, 10) : null;
    },
    destroy: () => {},
    write: (args) => {
      const input = args.element;
      if (!input || input.tagName !== 'INPUT') return;
      input.type = 'date';
      const val = args.rowData?.DueDate;
      input.value = (val != null && val !== '') ? (typeof val === 'string' ? val.substring(0, 10) : new Date(val).toISOString().substring(0, 10)) : '';
      input.style.width = '100%';
      input.style.padding = '4px 6px';
      input.style.boxSizing = 'border-box';
    },
  };

  // Grid config
  const filterSettings = { type: 'Excel' };
  const groupSettings = { columns: ['GroupName'], showDropArea: true };
  const toolbar = [
    { text: 'New Review', tooltipText: 'Create a new design review', id: 'newReview', prefixIcon: 'e-add' },
    { text: 'Open Review', tooltipText: 'Open selected review', id: 'openReview', prefixIcon: 'e-edit' },
  ];

  const statusTemplate = (props) => {
    const s = (props.Status || '').replace(/\s/g, '').toLowerCase();
    const cls = `dr-status-badge dr-status-${s}`;
    return <span className={cls}>{props.Status}</span>;
  };

  const designOfRecordTemplate = (props) => {
    if (!props?.DesignOfRecordFileName) return null;
    return (
      <span
        onClick={(e) => { e.stopPropagation(); handleOpenDesignOfRecordFromGrid(props.Id); }}
        style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
        title={`Open design of record: ${props.DesignOfRecordFileName}`}
      >
        <FileText size={18} style={{ color: '#1976d2' }} />
      </span>
    );
  };

  const levelEdit = {
    create: () => document.createElement('input'),
    read: (el) => el?.ej2_instances?.[0]?.value || '',
    destroy: (el) => el?.ej2_instances?.[0]?.destroy(),
    write: (args) => {
      new DropDownList({
        dataSource: REVIEW_LEVELS,
        value: args.rowData[args.column.field] || '',
        placeholder: 'Select Level',
        floatLabelType: 'Never',
      }).appendTo(args.element);
    },
  };

  const handleToolbarClick = (args) => {
    if (args.item.id === 'newReview') {
      openNewReviewModal();
    } else if (args.item.id === 'openReview') {
      const selected = gridRef.current?.getSelectedRecords();
      if (selected?.length > 0) openReviewModal(selected[0]);
      else showNotification('Select a review first');
    }
  };

  const handleRowDblClick = (args) => {
    if (args.rowData) openReviewModal(args.rowData);
  };

  const isNewReview = !selectedReview;
  const isEditable = isNewReview || selectedReview?.Status === 'Draft' || selectedReview?.Status === 'In Review';
  const isDraft = selectedReview?.Status === 'Draft';
  const isInReview = selectedReview?.Status === 'In Review';
  const isClosed = selectedReview?.Status === 'Closed';
  const isCancelled = selectedReview?.Status === 'Cancelled';
  const isObsolete = selectedReview?.Status === 'Obsolete';
  const isReadOnly = isClosed || isCancelled || isObsolete;
  const canCreateNewRevision = isClosed;
  const siblingRevisions = selectedReview?.siblingRevisions || [];
  const canDeleteRevision = isDraft && siblingRevisions.length > 1;

  // History timeline: reviewer completions + closed/cancelled
  const historyItems = React.useMemo(() => {
    if (!selectedReview) return [];
    const items = [];
    reviewMembers.filter(m => m.Status === 'Completed' && m.CompletedDate).forEach(m => {
      items.push({
        id: `member-${m.Id}`,
        type: 'Completed',
        label: 'Completed',
        color: '#388e3c',
        by: m.DisplayName,
        email: m.Email,
        date: m.CompletedDate,
        comments: m.Comments || null,
      });
    });
    if (selectedReview.ClosedDate) {
      items.push({
        id: 'closed',
        type: 'Closed',
        label: 'Closed',
        color: '#2e7d32',
        by: selectedReview.ClosedBy,
        email: null,
        date: selectedReview.ClosedDate,
        comments: null,
      });
    }
    if (selectedReview.CancelledDate) {
      items.push({
        id: 'cancelled',
        type: 'Cancelled',
        label: 'Cancelled',
        color: '#c62828',
        by: selectedReview.CancelledBy,
        email: null,
        date: selectedReview.CancelledDate,
        comments: null,
      });
    }
    items.sort((a, b) => new Date(b.date) - new Date(a.date));
    return items;
  }, [selectedReview, reviewMembers]);

  const toggleHistoryExpand = (id) => {
    setHistoryExpandedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const myMemberRecord = reviewMembers.find(
    m => currentMember && m.MemberId === currentMember.Id
  );

  const filteredReviews = React.useMemo(() => {
    if (showObsolete) return reviews;
    return reviews.filter(r => r.Status !== 'Obsolete');
  }, [reviews, showObsolete]);

  const assignedMemberIds = new Set(reviewMembers.map(m => m.MemberId));

  const availableMembers = React.useMemo(() => {
    const unassigned = projectMembers.filter(pm => !assignedMemberIds.has(pm.MemberId || pm.Id));
    if (reviewerSearch.length < MIN_SEARCH_CHARS) return [];
    const q = reviewerSearch.toLowerCase();
    return unassigned.filter(pm => {
      const name = (pm.DisplayName || pm.MemberName || '').toLowerCase();
      const email = (pm.Email || pm.MemberEmail || '').toLowerCase();
      return name.includes(q) || email.includes(q);
    });
  }, [projectMembers, assignedMemberIds, reviewerSearch]);

  if (!initialLoadDone) {
    return (
      <div className='control-pane'>
        <div className='control-section' style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '400px' }}>
          <p style={{ fontSize: '16px', color: '#666' }}>Loading design reviews...</p>
        </div>
      </div>
    );
  }

  if (error && reviews.length === 0) {
    return (
      <div className='control-pane'>
        <div className='control-section' style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', height: '400px', gap: '16px' }}>
          <p style={{ fontSize: '16px', color: '#d32f2f' }}>Failed to load: {error}</p>
          <button onClick={fetchReviews} style={{ padding: '8px 24px', fontSize: '14px', cursor: 'pointer', borderRadius: '4px', border: '1px solid #1976d2', backgroundColor: '#1976d2', color: '#fff' }}>Retry</button>
        </div>
      </div>
    );
  }

  if (showChecklistTemplatesMgmt) {
    return (
      <div className='design-reviews-page'>
        <DesignReviewChecklistTemplatesMgmt projectId={projectId} onClose={() => setShowChecklistTemplatesMgmt(false)} />
      </div>
    );
  }

  return (
    <div className='design-reviews-page'>
      {notification && (
        <div className={`notification-banner ${notification.type}`}>
          <span>{notification.message}</span>
          <button className="close-btn" onClick={() => setNotification(null)}>&times;</button>
        </div>
      )}

      <div className='design-reviews-main' style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', padding: '8px 12px', backgroundColor: '#fafafa', borderRadius: '6px', marginBottom: '4px', flexWrap: 'wrap' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', userSelect: 'none' }}>
            <div
              onClick={() => setShowObsolete(prev => !prev)}
              style={{
                width: '36px', height: '20px', borderRadius: '10px',
                backgroundColor: showObsolete ? '#1976d2' : '#ccc',
                position: 'relative', cursor: 'pointer',
                transition: 'background-color 0.2s',
              }}
            >
              <div style={{
                width: '16px', height: '16px', borderRadius: '50%',
                backgroundColor: '#fff', position: 'absolute',
                top: '2px', left: showObsolete ? '18px' : '2px',
                transition: 'left 0.2s',
                boxShadow: '0 1px 3px rgba(0,0,0,0.3)',
              }} />
            </div>
            <span>Show Obsolete</span>
          </label>
          <button type="button" className="dr-btn" onClick={() => setShowChecklistTemplatesMgmt(true)} style={{ padding: '6px 12px', fontSize: '12px', border: '1px solid #1976d2', color: '#1976d2', background: 'transparent', borderRadius: '4px', cursor: 'pointer' }}>
            Manage Checklist Templates
          </button>
        </div>
        <GridComponent
          ref={gridRef}
          dataSource={filteredReviews}
          height='100%'
          allowSorting={true}
          allowFiltering={true}
          filterSettings={filterSettings}
          allowGrouping={true}
          groupSettings={groupSettings}
          allowResizing={true}
          allowSelection={true}
          selectionSettings={{ type: 'Single' }}
          toolbar={toolbar}
          toolbarClick={handleToolbarClick}
          recordDoubleClick={handleRowDblClick}
        >
          <ColumnsDirective>
            <ColumnDirective field='Id' headerText='ID' width='60' textAlign='Right' isPrimaryKey={true} visible={false} />
            <ColumnDirective headerText='Design of Record' width='50' template={designOfRecordTemplate} />
            <ColumnDirective field='Status' headerText='Review Status' width='110' template={statusTemplate} />
            <ColumnDirective field='GroupName' headerText='Group' width='140' />
            <ColumnDirective field='ReviewNumber' headerText='Review #' width='110' />
            <ColumnDirective field='Revision' headerText='Rev' width='60' />
            <ColumnDirective field='Title' headerText='Title' width='250' />
            <ColumnDirective field='ReviewTypeName' headerText='Type' width='130' />
            <ColumnDirective field='ReviewLevel' headerText='Level' width='100' />
            <ColumnDirective field='DueDate' headerText='Due Date' width='120' type='date' format='MM/dd/yyyy' />
            <ColumnDirective field='CreatedBy' headerText='Created By' width='130' />
            <ColumnDirective field='CreatedDate' headerText='Created' width='150' type='dateTime' format='MM/dd/yyyy hh:mm a' />
          </ColumnsDirective>
          <Inject services={[Sort, Toolbar, Filter, Resize, Selection, Group]} />
        </GridComponent>
      </div>

      {/* Review Detail Modal */}
      {showModal && (
        <div className={`dr-modal-overlay${modalExpanded ? ' expanded' : ''}`} onClick={(e) => { if (e.target === e.currentTarget) closeModal(); }}>
          <div className={`dr-modal-container${modalExpanded ? ' expanded' : ''}`}>
            {notification && (
              <div className={`notification-banner ${notification.type}`} style={{ margin: 0, borderRadius: 0, flexShrink: 0 }}>
                <span>{notification.message}</span>
                <button className="close-btn" onClick={() => setNotification(null)}>&times;</button>
              </div>
            )}
            <div className="dr-modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                <h3>
                  {selectedReview ? (
                    <>
                      {selectedReview.ReviewNumber}
                      {selectedReview.Revision && <span style={{ marginLeft: '6px', color: '#666', fontSize: '14px' }}>Rev {selectedReview.Revision}</span>}
                      <span className={`dr-status-badge dr-status-${(selectedReview.Status || '').replace(/\s/g, '').toLowerCase()}`}>{selectedReview.Status}</span>
                    </>
                  ) : 'New Design Review'}
                </h3>
                {canCreateNewRevision && (
                  <button className="dr-btn dr-btn-primary" onClick={handleNewRevision} disabled={saving} style={{ padding: '6px 14px', fontSize: '12px' }}>
                    New Revision
                  </button>
                )}
                {canDeleteRevision && (
                  <button className="dr-btn dr-btn-danger" onClick={handleDeleteRevision} disabled={saving} style={{ padding: '6px 14px', fontSize: '12px' }}>
                    Delete Revision
                  </button>
                )}
              </div>
              <div className="dr-modal-window-btns">
                <button
                  type="button"
                  className="dr-modal-maximize"
                  onClick={() => setModalExpanded(prev => !prev)}
                  title={modalExpanded ? 'Restore' : 'Maximize'}
                >
                  {modalExpanded ? (
                    <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor">
                      <rect x="3" y="0" width="11" height="11" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
                      <rect x="0" y="3" width="11" height="11" rx="1.5" fill="white" stroke="currentColor" strokeWidth="1.5" />
                    </svg>
                  ) : (
                    <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor">
                      <rect x="1" y="1" width="12" height="12" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
                    </svg>
                  )}
                </button>
                <button type="button" className="dr-modal-close" onClick={closeModal}>&times;</button>
              </div>
            </div>

            {selectedReview && siblingRevisions.length > 1 && (
              <div style={{ display: 'flex', gap: '4px', padding: '8px 16px', borderBottom: '1px solid #eee', flexWrap: 'wrap' }}>
                {siblingRevisions.map((sib) => (
                  <button
                    key={sib.Id}
                    type="button"
                    onClick={() => { setSelectedReview(sib); loadReviewDetails(sib.Id); }}
                    style={{
                      padding: '6px 12px', fontSize: '12px', fontWeight: selectedReview.Id === sib.Id ? 600 : 400,
                      color: selectedReview.Id === sib.Id ? '#1976d2' : '#666',
                      background: selectedReview.Id === sib.Id ? '#e3f2fd' : 'none',
                      border: '1px solid #ddd', borderRadius: '4px', cursor: 'pointer',
                    }}
                  >
                    Rev {sib.Revision || 'A'}
                  </button>
                ))}
              </div>
            )}

            <div className="dr-tabs">
              <button className={`dr-tab ${modalTab === 'details' ? 'active' : ''}`} onClick={() => setModalTab('details')}>Details</button>
              {selectedReview && <button className={`dr-tab ${modalTab === 'documents' ? 'active' : ''}`} onClick={() => setModalTab('documents')}>Documents ({reviewDocs.length})</button>}
              {selectedReview && <button className={`dr-tab ${modalTab === 'reviewers' ? 'active' : ''}`} onClick={() => setModalTab('reviewers')}>Reviewers ({reviewMembers.length})</button>}
              {selectedReview && <button className={`dr-tab ${modalTab === 'checklist' ? 'active' : ''}`} onClick={() => { setModalTab('checklist'); loadChecklistData(selectedReview.Id); }}>Checklist</button>}
              {selectedReview && <button className={`dr-tab ${modalTab === 'issues' ? 'active' : ''}`} onClick={() => setModalTab('issues')}>Issue Tracker ({reviewIssues.length})</button>}
              {selectedReview && <button className={`dr-tab ${modalTab === 'history' ? 'active' : ''}`} onClick={() => setModalTab('history')}>History</button>}
            </div>

            <div className="dr-modal-body">
              {/* DETAILS TAB */}
              {modalTab === 'details' && (
                <>
                  <div className="dr-field-row">
                    <div className="dr-field" style={{ flex: 2 }}>
                      <label style={{ fontWeight: 600, fontSize: '13px', color: '#333', display: 'block', marginBottom: '4px' }}>Title <span style={{ color: '#c62828', fontSize: '11px' }}>(required)</span></label>
                      <input value={formData.Title || ''} onChange={(e) => setFormData({ ...formData, Title: e.target.value })} disabled={isReadOnly} />
                    </div>
                    <div className="dr-field">
                      <label style={{ fontWeight: 600, fontSize: '13px', color: '#333', display: 'block', marginBottom: '4px' }}>Group <span style={{ color: '#c62828', fontSize: '11px' }}>(required)</span></label>
                      <select value={formData.GroupId || ''} onChange={(e) => setFormData({ ...formData, GroupId: e.target.value })} disabled={isReadOnly}>
                        <option value="">-- Select Group --</option>
                        {groups.map(g => (
                          <option key={g.Id} value={g.Id}>{g.GroupNumber}{g.GroupName ? ` - ${g.GroupName}` : ''}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="dr-field-row">
                    <div className="dr-field">
                      <label style={{ fontWeight: 600, fontSize: '13px', color: '#333', display: 'block', marginBottom: '4px' }}>Review Type <span style={{ color: '#c62828', fontSize: '11px' }}>(required)</span></label>
                      <select value={formData.ReviewTypeId || ''} onChange={(e) => setFormData({ ...formData, ReviewTypeId: e.target.value })} disabled={isReadOnly}>
                        <option value="">-- Select --</option>
                        {reviewTypes.filter(t => t.State === 'Active').map(t => (
                          <option key={t.Id} value={t.Id}>{t.TypeName}</option>
                        ))}
                      </select>
                    </div>
                    <div className="dr-field">
                      <label style={{ fontWeight: 600, fontSize: '13px', color: '#333', display: 'block', marginBottom: '4px' }}>Review Level <span style={{ color: '#c62828', fontSize: '11px' }}>(required)</span></label>
                      <select value={formData.ReviewLevel || ''} onChange={(e) => setFormData({ ...formData, ReviewLevel: e.target.value })} disabled={isReadOnly}>
                        <option value="">-- Select --</option>
                        {REVIEW_LEVELS.map(l => <option key={l} value={l}>{l}</option>)}
                      </select>
                    </div>
                    <div className="dr-field">
                      <label style={{ fontWeight: 600, fontSize: '13px', color: '#333', display: 'block', marginBottom: '4px' }}>Due Date <span style={{ color: '#c62828', fontSize: '11px' }}>(required)</span></label>
                      <input type="date" value={formData.DueDate || ''} onChange={(e) => setFormData({ ...formData, DueDate: e.target.value })} disabled={isReadOnly} />
                    </div>
                  </div>
                  <div className="dr-field-row">
                    <div className="dr-field">
                      <label style={{ fontWeight: 600, fontSize: '13px', color: '#333', display: 'block', marginBottom: '4px' }}>Description (optional)</label>
                      <textarea rows={3} value={formData.Description || ''} onChange={(e) => setFormData({ ...formData, Description: e.target.value })} disabled={isReadOnly} />
                    </div>
                  </div>
                  {/* Design of Record (PowerPoint/PDF) - matches Documents tab: Open, Replace, Remove only */}
                  {selectedReview && (
                    <div className="dr-field-row" style={{ marginTop: '16px', paddingTop: '16px', borderTop: '1px solid #eee' }}>
                      <div className="dr-field" style={{ flex: 1 }}>
                        <label style={{ fontWeight: 600, fontSize: '13px', color: '#333', display: 'block', marginBottom: '6px' }}>Design of Record (optional)</label>
                        <div style={{ fontSize: '12px', color: '#666', marginBottom: '8px' }}>PowerPoint or PDF presentation</div>
                        <div className="dr-doc-item" style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '10px 12px', border: '1px solid #e0e0e0', borderRadius: '6px', marginBottom: '8px', backgroundColor: '#fafafa' }}>
                          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" style={{ color: '#1976d2', flexShrink: 0 }}>
                            <path d="M14 2H6C4.9 2 4 2.9 4 4V20C4 21.1 4.9 22 6 22H18C19.1 22 20 21.1 20 20V8L14 2Z" fill="currentColor" opacity="0.3"/>
                            <path d="M14 2V8H20L14 2Z" fill="currentColor"/>
                          </svg>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            {selectedReview.DesignOfRecordFileName ? (
                              <span style={{ fontWeight: 600, fontSize: '13px' }}>{selectedReview.DesignOfRecordFileName}</span>
                            ) : (
                              <span style={{ color: '#999', fontSize: '13px', fontStyle: 'italic' }}>No design of record uploaded</span>
                            )}
                          </div>
                          <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                            {selectedReview.DesignOfRecordFileName ? (
                              <div onClick={() => !uploadingDesignOfRecord && handleOpenDesignOfRecord()} style={{ cursor: uploadingDesignOfRecord ? 'wait' : 'pointer', padding: '4px' }} title="Open">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" style={{ color: '#1976d2' }}>
                                  <path d="M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z" fill="currentColor"/>
                                </svg>
                              </div>
                            ) : null}
                            {isEditable && (
                              <>
                                <div onClick={handleReplaceDesignOfRecord} style={{ cursor: uploadingDesignOfRecord ? 'wait' : 'pointer', padding: '4px' }} title={selectedReview.DesignOfRecordFileName ? 'Replace' : 'Add file'}>
                                  {uploadingDesignOfRecord ? (
                                    <div style={{ width: 20, height: 20, border: '2px solid #e0e0e0', borderTopColor: '#1976d2', borderRadius: '50%', animation: 'drSpin 0.8s linear infinite' }} />
                                  ) : (
                                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" style={{ color: '#616161' }}>
                                      <path d="M14 2H6C4.9 2 4 2.9 4 4V20C4 21.1 4.9 22 6 22H18C19.1 22 20 21.1 20 20V8L14 2Z" fill="currentColor" opacity="0.2"/>
                                      <path d="M14 2V8H20L14 2Z" fill="currentColor" opacity="0.4"/>
                                      <path d="M12 11V17M12 11L9 14M12 11L15 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                                    </svg>
                                  )}
                                </div>
                                {selectedReview.DesignOfRecordFileName && (
                                  <div onClick={() => handleDeleteDesignOfRecord()} style={{ cursor: 'pointer', padding: '4px' }} title="Remove">
                                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" style={{ color: '#d32f2f' }}>
                                      <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z" fill="currentColor"/>
                                    </svg>
                                  </div>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                        <input type="file" ref={designOfRecordInputRef} accept=".pdf,.ppt,.pptx,application/pdf,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation" style={{ display: 'none' }} onChange={handleUploadDesignOfRecord} />
                      </div>
                    </div>
                  )}
                </>
              )}

              {/* DOCUMENTS TAB */}
              {modalTab === 'documents' && (
                <>
                  {isEditable && (
                    <div
                      className="dr-drop-zone"
                      onDrop={uploadProgress.total > 0 ? undefined : handleDrop}
                      onDragOver={handleDragOver}
                      onDragLeave={handleDragLeave}
                      style={{
                        marginBottom: '12px',
                        padding: '16px',
                        border: `2px dashed ${uploadProgress.total > 0 ? '#1976d2' : isDragOver ? '#1976d2' : '#ccc'}`,
                        borderRadius: '8px',
                        backgroundColor: uploadProgress.total > 0 ? '#e3f2fd' : isDragOver ? '#e3f2fd' : '#f9f9f9',
                        cursor: uploadProgress.total > 0 ? 'wait' : 'pointer',
                        transition: 'all 0.2s',
                        opacity: uploadProgress.total > 0 ? 0.9 : 1,
                      }}
                    >
                      <input type="file" id="dr-file-upload-input" ref={fileInputRef} accept=".pdf,application/pdf" multiple style={{ display: 'none' }} onChange={handleFileSelected} />
                      <label
                        htmlFor="dr-file-upload-input"
                        tabIndex={uploadProgress.total > 0 ? -1 : 0}
                        style={{ display: 'flex', alignItems: 'center', gap: '10px', justifyContent: 'center', flexWrap: 'wrap', cursor: 'inherit', margin: 0, pointerEvents: uploadProgress.total > 0 ? 'none' : 'auto' }}
                        onClick={(e) => { if (dropJustHandledRef.current) e.preventDefault(); }}
                      >
                        {uploadProgress.total > 0 ? (
                          <>
                            <div className="dr-upload-spinner" style={{ width: '24px', height: '24px', border: '2px solid #e0e0e0', borderTopColor: '#1976d2', borderRadius: '50%', animation: 'drSpin 0.8s linear infinite', flexShrink: 0 }} />
                            <span>Loading — Uploading {uploadProgress.current} of {uploadProgress.total}...</span>
                          </>
                        ) : (
                          <>
                            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" style={{ color: '#666' }}>
                              <path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z" fill="currentColor"/>
                            </svg>
                            <span>Drop PDFs here or click to browse</span>
                          </>
                        )}
                      </label>
                    </div>
                  )}
                  {reviewDocs.length === 0 ? (
                    <div className="dr-empty">No documents uploaded. Drop PDFs above or click to add.</div>
                  ) : (
                    <div className="dr-doc-list">
                      {reviewDocs.map(doc => (
                        <div key={doc.Id} className="dr-doc-item" style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '10px 12px', border: '1px solid #e0e0e0', borderRadius: '6px', marginBottom: '8px', backgroundColor: '#fafafa' }}>
                          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" style={{ color: '#d32f2f', flexShrink: 0 }}>
                            <path d="M14 2H6C4.9 2 4 2.9 4 4V20C4 21.1 4.9 22 6 22H18C19.1 22 20 21.1 20 20V8L14 2Z" fill="currentColor" opacity="0.3"/>
                            <path d="M14 2V8H20L14 2Z" fill="currentColor"/>
                            <text x="12" y="17" fontSize="6" fontWeight="bold" fill="currentColor" textAnchor="middle">PDF</text>
                          </svg>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <span style={{ fontWeight: 600, fontSize: '13px' }}>{doc.FileName}</span>
                            {doc.AddedDate && <span style={{ color: '#999', marginLeft: '8px', fontSize: '11px' }}>{new Date(doc.AddedDate).toLocaleDateString()}</span>}
                          </div>
                          <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                            {doc.PdfBlobUrl ? (
                              <>
                                <div
                                  onClick={() => !viewLoadingDocId && handleViewDocument(doc)}
                                  style={{ cursor: viewLoadingDocId === doc.Id ? 'wait' : 'pointer', padding: '4px', position: 'relative' }}
                                  title={viewLoadingDocId === doc.Id ? 'Loading...' : 'View PDF'}
                                >
                                  {viewLoadingDocId === doc.Id ? (
                                    <div style={{ width: 20, height: 20, border: '2px solid #e0e0e0', borderTopColor: '#1976d2', borderRadius: '50%', animation: 'drSpin 0.8s linear infinite' }} />
                                  ) : (
                                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" style={{ color: '#1976d2' }}>
                                      <path d="M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z" fill="currentColor"/>
                                    </svg>
                                  )}
                                </div>
                                <div onClick={() => handleAnnotateDocument(doc)} style={{ cursor: 'pointer', padding: '4px' }} title="Review & Annotate PDF">
                                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" style={{ color: '#7b1fa2' }}>
                                    <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25z" fill="currentColor" opacity="0.3"/>
                                    <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 000-1.41l-2.34-2.34a1 1 0 00-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z" fill="currentColor"/>
                                  </svg>
                                </div>
                              </>
                            ) : (
                              <span style={{ fontSize: '11px', color: '#999', fontStyle: 'italic' }}>No PDF</span>
                            )}
                            {isEditable && (
                              <>
                                <div onClick={() => handleReplaceDocument(doc.Id)} style={{ cursor: 'pointer', padding: '4px' }} title="Replace PDF">
                                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" style={{ color: '#616161' }}>
                                    <path d="M14 2H6C4.9 2 4 2.9 4 4V20C4 21.1 4.9 22 6 22H18C19.1 22 20 21.1 20 20V8L14 2Z" fill="currentColor" opacity="0.2"/>
                                    <path d="M14 2V8H20L14 2Z" fill="currentColor" opacity="0.4"/>
                                    <path d="M12 11V17M12 11L9 14M12 11L15 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                                  </svg>
                                </div>
                                <div onClick={() => handleDeleteDocument(doc.Id)} style={{ cursor: 'pointer', padding: '4px' }} title="Remove document">
                                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" style={{ color: '#d32f2f' }}>
                                    <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z" fill="currentColor"/>
                                  </svg>
                                </div>
                              </>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  <input type="file" ref={replaceFileInputRef} accept=".pdf,application/pdf" style={{ display: 'none' }} onChange={handleReplaceFileSelected} />
                </>
              )}

              {/* REVIEWERS TAB */}
              {modalTab === 'reviewers' && (
                <>
                  {/* Assigned Reviewers (shown first, like Approval Chain in ApprovalWorkflowDialog) */}
                  {reviewMembers.length > 0 && (
                    <div style={{ marginBottom: '14px' }}>
                      <label style={{ fontWeight: 600, fontSize: '13px', color: '#333', display: 'block', marginBottom: '6px' }}>
                        Assigned Reviewers ({reviewMembers.length})
                      </label>
                      <div style={{ border: '1px solid #e0e0e0', borderRadius: '8px', overflow: 'hidden', marginBottom: '4px' }}>
                        {reviewMembers.map((m, idx) => (
                          <div key={m.Id} style={{
                            display: 'flex', alignItems: 'center', gap: '10px',
                            padding: '8px 12px', background: idx % 2 === 0 ? '#fff' : '#fafbfc',
                            borderBottom: idx < reviewMembers.length - 1 ? '1px solid #f0f0f0' : 'none',
                          }}>
                            <div style={{ width: '30px', height: '30px', borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: avatarColor(m.MemberId), color: '#fff', fontSize: '11px', fontWeight: 600 }}>
                              {getInitials(m.DisplayName)}
                            </div>
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ fontSize: '13px', fontWeight: 500, color: '#333' }}>{m.DisplayName}</div>
                              <div style={{ fontSize: '11px', color: '#999' }}>{m.Email}</div>
                            </div>
                            <span className={`dr-status-badge ${m.Status === 'Completed' ? 'dr-status-closed' : 'dr-status-inreview'}`}>{m.Status}</span>
                            {m.CompletedDate && <span style={{ fontSize: '11px', color: '#999' }}>{new Date(m.CompletedDate).toLocaleDateString()}</span>}
                            {isInReview && currentMember && m.MemberId === currentMember.Id && m.Status !== 'Completed' && (
                              <button className="dr-btn dr-btn-success" style={{ padding: '4px 12px', fontSize: '12px' }} onClick={() => handleMarkComplete(m.Id)}>Mark Complete</button>
                            )}
                            {isEditable && (
                              <button className="dr-btn dr-btn-danger" style={{ padding: '4px 10px', fontSize: '12px' }} onClick={() => handleRemoveMember(m.Id)}>Remove</button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {isEditable && (
                    <div style={{ marginBottom: '14px' }}>
                      <label style={{ fontWeight: 600, fontSize: '13px', color: '#333', display: 'block', marginBottom: '6px' }}>
                        {reviewMembers.length === 0 ? <>Select Reviewers <span style={{ color: '#c62828', fontSize: '11px' }}>(required)</span></> : 'Add More Reviewers'}
                      </label>
                      <div style={{ position: 'relative', marginBottom: '6px' }}>
                        <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: '#aaa', pointerEvents: 'none' }} />
                        <input
                          ref={reviewerSearchRef}
                          type="text"
                          value={reviewerSearch}
                          onChange={(e) => setReviewerSearch(e.target.value)}
                          placeholder="Type to search by name or email..."
                          style={{ width: '100%', padding: '8px 12px 8px 32px', fontSize: '13px', border: '1px solid #ccc', borderRadius: '6px', boxSizing: 'border-box', outline: 'none', transition: 'border-color 0.15s' }}
                          onFocus={(e) => e.target.style.borderColor = '#1976d2'}
                          onBlur={(e) => e.target.style.borderColor = '#ccc'}
                        />
                        {reviewerSearch && (
                          <button onClick={() => { setReviewerSearch(''); reviewerSearchRef.current?.focus(); }}
                            style={{ position: 'absolute', right: '8px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', padding: '2px', color: '#aaa' }}>
                            <X size={14} />
                          </button>
                        )}
                      </div>
                      <div style={{ border: '1px solid #e0e0e0', borderRadius: '6px', overflow: 'hidden', maxHeight: '180px', overflowY: 'auto', background: '#fff' }}>
                        {reviewerSearch.length < MIN_SEARCH_CHARS && projectMembers.length > 0 && (
                          <div style={{ padding: '14px', textAlign: 'center', color: '#999', fontSize: '13px' }}>
                            Type at least {MIN_SEARCH_CHARS} characters to search members...
                          </div>
                        )}
                        {reviewerSearch.length >= MIN_SEARCH_CHARS && availableMembers.length === 0 && (
                          <div style={{ padding: '14px', textAlign: 'center', color: '#999', fontSize: '13px' }}>
                            No members matching &ldquo;{reviewerSearch}&rdquo;
                          </div>
                        )}
                        {availableMembers.map((m, i) => {
                          const mid = m.MemberId || m.Id;
                          const isAdding = addingMemberId === mid;
                          return (
                            <div key={mid}
                              onClick={() => !isAdding && handleAddMember(mid)}
                              style={{
                                display: 'flex', alignItems: 'center', gap: '10px', padding: '8px 12px',
                                cursor: isAdding ? 'wait' : 'pointer', fontSize: '13px',
                                borderBottom: i < availableMembers.length - 1 ? '1px solid #f5f5f5' : 'none',
                                background: isAdding ? '#e3f2fd' : '#fff',
                                transition: 'background 0.1s',
                                opacity: isAdding ? 0.8 : 1,
                              }}
                              onMouseEnter={(e) => { if (!isAdding) e.currentTarget.style.background = '#f0f7ff'; }}
                              onMouseLeave={(e) => { if (!isAdding) e.currentTarget.style.background = '#fff'; }}
                            >
                              <div style={{ width: '30px', height: '30px', borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: avatarColor(mid), color: '#fff', fontSize: '11px', fontWeight: 600 }}>
                                {getInitials(m.DisplayName || m.MemberName)}
                              </div>
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ fontWeight: 500, color: '#333', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.DisplayName || m.MemberName}</div>
                                <div style={{ fontSize: '11px', color: '#999', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.Email || m.MemberEmail}</div>
                              </div>
                              <UserPlus size={14} style={{ color: '#bbb', flexShrink: 0 }} />
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  {!isEditable && reviewMembers.length === 0 && (
                    <div className="dr-empty">No reviewers assigned.</div>
                  )}
                </>
              )}

              {/* CHECKLIST TAB: checklist is stored under this design review (review ID). Template is only used to create it. */}
              {modalTab === 'checklist' && (
                <>
                  <div style={{ marginBottom: '14px' }}>
                    <label style={{ fontWeight: 600, fontSize: '13px', color: '#333', display: 'block', marginBottom: '6px' }}>Checklist Template</label>
                    {(() => {
                      const hasTemplate = !!(formData.DesignReviewChecklistTemplateId || selectedReview?.DesignReviewChecklistTemplateId);
                      const hasItems = (checklistData?.items?.length || 0) > 0;
                      const canChangeTemplate = !hasTemplate || !hasItems;
                      if (canChangeTemplate) {
                        return (
                          <>
                            <select
                              value={formData.DesignReviewChecklistTemplateId || selectedReview?.DesignReviewChecklistTemplateId || ''}
                              onChange={(e) => handleChecklistTemplateChange(e.target.value ? parseInt(e.target.value, 10) : null)}
                              disabled={isReadOnly || saving}
                              style={{ width: '100%', maxWidth: '400px', padding: '8px 12px', fontSize: '13px', border: '1px solid #ccc', borderRadius: '6px' }}
                            >
                              <option value="">-- Select template --</option>
                              {checklistTemplates.filter(t => t.State === 'Active').map(t => (
                                <option key={t.Id} value={t.Id}>{t.TemplateName}{t.ItemCount > 0 ? ` (${t.ItemCount} items)` : ''}</option>
                              ))}
                            </select>
                            {checklistTemplates.length === 0 && (
                              <div style={{ marginTop: '8px', fontSize: '12px', color: '#666' }}>
                                No checklist templates. <button type="button" style={{ background: 'none', border: 'none', color: '#1976d2', cursor: 'pointer', textDecoration: 'underline', fontSize: '12px' }} onClick={() => setShowChecklistTemplatesMgmt(true)}>Manage Templates</button>
                              </div>
                            )}
                          </>
                        );
                      }
                      return (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                          <span style={{ fontSize: '14px', fontWeight: 500, color: '#333', padding: '8px 12px', backgroundColor: '#f8f9fa', border: '1px solid #ddd', borderRadius: '6px' }}>
                            {checklistData?.templateName || checklistTemplates.find(t => t.Id === (formData.DesignReviewChecklistTemplateId || selectedReview?.DesignReviewChecklistTemplateId))?.TemplateName || 'Template'}
                          </span>
                        </div>
                      );
                    })()}
                  </div>
                  {checklistData && checklistData.templateId && (
                    <div className="dr-checklist-grid-wrap" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
                      <div style={{ marginBottom: '8px', flexShrink: 0, display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        <span className="user-settings-toggle-label" style={{ fontSize: '13px' }}>Group by category</span>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={groupChecklistByCategory}
                          className={`user-settings-toggle ${groupChecklistByCategory ? 'active' : ''}`}
                          onClick={() => setGroupChecklistByCategory(prev => !prev)}
                          style={{ alignSelf: 'flex-start' }}
                        >
                          <span className="user-settings-toggle-thumb" />
                        </button>
                      </div>
                      <GridComponent
                        key={`checklist-${selectedReview?.Id}-${checklistGroupVersion}-${groupChecklistByCategory}`}
                        ref={checklistGridRef}
                        dataSource={checklistData.items}
                        height='100%'
                        allowSorting={false}
                        allowResizing={true}
                        allowGrouping={groupChecklistByCategory}
                        groupSettings={{ columns: groupChecklistByCategory ? ['category'] : [], showDropArea: false, showGroupedColumn: groupChecklistByCategory }}
                        editSettings={{ allowEditing: isEditable, allowAdding: false, allowDeleting: false, mode: 'Normal' }}
                        selectionSettings={{ type: 'Multiple' }}
                        actionBegin={handleChecklistActionBegin}
                        toolbar={isEditable ? [
                          { text: 'Add Row', id: 'checklistAddRow', prefixIcon: 'e-add' },
                          'Edit',
                          'Update',
                          'Cancel',
                          { text: 'Delete Row', id: 'checklistDeleteRow', prefixIcon: 'e-delete' },
                          { text: 'Clear Checklist', id: 'checklistClear', prefixIcon: 'e-cancel' },
                        ] : []}
                        toolbarClick={handleChecklistToolbarClick}
                        rowHeight={42}
                      >
                        <ColumnsDirective>
                          <ColumnDirective
                            headerText='Pass / Fail'
                            width='130'
                            textAlign='Center'
                            allowEditing={false}
                            allowFiltering={false}
                            template={(props) => {
                              const item = props;
                              const doUpdate = item.isCustom
                                ? (u) => handleChecklistCustomItemUpdate(item.customItemId, u)
                                : (u) => handleChecklistItemUpdate(item.templateItemId, u);
                              const setLocalStatus = (newStatus) => {
                                if (newStatus === 0) {
                                  const hasRemark = (item.comments || '').trim().length > 0;
                                  if (hasRemark) {
                                    doUpdate({ status: 0, comments: item.comments });
                                  } else {
                                    setChecklistData(prev => prev ? {
                                      ...prev,
                                      items: prev.items.map(it => {
                                        const match = item.isCustom ? it.customItemId === item.customItemId : it.templateItemId === item.templateItemId;
                                        return match ? { ...it, status: 0 } : it;
                                      }),
                                    } : prev);
                                  }
                                } else {
                                  doUpdate({ status: newStatus, comments: item.comments });
                                }
                              };
                              return (
                                <div style={{ display: 'inline-flex', gap: '6px', alignItems: 'center' }}>
                                  <button type="button" onClick={() => isEditable && setLocalStatus(1)} disabled={!isEditable} title="Pass"
                                    className={`dr-checklist-status-btn pass ${item.status === 1 ? 'active' : ''}`}><CheckCircle size={18} /></button>
                                  <button type="button" onClick={() => isEditable && setLocalStatus(0)} disabled={!isEditable} title="Fail"
                                    className={`dr-checklist-status-btn fail ${item.status === 0 ? 'active' : ''}`}><XCircle size={18} /></button>
                                  <button type="button" onClick={() => isEditable && setLocalStatus(2)} disabled={!isEditable} title="N/A"
                                    className={`dr-checklist-status-btn na ${item.status === 2 ? 'active' : ''}`}><MinusCircle size={18} /></button>
                                </div>
                              );
                            }}
                          />
                          <ColumnDirective field='itemNumber' headerText='No.' width='60' textAlign='Center' allowEditing={false}
                            template={(props) => {
                              const item = props;
                              const idx = checklistData?.items?.findIndex(it =>
                                item.isCustom ? it.customItemId === item.customItemId : it.templateItemId === item.templateItemId
                              );
                              return <span>{idx >= 0 ? idx + 1 : (item.itemNumber ?? '—')}</span>;
                            }}
                          />
                          <ColumnDirective field='category' headerText='Category' width='160' allowEditing={isEditable}
                            template={(props) => <span>{props.category || '\u2014'}</span>}
                          />
                          <ColumnDirective
                            field='itemText'
                            headerText='Item'
                            allowEditing={isEditable}
                            template={(props) => <span>{props.itemText != null && props.itemText !== '' ? props.itemText : '\u2014'}</span>}
                          />
                          <ColumnDirective field='modifiedByEmail' headerText='Modified By' width='150' allowEditing={false}
                            template={(props) => <span style={{ fontSize: '11px', color: '#666' }}>{props.modifiedByEmail || '\u2014'}</span>} />
                          <ColumnDirective field='modifiedDate' headerText='Modified Date' width='150' allowEditing={false}
                            template={(props) => <span style={{ fontSize: '11px', color: '#666' }}>{props.modifiedDate ? new Date(props.modifiedDate).toLocaleString() : '\u2014'}</span>} />
                          <ColumnDirective
                            field='comments'
                            headerText='Remark'
                            minWidth='180'
                            allowEditing={isEditable}
                            template={(props) => <span style={{ whiteSpace: 'pre-wrap' }}>{props.comments ?? '\u2014'}</span>}
                          />
                        </ColumnsDirective>
                        <Inject services={[Toolbar, Edit, Selection, Resize, Group]} />
                      </GridComponent>
                    </div>
                  )}
                  {(!checklistData || !checklistData.templateId) && (formData.DesignReviewChecklistTemplateId || selectedReview?.DesignReviewChecklistTemplateId) && (
                    <div className="dr-empty">Loading checklist...</div>
                  )}
                </>
              )}

              {/* ISSUE TRACKER TAB */}
              {modalTab === 'issues' && (
                <div className="dr-issues-grid-wrap">
                  <GridComponent
                    ref={issueGridRef}
                    dataSource={reviewIssues}
                    toolbar={isEditable ? [{ text: 'Add Issue', id: 'issueAddRow', prefixIcon: 'e-add' }, { text: 'Edit', id: 'edit', prefixIcon: 'e-edit' }, { text: 'Update', id: 'update', prefixIcon: 'e-update' }, { text: 'Cancel', id: 'cancel', prefixIcon: 'e-cancel' }, { text: 'Delete Issue', id: 'issueDeleteRow', prefixIcon: 'e-delete' }] : []}
                    toolbarClick={handleIssueToolbarClick}
                    editSettings={{ allowEditing: isEditable, allowAdding: isEditable, allowDeleting: false, mode: 'Normal' }}
                    selectionSettings={{ type: 'Multiple' }}
                    actionBegin={handleIssueActionBegin}
                  >
                    <ColumnsDirective>
                      <ColumnDirective field="Id" headerText="Id" visible={false} isPrimaryKey />
                      <ColumnDirective field="Status" headerText="Status" width="100" editType="dropdownedit" edit={issueStatusEdit} template={(props) => <span className={`dr-status-badge ${props.Status === 'Closed' ? 'dr-status-closed' : 'dr-status-inreview'}`}>{props.Status}</span>} />
                      <ColumnDirective field="IssueNumber" headerText="#" width="60" allowEditing={false} />
                      <ColumnDirective field="Description" headerText="Description" width="200" />
                      <ColumnDirective field="ResponsibleId" headerText="Responsible" width="140" editType="dropdownedit" edit={issueResponsibleEdit} template={(props) => <span>{props.ResponsibleName || '—'}</span>} />
                      <ColumnDirective field="DueDate" headerText="Due Date" width="120" edit={issueDueDateEdit} template={(props) => {
                        const d = props && (props.DueDate ?? props.dueDate);
                        if (d == null || d === '') return <span>—</span>;
                        const str = typeof d === 'string' ? d.substring(0, 10) : d;
                        try {
                          const dt = new Date(str);
                          return <span>{isNaN(dt.getTime()) ? '—' : dt.toLocaleDateString()}</span>;
                        } catch {
                          return <span>—</span>;
                        }
                      }} />
                      <ColumnDirective field="Remarks" headerText="Remarks" width="180" />
                    </ColumnsDirective>
                    <Inject services={[Toolbar, Edit, Selection, Resize]} />
                  </GridComponent>
                </div>
              )}

              {/* HISTORY TAB */}
              {modalTab === 'history' && (
                <>
                  {/* Review info summary */}
                  {selectedReview && (
                    <div style={{ marginBottom: '14px', padding: '10px 14px', background: '#f8f9fa', borderRadius: '6px', border: '1px solid #e0e0e0' }}>
                      <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', fontSize: '12px', color: '#555' }}>
                        <span><strong>Created:</strong> {selectedReview.CreatedBy} &middot; {new Date(selectedReview.CreatedDate).toLocaleDateString()}</span>
                        {selectedReview.DueDate && <span><strong>Due:</strong> {new Date(selectedReview.DueDate).toLocaleDateString()}</span>}
                        <span><strong>Status:</strong> <span className={`dr-status-badge dr-status-${(selectedReview.Status || '').replace(/\s/g, '').toLowerCase()}`}>{selectedReview.Status}</span></span>
                      </div>
                    </div>
                  )}

                  {/* Reviewer timeline */}
                  <div className="dr-section-title">Reviewer Activity</div>
                  {reviewMembers.length === 0 ? (
                    <div className="dr-empty">No reviewers assigned.</div>
                  ) : (
                    <div style={{ position: 'relative', paddingLeft: '28px', marginBottom: '16px' }}>
                      {reviewMembers.map((m, idx) => {
                        const isCompleted = m.Status === 'Completed';
                        const isLast = idx === reviewMembers.length - 1;
                        const dotColor = isCompleted ? '#388e3c' : '#bdbdbd';
                        const dotBg = isCompleted ? '#e8f5e9' : '#f5f5f5';
                        return (
                          <div key={m.Id} style={{ position: 'relative', paddingBottom: isLast ? 0 : '14px' }}>
                            {!isLast && (
                              <div style={{ position: 'absolute', left: '-18px', top: '22px', bottom: 0, width: '2px', background: isCompleted ? '#a5d6a7' : '#e0e0e0' }} />
                            )}
                            <div style={{ position: 'absolute', left: '-26px', top: '2px', width: '18px', height: '18px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: dotBg, border: `2px solid ${dotColor}` }}>
                              {isCompleted ? (
                                <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke={dotColor} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
                              ) : (
                                <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke={dotColor} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10" /></svg>
                              )}
                            </div>
                            <div style={{ padding: '5px 10px', borderRadius: '5px', border: '1px solid #eee', background: '#fff' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <div style={{ width: '24px', height: '24px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: avatarColor(m.MemberId), color: '#fff', fontSize: '10px', fontWeight: 600, flexShrink: 0 }}>
                                  {getInitials(m.DisplayName)}
                                </div>
                                <span style={{ fontSize: '12px', fontWeight: 500, color: '#333' }}>{m.DisplayName}</span>
                                <span style={{ fontSize: '10px', color: '#999' }}>{m.Email}</span>
                                <span style={{ fontSize: '10px', fontWeight: 500, padding: '1px 6px', borderRadius: '3px', background: dotBg, color: dotColor, marginLeft: 'auto' }}>
                                  {isCompleted ? 'Completed' : m.Status}
                                </span>
                              </div>
                              {m.CompletedDate && (
                                <div style={{ fontSize: '10px', color: '#999', marginTop: '2px' }}>
                                  Completed on {new Date(m.CompletedDate).toLocaleDateString()}
                                </div>
                              )}
                              {m.Comments && (
                                <div style={{ fontSize: '11px', color: '#555', marginTop: '3px', padding: '4px 6px', background: '#f9f9f9', borderRadius: '4px', fontStyle: 'italic' }}>
                                  &ldquo;{m.Comments}&rdquo;
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Lifecycle events */}
                  {(selectedReview?.ClosedDate || selectedReview?.CancelledDate) && (
                    <>
                      <div className="dr-section-title">Lifecycle Events</div>
                      <div style={{ border: '1px solid #e0e0e0', borderRadius: '6px', overflow: 'hidden' }}>
                        {selectedReview.CancelledDate && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 14px', borderBottom: selectedReview.ClosedDate ? '1px solid #f0f0f0' : 'none' }}>
                            <span style={{ fontSize: '11px', fontWeight: 600, padding: '2px 8px', borderRadius: '10px', color: '#fff', background: '#c62828' }}>Cancelled</span>
                            <span style={{ fontSize: '12px', color: '#555' }}>
                              {selectedReview.CancelledBy} &middot; {new Date(selectedReview.CancelledDate).toLocaleDateString()}
                            </span>
                          </div>
                        )}
                        {selectedReview.ClosedDate && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 14px' }}>
                            <span style={{ fontSize: '11px', fontWeight: 600, padding: '2px 8px', borderRadius: '10px', color: '#fff', background: '#2e7d32' }}>Closed</span>
                            <span style={{ fontSize: '12px', color: '#555' }}>
                              {selectedReview.ClosedBy} &middot; {new Date(selectedReview.ClosedDate).toLocaleDateString()}
                            </span>
                          </div>
                        )}
                      </div>
                    </>
                  )}

                  {/* Comments history */}
                  {reviewComments.length > 0 && (
                    <>
                      <div className="dr-section-title" style={{ marginTop: '16px' }}>
                        <span>Comments ({reviewComments.length})</span>
                      </div>
                      {reviewComments.map(c => (
                        <div key={c.Id} className="dr-comment-item">
                          <div className="dr-comment-header">
                            <span className="dr-comment-author">{c.DisplayName}</span>
                            <span className="dr-comment-date">{new Date(c.CreatedDate).toLocaleString()}</span>
                          </div>
                          <div className="dr-comment-text">{c.CommentText}</div>
                        </div>
                      ))}
                    </>
                  )}
                </>
              )}

            </div>

            <div className="dr-modal-footer">
              {isDraft && selectedReview && (
                <button
                  className="dr-btn dr-btn-success"
                  onClick={() => handleLifecycleAction('start')}
                  disabled={saving || !reviewMembers?.length}
                  title={!reviewMembers?.length ? 'Add at least one reviewer before starting' : ''}
                >
                  Start Review
                </button>
              )}
              {isInReview && selectedReview && (
                <>
                  <button className="dr-btn dr-btn-success" onClick={() => handleLifecycleAction('close')} disabled={saving}>Close Review</button>
                  <button className="dr-btn dr-btn-danger" onClick={() => handleLifecycleAction('cancel')} disabled={saving}>Cancel Review</button>
                </>
              )}
              {isEditable && (
                <button className="dr-btn dr-btn-primary" onClick={handleSaveReview} disabled={saving}>
                  {saving ? 'Saving...' : selectedReview ? 'Save Changes' : 'Create Review'}
                </button>
              )}
              <button className="dr-btn dr-btn-outline" onClick={closeModal}>Close</button>
            </div>
          </div>
        </div>
      )}

      {/* Warning: Not all reviewers completed */}
      {showReviewersWarningModal && (
        <div className="dr-warning-modal-overlay" onClick={() => setShowReviewersWarningModal(false)}>
          <div className="dr-warning-modal" onClick={(e) => e.stopPropagation()}>
            <div className="dr-warning-modal-header">
              <h2 className="dr-warning-modal-title">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" style={{ flexShrink: 0 }}>
                  <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z"/>
                </svg>
                Cannot Create New Revision
              </h2>
              <button className="dr-warning-modal-close" onClick={() => setShowReviewersWarningModal(false)}>&times;</button>
            </div>
            <div className="dr-warning-modal-body">
              <p>All reviewers must complete their review before a new revision can be created.</p>
              <div className="dr-warning-modal-list">
                <p>Reviewers not yet completed:</p>
                <ul>
                  {incompleteReviewers.map((name, i) => <li key={i}>{name}</li>)}
                </ul>
              </div>
            </div>
            <div className="dr-warning-modal-footer">
              <button className="dr-btn dr-btn-outline" onClick={() => setShowReviewersWarningModal(false)}>OK</button>
            </div>
          </div>
        </div>
      )}

      {/* PDF Viewer Modal */}
      {viewerDoc && (
        <DesignReviewViewerModal
          reviewId={selectedReview?.Id}
          documentId={viewerDoc.documentId}
          docNumber={viewerDoc.docNumber}
          docTitle={viewerDoc.docTitle}
          docRev={viewerDoc.docRev}
          hasPdf={viewerDoc.hasPdf}
          readOnly={isReadOnly}
          onClose={() => { setViewerDoc(null); loadReviewDetails(selectedReview?.Id); }}
          onSaveFailed={(msg) => showNotification(msg, 'error')}
          projectId={selectedReview?.ProjectId}
          groupNumber={selectedReview?.GroupId != null ? (groups.find((g) => g.Id === selectedReview.GroupId)?.GroupNumber) : undefined}
          designTitle={selectedReview?.Title || formData?.Title}
          reviewNumber={selectedReview?.ReviewNumber}
        />
      )}
    </div>
  );
}

export default DesignReviews;
