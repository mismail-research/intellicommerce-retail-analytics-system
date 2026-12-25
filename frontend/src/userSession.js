import { useEffect, useState } from 'react';

/**
 * Signed-in user, shared between the header, sidebar and Profile page.
 * Stored in localStorage (as before); saveSession() also notifies every
 * component using useCurrentUser() so edits show up everywhere at once.
 */
const EVENT = 'ic-user-updated';

export function getUser() {
  try {
    return JSON.parse(localStorage.getItem('user') || '{}');
  } catch {
    return {};
  }
}

export function saveSession(user, token) {
  if (token) localStorage.setItem('token', token);
  if (user) localStorage.setItem('user', JSON.stringify(user));
  window.dispatchEvent(new Event(EVENT));
}

export function useCurrentUser() {
  const [user, setUser] = useState(getUser);
  useEffect(() => {
    const sync = () => setUser(getUser());
    window.addEventListener(EVENT, sync);
    window.addEventListener('storage', sync);  // other tabs
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  return user;
}

export function displayNameOf(user) {
  return user?.name || (user?.email ? user.email.split('@')[0] : 'User');
}

export function initialsOf(name) {
  if (!name) return 'U';
  const parts = name.trim().split(/\s+/);
  return (parts.length >= 2 ? parts[0][0] + parts[1][0] : name.slice(0, 2)).toUpperCase();
}

/** Log out: forget everything except display preferences. */
export function clearSession() {
  const theme = localStorage.getItem('theme');
  localStorage.clear();
  if (theme) localStorage.setItem('theme', theme);
}
