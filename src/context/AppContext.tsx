import React, { createContext, useContext, useEffect, useState } from 'react';
import { UserRole, NotificationItem } from '../types';
import { translations } from '../locales/translations';
import { api } from '../services/api';
import { auth, db } from '../lib/firebase';
import {
  onAuthStateChanged,
  signInAnonymously,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  reload,
  User,
} from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';

export type AppLanguage = 'en' | 'ta';
export type AppTab =
  | 'home'
  | 'file'
  | 'track'
  | 'history'
  | 'assistant'
  | 'officer'
  | 'admin'
  | 'intelligence'
  | 'analytics'
  | 'superadmin'
  | 'directory'
  | 'privacy'
  | 'terms'
  | 'cookies';

interface ToastInfo {
  id: string;
  message: string;
  type: 'success' | 'error' | 'info' | 'warning';
}

interface AppContextType {
  language: AppLanguage;
  setLanguage: (lang: AppLanguage) => void;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  t: typeof translations.en;
  role: UserRole;
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  trackId: string;
  setTrackId: (id: string) => void;
  navigateToTrack: (id: string) => void;
  notifications: NotificationItem[];
  unreadCount: number;
  markAsRead: (id: string) => void;
  refreshKey: number;
  triggerRefresh: () => void;
  toasts: ToastInfo[];
  showToast: (message: string, type?: ToastInfo['type']) => void;
  removeToast: (id: string) => void;
  user: User | null;
  isAdmin: boolean;
  isOfficer: boolean;
  isSuperAdmin: boolean;
  authLoading: boolean;
  isCitizenVerified: boolean;
  refreshAuthenticatedUser: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  resetAdminPassword: (email: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguage] = useState<AppLanguage>('en');
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('theervu-theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [trackId, setTrackId] = useState('');
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [refreshKey, setRefreshKey] = useState(0);
  const [toasts, setToasts] = useState<ToastInfo[]>([]);
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<UserRole>('CITIZEN');
  const [authLoading, setAuthLoading] = useState(true);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('theervu-theme', theme);
    } catch {
      // ignore storage failure
    }
  }, [theme]);

  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setAuthLoading(true);
      setUser(nextUser);
      setRole('CITIZEN');

      if (!nextUser) {
        try {
          await signInAnonymously(auth);
        } catch (error) {
          console.error('Anonymous citizen session could not be created:', error instanceof Error ? error.name : 'unknown');
        } finally {
          setAuthLoading(false);
        }
        return;
      }

      try {
        // Resolve role from backend RBAC API first when available
        const token = await nextUser.getIdToken();
        const meRes = await fetch('/api/me', { headers: { Authorization: `Bearer ${token}` } }).catch(() => null);
        if (meRes && meRes.ok) {
          const data = await meRes.json();
          if (data?.user?.role && ['CITIZEN', 'OFFICER', 'ADMIN', 'SUPER_ADMIN'].includes(data.user.role)) {
            setRole(data.user.role);
            setAuthLoading(false);
            return;
          }
        }
        // Fallback to existing Firestore admins check for backward compatibility
        const adminSnap = await getDoc(doc(db, 'admins', nextUser.uid));
        if (nextUser.emailVerified && adminSnap.exists() && adminSnap.data()?.active === true) {
          setRole('ADMIN');
        }
      } catch {
        // Keep least-privilege CITIZEN role
      } finally {
        setAuthLoading(false);
      }
    });

    return unsubscribe;
  }, []);

  const login = async (email: string, password: string) => {
    const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
    const token = await credential.user.getIdToken();
    const meRes = await fetch('/api/me', { headers: { Authorization: `Bearer ${token}` } }).catch(() => null);
    if (meRes && meRes.ok) {
      const data = await meRes.json();
      const resolvedRole = data?.user?.role as UserRole | undefined;
      if (resolvedRole && resolvedRole !== 'CITIZEN') {
        setRole(resolvedRole);
        setActiveTab(resolvedRole === 'OFFICER' ? 'officer' : resolvedRole === 'SUPER_ADMIN' ? 'superadmin' : 'intelligence');
        return;
      }
    }
    const adminSnap = await getDoc(doc(db, 'admins', credential.user.uid));
    if (!credential.user.emailVerified || !adminSnap.exists() || adminSnap.data()?.active !== true) {
      await signOut(auth);
      throw new Error('This account is not verified or is not authorized for the staff portal.');
    }
    setRole('ADMIN');
    setActiveTab('intelligence');
  };

  const logout = async () => {
    await signOut(auth);
    setRole('CITIZEN');
    setActiveTab('home');
  };

  const resetAdminPassword = async (email: string) => {
    if (!email.trim()) throw new Error('Enter your staff email first.');
    await sendPasswordResetEmail(auth, email.trim());
  };

  const t = translations[language] || translations.en;
  const isSuperAdmin = role === 'SUPER_ADMIN';
  const isAdmin = role === 'ADMIN' || role === 'SUPER_ADMIN';
  const isOfficer = role === 'OFFICER' || isAdmin;
  const isCitizenVerified = Boolean(user && !user.isAnonymous && (user.emailVerified || user.phoneNumber));

  const refreshAuthenticatedUser = async () => {
    const currentUser = auth.currentUser;
    if (!currentUser) return;
    await reload(currentUser);
    await currentUser.getIdToken(true);
    setUser(auth.currentUser);
  };

  const triggerRefresh = () => setRefreshKey((prev) => prev + 1);

  const showToast = (message: string, type: ToastInfo['type'] = 'success') => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, message, type }]);
    window.setTimeout(() => removeToast(id), 4500);
  };

  const removeToast = (id: string) => setToasts((prev) => prev.filter((toast) => toast.id !== id));

  const navigateToTrack = (id: string) => {
    setTrackId(id);
    setActiveTab('track');
  };

  useEffect(() => {
    if (!isAdmin && !isOfficer) {
      setNotifications([]);
      return;
    }
    api.getNotifications().then(setNotifications).catch(() => setNotifications([]));
  }, [isAdmin, isOfficer, refreshKey]);

  const markAsRead = async (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    await api.markNotificationRead(id).catch(() => {});
  };

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <AppContext.Provider
      value={{
        language,
        setLanguage,
        theme,
        toggleTheme,
        t,
        role,
        activeTab,
        setActiveTab,
        trackId,
        setTrackId,
        navigateToTrack,
        notifications,
        unreadCount,
        markAsRead,
        refreshKey,
        triggerRefresh,
        toasts,
        showToast,
        removeToast,
        user,
        isAdmin,
        isOfficer,
        isSuperAdmin,
        authLoading,
        isCitizenVerified,
        refreshAuthenticatedUser,
        login,
        resetAdminPassword,
        logout,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp must be used within an AppProvider');
  return context;
};
