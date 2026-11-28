import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders } from '../_shared/cors.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    const authHeader = req.headers.get('Authorization') || '';
    const token = authHeader.replace(/^Bearer\s+/i, '');
    if (!token) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    const url = Deno.env.get('SUPABASE_URL')!;
    const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const userClient = createClient(url, anon, { global: { headers: { Authorization: `Bearer ${token}` } } });
    const { data: authData, error: authError } = await userClient.auth.getUser(token);
    if (authError || !authData.user) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    const admin = createClient(url, serviceKey);
    const { data: profile } = await admin.from('profiles').select('role').eq('id', authData.user.id).maybeSingle();
    if (profile?.role !== 'admin') return new Response(JSON.stringify({ error: 'Admin access required' }), { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

    const [{ data: profiles, error: profileError }, { data: completions }, { data: withdrawals }] = await Promise.all([
      admin.from('profiles').select('id,full_name,role,balance,created_at').order('created_at', { ascending: false }),
      admin.from('task_completions').select('user_id,status,created_at'),
      admin.from('withdrawals').select('id,user_id,amount,payment_method,payment_details,status,created_at').order('created_at', { ascending: false })
    ]);
    if (profileError) throw profileError;
    const authUsers: any[] = [];
    for (let page = 1; page <= 100; page++) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) throw error;
      authUsers.push(...data.users);
      if (data.users.length < 1000) break;
    }
    const emailById = new Map(authUsers.map((u: any) => [u.id, u.email || '']));
    const countById = new Map<string, number>();
    for (const c of completions || []) if (c.status === 'approved') countById.set(c.user_id, (countById.get(c.user_id) || 0) + 1);
    const users = (profiles || []).map((p: any) => ({ ...p, email: emailById.get(p.id) || '', completed_tasks: countById.get(p.id) || 0 }));
    return new Response(JSON.stringify({ users, withdrawals: withdrawals || [], stats: { users: users.length, completedTasks: (completions || []).filter((c: any) => c.status === 'approved').length, pendingWithdrawals: (withdrawals || []).filter((w: any) => w.status === 'pending').length } }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  } catch (error) {
    return new Response(JSON.stringify({ error: error?.message || 'Server error' }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }
});
