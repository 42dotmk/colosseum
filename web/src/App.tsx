import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from '@/contexts/AuthContext';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { Toaster } from '@/components/ui/toaster';
import Layout from '@/components/Layout';
import ProtectedRoute from '@/components/ProtectedRoute';
import RegisterPage from '@/pages/register/RegisterPage';
import LoginPage from '@/pages/login/LoginPage';
import EventsPage from '@/pages/EventsPage';
import EventDetailPage from '@/pages/EventDetail/EventDetailPage';
import ProfilePage from '@/pages/profile/ProfilePage';
import CompetePage from '@/pages/CompetePage/CompetePage';
import TrainingPage from '@/pages/TrainingPage';
import TrainingLeaderboardPage from '@/pages/TrainingLeaderboardPage';
import TutorialsPage from '@/pages/TutorialsPage/TutorialsPage';
import TutorialDetailPage from '@/pages/TutorialDetailPage/TutorialDetailPage';

function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            {/* Public routes */}
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />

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
