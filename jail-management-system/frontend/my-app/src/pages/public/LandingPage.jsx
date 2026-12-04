import { Link } from 'react-router-dom';
import PublicLayout from '../../components/PublicLayout';
import '../../styles/public.css';

const STEPS = [
  { title: 'Create an account', text: 'Register once with your name, phone number and CNIC.' },
  { title: 'Request a visit', text: 'Find the prisoner by full name or prisoner ID and pick a date.' },
  { title: 'Follow its status', text: 'See when staff approve your visit, and read the rules before you go.' },
];

// The front door. Most people arriving are visitors, so the page leads with
// requesting a visit; staff log in from the top bar.
const LandingPage = () => (
  <PublicLayout>
    <section className="landing-hero">
      <h1 className="landing-title">Request prison visits online</h1>
      <p className="landing-lead">
        Ask to visit a prisoner, see when your visit is approved, and read the visiting rules, without queueing at the gate.
      </p>
      <div className="landing-actions">
        <Link to="/register/visitor" className="ui-button ui-button--primary landing-cta">Create a visitor account</Link>
        <Link to="/login/visitor" className="ui-button landing-cta">I already have an account</Link>
      </div>
      <p className="landing-staff">Staff? <Link to="/login">Log in as a jailer or warden</Link></p>
    </section>

    <section className="landing-steps" aria-label="How it works">
      {STEPS.map((step, i) => (
        <div key={step.title} className="landing-step">
          <span className="landing-step-number">{i + 1}</span>
          <h2 className="landing-step-title">{step.title}</h2>
          <p className="landing-step-text">{step.text}</p>
        </div>
      ))}
    </section>

    <p className="landing-footer">
      <Link to="/guidelines">Read the visitor guidelines</Link>
    </p>
  </PublicLayout>
);

export default LandingPage;
