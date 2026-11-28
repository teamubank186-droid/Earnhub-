import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const escapeHtml = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[c] as string));

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405, headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization") || "";
    const token = authHeader.replace(/^Bearer\s+/i, "");
    if (!token) return new Response("Unauthorized", { status: 401, headers: corsHeaders });

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const resendKey = Deno.env.get("RESEND_API_KEY");
    const fromEmail = Deno.env.get("FROM_EMAIL");
    const supportEmail = Deno.env.get("SUPPORT_EMAIL") || "teamcommnet@gmail.com";
    if (!resendKey || !fromEmail) {
      return new Response(JSON.stringify({ error: "Email provider is not configured. Add RESEND_API_KEY and FROM_EMAIL secrets." }), {
        status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const authClient = createClient(supabaseUrl, anonKey);
    const { data: userData, error: userError } = await authClient.auth.getUser(token);
    if (userError || !userData.user?.email) return new Response("Unauthorized", { status: 401, headers: corsHeaders });
    const user = userData.user;
    const adminClient = createClient(supabaseUrl, serviceKey);
    const { data: profile } = await adminClient.from("profiles").select("full_name,role").eq("id", user.id).maybeSingle();

    const body = await req.json();
    const event = String(body?.event || "");
    let subject = "";
    let message = "";
    const name = escapeHtml(profile?.full_name || "EarnHub member");

    if (event === "task_completed") {
      subject = "Your EarnHub task is completed";
      message = `Hi ${name}, your task "${escapeHtml(body.taskTitle || "task")}" has been marked complete. Reward recorded: $${Number(body.reward || 0).toFixed(2)} USD.`;
    } else if (event === "withdrawal_submitted") {
      subject = "EarnHub withdrawal request received";
      message = `Hi ${name}, we received your withdrawal request for $${Number(body.amount || 0).toFixed(2)} USD via ${escapeHtml(body.paymentMethod || "your selected method")}. It is pending review; this email is not a payment confirmation.`;
    } else if (event === "withdrawal_status") {
      const status = String(body.status || "").toLowerCase();
      if (!["approved", "rejected", "paid", "pending"].includes(status)) {
        return new Response("Invalid status", { status: 400, headers: corsHeaders });
      }
      subject = `EarnHub withdrawal update: ${status}`;
      message = `Hi ${name}, your withdrawal request for $${Number(body.amount || 0).toFixed(2)} USD has been marked ${status}. Contact support if you need help.`;
    } else {
      return new Response("Unsupported notification event", { status: 400, headers: corsHeaders });
    }

    const send = async (to: string, emailSubject: string, html: string) => {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { "Authorization": `Bearer ${resendKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: fromEmail,
          to: [to],
          subject: emailSubject,
          html: `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#172033;max-width:600px;margin:auto"><h2>EarnHub</h2><p>${html}</p><p>Need help? <a href="mailto:${escapeHtml(supportEmail)}">${escapeHtml(supportEmail)}</a></p></div>`,
        }),
      });
      if (!response.ok) throw new Error(`Email provider error: ${await response.text()}`);
    };

    await send(user.email, subject, message);
    if (event === "withdrawal_submitted") {
      await send(supportEmail, "New EarnHub withdrawal request", `A member (${escapeHtml(user.email)}) submitted a withdrawal request for $${Number(body.amount || 0).toFixed(2)} USD via ${escapeHtml(body.paymentMethod || "unspecified")}. Please review it in the admin panel.`);
    }
    return new Response(JSON.stringify({ sent: true }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (error) {
    console.error(error);
    return new Response(JSON.stringify({ error: "Notification could not be sent." }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
