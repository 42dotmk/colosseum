import { lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from '@/contexts/AuthContext';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { Toaster } from '@/components/ui/toaster';
import Layout from '@/components/Layout';
import ProtectedRoute from '@/components/ProtectedRoute';
import PageBoundary from '@/components/PageBoundary';

const RegisterPage = lazy(() => import('@/pages/register/RegisterPage'));
const LoginPage = lazy(() => import('@/pages/login/LoginPage'));
const EventsPage = lazy(() => import('@/pages/EventsPage/EventsPage'));
const EventDetailPage = lazy(() => import('@/pages/EventDetail/EventDetailPage'));
const ProfilePage = lazy(() => import('@/pages/profile/ProfilePage'));
const CompetePage = lazy(() => import('@/pages/CompetePage/CompetePage'));
const TrainingPage = lazy(() => import('@/pages/TrainingPage/TrainingPage'));
const TrainingLeaderboardPage = lazy(() => import('@/pages/TrainingLeaderboardPage'));
const TutorialsPage = lazy(() => import('@/pages/TutorialsPage/TutorialsPage'));
const TutorialDetailPage = lazy(() => import('@/pages/TutorialDetailPage/TutorialDetailPage'));

function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            {/* Public routes */}
            <Route
              path="/login"
              element={
                <PageBoundary key="login" className="min-h-dvh">
                  <LoginPage />
                </PageBoundary>
              }
            />
            <Route
              path="/register"
              element={
                <PageBoundary key="register" className="min-h-dvh">
                  <RegisterPage />
                </PageBoundary>
              }
            />

            {/* Protected routes */}
            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <Layout>
                    <EventsPage />
                  </Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/event/:eventId"
              element={
                <ProtectedRoute>
                  <Layout>
                    <EventDetailPage />
                  </Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/compete/:problemId"
              element={
                <ProtectedRoute>
                  <Layout>
                    <CompetePage />
                  </Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/profile"
              element={
                <ProtectedRoute>
                  <Layout>
                    <ProfilePage />
                  </Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/training"
              element={
                <ProtectedRoute>
                  <Layout>
                    <TrainingPage />
                  </Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/training/leaderboard"
              element={
                <ProtectedRoute>
                  <Layout>
                    <TrainingLeaderboardPage />
                  </Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/tutorials"
              element={
                <ProtectedRoute>
                  <Layout>
                    <TutorialsPage />
                  </Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/tutorials/:tutorialId"
              element={
                <ProtectedRoute>
                  <Layout>
                    <TutorialDetailPage />
                  </Layout>
                </ProtectedRoute>
              }
            />

            {/* Catch all */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          <Toaster />
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
