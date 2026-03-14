import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import API_BASE_URL from '../config/api';
import { getAuthHeaders } from '../utils/auth';

const PROJECT_USER_FILTER_API = `${API_BASE_URL}/api/project-user-filter`;

const TimeControlFilterContext = createContext(null);

export function TimeControlFilterProvider({ projectId, children }) {
  const [excludedUserEmails, setExcludedUserEmailsState] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);

  const fetchFilter = useCallback(async () => {
    if (!projectId) {
      setExcludedUserEmailsState(null);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`${PROJECT_USER_FILTER_API}?projectId=${projectId}`, { headers });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setExcludedUserEmailsState(data.excludedUserEmails ?? null);
    } catch (err) {
      console.error('TimeControlFilterContext fetch error:', err);
      setError(err.message);
      setExcludedUserEmailsState(null);
    } finally {
      setIsLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    fetchFilter();
  }, [fetchFilter]);

  const setExcludedUserEmails = useCallback(async (emails) => {
    if (!projectId) return;
    setError(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(PROJECT_USER_FILTER_API, {
        method: 'PUT',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          excludedUserEmails: emails == null || (Array.isArray(emails) && emails.length === 0) ? null : emails,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `HTTP ${res.status}`);
      }
      const data = await res.json();
      setExcludedUserEmailsState(data.excludedUserEmails ?? null);
    } catch (err) {
      console.error('TimeControlFilterContext save error:', err);
      setError(err.message);
      throw err;
    }
  }, [projectId]);

  const value = {
    projectId,
    excludedUserEmails,
    setExcludedUserEmails,
    isLoading,
    error,
    refetch: fetchFilter,
  };

  return (
    <TimeControlFilterContext.Provider value={value}>
      {children}
    </TimeControlFilterContext.Provider>
  );
}

export function useTimeControlFilter() {
  const ctx = useContext(TimeControlFilterContext);
  if (!ctx) {
    throw new Error('useTimeControlFilter must be used within TimeControlFilterProvider');
  }
  return ctx;
}
