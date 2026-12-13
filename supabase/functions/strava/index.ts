// Conexión con Strava de Fernando.
//  GET  ?code=…&state=…  → vuelta de Strava tras «Autorizar»: guarda los tokens, descarga actividades y vuelve a la app.
//  POST {accion:"sync"} con cabecera x-aviso → descarga las actividades nuevas (lo llaman la base de datos y la tarea diaria).
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const APP = "https://davidruiz2414.github.io/benasque/";
const volver = (estado: string) => new Response(null, { status: 302, headers: { Location: `${APP}#${estado}` } });

async function secretos() {
  const { data } = await db.from("secretos").select("nombre, valor");
  return Object.fromEntries((data ?? []).map((x) => [x.nombre, x.valor])) as Record<string, string>;
}

async function token(s: Record<string, string>, body: Record<string, string>) {
  const r = await fetch("https://www.strava.com/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ client_id: s.strava_client_id, client_secret: s.strava_client_secret, ...body }),
  });
  if (!r.ok) throw new Error("token " + r.status);
  return await r.json();
}

async function sync(s: Record<string, string>) {
  const { data: c } = await db.from("strava_cuenta").select("*").eq("id", 1).maybeSingle();
  if (!c?.refresh_token) return { ok: false, error: "sin_conectar" };
  let acceso = c.access_token as string;
  if (!c.expires_at || c.expires_at < Date.now() / 1000 + 120) {
    const t = await token(s, { grant_type: "refresh_token", refresh_token: c.refresh_token });
    acceso = t.access_token;
    await db.from("strava_cuenta").update({ access_token: t.access_token, refresh_token: t.refresh_token, expires_at: t.expires_at }).eq("id", 1);
  }
  // desde la última actividad guardada (con 2 días de margen) o, la primera vez, los últimos 120 días
  const { data: ult } = await db.from("actividades").select("fecha").order("fecha", { ascending: false }).limit(1);
  const desde = ult?.[0] ? new Date(ult[0].fecha).getTime() / 1000 - 2 * 86400 : Date.now() / 1000 - 120 * 86400;
  let n = 0;
  for (let page = 1; page <= 5; page++) {
    const r = await fetch(`https://www.strava.com/api/v3/athlete/activities?after=${Math.floor(desde)}&per_page=100&page=${page}`, {
      headers: { Authorization: `Bearer ${acceso}` },
    });
    if (!r.ok) throw new Error("actividades " + r.status);
    const lista = await r.json();
    if (!lista.length) break;
    const filas = lista.map((a: Record<string, unknown>) => ({
      id: a.id, fecha: a.start_date_local, nombre: a.name, tipo: a.sport_type ?? a.type,
      distancia_m: a.distance, tiempo_mov_s: a.moving_time, tiempo_total_s: a.elapsed_time,
      desnivel_m: a.total_elevation_gain, fc_media: a.average_heartrate ?? null, fc_max: a.max_heartrate ?? null,
      velocidad_media: a.average_speed, altura_max: a.elev_high ?? null, datos: a, actualizado: new Date().toISOString(),
    }));
    const { error } = await db.from("actividades").upsert(filas);
    if (error) throw new Error("guardar " + error.message);
    n += filas.length;
    if (lista.length < 100) break;
  }
  await db.from("strava_cuenta").update({ ultima_sync: new Date().toISOString() }).eq("id", 1);
  return { ok: true, nuevas_o_actualizadas: n };
}

Deno.serve(async (req) => {
  const s = await secretos();
  const url = new URL(req.url);

  if (req.method === "GET") {
    if (url.searchParams.get("error")) return volver("strava-no");
    const code = url.searchParams.get("code"), state = url.searchParams.get("state");
    if (!code || !state || state !== s.strava_state) return volver("strava-error");
    try {
      const t = await token(s, { code, grant_type: "authorization_code" });
      await db.from("strava_cuenta").upsert({
        id: 1, athlete_id: t.athlete?.id ?? null, access_token: t.access_token, refresh_token: t.refresh_token,
        expires_at: t.expires_at, conectado_en: new Date().toISOString(),
      });
      await db.from("secretos").delete().eq("nombre", "strava_state"); // un solo uso
      await sync(s);
      return volver("strava-ok");
    } catch (_) {
      return volver("strava-error");
    }
  }

  if (req.method === "POST") {
    if (req.headers.get("x-aviso") !== s.aviso_token) return new Response("no", { status: 401 });
    try {
      return Response.json(await sync(s));
    } catch (e) {
      return Response.json({ ok: false, error: String((e as Error).message) }, { status: 500 });
    }
  }
  return new Response("no", { status: 405 });
});
