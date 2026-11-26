import React, { useEffect, useState } from 'react';
import { supabase } from './supabase';

export default function App() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [tasks, setTasks] = useState([]);
  const [completions, setCompletions] = useState([]);
  const [withdrawals, setWithdrawals] = useState([]);
  const [method, setMethod] = useState('PayPal');
  const [details, setDetails] = useState('');
  const [amount, setAmount] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newReward, setNewReward] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState('tasks');
  const [resetSent, setResetSent] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => { if (session?.user) loadData(); else { setProfile(null); setTasks([]); } }, [session]);

  async function loadData() {
    const uid = session.user.id;
    const [p, t, c, w] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', uid).maybeSingle(),
      supabase.from('tasks').select('*').eq('status', 'active').order('created_at', { ascending: false }),
      supabase.from('task_completions').select('*, tasks(title,reward)').eq('user_id', uid).order('created_at', { ascending: false }),
      supabase.from('withdrawals').select('*').eq('user_id', uid).order('created_at', { ascending: false })
    ]);
    if (p.error) setNotice(p.error.message); else setProfile(p.data);
    if (t.error) setNotice(t.error.message); else setTasks(t.data || []);
    if (!c.error) setCompletions(c.data || []);
    if (!w.error) setWithdrawals(w.data || []);
  }

  async function authAction(e) {
    e.preventDefault(); setBusy(true); setNotice('');
    try {
      if (mode === 'signup') {
        const { error } = await supabase.auth.signUp({ email, password, options: { data: { full_name: fullName } } });
        if (error) throw error;
        setNotice('Account request submitted. Check your email if confirmation is enabled.');
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
    } catch (e2) { setNotice(e2.message); } finally { setBusy(false); }
  }

  async function sendReset() {
    setBusy(true); setNotice('');
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin });
      if (error) throw error;
      setResetSent(true); setNotice('Password reset email sent if this email is registered.');
    } catch (e) { setNotice(e.message); } finally { setBusy(false); }
  }

  async function submitTask(task) {
    setNotice('');
    const { error } = await supabase.from('task_completions').insert({ task_id: task.id, user_id: session.user.id, status: 'pending' });
    if (error) setNotice(error.code === '23505' ? 'You have already submitted this task.' : error.message);
    else { setNotice('Task submitted for admin review. Rewards are not credited until verified.'); loadData(); }
  }

  async function requestWithdrawal(e) {
    e.preventDefault(); setNotice('');
    const n = Number(amount);
    if (!Number.isFinite(n) || n <= 0) return setNotice('Enter a valid withdrawal amount.');
    if (n > Number(profile?.balance || 0)) return setNotice('Insufficient available balance.');
    const { error } = await supabase.from('withdrawals').insert({ user_id: session.user.id, amount: n, payment_method: method, payment_details: details, status: 'pending' });
    if (error) setNotice(error.message); else { setNotice('Withdrawal request submitted for review.'); setAmount(''); setDetails(''); loadData(); }
  }

  async function addTask(e) {
    e.preventDefault(); setNotice('');
    const { error } = await supabase.from('tasks').insert({ title: newTitle, description: newDescription, reward: Number(newReward), status: 'active' });
    if (error) setNotice(error.message); else { setNotice('Task created.'); setNewTitle(''); setNewDescription(''); setNewReward(''); loadData(); }
  }

  async function reviewWithdrawal(id, status) {
    const { error } = await supabase.from('withdrawals').update({ status }).eq('id', id);
    setNotice(error ? error.message : `Withdrawal marked ${status}.`); loadData();
  }

  if (!supabase) return <main className="shell"><section className="panel"><h1>EarnHub setup</h1><p>Supabase URL or Publishable Key is missing. Add them to the .env file.</p></section></main>;

  if (!session) return <main className="auth-wrap"><section className="brand"><div className="logo">E</div><h1>Earn<span>Hub</span></h1><p>Small tasks. Clear rewards.</p></section><section className="panel auth-panel"><h2>{mode === 'signup' ? 'Create your account' : mode === 'reset' ? 'Reset password' : 'Welcome back'}</h2>
    {mode !== 'reset' ? <form onSubmit={authAction}>{mode === 'signup' && <input placeholder="Full name" value={fullName} onChange={e=>setFullName(e.target.value)} required/>}<input type="email" placeholder="Email address" value={email} onChange={e=>setEmail(e.target.value)} required/><input type="password" placeholder="Password (at least 6 characters)" value={password} onChange={e=>setPassword(e.target.value)} minLength="6" required/><button disabled={busy}>{busy ? 'Please wait…' : mode === 'signup' ? 'Create account' : 'Login'}</button></form> : <><input type="email" placeholder="Email address" value={email} onChange={e=>setEmail(e.target.value)}/><button onClick={sendReset} disabled={busy}>Send reset email</button></>}
    <div className="links">{mode === 'login' ? <><button className="link" onClick={()=>setMode('signup')}>Create account</button><button className="link" onClick={()=>setMode('reset')}>Forgot password?</button></> : <button className="link" onClick={()=>setMode('login')}>Back to login</button>}</div>{notice && <p className="notice">{notice}</p>}</section><p className="fine">Use one personal account. Never share your password.</p></main>;

  const admin = profile?.role === 'admin';
  return <main className="shell"><header className="top"><div className="brandline"><div className="logo small">E</div><b>Earn<span>Hub</span></b></div><div className="userline">{session.user.email}<button className="outline" onClick={()=>supabase.auth.signOut()}>Log out</button></div></header>
    <section className="welcome"><div><p className="eyebrow">YOUR DASHBOARD</p><h1>Hello{profile?.full_name ? `, ${profile.full_name}` : ''} 👋</h1><p>Find available tasks and track your requests.</p></div><div className="balance"><small>Available balance</small><strong>${Number(profile?.balance || 0).toFixed(2)}</strong></div></section>
    {notice && <p className="notice global-notice">{notice}</p>}
    <nav className="tabs"><button className={tab==='tasks'?'active':''} onClick={()=>setTab('tasks')}>Tasks</button><button className={tab==='activity'?'active':''} onClick={()=>setTab('activity')}>My submissions</button><button className={tab==='wallet'?'active':''} onClick={()=>setTab('wallet')}>Withdraw</button>{admin && <button className={tab==='admin'?'active':''} onClick={()=>setTab('admin')}>Admin</button>}</nav>
    {tab==='tasks' && <section><div className="section-head"><h2>Available tasks</h2><button className="outline" onClick={loadData}>Refresh</button></div>{tasks.length ? <div className="cards">{tasks.map(t=><article className="task" key={t.id}><div className="reward">${Number(t.reward).toFixed(2)}</div><h3>{t.title}</h3><p>{t.description}</p><button onClick={()=>submitTask(t)}>Submit task</button></article>)}</div> : <div className="empty">No active tasks yet. Please check back later.</div>}</section>}
    {tab==='activity' && <section><h2>My submissions</h2>{completions.length ? <div className="table-wrap"><table><thead><tr><th>Task</th><th>Reward</th><th>Status</th><th>Date</th></tr></thead><tbody>{completions.map(c=><tr key={c.id}><td>{c.tasks?.title || 'Task'}</td><td>${Number(c.tasks?.reward || 0).toFixed(2)}</td><td><span className="pill">{c.status}</span></td><td>{new Date(c.created_at).toLocaleDateString()}</td></tr>)}</tbody></table></div> : <div className="empty">You have not submitted any tasks.</div>}</section>}
    {tab==='wallet' && <section className="two-col"><div className="panel"><h2>Request withdrawal</h2><p className="muted">Requests are reviewed by the admin. Payment is not automatic.</p><form onSubmit={requestWithdrawal}><input type="number" min="0.01" step="0.01" placeholder="Amount in USD" value={amount} onChange={e=>setAmount(e.target.value)} required/><select value={method} onChange={e=>setMethod(e.target.value)}><option>PayPal</option><option>Payoneer</option><option>Wise</option><option>Bank transfer</option><option>JazzCash</option><option>Easypaisa</option></select><textarea placeholder="Payment account details" value={details} onChange={e=>setDetails(e.target.value)} required/><button>Submit request</button></form></div><div><h2>Withdrawal history</h2>{withdrawals.length ? withdrawals.map(w=><div className="history" key={w.id}><b>${Number(w.amount).toFixed(2)}</b><span>{w.payment_method} · {w.status}</span></div>) : <div className="empty">No withdrawal requests yet.</div>}</div></section>}
    {tab==='admin' && admin && <section><h2>Admin panel</h2><div className="two-col"><div className="panel"><h3>Add a task</h3><form onSubmit={addTask}><input placeholder="Task title" value={newTitle} onChange={e=>setNewTitle(e.target.value)} required/><textarea placeholder="Task description" value={newDescription} onChange={e=>setNewDescription(e.target.value)}/><input type="number" min="0" step="0.01" placeholder="Reward (USD)" value={newReward} onChange={e=>setNewReward(e.target.value)} required/><button>Create task</button></form></div><div><h3>Pending withdrawals</h3>{withdrawals.filter(w=>w.status==='pending').map(w=><div className="history" key={w.id}><b>${Number(w.amount).toFixed(2)} · {w.payment_method}</b><small>{w.payment_details}</small><div className="actions"><button onClick={()=>reviewWithdrawal(w.id,'approved')}>Approve</button><button className="danger" onClick={()=>reviewWithdrawal(w.id,'rejected')}>Reject</button></div></div>)}{!withdrawals.some(w=>w.status==='pending') && <div className="empty">No pending withdrawal requests visible.</div>}</div></div><p className="muted">Admin access is controlled by the database role. Do not make a normal user an admin unless it is your trusted account.</p></section>}
    <footer>EarnHub · Demo starter. Rewards require approved advertiser campaigns and verified server-side tracking.</footer>
  </main>;
}
