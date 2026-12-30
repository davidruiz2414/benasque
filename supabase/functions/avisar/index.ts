// Envía un aviso (Web Push) a los móviles de una persona (1 = Fernando).
// Solo la llama la base de datos (disparadores), con la cabecera x-aviso.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import webpush from "npm:web-push@3.6.7";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("no", { status: 405 });
  const { data: sec, error } = await db.from("secretos").select("nombre, valor");
  if (error) return new Response("secretos", { status: 500 });
  const s = Object.fromEntries(sec!.map((x) => [x.nombre, x.valor]));
  if (req.headers.get("x-aviso") !== s.aviso_token) return new Response("no", { status: 401 });

  const { persona, titulo, cuerpo, url } = await req.json().catch(() => ({}));
  if (!titulo || !Number.isInteger(persona)) return new Response("faltan datos", { status: 400 });
  webpush.setVapidDetails("https://davidruiz2414.github.io/benasque/", s.vapid_publica, s.vapid_privada);

  const { data: subs } = await db.from("push_subs").select("endpoint, sub").eq("persona", persona);
  const payload = JSON.stringify({ titulo, cuerpo: cuerpo ?? "", url: url ?? "./" });
  let enviados = 0;
  for (const x of subs ?? []) {
    try {
      await webpush.sendNotification(x.sub, payload, { TTL: 60 * 60 * 24 });
      enviados++;
    } catch (e) {
      // el móvil ya no acepta avisos (desinstalada o permiso quitado): se borra
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await db.from("push_subs").delete().eq("endpoint", x.endpoint);
    }
  }
  return new Response(JSON.stringify({ ok: true, enviados, total: subs?.length ?? 0 }), { headers: { "Content-Type": "application/json" } });
});
