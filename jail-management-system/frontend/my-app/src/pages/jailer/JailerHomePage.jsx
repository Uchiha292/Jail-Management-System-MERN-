import { Link } from 'react-router-dom';
import '../../styles/HomePage.css';


const JailerHomePage = () => {
  return (
    <div className="home-page">
      <header className="hero">
        <div className="overlay"></div>
        <div className="hero-content">
          <h1>Welcome to the Jail Management System</h1>
          <p>Manage inmates, cells, visit requests and incidents.</p>
        </div>
      </header>

      <main className="features">
        <div className="card-container">
          <div className="card">
            <h2>Inmate Management</h2>
            <p>View all prisoners and manage their records.</p>
            <Link className="btn" to="/prisoner-manager">Get Started</Link>
          </div>

          <div className="card">
            <h2>Visitation Management</h2>
            <p>Review and approve visitation requests.</p>
            <Link className="btn" to="/visitation-handle">Get Started</Link>
          </div>

          <div className="card">
            <h2>Incident Reports</h2>
            <p>Record and follow up on incidents in the prison.</p>
            <Link className="btn" to="/incident-reports">View Reports</Link>
          </div>

          <div className="card">
            <h2>Cell Management</h2>
            <p>Assign prisoners to cells.</p>
            <Link className="btn" to="/cell-manager">Get Started</Link>
          </div>

        </div>
      </main>
    </div>
  );
};

export default JailerHomePage;