import React, { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useAuthStore } from './lib/stores/authStore';
import { useSubscriptions } from './lib/hooks/useSubscriptions';

// Pages
import Login from './pages/Login';
import Register from './pages/Register';
import Onboarding from './pages/Onboarding';
import ParentPin from './pages/ParentPin';
import PairDevice from './pages/PairDevice';
import Child from './pages/Child';
import Parent from './pages/Parent';
import Manage from './pages/Manage';
import NewTask from './pages/tasks/New';
import EditTask from './pages/tasks/Edit';
import NewReward from './pages/rewards/New';
import EditReward from './pages/rewards/Edit';
import Canguru from './pages/Canguru';

function DataSubscriptions() {
  useSubscriptions();
  return null;
}

function AppRoutes() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isLoading = useAuthStore((s) => s.isLoading);
  const role = useAuthStore((s) => s.role);
  const parentExpiresAt = useAuthStore((s) => s.parentExpiresAt);
  const needsOnboarding = useAuthStore((s) => s.needsOnboarding);


  useEffect(() => {
    if (!parentExpiresAt) return;
    const timeout = window.setTimeout(
      () => window.dispatchEvent(new Event('galo-parent-locked')),
      Math.max(0, Date.parse(parentExpiresAt) - Date.now()),
    );
    return () => window.clearTimeout(timeout);
  }, [parentExpiresAt]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-galo-black flex items-center justify-center">
        <span className="text-5xl animate-pulse">⭐</span>
      </div>
    );
  }

  if (needsOnboarding) return <Onboarding />;

  return (
    <>
      {isAuthenticated && <DataSubscriptions />}
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/parent/pair" element={
          !isAuthenticated ? <Navigate to="/login?next=pair" replace />
          : role === 'parent' ? <PairDevice />
          : <Navigate to="/parent-pin?next=pair" replace />
        } />
        <Route path="/register" element={<Register />} />
        <Route
          path="/parent-pin"
          element={isAuthenticated ? <ParentPin /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/child"
          element={isAuthenticated ? <Child /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/child/canguru"
          element={isAuthenticated ? <Canguru /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/parent"
          element={
            !isAuthenticated ? <Navigate to="/login" replace />
            : role === 'parent' ? <Parent />
            : <Navigate to="/parent-pin" replace />
          }
        />
        <Route
          path="/parent/manage"
          element={
            !isAuthenticated ? <Navigate to="/login" replace />
            : role === 'parent' ? <Manage />
            : <Navigate to="/parent-pin" replace />
          }
        />
        <Route
          path="/parent/tasks/new"
          element={
            !isAuthenticated ? <Navigate to="/login" replace />
            : role === 'parent' ? <NewTask />
            : <Navigate to="/parent-pin" replace />
          }
        />
        <Route
          path="/parent/tasks/:id"
          element={
            !isAuthenticated ? <Navigate to="/login" replace />
            : role === 'parent' ? <EditTask />
            : <Navigate to="/parent-pin" replace />
          }
        />
        <Route
          path="/parent/rewards/new"
          element={
            !isAuthenticated ? <Navigate to="/login" replace />
            : role === 'parent' ? <NewReward />
            : <Navigate to="/parent-pin" replace />
          }
        />
        <Route
          path="/parent/rewards/:id"
          element={
            !isAuthenticated ? <Navigate to="/login" replace />
            : role === 'parent' ? <EditReward />
            : <Navigate to="/parent-pin" replace />
          }
        />
        <Route
          path="/"
          element={
            isAuthenticated
              ? role === 'parent'
                ? <Navigate to="/parent" replace />
                : <Navigate to="/child" replace />
              : <Navigate to="/login" replace />
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}

export default function App() {
  const initAuth = useAuthStore((s) => s.initAuth);

  useEffect(() => {
    const unsubscribe = initAuth();
    return unsubscribe;
  }, [initAuth]);

  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
