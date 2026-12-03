// App.jsx: every route in the app, grouped by who may open it
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import RoleSelectionRegister from './pages/auth/RoleSelectionRegister';
import RoleSelectionLogin from './pages/auth/RoleSelectionLogin';
import RegisterVisitor from './pages/auth/RegisterVisitor';
import RegisterWarden from './pages/auth/RegisterWarden';
import Login from './pages/auth/Login'; // The unified login component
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

import ManageTransfers from './pages/warden/ManageTransfers';
import AllTransfers from './pages/warden/AllTransfers';
import PrisonerTransfers from './pages/warden/PrisonerTransfers';
import PendingTransfers from './pages/warden/PendingTransfers';
import GenerateReports from './pages/warden/GenerateReports';
import IncidentFreqReport from './pages/warden/IncidentFreqReport';
import PrisonerDemographicsReport from './pages/warden/PrisonerDemographicsReport';
import ManageGuidelines from './pages/warden/ManageGuidelines';
import ManageJailers from './pages/warden/ManageJailers';
import ProtectedRoute from './components/ProtectedRoute';

function App() {
    return (
        <Router>
            <Routes>
                <Route path="/" element={<LandingPage />} />

                {/* General Registration and Login Routes */}
                <Route path="/register" element={<RoleSelectionRegister />} />
                <Route path="/login" element={<RoleSelectionLogin />} />

                {/* Specific Registration Routes */}
                <Route path="/register/visitor" element={<RegisterVisitor />} />
                {/* First-time setup, or a logged-in warden adding a colleague (the page checks which) */}
                <Route path="/register/warden" element={<RegisterWarden />} />

                {/* Specific Login Routes (THESE are the ones that pass userType via useParams) */}
                {/* THESE routes must render the unified Login component */}
                {
                <Route path="/login/:userType" element={<Login />} />
                /* <Route path="/login/visitor" element={<Login />} />
                <Route path="/login/warden" element={<Login />} />
                <Route path="/login/jailer" element={<Login />} /> */}

                {/* Guidelines are public, like the API behind them */}
                <Route path="/guidelines" element={<GuidelinesPage />} />

                {/* Visitor Panel Routes */}
                <Route element={<ProtectedRoute roles={['visitor']} />}>
                    <Route path="/home" element={<VisitorHomePage />} />
                    <Route path="/visitation-request" element={<VisitationRequest />} />
                    <Route path="/visitation-history" element={<VisitationHistory />} />
                </Route>

                {/* Warden Panel Routes */}
                <Route element={<ProtectedRoute roles={['warden']} />}>
                    <Route path="/warden/home" element={<WardenHome />} />
                    <Route path="/warden/manage-transfers" element={<ManageTransfers />} />
                    <Route path="/warden/manage-transfers/history" element={<AllTransfers />} />
                    <Route path="/warden/manage-transfers/history/:id" element={<PrisonerTransfers />} />
                    <Route path="/warden/manage-transfers/pending" element={<PendingTransfers />} />
                    <Route path="/warden/reports" element={<GenerateReports />} />
                    <Route path="/warden/report/incident-frequency" element={<IncidentFreqReport />} />
                    <Route path="/warden/report/prisoner-demographics" element={<PrisonerDemographicsReport />} />
                    <Route path="/warden/manage-guidelines" element={<ManageGuidelines />} />
                    <Route path="/warden/manage-jailers" element={<ManageJailers />} />
                </Route>

                {/* Jailer Panel Routes (wardens may use them too, matching the API) */}
                <Route element={<ProtectedRoute roles={['jailer', 'warden']} />}>
                    <Route path="/jailer/home" element={<JailerHomePage />} />
                    <Route path="/prisoner-manager" element={<PrisonerManager />} />
                    <Route path="/visitation-handle" element={<VisitationHandle />} />
                    <Route path="/incident-reports" element={<IncidentReports />} />
                    <Route path="/cell-manager" element={<CellManager />} />
                </Route>
            </Routes>
        </Router>
    );
}

export default App;