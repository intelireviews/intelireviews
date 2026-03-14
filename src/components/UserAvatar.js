import React, { useState, useEffect } from 'react';
import API_BASE_URL from '../config/api';
import { getAuthHeaders } from '../utils/auth';

const MEMBERS_API = `${API_BASE_URL}/api/members`;

const AVATAR_COLORS = ['#1976d2', '#388e3c', '#e65100', '#7b1fa2', '#c62828', '#00838f', '#4527a0', '#2e7d32', '#d84315', '#1565c0'];
function avatarColor(id) {
  return AVATAR_COLORS[(id || 0) % AVATAR_COLORS.length];
}

function getInitials(name) {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

const photoCache = new Map();

function UserAvatar({ memberId, displayName, email, size = 32, title }) {
  const [photo, setPhoto] = useState(photoCache.get(memberId));
  const [loaded, setLoaded] = useState(!!photoCache.get(memberId));

  useEffect(() => {
    if (!memberId || memberId <= 0) {
      setLoaded(true);
      return;
    }
    const cached = photoCache.get(memberId);
    if (cached) {
      setPhoto(cached);
      setLoaded(true);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const headers = await getAuthHeaders();
        const res = await fetch(`${MEMBERS_API}/${memberId}/photo`, { headers });
        if (cancelled) return;
        if (res.ok) {
          const data = await res.json();
          if (data.photo) {
            photoCache.set(memberId, data.photo);
            setPhoto(data.photo);
          }
        }
      } catch (_) { /* ignore */ }
      setLoaded(true);
    })();
    return () => { cancelled = true; };
  }, [memberId]);

  const s = Math.max(16, Math.min(64, size));
  const name = displayName || email || '';

  if (photo) {
    return (
      <img
        src={photo}
        alt={name || 'User'}
        title={title || name}
        style={{
          width: s,
          height: s,
          borderRadius: '50%',
          objectFit: 'cover',
          flexShrink: 0,
        }}
      />
    );
  }

  return (
    <div
      title={title || name}
      style={{
        width: s,
        height: s,
        borderRadius: '50%',
        flexShrink: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: avatarColor(memberId),
        color: '#fff',
        fontSize: s < 24 ? 10 : s < 32 ? 11 : 12,
        fontWeight: 600,
      }}
    >
      {getInitials(name)}
    </div>
  );
}

export default UserAvatar;
