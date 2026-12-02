import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const BUCKET = "hauskosten-belege";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "apikey, content-type, authorization, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  let body: any;
  try { body = await req.json(); } catch { return json({ error: "body" }, 400); }
  const p = String(body?.p ?? "");
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  if (!p) return json({ error: "auth" }, 401);
  const { data: loaded, error } = await sb.rpc("hk_load", { p });
  const role = loaded?.role;
  if (error || !role) return json({ error: "auth" }, 401);

  if (body.action === "view") {
    const path = String(body.path ?? "");
    if (!/^[0-9a-f-]{36}\/[\w.\-]{1,120}$/.test(path)) return json({ error: "path" }, 400);
    const { data, error: e } = await sb.storage.from(BUCKET).createSignedUrl(path, 3600);
    if (e) return json({ error: "sign" }, 500);
    return json({ signedUrl: data.signedUrl });
  }
  if (body.action === "upload") {
    if (role !== "edit") return json({ error: "readonly" }, 403);
    const type = String(body.type ?? "");
    if (!/^(image\/[\w.+-]+|application\/pdf)$/.test(type)) return json({ error: "type" }, 400);
    await sb.storage.createBucket(BUCKET, { public: false, fileSizeLimit: 20 * 1024 * 1024 }).catch(() => {});
    const name = String(body.name ?? "beleg").replace(/[^\w.\-]/g, "_").slice(-100) || "beleg";
    const path = `${crypto.randomUUID()}/${name}`;
    const { data, error: e } = await sb.storage.from(BUCKET).createSignedUploadUrl(path);
    if (e) return json({ error: "sign" }, 500);
    return json({ signedUrl: data.signedUrl, path });
  }
  return json({ error: "action" }, 400);
});
