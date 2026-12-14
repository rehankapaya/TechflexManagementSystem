import React, { createContext, useContext, useState, useEffect, useMemo } from 'react';
import { auth, db } from '../firebase';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { ref, get } from 'firebase/database';
import { clearAllCachedNodes } from '../utils/localCache';

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  // Initialize state immediately from LocalStorage so returning users don't block on white screen
  const [currentUser, setCurrentUser] = useState(() => {
    try {
      const savedUser = localStorage.getItem('app_user');
      return savedUser ? JSON.parse(savedUser) : null;
    } catch {
      return null;
    }
  });

  // If we already have a cached user, don't block the initial render waiting for network
  const [loading, setLoading] = useState(() => {
    try {
      return !localStorage.getItem('app_user');
    } catch {
      return true;
    }
  });

  useEffect(() => {
    // Safety guard so a flaky mobile network never leaves ProtectedRoute stuck forever
    const fallbackTimer = setTimeout(() => {
      setLoading(false);
    }, 6000);

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      clearTimeout(fallbackTimer);
      try {
        if (user) {
          // Immediately preserve basic user session while refreshing profile
          const userRef = ref(db, `users/${user.uid}`);
          const snapshot = await get(userRef);

          if (snapshot.exists()) {
            const fullUserData = { ...user, ...snapshot.val() };
            setCurrentUser(fullUserData);
            try {
              localStorage.setItem('app_user', JSON.stringify(fullUserData));
            } catch {
              // Ignore storage errors
            }
          } else {
            const minimalUser = {
              uid: user.uid,
              email: user.email,
              displayName: user.displayName,
            };
            setCurrentUser((prev) => ({ ...minimalUser, ...(prev || {}) }));
          }
        } else {
          setCurrentUser(null);
          try {
            localStorage.removeItem('app_user');
          } catch {
            // Ignore
          }
        }
      } catch (err) {
        console.warn('Auth profile sync warning:', err);
      } finally {
        setLoading(false);
      }
    });

    return () => {
      clearTimeout(fallbackTimer);
      unsubscribe();
    };
  }, []);

  const logout = async () => {
    await signOut(auth);
    localStorage.removeItem('app_user');
    await clearAllCachedNodes();
    setCurrentUser(null);
  };

  const value = useMemo(() => ({
    currentUser,
    setCurrentUser,
    loading,
    logout,
    isAdmin: currentUser?.role === 'admin',
    isTeacher: currentUser?.role === 'teacher',
    isCashier: currentUser?.role === 'feescashier'
  }), [currentUser, loading]);

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
