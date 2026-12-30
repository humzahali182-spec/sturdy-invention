/* ============================================================
   إعداد Supabase — المزامنة السحابية
   ============================================================
   الخطوات:
   1. أنشئ مشروعاً على https://supabase.com
   2. من SQL Editor نفّذ الجداول الموجودة في README
   3. من Settings → API انسخ URL و anon key
   4. استبدل القيم أدناه واجعل enabled: true
   ============================================================ */

window.SUPABASE_CONFIG = {
  url: "https://YOUR_PROJECT.supabase.co",
  anonKey: "YOUR_ANON_KEY",
  enabled: false,
};

window.SupabaseClient = {
  async getUserKey() {
    let key = localStorage.getItem("sakina_user_key");
    if (!key) {
      key = crypto.randomUUID();
      localStorage.setItem("sakina_user_key", key);
    }
    return key;
  },

  async push(data) {
    if (!window.SUPABASE_CONFIG.enabled) return { ok: false, reason: "disabled" };
    const userKey = await this.getUserKey();
    const res = await fetch(`${window.SUPABASE_CONFIG.url}/rest/v1/mood_sync`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: window.SUPABASE_CONFIG.anonKey,
        Authorization: `Bearer ${window.SUPABASE_CONFIG.anonKey}`,
        Prefer: "resolution=merge-duplicates",
      },
      body: JSON.stringify({
        id: userKey,
        user_key: userKey,
        data,
        updated_at: new Date().toISOString(),
      }),
    });
    return { ok: res.ok, status: res.status };
  },

  async pull() {
    if (!window.SUPABASE_CONFIG.enabled) return null;
    const userKey = await this.getUserKey();
    const res = await fetch(
      `${window.SUPABASE_CONFIG.url}/rest/v1/mood_sync?id=eq.${userKey}&select=data`,
      {
        headers: {
          apikey: window.SUPABASE_CONFIG.anonKey,
          Authorization: `Bearer ${window.SUPABASE_CONFIG.anonKey}`,
        },
      }
    );
    if (!res.ok) return null;
    const rows = await res.json();
    return rows[0]?.data ?? null;
  },
};