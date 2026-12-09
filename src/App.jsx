import React, { useEffect, useState } from 'react';
import { AuthProvider, getDefaultRouteForRole, useAuth } from './context/AuthContext';
import Layout, { ForbiddenScreen } from './components/Layout';
import UserGuideDrawer from './components/UserGuideDrawer';
import LoginPage from './pages/LoginPage';
import PatientsPage from './pages/PatientsPage';
import ScreeningPage from './pages/ScreeningPage';
import ResultsPage from './pages/ResultsPage';
import ReviewQueuePage from './pages/ReviewQueuePage';
import HistoryPage from './pages/HistoryPage';
import AdminPage from './pages/AdminPage';

function AppRouter() {
  const { user, loading, canAccessPage } = useAuth();
  const [activePage, setActivePage] = useState('patients');
  const [previousPage, setPreviousPage] = useState('history');
  const [selectedScreening, setSelectedScreening] = useState(null);
  const [screeningPrefill, setScreeningPrefill] = useState(null);
  const [guideOpen, setGuideOpen] = useState(false);

  // Reset active route when user logs in / switches role
  useEffect(() => {
    if (user) {
      setActivePage(getDefaultRouteForRole(user.role));
      setSelectedScreening(null);
      setScreeningPrefill(null);
    }
  }, [user]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-900 text-slate-200 text-sm font-semibold">
        Initializing RetiSight Clinical Session...
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <LoginPage onOpenGuide={() => setGuideOpen(true)} />
        <UserGuideDrawer open={guideOpen} onClose={() => setGuideOpen(false)} />
      </>
    );
  }

  const handleOpenResult = (screening) => {
    setPreviousPage(activePage);
    setSelectedScreening(screening);
    setActivePage('results');
  };

  const handleStartScreeningFromPatient = ({ patient, eyeSide, consent }) => {
    setScreeningPrefill({ patient, eyeSide, consent });
    setActivePage('screening');
  };

  const handleScreenOtherEye = (screening, targetEye) => {
    setScreeningPrefill({
      patient: {
        id: screening.patient_id,
        full_name: screening.patient_name,
        age: screening.patient_age,
        gender: screening.patient_gender,
        medical_history: screening.patient_medical_history,
      },
      eyeSide: targetEye,
      consent: screening.consent,
    });
    setActivePage('screening');
  };

  const renderPageContent = () => {
    if (!canAccessPage(activePage)) {
      return (
        <ForbiddenScreen
          currentRoute={activePage}
          userRole={user.role}
          onNavigateDefault={() => setActivePage(getDefaultRouteForRole(user.role))}
        />
      );
    }

    if (activePage === 'patients') {
      return <PatientsPage onStartScreening={handleStartScreeningFromPatient} />;
    }
    if (activePage === 'screening') {
      return (
        <ScreeningPage
          prefillContext={screeningPrefill}
          onScreeningComplete={(newScreening) => {
            setPreviousPage('history');
            setSelectedScreening(newScreening);
            setActivePage('results');
          }}
        />
      );
    }
    if (activePage === 'results') {
      return (
        <ResultsPage
          screening={selectedScreening}
          onBack={() => setActivePage(previousPage || getDefaultRouteForRole(user.role))}
          onScreenOtherEye={handleScreenOtherEye}
          onScreeningUpdated={(updated) => setSelectedScreening(updated)}
        />
      );
    }
    if (activePage === 'queue') {
      return <ReviewQueuePage onOpenResult={handleOpenResult} />;
    }
    if (activePage === 'history') {
      return <HistoryPage onOpenResult={handleOpenResult} />;
    }
    if (activePage === 'admin') {
      return <AdminPage />;
    }
    return null;
  };

  return (
    <>
      <Layout
        activePage={activePage}
        onNavigate={(page) => {
          if (page !== 'screening') setScreeningPrefill(null);
          setActivePage(page);
        }}
        onOpenGuide={() => setGuideOpen(true)}
      >
        {renderPageContent()}
      </Layout>
      <UserGuideDrawer open={guideOpen} onClose={() => setGuideOpen(false)} />
    </>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppRouter />
    </AuthProvider>
  );
}
