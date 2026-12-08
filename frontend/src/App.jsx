import { useEffect, useState } from 'react';
import {
  ArrowLeft, ArrowRight, BadgeCheck, Check, ChevronDown, CircleHelp, ClipboardCheck,
  FileText, Landmark, LogIn, LogOut, Mail, MapPin, Menu, Pencil, Phone, ShieldCheck,
  UserRound, UserRoundPlus, X,
} from 'lucide-react';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000/api';
const emptyRegistration = {
  full_name: '', age: '', gender: '', marital_status: '', mobile: '', email: '',
  profession: '', address: '', district_id: '', taluka_id: '',
};

async function request(path, options = {}) {
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = payload.detail;
    const message = Array.isArray(detail)
      ? detail.map((item) => item.msg).join('. ')
      : detail || 'The request could not be completed. Please try again.';
    throw new Error(message);
  }
  return payload;
}

function normalizeMobile(value) {
  return value.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');
}

function App() {
  const [view, setView] = useState('home');
  const [authenticated, setAuthenticated] = useState(false);
  const [user, setUser] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [registration, setRegistration] = useState(emptyRegistration);
  const [districts, setDistricts] = useState([]);
  const [talukas, setTalukas] = useState([]);
  const [profileTalukas, setProfileTalukas] = useState([]);
  const [verifiedTokens, setVerifiedTokens] = useState({ mobile: '', email: '' });
  const [login, setLogin] = useState({ identifier: '', otp: '', sent: false });
  const [edit, setEdit] = useState(null);

  useEffect(() => {
    request('/districts')
      .then(setDistricts)
      .catch(() => setDistricts([]));
  }, []);

  useEffect(() => {
    request('/users/me')
      .then((profile) => {
        setUser(profile);
        setAuthenticated(true);
        setView('dashboard');
      })
      .catch(() => {
        setUser(null);
        setAuthenticated(false);
      });
  }, []);

  useEffect(() => {
    if (!registration.district_id) {
      setTalukas([]);
      return;
    }
    request(`/districts/${registration.district_id}/talukas`)
      .then(setTalukas)
      .catch((error) => showNotice('error', error.message));
  }, [registration.district_id]);

  useEffect(() => {
    if (!user?.district_id) {
      setProfileTalukas([]);
      return;
    }
    request(`/districts/${user.district_id}/talukas`)
      .then(setProfileTalukas)
      .catch(() => setProfileTalukas([]));
  }, [user?.district_id]);

  function showNotice(type, message) {
    setNotice({ type, message });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function navigate(next) {
    setNotice(null);
    setMenuOpen(false);
    setView(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function updateRegistration(event) {
    const { name, value } = event.target;
    setRegistration((current) => ({
      ...current,
      [name]: name === 'mobile' ? value.replace(/[^\d+\s-]/g, '').slice(0, 14) : value,
      ...(name === 'district_id' ? { taluka_id: '' } : {}),
    }));
  }

  async function sendRegistrationOtps(event) {
    event.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const mobile = normalizeMobile(registration.mobile);
      const duplicate = await request('/users/check-duplicate', {
        method: 'POST',
        body: JSON.stringify({ mobile, email: registration.email.trim().toLowerCase() }),
      });
      if (duplicate.mobile_taken || duplicate.email_taken) {
        throw new Error(duplicate.mobile_taken ? 'This mobile number is already registered.' : 'This email address is already registered.');
      }
      const [mobileResult, emailResult] = await Promise.all([
        request('/auth/send-otp', {
          method: 'POST',
          body: JSON.stringify({ target: mobile, purpose: 'mobile_verify' }),
        }),
        request('/auth/send-otp', {
          method: 'POST',
          body: JSON.stringify({ target: registration.email.trim().toLowerCase(), purpose: 'email_verify' }),
        }),
      ]);
      void mobileResult;
      void emailResult;
      setVerifiedTokens({ mobile: '', email: '' });
      navigate('register-verify');
      showNotice('success', 'Verification codes sent. Enter each 6-digit OTP to continue.');
    } catch (error) {
      showNotice('error', error.message);
    } finally {
      setBusy(false);
    }
  }

  async function verifyRegistrationTarget(targetKey, purpose, otp) {
    const target = targetKey === 'mobile'
      ? normalizeMobile(registration.mobile)
      : registration.email.trim().toLowerCase();
    const result = await request('/auth/verify-otp', {
      method: 'POST',
      body: JSON.stringify({ target, purpose, otp }),
    });
    setVerifiedTokens((current) => ({ ...current, [targetKey]: result.verification_token }));
    showNotice('success', `${targetKey === 'mobile' ? 'Mobile number' : 'Email address'} verified.`);
  }

  async function finishRegistration(event) {
    event.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      if (!verifiedTokens.mobile || !verifiedTokens.email) {
        throw new Error('Verify both your mobile number and email address first.');
      }
      await request('/users/register', {
        method: 'POST',
        body: JSON.stringify({
          ...registration,
          age: Number(registration.age),
          district_id: Number(registration.district_id),
          taluka_id: Number(registration.taluka_id),
          mobile: normalizeMobile(registration.mobile),
          email: registration.email.trim().toLowerCase(),
          mobile_verification_token: verifiedTokens.mobile,
          email_verification_token: verifiedTokens.email,
        }),
      });
      setRegistration(emptyRegistration);
      setVerifiedTokens({ mobile: '', email: '' });
      setLogin((current) => ({ ...current, identifier: normalizeMobile(registration.mobile), sent: false, otp: '' }));
      navigate('login');
      showNotice('success', 'Registration complete. Sign in with your registered mobile or email.');
    } catch (error) {
      showNotice('error', error.message);
    } finally {
      setBusy(false);
    }
  }

  async function sendLoginOtp(event) {
    event.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const identifier = login.identifier.trim().includes('@')
        ? login.identifier.trim().toLowerCase()
        : normalizeMobile(login.identifier);
      await request('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier }),
      });
      setLogin((current) => ({ ...current, identifier, sent: true }));
      showNotice('success', 'If an account exists, an OTP has been sent.');
    } catch (error) {
      showNotice('error', error.message);
    } finally {
      setBusy(false);
    }
  }

  async function verifyLogin(event) {
    event.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      await request('/auth/login/verify', {
        method: 'POST',
        body: JSON.stringify({ identifier: login.identifier, otp: login.otp }),
      });
      const profile = await request('/users/me');
      setUser(profile);
      setAuthenticated(true);
      setView('dashboard');
    } catch (error) {
      showNotice('error', error.message);
    } finally {
      setBusy(false);
    }
  }

  async function saveProfile(event) {
    event.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const updated = await request('/users/me', {
        method: 'PATCH',
        body: JSON.stringify({ ...edit, age: Number(edit.age) }),
      });
      setUser(updated);
      setEdit(null);
      navigate('profile');
      showNotice('success', 'Your profile changes have been saved.');
    } catch (error) {
      showNotice('error', error.message);
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    try {
      await request('/auth/logout', { method: 'POST' });
    } finally {
      setAuthenticated(false);
      setUser(null);
      setLogin({ identifier: '', otp: '', sent: false });
      navigate('home');
    }
  }

  const userDistrict = districts.find((district) => district.id === user?.district_id)?.name || 'Maharashtra';
  const userTaluka = profileTalukas.find((taluka) => taluka.id === user?.taluka_id)?.name;

  return (
    <div className={view === 'dashboard' ? 'app app-dark' : 'app'}>
      <div className="utility-strip">
        <div className="shell utility-inner">
          <span>Government of Maharashtra <i /> Public Citizen Services</span>
          <a href="tel:18001208040">Citizen helpline <strong>1800-120-8040</strong></a>
        </div>
      </div>
      <header className="site-header">
        <div className="shell header-inner">
          <button className="brand" onClick={() => navigate(authenticated ? 'dashboard' : 'home')} aria-label="Maharashtra Citizen Portal home">
            <span className="brand-mark"><ShieldCheck size={23} strokeWidth={1.8} /></span>
            <span className="brand-copy"><strong>Maharashtra Citizen Portal</strong><small>Public Registration System</small></span>
          </button>
          <button className="menu-toggle" aria-label={menuOpen ? 'Close menu' : 'Open menu'} onClick={() => setMenuOpen((open) => !open)}>
            {menuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
          <nav className={menuOpen ? 'primary-nav nav-open' : 'primary-nav'} aria-label="Primary navigation">
            {!authenticated ? <>
              <button className={view === 'home' ? 'nav-active' : ''} onClick={() => navigate('home')}>Home</button>
              <a href={view === 'home' ? '#about' : '#about'} onClick={() => setMenuOpen(false)}>About</a>
              <a href={view === 'home' ? '#contact' : '#contact'} onClick={() => setMenuOpen(false)}>Contact</a>
              <button className="nav-login" onClick={() => navigate('login')}><LogIn size={16} /> Citizen login</button>
            </> : <>
              <button className={view === 'dashboard' ? 'nav-active' : ''} onClick={() => navigate('dashboard')}>Dashboard</button>
              <button className={view === 'profile' || view === 'edit' ? 'nav-active' : ''} onClick={() => navigate('profile')}>My profile</button>
              <button className="nav-login" onClick={signOut}><LogOut size={16} /> Sign out</button>
            </>}
          </nav>
        </div>
      </header>

      {notice && <div className={`shell notice notice-${notice.type}`} role={notice.type === 'error' ? 'alert' : 'status'}>
        {notice.type === 'error' ? <CircleHelp size={18} /> : <BadgeCheck size={18} />}
        <span>{notice.message}</span>
        <button aria-label="Dismiss message" onClick={() => setNotice(null)}><X size={16} /></button>
      </div>}

      {view === 'home' && <Home onNavigate={navigate} />}
      {view === 'register' && <RegistrationForm
        data={registration} districts={districts} talukas={talukas} busy={busy} onChange={updateRegistration}
        onSubmit={sendRegistrationOtps} onBack={() => navigate('home')}
      />}
      {view === 'register-verify' && <RegistrationVerify
        data={registration} verified={verifiedTokens} busy={busy} onVerify={verifyRegistrationTarget}
        onContinue={finishRegistration} onBack={() => navigate('register')}
      />}
      {view === 'login' && <LoginView
        login={login} busy={busy} onChange={(event) => setLogin((current) => ({ ...current, [event.target.name]: event.target.value }))}
        onSend={sendLoginOtp} onVerify={verifyLogin} onRegister={() => navigate('register')}
      />}
      {view === 'dashboard' && <Dashboard user={user} district={userDistrict} onNavigate={navigate} />}
      {view === 'profile' && <Profile user={user} district={userDistrict} taluka={userTaluka} onBack={() => navigate('dashboard')} onEdit={() => { setEdit({
        full_name: user.full_name, age: user.age, gender: user.gender, marital_status: user.marital_status,
        profession: user.profession, address: user.address,
      }); navigate('edit'); }} />}
      {view === 'edit' && edit && <EditProfile data={edit} busy={busy} onChange={(event) => setEdit((current) => ({ ...current, [event.target.name]: event.target.value }))} onSubmit={saveProfile} onCancel={() => navigate('profile')} />}
      {view !== 'dashboard' && <Footer />}
      {view === 'dashboard' && <button className="dashboard-signout" onClick={signOut}><LogOut size={16} /> Sign out</button>}
    </div>
  );
}

function Home({ onNavigate }) {
  return <>
    <main>
      <section className="home-hero">
        <div className="shell hero-inner">
          <div className="hero-copy">
            <p className="eyebrow"><Landmark size={15} /> Maharashtra Government · Citizen Services</p>
            <h1>One record.<br /><span>Every service.</span></h1>
            <p className="hero-description">A secure public registration system for Maharashtra residents. Create and manage your citizen record with verified contact details.</p>
            <div className="hero-actions">
              <button className="button button-primary" onClick={() => onNavigate('register')}><UserRoundPlus size={17} /> New registration <ArrowRight size={16} /></button>
              <button className="button button-outline" onClick={() => onNavigate('login')}><LogIn size={17} /> Citizen login</button>
            </div>
            <div className="trust-note"><ShieldCheck size={17} /><span>Your personal information is handled securely.</span></div>
          </div>
          <div className="hero-aside" aria-label="Portal information">
            <div className="seal"><ShieldCheck size={34} strokeWidth={1.5} /></div>
            <p className="aside-label">PUBLIC CITIZEN SERVICES</p>
            <h2>Official registration portal</h2>
            <p>Register your personal, residential and professional details, then keep your citizen record up to date.</p>
            <div className="aside-rule" />
            <div className="aside-row"><span>Service availability</span><strong><span className="status-dot" /> Online</strong></div>
            <div className="aside-row"><span>Support helpline</span><strong>1800-120-8040</strong></div>
          </div>
        </div>
        <div className="hero-bottom shell"><span>01 / 03</span><span className="hero-track"><i /></span><span>Citizen services</span></div>
      </section>
      <section className="service-band" id="about">
        <div className="shell service-inner">
          <div className="section-heading"><p className="eyebrow">A simple, secure process</p><h2>Citizen services, clearly organised.</h2></div>
          <div className="service-list">
            <article><span className="service-number">01</span><div className="service-icon"><UserRoundPlus size={20} /></div><div><h3>Create your record</h3><p>Enter your personal and residential details in one guided registration.</p></div><ArrowRight className="service-arrow" size={17} /></article>
            <article><span className="service-number">02</span><div className="service-icon"><ClipboardCheck size={20} /></div><div><h3>Verify your details</h3><p>Confirm your mobile number and email with one-time passwords.</p></div><ArrowRight className="service-arrow" size={17} /></article>
            <article><span className="service-number">03</span><div className="service-icon"><FileText size={20} /></div><div><h3>Manage your profile</h3><p>Sign in securely to review or update your citizen profile.</p></div><ArrowRight className="service-arrow" size={17} /></article>
          </div>
        </div>
      </section>
      <section className="help-band" id="contact"><div className="shell help-inner"><div><p className="eyebrow">Need assistance?</p><h2>We’re here to help.</h2><p>Contact the citizen services helpline for registration support.</p></div><a className="help-phone" href="tel:18001208040"><Phone size={18} /><span><small>Citizen helpline</small><strong>1800-120-8040</strong></span><ArrowRight size={18} /></a></div></section>
    </main>
  </>;
}

function PageIntro({ eyebrow, title, description, back, backLabel = 'Back to home' }) {
  return <div className="page-intro">
    <button className="text-back" onClick={back}><ArrowLeft size={16} /> {backLabel}</button>
    <p className="eyebrow">{eyebrow}</p>
    <h1>{title}</h1>
    <p>{description}</p>
  </div>;
}

function Field({ label, name, value, onChange, type = 'text', required = true, placeholder, children, ...props }) {
  return <label className="field">
    <span>{label}{required && <b aria-hidden="true"> *</b>}</span>
    {children || <input name={name} value={value ?? ''} onChange={onChange} type={type} required={required} placeholder={placeholder} {...props} />}
  </label>;
}

function RegistrationForm({ data, districts, talukas, busy, onChange, onSubmit, onBack }) {
  return <main className="page-main">
    <div className="form-shell">
      <PageIntro eyebrow="New citizen record" title="Citizen registration" description="Complete your details below. You’ll verify your mobile number and email before your record is created." back={onBack} />
      <div className="progress-line"><span className="progress-current" /><div><b>01</b><span>Personal details</span></div><div><b>02</b><span>Contact verification</span></div><div><b>03</b><span>Registration complete</span></div></div>
      <form className="form-panel" onSubmit={onSubmit}>
        <section className="form-section"><div className="form-section-title"><span>01</span><div><h2>Personal information</h2><p>Tell us a little about yourself.</p></div></div>
          <div className="form-grid">
            <Field label="Full name" name="full_name" value={data.full_name} onChange={onChange} placeholder="As shown on your official records" className="span-2" minLength="2" maxLength="150" />
            <Field label="Age" name="age" value={data.age} onChange={onChange} type="number" placeholder="Age in years" min="5" max="120" />
            <Field label="Gender" name="gender" value={data.gender} onChange={onChange}><select name="gender" value={data.gender} onChange={onChange} required><option value="">Select gender</option><option>Male</option><option>Female</option><option>Other</option></select></Field>
            <Field label="Marital status" name="marital_status" value={data.marital_status} onChange={onChange}><select name="marital_status" value={data.marital_status} onChange={onChange} required><option value="">Select status</option><option>Married</option><option>Unmarried</option></select></Field>
            <Field label="Profession" name="profession" value={data.profession} onChange={onChange}><select name="profession" value={data.profession} onChange={onChange} required><option value="">Select profession</option><option>Student</option><option>Employee</option><option>Farmer</option><option>Other</option></select></Field>
          </div>
        </section>
        <section className="form-section"><div className="form-section-title"><span>02</span><div><h2>Contact information</h2><p>Both details must be verified to create your record.</p></div></div>
          <div className="form-grid">
            <Field label="Mobile number" name="mobile" value={data.mobile} onChange={onChange} type="tel" inputMode="tel" placeholder="10-digit mobile number" maxLength="14" />
            <Field label="Email address" name="email" value={data.email} onChange={onChange} type="email" placeholder="name@example.com" />
          </div>
        </section>
        <section className="form-section"><div className="form-section-title"><span>03</span><div><h2>Residential information</h2><p>Choose your district and taluka.</p></div></div>
          <div className="form-grid">
            <Field label="District" name="district_id" value={data.district_id} onChange={onChange}><select name="district_id" value={data.district_id} onChange={onChange} required><option value="">Select district</option>{districts.map((district) => <option value={district.id} key={district.id}>{district.name}</option>)}</select></Field>
            <Field label="Taluka" name="taluka_id" value={data.taluka_id} onChange={onChange}><select name="taluka_id" value={data.taluka_id} onChange={onChange} required disabled={!data.district_id}><option value="">{data.district_id ? 'Select taluka' : 'Select district first'}</option>{talukas.map((taluka) => <option value={taluka.id} key={taluka.id}>{taluka.name}{taluka.is_disaster_affected ? ' · Affected area' : ''}</option>)}</select></Field>
            <Field label="Full residential address" name="address" value={data.address} onChange={onChange} placeholder="House / street, locality, city and PIN code" className="span-2"><textarea name="address" value={data.address} onChange={onChange} rows="3" minLength="2" maxLength="2000" placeholder="House / street, locality, city and PIN code" required /></Field>
          </div>
        </section>
        <div className="form-actions"><p><ShieldCheck size={16} /> Your contact details will be verified using OTP.</p><button className="button button-primary" type="submit" disabled={busy}>{busy ? 'Sending codes…' : 'Continue to verification'} {!busy && <ArrowRight size={16} />}</button></div>
      </form>
    </div>
  </main>;
}

function OtpPanel({ kind, target, verified, busy, onVerify }) {
  const [otp, setOtp] = useState('');
  const [localError, setLocalError] = useState('');
  async function submit(event) {
    event.preventDefault();
    setLocalError('');
    try { await onVerify(kind, kind === 'mobile' ? 'mobile_verify' : 'email_verify', otp); }
    catch (error) { setLocalError(error.message); }
  }
  return <section className={`otp-panel ${verified ? 'otp-verified' : ''}`}>
    <div className="otp-panel-head"><div className="otp-icon">{kind === 'mobile' ? <Phone size={19} /> : <Mail size={19} />}</div><div><h2>{kind === 'mobile' ? 'Mobile number' : 'Email address'}</h2><p>{target || 'Not provided'}</p></div><span className={`status-badge ${verified ? 'verified' : ''}`}>{verified ? <><Check size={13} /> Verified</> : 'Awaiting OTP'}</span></div>
    {!verified && <form onSubmit={submit} className="otp-form"><label className="field"><span>6-digit OTP</span><input value={otp} onChange={(event) => setOtp(event.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" placeholder="000000" required pattern="\d{6}" /></label><button className="button button-primary" disabled={busy || otp.length !== 6}>{busy ? 'Verifying…' : 'Verify'}</button></form>}
    {localError && <p className="field-error" role="alert">{localError}</p>}
  </section>;
}

function RegistrationVerify({ data, verified, busy, onVerify, onContinue, onBack }) {
  return <main className="page-main"><div className="form-shell narrow-shell">
    <PageIntro eyebrow="Secure verification" title="Verify your contact details" description="Enter the one-time passwords sent to your mobile number and email address. Both are required to complete registration." back={onBack} backLabel="Back to details" />
    <div className="info-banner"><ShieldCheck size={18} /><p>For your security, each verification code is valid for 5 minutes. Codes are sent through the delivery service configured by the portal.</p></div>
    <div className="otp-stack">
      <OtpPanel kind="mobile" target={`+91 ${normalizeMobile(data.mobile)}`} verified={Boolean(verified.mobile)} busy={busy} onVerify={onVerify} />
      <OtpPanel kind="email" target={data.email} verified={Boolean(verified.email)} busy={busy} onVerify={onVerify} />
    </div>
    <div className="verify-actions"><button className="text-back" onClick={onBack}><ArrowLeft size={16} /> Edit details</button><button className="button button-primary" disabled={busy || !verified.mobile || !verified.email} onClick={onContinue}>{busy ? 'Completing…' : 'Complete registration'} <ArrowRight size={16} /></button></div>
  </div></main>;
}

function LoginView({ login, busy, onChange, onSend, onVerify, onRegister }) {
  return <main className="page-main auth-main"><div className="auth-shell">
    <div className="auth-side"><div className="auth-side-mark"><ShieldCheck size={30} /></div><p className="eyebrow">Secure citizen access</p><h2>Your services,<br />in one place.</h2><p>Sign in to review your citizen profile and keep your details current.</p><div className="auth-side-footer"><ShieldCheck size={15} /> OTP-protected sign in</div></div>
    <div className="auth-form"><PageIntro eyebrow="Returning citizen" title="Citizen login" description="Sign in using the mobile number or email address linked to your record." back={onRegister} backLabel="New registration" />
      <form onSubmit={login.sent ? onVerify : onSend}>
        <Field label="Mobile number or email address" name="identifier" value={login.identifier} onChange={onChange} placeholder="Enter your registered contact" autoComplete="username" />
        {login.sent && <><div className="info-banner compact"><BadgeCheck size={17} /><p>If an account exists, an OTP has been sent to your registered contact.</p></div><Field label="6-digit OTP" name="otp" value={login.otp} onChange={(event) => onChange({ target: { name: 'otp', value: event.target.value.replace(/\D/g, '').slice(0, 6) } })} placeholder="000000" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" />
          <button className="text-link resend-link" type="button" onClick={onSend}>Send another code</button></>}
        <button className="button button-primary full-button" type="submit" disabled={busy || (login.sent && login.otp.length !== 6)}>{busy ? 'Please wait…' : login.sent ? 'Verify and sign in' : 'Send login OTP'} <ArrowRight size={16} /></button>
      </form>
      <div className="auth-footnote"><ShieldCheck size={15} /> Your login is verified with a one-time password.</div>
    </div>
  </div></main>;
}

function Dashboard({ user, district, onNavigate }) {
  if (!user) return <main className="dashboard-loading"><span className="loading-mark"><ShieldCheck size={25} /></span><p>Loading your citizen record…</p></main>;
  return <main className="dashboard-main">
    <div className="dashboard-topline"><span>MAHARASHTRA CITIZEN PORTAL</span><span className="dashboard-online"><i /> SECURE SESSION</span></div>
    <div className="dashboard-welcome"><div><p className="dashboard-kicker">Citizen dashboard / {district}</p><h1>Welcome back, {user.full_name.split(' ')[0]}.</h1><p>Your citizen record is active and your contact details are verified.</p></div><div className="avatar-block">{user.full_name.split(' ').map((part) => part[0]).slice(0, 2).join('').toUpperCase()}</div></div>
    <div className="dashboard-grid">
      <section className="dashboard-panel record-panel"><div className="dashboard-panel-head"><div><p className="dashboard-label">YOUR CITIZEN RECORD</p><h2>Profile overview</h2></div><button className="dark-icon-button" aria-label="Open profile" title="Open profile" onClick={() => onNavigate('profile')}><ArrowRight size={18} /></button></div>
        <div className="record-row"><span>Full name</span><strong>{user.full_name}</strong></div><div className="record-row"><span>District</span><strong>{district}</strong></div><div className="record-row"><span>Registered mobile</span><strong>{user.mobile}</strong></div><div className="record-row"><span>Record status</span><strong className="status-active"><Check size={14} /> Active</strong></div>
        <button className="dashboard-link" onClick={() => onNavigate('profile')}>View full profile <ArrowRight size={15} /></button>
      </section>
      <section className="dashboard-panel verification-panel"><p className="dashboard-label">SECURITY STATUS</p><div className="verification-symbol"><BadgeCheck size={25} /></div><h2>Contact verified</h2><p>Your mobile number and email address are verified and linked to this citizen record.</p><div className="verify-line"><span>Mobile</span><strong><Check size={13} /> Verified</strong></div><div className="verify-line"><span>Email</span><strong><Check size={13} /> Verified</strong></div></section>
    </div>
    <div className="dashboard-bottom"><span><ShieldCheck size={15} /> Protected citizen session</span><span>Need help? Call <a href="tel:18001208040">1800-120-8040</a></span></div>
  </main>;
}

function Profile({ user, district, taluka, onBack, onEdit }) {
  if (!user) return <main className="page-main"><div className="form-shell">Loading profile…</div></main>;
  return <main className="page-main"><div className="form-shell">
    <div className="profile-head"><PageIntro eyebrow="Your citizen record" title="My profile" description="Review the personal, contact and residential details associated with your citizen record." back={onBack} backLabel="Back to dashboard" /><button className="button button-primary" onClick={onEdit}><Pencil size={16} /> Edit profile</button></div>
    <div className="profile-panel">
      <ProfileSection title="Personal information"><ProfileValue label="Full name" value={user.full_name} /><ProfileValue label="Age" value={user.age} /><ProfileValue label="Gender" value={user.gender} /><ProfileValue label="Marital status" value={user.marital_status} /></ProfileSection>
      <ProfileSection title="Contact information"><ProfileValue label="Mobile number" value={<>{user.mobile} <span className="verified-inline"><Check size={13} /> Verified</span></>} /><ProfileValue label="Email address" value={<>{user.email} <span className="verified-inline"><Check size={13} /> Verified</span></>} /></ProfileSection>
      <ProfileSection title="Professional and residential information"><ProfileValue label="Profession" value={user.profession} /><ProfileValue label="District" value={district} /><ProfileValue label="Taluka" value={taluka || '—'} /><ProfileValue label="Full address" value={user.address} wide /><ProfileValue label="Disaster-affected area" value={user.is_disaster_affected ? 'Yes' : 'No'} /></ProfileSection>
    </div>
  </div></main>;
}

function ProfileSection({ title, children }) { return <section className="profile-section"><h2>{title}</h2><div className="profile-values">{children}</div></section>; }
function ProfileValue({ label, value, wide }) { return <div className={wide ? 'profile-value profile-wide' : 'profile-value'}><span>{label}</span><strong>{value}</strong></div>; }

function EditProfile({ data, busy, onChange, onSubmit, onCancel }) {
  return <main className="page-main"><div className="form-shell narrow-shell">
    <PageIntro eyebrow="Citizen record" title="Edit profile" description="Update your personal and residential information. Mobile and email changes require OTP verification." back={onCancel} backLabel="Cancel edits" />
    <form className="form-panel edit-form" onSubmit={onSubmit}><div className="form-grid">
      <Field label="Full name" name="full_name" value={data.full_name} onChange={onChange} className="span-2" minLength="2" maxLength="150" />
      <Field label="Age" name="age" value={data.age} onChange={onChange} type="number" min="5" max="120" />
      <Field label="Gender" name="gender" value={data.gender} onChange={onChange}><select name="gender" value={data.gender} onChange={onChange} required><option>Male</option><option>Female</option><option>Other</option></select></Field>
      <Field label="Marital status" name="marital_status" value={data.marital_status} onChange={onChange}><select name="marital_status" value={data.marital_status} onChange={onChange} required><option>Married</option><option>Unmarried</option></select></Field>
      <Field label="Profession" name="profession" value={data.profession} onChange={onChange}><select name="profession" value={data.profession} onChange={onChange} required><option>Student</option><option>Employee</option><option>Farmer</option><option>Other</option></select></Field>
      <Field label="Full residential address" name="address" value={data.address} onChange={onChange} className="span-2"><textarea name="address" value={data.address} onChange={onChange} rows="4" required minLength="2" maxLength="2000" /></Field>
    </div><div className="form-actions"><button className="text-back" type="button" onClick={onCancel}>Cancel</button><button className="button button-primary" disabled={busy}>{busy ? 'Saving…' : 'Save changes'} <Check size={16} /></button></div></form>
  </div></main>;
}

function Footer() {
  return <footer className="site-footer"><div className="shell footer-inner"><div className="footer-agency"><span className="footer-emblem"><Landmark size={18} /></span><div><strong>Government of Maharashtra</strong><small>Citizen Registration Portal · Mantralaya, Mumbai 400032</small></div></div><div className="footer-contact"><a href="tel:18001208040">Helpline 1800-120-8040</a><a href="mailto:support.citizen@maharashtra.gov.in">Contact support</a></div><span className="copyright">© Maharashtra Government</span></div></footer>;
}

export default App;