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
  const [newAdUrl, setNewAdUrl] = useState('');
  const [newDuration, setNewDuration] = useState('30');
  const [newCampaign, setNewCampaign] = useState('');
  const [newStartsAt, setNewStartsAt] = useState('');
  const [newEndsAt, setNewEndsAt] = useState('');
  const [adminUsers, setAdminUsers] = useState([]);
  const [adminWithdrawals, setAdminWithdrawals] = useState([]);
  const [adminStats, setAdminStats] = useState({ users: 0, completedTasks: 0, pendingWithdrawals: 0 });
  const [userSearch, setUserSearch] = useState('');
  const [activeTask, setActiveTask] = useState(null);
  const [remaining, setRemaining] = useState(0);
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
    if (t.error) setNotice(t.error.message); else setTasks((t.data || []).filter(x => (!x.starts_at || new Date(x.starts_at) <= new Date()) && (!x.ends_at || new Date(x.ends_at) > new Date())));
    if (!c.error) setCompletions(c.data || []);
    if (!w.error) setWithdrawals(w.data || []);
  }

  useEffect(() => {
    if (activeTask && remaining === 0 && !busy) finishTask();
  }, [remaining, activeTask]);

  useEffect(() => {
    if (!activeTask?.endsAt) return;
    const tick = () => setRemaining(Math.max(0, Math.ceil((new Date(activeTask.endsAt).getTime() - Date.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [activeTask]);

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

  async function startTask(task) {
    setNotice('');
    const { data, error } = await supabase.rpc('start_task_timer', { p_task_id: task.id });
    if (error) return setNotice(error.message);
    const row = Array.isArray(data) ? data[0] : data;
    if (!row?.ends_at) return setNotice('Could not start task timer. Please try again.');
    setRemaining(Math.max(1, Math.ceil((new Date(row.ends_at).getTime() - Date.now()) / 1000)));
    setActiveTask({ ...task, endsAt: row.ends_at });
    if (task.ad_url) window.open(task.ad_url, '_blank', 'noopener,noreferrer');
  }

  async function finishTask() {
    if (!activeTask || remaining > 0) return;
    setBusy(true); setNotice('');
    try {
      const { error } = await supabase.rpc('finish_task_timer', { p_task_id: activeTask.id });
      if (error) throw error;
      setNotice('Task completed automatically and reward credited to your balance.');
      sendEmailNotification('task_completed', { taskTitle: activeTask.title, reward: Number(activeTask.reward || 0) });
      setActiveTask(null);
      await loadData();
    } catch (e) { setNotice(e.message); }
    finally { setBusy(false); }
  }



  async function sendEmailNotification(event, payload = {}) {
    try {
      const { error } = await supabase.functions.invoke('send-notification', {
        body: { event, ...payload }
      });
      if (error) console.warn('Email notification could not be sent:', error.message);
    } catch (err) {
      console.warn('Email notification unavailable:', err?.message || err);
    }
  }

  async function requestWithdrawal(e) {
    e.preventDefault(); setNotice('');
    const n = Number(amount);
    if (!Number.isFinite(n) || n < 10) return setNotice('Minimum withdrawal amount is $10.');
    const { error } = await supabase.rpc('request_withdrawal', { p_amount: n, p_method: method, p_details: details });
    if (error) setNotice(error.message); else { setNotice('Withdrawal request submitted. Amount reserved from your balance.'); sendEmailNotification('withdrawal_submitted', { amount: n, paymentMethod: method }); setAmount(''); setDetails(''); loadData(); }
  }

  async function addTask(e) {
    e.preventDefault(); setNotice('');
    if (newStartsAt && newEndsAt && new Date(newEndsAt) <= new Date(newStartsAt)) return setNotice('Campaign end time must be after its start time.');
    const { error } = await supabase.from('tasks').insert({ title: newTitle, description: newDescription, reward: Number(newReward), ad_url: newAdUrl || null, duration_seconds: Math.max(5, Number(newDuration) || 30), campaign_name: newCampaign || null, starts_at: newStartsAt ? new Date(newStartsAt).toISOString() : null, ends_at: newEndsAt ? new Date(newEndsAt).toISOString() : null, status: 'active' });
    if (error) setNotice(error.message); else { setNotice('Task/campaign created.'); setNewTitle(''); setNewDescription(''); setNewReward(''); setNewAdUrl(''); setNewDuration('30'); setNewCampaign(''); setNewStartsAt(''); setNewEndsAt(''); loadData(); }
  }

  async function loadAdminData() {
    setBusy(true);
    const { data, error } = await supabase.functions.invoke('admin-list-users', { body: {} });
    if (error || data?.error) setNotice(error?.message || data.error);
    else { setAdminUsers(data.users || []); setAdminWithdrawals(data.withdrawals || []); setAdminStats(data.stats || { users: 0, completedTasks: 0, pendingWithdrawals: 0 }); }
    setBusy(false);
  }

  async function reviewWithdrawal(id, status) {
    const item = adminWithdrawals.find(x => x.id === id) || withdrawals.find(x => x.id === id);
    const { error } = await supabase.rpc('admin_review_withdrawal', { p_withdrawal_id: id, p_status: status });
    setNotice(error ? error.message : `Withdrawal marked ${status}.`);
    if (!error) { sendEmailNotification('withdrawal_status', { amount: Number(item?.amount || 0), status }); await loadData(); await loadAdminData(); }
  }

  if (!supabase) return <main className="shell"><section className="panel"><h1>EarnHub setup</h1><p>Supabase URL or Publishable Key is missing. Add them to the .env file.</p></section></main>;

  if (!session) return <main className="auth-wrap">
    <section className="brand"><div className="logo">E</div><h1>Earn<span>Hub</span></h1><p>Online tasks. Clear rewards.</p></section>
    <section className="public-intro">
      <h2>Online Tasks and Rewards with EarnHub</h2>
      <p>EarnHub is an online task platform where registered members can view available tasks, follow the instructions and timer shown for each task, track completed activity, and manage eligible reward withdrawals. Available tasks and rewards may change.</p>
      <div className="intro-points"><span>✓ Personal member account</span><span>✓ Task and reward tracking</span><span>✓ Withdrawal requests from $10 USD</span></div>
    </section>
    <section className="panel auth-panel"><h2>{mode === 'signup' ? 'Create your account' : mode === 'reset' ? 'Reset password' : 'Welcome back'}</h2>
    {mode !== 'reset' ? <form onSubmit={authAction}>{mode === 'signup' && <input placeholder="Full name" value={fullName} onChange={e=>setFullName(e.target.value)} required/>}<input type="email" placeholder="Email address" value={email} onChange={e=>setEmail(e.target.value)} required/><input type="password" placeholder="Password (at least 6 characters)" value={password} onChange={e=>setPassword(e.target.value)} minLength="6" required/><button disabled={busy}>{busy ? 'Please wait…' : mode === 'signup' ? 'Create account' : 'Login'}</button></form> : <><input type="email" placeholder="Email address" value={email} onChange={e=>setEmail(e.target.value)}/><button onClick={sendReset} disabled={busy}>Send reset email</button></>}
    <div className="links">{mode === 'login' ? <><button className="link" onClick={()=>setMode('signup')}>Create account</button><button className="link" onClick={()=>setMode('reset')}>Forgot password?</button></> : <button className="link" onClick={()=>setMode('login')}>Back to login</button>}</div>{notice && <p className="notice">{notice}</p>}</section>
    <section className="contact-section"><h2>Contact EarnHub Support</h2><p>For account or platform questions, contact Mirza. Support is available 24/7.</p><p><strong>Email:</strong> <a href="mailto:teamcommnet@gmail.com">teamcommnet@gmail.com</a></p><p><strong>WhatsApp:</strong> <a href="https://wa.me/923297267059" target="_blank" rel="noreferrer">+92 329 7267059</a></p><p className="legal-links"><a href="/privacy-policy.html">Privacy Policy</a> · <a href="/terms-and-conditions.html">Terms &amp; Conditions</a></p></section>
    <p className="fine">Use one personal account. Never share your password.</p>
  </main>;

  const admin = profile?.role === 'admin';
  return <main className="shell"><header className="top"><div className="brandline"><div className="logo small">E</div><b>Earn<span>Hub</span></b></div><div className="userline">{session.user.email}<button className="outline" onClick={()=>supabase.auth.signOut()}>Log out</button></div></header>
    <section className="welcome"><div><p className="eyebrow">YOUR DASHBOARD</p><h1>Hello{profile?.full_name ? `, ${profile.full_name}` : ''} 👋</h1><p>Complete up to 10 ads per day and track your rewards.</p></div><div className="balance"><small>Available balance</small><strong>${Number(profile?.balance || 0).toFixed(2)}</strong></div></section>
    {notice && <p className="notice global-notice">{notice}</p>}
    <nav className="tabs"><button className={tab==='tasks'?'active':''} onClick={()=>setTab('tasks')}>Tasks</button><button className={tab==='activity'?'active':''} onClick={()=>setTab('activity')}>My submissions</button><button className={tab==='wallet'?'active':''} onClick={()=>setTab('wallet')}>Withdraw</button>{admin && <button className={tab==='admin'?'active':''} onClick={()=>{setTab('admin');loadAdminData();}}>Admin</button>}</nav>
    {tab==='tasks' && <section><div className="section-head"><h2>Available tasks</h2><button className="outline" onClick={loadData}>Refresh</button></div>{tasks.length ? <div className="cards">{tasks.map(t=><article className="task" key={t.id}><div className="reward">${Number(t.reward).toFixed(2)}</div><small>{Number(t.duration_seconds || 30)} second timer</small><h3>{t.title}</h3><p>{t.description}</p>{activeTask?.id === t.id ? <div className="timer-box"><b>{remaining > 0 ? `Time remaining: ${remaining}s` : 'Timer finished'}</b><button disabled={remaining > 0 || busy} onClick={finishTask}>{busy ? 'Completing…' : 'Complete task'}</button></div> : <button disabled={!!activeTask} onClick={()=>startTask(t)}>{activeTask ? 'Another task is running' : 'Start task'}</button>}</article>)}</div> : <div className="empty">No active tasks yet. Please check back later.</div>}</section>}
    {tab==='activity' && <section><h2>My submissions</h2>{completions.length ? <div className="table-wrap"><table><thead><tr><th>Task</th><th>Reward</th><th>Status</th><th>Date</th></tr></thead><tbody>{completions.map(c=><tr key={c.id}><td>{c.tasks?.title || 'Task'}</td><td>${Number(c.tasks?.reward || 0).toFixed(2)}</td><td><span className="pill">{c.status}</span></td><td>{new Date(c.created_at).toLocaleDateString()}</td></tr>)}</tbody></table></div> : <div className="empty">You have not submitted any tasks.</div>}</section>}
    {tab==='wallet' && <section className="two-col"><div className="panel"><h2>Request withdrawal</h2><p className="muted">Minimum withdrawal: $10 USD. Requests are reviewed by the admin.</p><form onSubmit={requestWithdrawal}><input type="number" min="10" step="0.01" placeholder="Minimum withdrawal $10 USD" value={amount} onChange={e=>setAmount(e.target.value)} required/><select value={method} onChange={e=>setMethod(e.target.value)}><option>PayPal</option><option>Payoneer</option><option>Wise</option><option>Bank transfer</option><option>JazzCash</option><option>Easypaisa</option></select><textarea placeholder="Payment account details" value={details} onChange={e=>setDetails(e.target.value)} required/><button>Submit request</button></form></div><div><h2>Withdrawal history</h2>{withdrawals.length ? withdrawals.map(w=><div className="history" key={w.id}><b>${Number(w.amount).toFixed(2)}</b><span>{w.payment_method} · {w.status}</span></div>) : <div className="empty">No withdrawal requests yet.</div>}</div></section>}
    {tab==='admin' && admin && <section>
      <div className="section-head"><h2>Admin dashboard</h2><button className="outline" onClick={loadAdminData} disabled={busy}>Refresh data</button></div>
      <div className="stats-grid"><div className="stat-card"><small>Registered users</small><strong>{adminStats.users}</strong></div><div className="stat-card"><small>Completed tasks</small><strong>{adminStats.completedTasks}</strong></div><div className="stat-card"><small>Pending withdrawals</small><strong>{adminStats.pendingWithdrawals}</strong></div></div>
      <div className="panel admin-users"><div className="section-head"><h3>Users management</h3><input className="search-input" placeholder="Search email or name" value={userSearch} onChange={e=>setUserSearch(e.target.value)} /></div>
        <div className="table-wrap"><table><thead><tr><th>Name</th><th>Email</th><th>Balance</th><th>Completed tasks</th><th>Registered</th></tr></thead><tbody>{adminUsers.filter(u=>`${u.full_name||''} ${u.email||''}`.toLowerCase().includes(userSearch.toLowerCase())).map(u=><tr key={u.id}><td>{u.full_name || '—'}</td><td>{u.email || 'Email unavailable'}</td><td>${Number(u.balance||0).toFixed(2)}</td><td>{u.completed_tasks}</td><td>{new Date(u.created_at).toLocaleDateString()}</td></tr>)}</tbody></table>{!adminUsers.length && <div className="empty">No user records returned. Deploy admin-list-users function and check your admin role.</div>}</div>
      </div>
      <div className="two-col admin-layout"><div className="panel"><h3>Add an ad task / campaign</h3><form onSubmit={addTask}><input placeholder="Campaign name (optional)" value={newCampaign} onChange={e=>setNewCampaign(e.target.value)}/><input placeholder="Task title" value={newTitle} onChange={e=>setNewTitle(e.target.value)} required/><textarea placeholder="Task description" value={newDescription} onChange={e=>setNewDescription(e.target.value)}/><input type="number" min="0" step="0.01" placeholder="Reward (USD)" value={newReward} onChange={e=>setNewReward(e.target.value)} required/><input type="url" placeholder="Ad destination URL (https://…)" value={newAdUrl} onChange={e=>setNewAdUrl(e.target.value)}/><input type="number" min="5" max="3600" placeholder="Timer seconds" value={newDuration} onChange={e=>setNewDuration(e.target.value)} required/><label>Campaign starts (optional)<input type="datetime-local" value={newStartsAt} onChange={e=>setNewStartsAt(e.target.value)}/></label><label>Campaign ends (optional)<input type="datetime-local" value={newEndsAt} onChange={e=>setNewEndsAt(e.target.value)}/></label><button>Create campaign</button></form></div>
        <div><h3>All withdrawal requests</h3>{adminWithdrawals.length ? adminWithdrawals.map(w=><div className="history" key={w.id}><b>${Number(w.amount).toFixed(2)} · {w.payment_method}</b><small>User ID: {w.user_id}</small><small>{w.payment_details}</small><small>{new Date(w.created_at).toLocaleString()} · {w.status}</small>{w.status==='pending' && <div className="actions"><button onClick={()=>reviewWithdrawal(w.id,'approved')}>Approve</button><button className="danger" onClick={()=>reviewWithdrawal(w.id,'rejected')}>Reject & refund</button></div>}{w.status==='approved' && <button onClick={()=>reviewWithdrawal(w.id,'paid')}>Mark as paid</button>}</div>) : <div className="empty">No withdrawal requests found.</div>}</div>
      </div>
      <p className="muted">User passwords are never visible. User email addresses are returned only by the admin-only server function. Rejected withdrawals are refunded automatically; approval does not itself send money.</p>
    </section>}
    <footer>EarnHub · Online tasks and rewards. <a href="mailto:teamcommnet@gmail.com">Contact support</a> · <a href="/privacy-policy.html">Privacy Policy</a> · <a href="/terms-and-conditions.html">Terms &amp; Conditions</a> · Support available 24/7. Rewards depend on eligible tasks and applicable platform rules.</footer>
  </main>;
}
