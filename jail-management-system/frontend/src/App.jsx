// App.jsx: every route in the app, grouped by who may open it
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation, useParams } from 'react-router-dom';
import RoleSelectionRegister from './pages/auth/RoleSelectionRegister';
import RegisterVisitor from './pages/auth/RegisterVisitor';
import RegisterWarden from './pages/auth/RegisterWarden';
import Login from './pages/auth/Login';
import ForgotPassword from './pages/auth/ForgotPassword';
import ResetPassword from './pages/auth/ResetPassword';
import VerifyEmail from './pages/auth/VerifyEmail';
import LandingPage from './pages/public/LandingPage';
import VisitorHomePage from './pages/visitor/VisitorHomePage';
import VisitationRequest from './pages/visitor/VisitationRequest';
import VisitationHistory from './pages/visitor/VisitationHistory';
import GuidelinesPage from './pages/public/Guidelines';

import WardenHome from './pages/warden/WardenHomePage';
import JailerHomePage from './pages/jailer/JailerHomePage';
import PrisonerManager from './pages/jailer/PrisonerManager';
import VisitationHandle from './pages/jailer/VisitationHandle';
import IncidentReports from './pages/jailer/IncidentReports';
import CellManager from './pages/jailer/CellManager';

import AllTransfers from './pages/warden/AllTransfers';
import PrisonerTransfers from './pages/warden/PrisonerTransfers';
import PendingTransfers from './pages/warden/PendingTransfers';
import IncidentFreqReport from './pages/warden/IncidentFreqReport';
import PrisonerDemographicsReport from './pages/warden/PrisonerDemographicsReport';
import ManageGuidelines from './pages/warden/ManageGuidelines';
import ManageJailers from './pages/warden/ManageJailers';
import AuditLog from './pages/warden/AuditLog';
import RequestTransfer from './pages/staff/RequestTransfer';
import ProtectedRoute from './components/ProtectedRoute';
import AppLayout from './components/AppLayout';
import { ToastProvider } from './components/Toasts';
import SessionExpiredDialog from './components/SessionExpiredDialog';

// Old prisoner-lookup addresses (…/history/<id>, and …/history/prisoner for
// the empty search) now live under …/prisoner.
const OldPrisonerHistoryRedirect = () => {
    const { id } = useParams();
    const to = id === 'prisoner' ? '/warden/manage-transfers/prisoner' : `/warden/manage-transfers/prisoner/${id}`;
    return <Navigate to={to} replace />;
};

// The old per-role login pages (/login/visitor etc.): one login page now.
// Keeps ?reason=deactivated.
const OldLoginRedirect = () => {
    const { search } = useLocation();
    return <Navigate to={`/login${search}`} replace />;
};

function App() {
    return (
        <Router>
            <ToastProvider>
                {/* Asks for the password again when a login expires mid-session */}
                <SessionExpiredDialog />
                <Routes>
                    <Route path="/" element={<LandingPage />} />

                    {/* General Registration and Login Routes */}
                    <Route path="/register" element={<RoleSelectionRegister />} />
                    <Route path="/login" element={<Login />} />
                    <Route path="/forgot-password" element={<ForgotPassword />} />
                    <Route path="/reset-password" element={<ResetPassword />} />
                    <Route path="/verify-email" element={<VerifyEmail />} />

                    {/* Specific Registration Routes */}
                    <Route path="/register/visitor" element={<RegisterVisitor />} />

                    <Route path="/login/:userType" element={<OldLoginRedirect />} />

                    {/* Every logged-in page sits in the app frame (sidebar + page) */}
                    <Route element={<AppLayout />}>
                        {/* Also open to logged-out users, who see them without the frame */}
                        {/* Guidelines are public, like the API behind them */}
                        <Route path="/guidelines" element={<GuidelinesPage />} />
                        {/* First-time setup, or a logged-in warden adding a colleague (the page checks which) */}
                        <Route path="/register/warden" element={<RegisterWarden />} />

                        {/* Visitor Panel Routes */}
                        <Route element={<ProtectedRoute roles={['visitor']} />}>
                            <Route path="/home" element={<VisitorHomePage />} />
                            <Route path="/visitation-request" element={<VisitationRequest />} />
                            <Route path="/visitation-history" element={<VisitationHistory />} />
                        </Route>

                        {/* Warden Panel Routes */}
                        <Route element={<ProtectedRoute roles={['warden']} />}>
                            <Route path="/warden/home" element={<WardenHome />} />
                            {/* The old menu pages: the sidebar now links straight to their entries */}
                            <Route path="/warden/manage-transfers" element={<Navigate to="/warden/manage-transfers/pending" replace />} />
                            <Route path="/warden/manage-transfers/history" element={<AllTransfers />} />
                            <Route path="/warden/manage-transfers/history/:id" element={<OldPrisonerHistoryRedirect />} />
                            <Route path="/warden/manage-transfers/prisoner" element={<PrisonerTransfers />} />
                            <Route path="/warden/manage-transfers/prisoner/:id" element={<PrisonerTransfers />} />
                            <Route path="/warden/manage-transfers/pending" element={<PendingTransfers />} />
                            <Route path="/warden/reports" element={<Navigate to="/warden/report/incident-frequency" replace />} />
                            <Route path="/warden/report/incident-frequency" element={<IncidentFreqReport />} />
                            <Route path="/warden/report/prisoner-demographics" element={<PrisonerDemographicsReport />} />
                            <Route path="/warden/manage-guidelines" element={<ManageGuidelines />} />
                            <Route path="/warden/manage-jailers" element={<ManageJailers />} />
                            <Route path="/warden/audit-log" element={<AuditLog />} />
                        </Route>

                        {/* Jailer Panel Routes (wardens may use them too, matching the API) */}
                        <Route element={<ProtectedRoute roles={['jailer', 'warden']} />}>
                            <Route path="/jailer/home" element={<JailerHomePage />} />
                            <Route path="/prisoner-manager" element={<PrisonerManager />} />
                            <Route path="/visitation-handle" element={<VisitationHandle />} />
                            <Route path="/incident-reports" element={<IncidentReports />} />
                            <Route path="/cell-manager" element={<CellManager />} />
                            <Route path="/transfers/request" element={<RequestTransfer />} />
                        </Route>
                    </Route>
                </Routes>
            </ToastProvider>
        </Router>
    );
}

export default App;