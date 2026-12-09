import { StrictMode, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { api } from './api.js';
import { calendarToday, displayDate, sameDaySlot, slotLabel, slots, validateReading } from './reading.js';
import './style.css';

const slotOrder = slots.map(([id]) => id);

function Brand() {
  return <div className="brand"><span className="brand-mark" aria-hidden="true">✦</span><span>Sweety<small>Glucose diary</small></span></div>;
}

function Auth({ onLogin }) {
  const [mode, setMode] = useState('login');
  const [fields, setFields] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const registering = mode === 'register';

  function update(event) {
    setFields((previous) => ({ ...previous, [event.target.name]: event.target.value }));
  }

  function switchMode() {
    setMode(registering ? 'login' : 'register');
    setFields((previous) => ({ ...previous, password: '' }));
    setError('');
    setNotice('');
  }

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (registering) {
        await api('/auth/register', { method: 'POST', body: fields });
        setNotice('Your account is ready. Sign in to start your diary.');
        setFields((previous) => ({ ...previous, password: '' }));
        setMode('login');
      } else {
        const { user } = await api('/auth/login', {
          method: 'POST', body: { email: fields.email, password: fields.password },
        });
        onLogin(user);
      }
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return <main className="auth-layout">
    <section className="auth-intro">
      <Brand />
      <div>
        <p className="eyebrow">A personal glucose log</p>
        <h1>A clearer view of your readings.</h1>
        <p>Record up to four readings a day and see how they add up over time.</p>
        <div className="auth-features"><span>Daily log</span><span>Monthly reports</span><span>Private account</span></div>
      </div>
    </section>
    <section className="auth-panel" aria-labelledby="auth-title">
      <div>
        <p className="eyebrow">Your diary</p>
        <h2 id="auth-title">{registering ? 'Create an account' : 'Welcome back'}</h2>
        <p className="muted">{registering ? 'Set up your account to start logging readings.' : 'Sign in to view and update your readings.'}</p>
      </div>
      <form onSubmit={submit} className="auth-form">
        {registering && <label>Name<input autoComplete="name" name="name" required maxLength={80} value={fields.name} onChange={update} /></label>}
        <label>Email<input name="email" type="email" autoComplete="email" required value={fields.email} onChange={update} /></label>
        <label>Password<input name="password" type="password" autoComplete={registering ? 'new-password' : 'current-password'} required minLength={registering ? 8 : undefined} value={fields.password} onChange={update} /></label>
        {notice && <p className="notice" role="status">{notice}</p>}
        {error && <p className="error" role="alert">{error}</p>}
        <button type="submit" className="primary" disabled={busy}>{busy ? 'Please wait…' : registering ? 'Create account' : 'Sign in'}</button>
      </form>
      <p className="auth-switch">{registering ? 'Already have an account?' : 'New to Sweety?'} <button type="button" className="text-button" onClick={switchMode} disabled={busy}>{registering ? 'Sign in' : 'Create an account'}</button></p>
    </section>
  </main>;
}

function StatsCard({ tag, title, report }) {
  const { startDate, endDate, min, max, average, count } = report;
  const range = startDate === endDate ? displayDate(startDate) : displayDate(startDate) + ' – ' + displayDate(endDate);
  const number = (value) => Number(value).toFixed(1);

  return <article className="stat-card">
    <p className="eyebrow">{tag}</p>
    <h3>{title}</h3>
    <p className="muted report-range">{range}</p>
    {count > 0 ? <dl className="metrics">
      <div><dt>Low</dt><dd>{number(min)}</dd></div>
      <div><dt>High</dt><dd>{number(max)}</dd></div>
      <div><dt>Average</dt><dd>{number(average)}</dd></div>
      <div><dt>Count</dt><dd>{count}</dd></div>
    </dl> : <p className="empty">No readings in this period yet.</p>}
    {count > 0 && <p className="units muted">Glucose in mg/dL</p>}
  </article>;
}

function Dashboard({ user, onLogout }) {
  const today = calendarToday();
  const formHeading = useRef(null);
  const [selected, setSelected] = useState(today);
  const [draft, setDraft] = useState({ date: today, slot: 'fasting', value: '' });
  const [editing, setEditing] = useState(null);
  const [pendingRemoval, setPendingRemoval] = useState(null);
  const [readings, setReadings] = useState([]);
  const [reports, setReports] = useState(null);
  const [revision, setRevision] = useState(0);
  const [logLoading, setLogLoading] = useState(true);
  const [reportLoading, setReportLoading] = useState(true);
  const [formError, setFormError] = useState('');
  const [logError, setLogError] = useState('');
  const [reportError, setReportError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const request = new AbortController();
    api('/readings', { signal: request.signal }).then(({ readings: rows }) => {
      setReadings(rows);
    }).catch((error) => {
      if (request.signal.aborted) return;
      if (error.status === 401) onLogout();
      else setLogError(error.message);
    }).finally(() => {
      if (!request.signal.aborted) setLogLoading(false);
    });
    return () => request.abort();
  }, [revision, onLogout]);

  useEffect(() => {
    const request = new AbortController();
    api('/reports?date=' + encodeURIComponent(selected), { signal: request.signal }).then(setReports).catch((error) => {
      if (request.signal.aborted) return;
      if (error.status === 401) onLogout();
      else setReportError(error.message);
    }).finally(() => {
      if (!request.signal.aborted) setReportLoading(false);
    });
    return () => request.abort();
  }, [selected, revision, onLogout]);

  function refresh() {
    setLogError('');
    setReportError('');
    setLogLoading(true);
    setReportLoading(true);
    setRevision((value) => value + 1);
  }

  function selectDate(date) {
    if (!date || date > today || date === selected) return;
    setReportError('');
    setReportLoading(true);
    setSelected(date);
    if (!editing) setDraft((value) => ({ ...value, date }));
  }

  function endEdit(date = selected) {
    setEditing(null);
    setDraft({ date, slot: 'fasting', value: '' });
    setFormError('');
  }

  function beginEdit(reading) {
    setEditing(reading);
    setDraft({ date: reading.date, slot: reading.slot, value: String(reading.value) });
    setFormError('');
    setNotice('');
    formHeading.current?.focus();
  }

  async function save(event) {
    event.preventDefault();
    if (busy) return;
    setFormError('');
    setNotice('');
    const validation = validateReading(draft, today);
    if (validation) {
      setFormError(validation);
      return;
    }
    if (sameDaySlot(readings, draft, editing?.id)) {
      setFormError('A reading for ' + slotLabel[draft.slot] + ' already exists on this date. Edit that reading instead.');
      return;
    }
    setBusy(true);
    try {
      await api(editing ? '/readings/' + encodeURIComponent(editing.id) : '/readings', {
        method: editing ? 'PUT' : 'POST', body: { ...draft, value: Number(draft.value) },
      });
      setSelected(draft.date);
      endEdit(draft.date);
      setNotice(editing ? 'Reading updated.' : 'Reading added.');
      refresh();
    } catch (error) {
      if (error.status === 401) onLogout();
      else setFormError(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(reading) {
    setBusy(true);
    setLogError('');
    setNotice('');
    try {
      await api('/readings/' + encodeURIComponent(reading.id), { method: 'DELETE' });
      if (editing?.id === reading.id) endEdit();
      setPendingRemoval(null);
      setNotice('Reading deleted.');
      refresh();
    } catch (error) {
      if (error.status === 401) onLogout();
      else setLogError(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    setBusy(true);
    setNotice('');
    try {
      await api('/auth/logout', { method: 'POST' });
      onLogout();
    } catch (error) {
      if (error.status === 401) onLogout();
      else setNotice('Could not sign out. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  const sorted = [...readings].sort((a, b) => b.date.localeCompare(a.date) || slotOrder.indexOf(a.slot) - slotOrder.indexOf(b.slot));

  return <>
    <header className="app-header">
      <div className="shell header-inner">
        <Brand /><div className="header-user"><span>{user.name}</span><button className="outline" onClick={logout} disabled={busy}>Sign out</button></div>
      </div>
    </header>
    <main className="shell dashboard">
      <div className="hero">
        <div><p className="eyebrow">Personal health log</p><h1>Your glucose diary</h1><p className="muted">Log your readings and review your daily and monthly reports.</p></div>
        <label className="report-date">Report date<input type="date" max={today} value={selected} onChange={(event) => selectDate(event.target.value)} /></label>
      </div>
      {notice && <p className="notice" role="status">{notice}</p>}
      <div className="main-grid">
        <section className="panel reading-panel" aria-labelledby="form-heading">
          <p className="eyebrow">Reading log</p>
          <h2 id="form-heading" ref={formHeading} tabIndex={-1}>{editing ? 'Edit reading' : 'Add a reading'}</h2>
          <p className="muted">Use the date and time slot for this measurement.</p>
          <form className="reading-form" onSubmit={save} noValidate>
            <label>Reading date<input type="date" max={today} required value={draft.date} onChange={(event) => setDraft({ ...draft, date: event.target.value })} /></label>
            <label>Time slot<select value={draft.slot} onChange={(event) => setDraft({ ...draft, slot: event.target.value })}>{slots.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
            <label>Glucose (mg/dL)<input inputMode="numeric" required aria-describedby="reading-help" placeholder="e.g. 108" value={draft.value} onChange={(event) => setDraft({ ...draft, value: event.target.value })} /></label>
            <p id="reading-help" className="muted field-help">Whole numbers only, 40–600 mg/dL.</p>
            {formError && <p className="error" role="alert">{formError}</p>}
            <button className="primary" type="submit" disabled={busy}>{editing ? 'Save changes' : 'Add reading'}</button>
            {editing && <button type="button" className="outline" onClick={() => endEdit()} disabled={busy}>Cancel edit</button>}
          </form>
        </section>
        <section className="reports" aria-labelledby="reports-heading">
          <p className="eyebrow">Overview</p>
          <h2 id="reports-heading">Reports</h2>
          {reportLoading ? <p className="muted" role="status">Loading reports…</p> : reportError ? <div><p className="error" role="alert">{reportError}</p> <button type="button" className="outline" onClick={refresh}>Retry reports</button></div> : reports && <>
            <div className="stats-grid">
              <StatsCard tag="01 / Day" title="Daily" report={reports.daily} />
              <StatsCard tag="02 / Selected month" title="Month to date" report={reports.monthToDate} />
              <StatsCard tag="03 / Prior month" title="Previous month" report={reports.previousMonth} />
            </div>
            <div className="panel slots-panel">
              <h3>Daily readings by time slot</h3>
              {reports.daily.count === 0 ? <p className="muted">Nothing logged on {displayDate(selected)} yet.</p> :
                <dl className="slot-list">{slots.map(([id, label]) => {
                  const reading = reports.daily.readings.find((item) => item.slot === id);
                  return <div key={id}><dt>{label}</dt><dd>{reading ? reading.value + ' mg/dL' : 'Not recorded'}</dd></div>;
                })}</dl>}
            </div>
          </>}
        </section>
      </div>
      <section className="panel history" aria-labelledby="history-heading">
        <p className="eyebrow">Reading log</p>
        <h2 id="history-heading">All readings</h2>
        {logLoading ? <p className="muted" role="status">Loading readings…</p> : <>
          {logError && <div><p className="error" role="alert">{logError}</p> <button type="button" className="outline" onClick={refresh}>Retry readings</button></div>}
          {!logError && sorted.length === 0 && <p className="empty">No readings yet. Add a reading to start your log.</p>}
          {sorted.length > 0 && <div className="table-scroll" tabIndex={0} role="region" aria-label="Reading history">
            <table><thead><tr><th scope="col">Date</th><th scope="col">Time slot</th><th scope="col">Glucose (mg/dL)</th><th scope="col">Actions</th></tr></thead>
              <tbody>{sorted.map((reading) => <tr key={reading.id}><td>{displayDate(reading.date)}</td><td>{slotLabel[reading.slot]}</td><td className="glucose">{reading.value}</td><td className="actions">
                {pendingRemoval === reading.id ? <>
                  <button type="button" className="text-button danger" onClick={() => remove(reading)} disabled={busy}>Confirm delete</button>
                  <button type="button" className="text-button" onClick={() => setPendingRemoval(null)} disabled={busy}>Keep reading</button>
                </> : <>
                  <button type="button" className="text-button" onClick={() => beginEdit(reading)} disabled={busy}>Edit</button>
                  <button type="button" className="text-button danger" onClick={() => setPendingRemoval(reading.id)} disabled={busy}>Delete</button>
                </>}
              </td></tr>)}</tbody>
            </table>
          </div>}
        </>}
      </section>
      <footer className="muted">Sweety is a demo diary, not a medical device. Dates use India Standard Time.</footer>
    </main>
  </>;
}

function App() {
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(true);
  const [problem, setProblem] = useState('');
  const [check, setCheck] = useState(0);
  const logout = useRef(() => setUser(null)).current;

  useEffect(() => {
    const request = new AbortController();
    api('/auth/me', { signal: request.signal }).then(({ user: account }) => setUser(account)).catch((error) => {
      if (!request.signal.aborted && error.status !== 401) setProblem(error.message);
    }).finally(() => {
      if (!request.signal.aborted) setChecking(false);
    });
    return () => request.abort();
  }, [check]);

  if (checking) return <main className="shell app-loading"><Brand /><p role="status">Checking your session…</p></main>;
  if (problem) return <main className="shell app-loading"><Brand /><p className="error" role="alert">{problem}</p><button className="outline" onClick={() => { setProblem(''); setChecking(true); setCheck((n) => n + 1); }}>Try again</button></main>;
  return user ? <Dashboard user={user} onLogout={logout} /> : <Auth onLogin={setUser} />;
}

createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>);
