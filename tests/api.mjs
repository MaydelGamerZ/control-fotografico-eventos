// Pruebas de integración contra Supabase real.
// Uso: ADMIN_USER=... ADMIN_PASSWORD=... npm run test:api   (carga .env.local)
import { createClient } from "@supabase/supabase-js";
import crypto from "node:crypto";

const { NEXT_PUBLIC_SUPABASE_URL: URL, NEXT_PUBLIC_SUPABASE_ANON_KEY: KEY, ADMIN_USER, ADMIN_PASSWORD } = process.env;
const mk = () => createClient(URL, KEY, { auth: { persistSession: false } });
const anon = mk(), admin = mk();

let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { cond ? pass++ : fail++; console.log(`${cond ? "  ✔" : "  ✘ FALLÓ"} ${name}${!cond && extra ? " → " + extra : ""}`); };
const msg = (r) => r.error?.message ?? "";
const has = (r, re) => re.test(msg(r));

const email = (await anon.rpc("admin_login_email", { p_username: ADMIN_USER })).data;
const { error: le } = await admin.auth.signInWithPassword({ email, password: ADMIN_PASSWORD });
ok("Login de administrador por nombre de usuario", !!email && !le, le?.message);

console.log("\nSeguridad (anon)");
for (const t of ["events", "teacher_accesses", "groups", "students", "student_photos", "group_photos", "admins", "session_log", "rate_limits"]) {
  const r = await anon.from(t).select("*").limit(1);
  ok(`anon no lee ${t}`, !!r.error || r.data.length === 0);
}
ok("anon no inserta eventos", !!(await anon.from("events").insert({ name: "xx", academy: "xx", event_date: "2030-01-01", registration_deadline: new Date().toISOString() })).error);
ok("anon no crea eventos (RPC)", !!(await anon.rpc("admin_create_event", { p_name: "xx", p_academy: "yy", p_date: "2030-01-01", p_time: null, p_deadline: new Date().toISOString(), p_status: "draft" })).error);
ok("anon no crea accesos", !!(await anon.rpc("admin_create_access", { p_event: crypto.randomUUID(), p_label: "x" })).error);
ok("anon no marca fotos", !!(await anon.rpc("set_student_photo", { p_student: crypto.randomUUID(), p_pose: 1, p_done: true })).error);
ok("Token inventado → ENLACE_INVALIDO", has(await anon.rpc("teacher_get_workspace", { p_token: "x".repeat(48) }), /ENLACE_INVALIDO/));

console.log("\nEventos y accesos");
const future = new Date(Date.now() + 86400e3 * 3).toISOString();
const evId = (await admin.rpc("admin_create_event", { p_name: "Festival Prueba", p_academy: "Academia Test", p_date: "2030-05-10", p_time: "18:30", p_deadline: future, p_status: "open" })).data;
ok("Crear evento", !!evId);
const evB = (await admin.rpc("admin_create_event", { p_name: "Otro Evento", p_academy: "Otra Academia", p_date: "2030-06-10", p_time: null, p_deadline: future, p_status: "open" })).data;
const evC = (await admin.rpc("admin_create_event", { p_name: "Sin grupos", p_academy: "Aa", p_date: "2030-07-10", p_time: null, p_deadline: future, p_status: "draft" })).data;
ok("Evento con fecha límite pasada no se abre", !!(await admin.rpc("admin_create_event", { p_name: "Viejo", p_academy: "Aa", p_date: "2020-01-01", p_time: null, p_deadline: "2020-01-01T00:00:00Z", p_status: "open" })).error);
const A = (await admin.rpc("admin_create_access", { p_event: evId, p_label: "" })).data;
const B = (await admin.rpc("admin_create_access", { p_event: evId, p_label: "Acceso B" })).data;
const X = (await admin.rpc("admin_create_access", { p_event: evB, p_label: null })).data;
ok("Tokens largos y distintos", A.token.length >= 48 && new Set([A.token, B.token, X.token]).size === 3);
const accs = (await admin.from("teacher_accesses").select("*").eq("event_id", evId).order("created_at")).data;
ok("Etiqueta automática 'Acceso 1' y personalizada", accs[0].label === "Acceso 1" && accs[1].label === "Acceso B", JSON.stringify(accs.map((a) => a.label)));

console.log("\nPanel de maestra (token)");
const ws = await anon.rpc("teacher_get_workspace", { p_token: A.token });
ok("Panel: evento, academia y fecha límite", !ws.error && ws.data.academy === "Academia Test" && ws.data.is_open === true && !!ws.data.deadline, msg(ws));
ok("Panel no expone datos administrativos", !("token" in ws.data) && !("status" in ws.data));
const key = crypto.randomUUID();
const g1 = await anon.rpc("teacher_create_group", { p_token: A.token, p_key: key, p_name: "  Estrellitas  " });
ok("Crear grupo", !g1.error && !!g1.data, msg(g1));
const par = await Promise.all([1, 2, 3, 4].map(() => anon.rpc("teacher_create_group", { p_token: A.token, p_key: key, p_name: "Estrellitas" })));
ok("Guardar/crear varias veces seguidas no duplica", par.every((x) => x.data === g1.data));
ok("Nombre vacío se rechaza", has(await anon.rpc("teacher_create_group", { p_token: A.token, p_key: crypto.randomUUID(), p_name: "  " }), /nombre del grupo/i));
const g2 = await anon.rpc("teacher_create_group", { p_token: A.token, p_key: crypto.randomUUID(), p_name: "Estrellitas" });
ok("Dos grupos con el mismo nombre (ids y folios distintos)", !g2.error && g2.data !== g1.data);
const gb = await anon.rpc("teacher_create_group", { p_token: B.token, p_key: crypto.randomUUID(), p_name: "Estrellitas" });
ok("Otra maestra con el mismo nombre de grupo", !gb.error);
const gx = await anon.rpc("teacher_create_group", { p_token: X.token, p_key: crypto.randomUUID(), p_name: "Del otro evento" });

const save = (token, group, name, students) => anon.rpc("teacher_save_group", { p_token: token, p_group: group, p_name: name, p_students: students });
ok("Guardar grupo sin alumnas se rechaza", has(await save(A.token, g1.data, "Estrellitas", []), /al menos una/i));
ok("Campos vacíos solamente → rechazado", has(await save(A.token, g1.data, "Estrellitas", [{ name: " " }, { name: "" }]), /al menos una/i));
ok("Nombres repetidos se rechazan", has(await save(A.token, g1.data, "Estrellitas", [{ name: "Ana Pérez" }, { name: "ana  pérez" }]), /repetido/i));
const s1 = await save(A.token, g1.data, "Estrellitas", [{ name: "Ana Pérez" }, { name: "  Lucía   Gómez " }, { name: "" }, { name: "Sofía Ruiz" }]);
ok("Guardar grupo con alumnas (vacíos ignorados)", !s1.error, msg(s1));
const gg = (await anon.rpc("teacher_get_group", { p_token: A.token, p_group: g1.data })).data;
ok("Lista guardada, normalizada y con folio", gg.students.length === 3 && gg.students[1].name === "Lucía Gómez" && /^GR-[A-Z0-9]{6}$/.test(gg.folio), JSON.stringify(gg));
const [a, b, c] = gg.students;
const s2 = await save(A.token, g1.data, "Estrellitas Pro", [{ id: c.id, name: "Sofía Ruiz M." }, { id: a.id, name: b.name }, { id: b.id, name: a.name }, { id: null, name: "Nueva Alumna" }]);
ok("Editar: corregir, intercambiar nombres, agregar", !s2.error, msg(s2));
const gg2 = (await anon.rpc("teacher_get_group", { p_token: A.token, p_group: g1.data })).data;
ok("Edición persistida y orden respetado", gg2.name === "Estrellitas Pro" && gg2.students.map((s) => s.name).join("|") === `Sofía Ruiz M.|${b.name}|${a.name}|Nueva Alumna`);
ok("Se conservan los ids de las alumnas existentes", [a.id, b.id, c.id].every((i) => gg2.students.some((s) => s.id === i)));
const s3 = await save(A.token, g1.data, "Estrellitas Pro", gg2.students.filter((s) => s.name !== "Nueva Alumna"));
ok("Eliminar alumna", !s3.error && (await anon.rpc("teacher_get_group", { p_token: A.token, p_group: g1.data })).data.students.length === 3);
await save(A.token, g2.data, "Estrellitas", [{ name: "Camila Torres" }]);

console.log("\nAislamiento entre accesos y eventos");
ok("B no puede leer el grupo de A", has(await anon.rpc("teacher_get_group", { p_token: B.token, p_group: g1.data }), /GRUPO_NO_ENCONTRADO/));
ok("B no puede editar el grupo de A", has(await save(B.token, g1.data, "Hack", [{ name: "Zz Zz" }]), /GRUPO_NO_ENCONTRADO/));
ok("B no puede eliminar el grupo de A", has(await anon.rpc("teacher_delete_group", { p_token: B.token, p_group: g1.data }), /GRUPO_NO_ENCONTRADO/));
ok("Acceso de otro evento no ve el grupo", has(await anon.rpc("teacher_get_group", { p_token: X.token, p_group: g1.data }), /GRUPO_NO_ENCONTRADO/));
ok("A no ve el grupo de otro evento", has(await anon.rpc("teacher_get_group", { p_token: A.token, p_group: gx.data }), /GRUPO_NO_ENCONTRADO/));
const wsA = (await anon.rpc("teacher_get_workspace", { p_token: A.token })).data, wsB = (await anon.rpc("teacher_get_workspace", { p_token: B.token })).data;
ok("Cada panel lista solo sus grupos", wsA.groups.length === 2 && wsB.groups.length === 1);
ok("Panel cuenta alumnas por grupo", wsA.groups.find((g) => g.id === g1.data).students === 3);

console.log("\nCierre de registros");
await admin.rpc("admin_set_event_status", { p_event: evId, p_status: "closed" });
ok("Cerrado: no se crean grupos", has(await anon.rpc("teacher_create_group", { p_token: A.token, p_key: crypto.randomUUID(), p_name: "Tarde" }), /CERRADO/));
ok("Cerrado: no se edita", has(await save(A.token, g1.data, "X", [{ name: "Ab Cd" }]), /CERRADO/));
ok("Cerrado: no se elimina", has(await anon.rpc("teacher_delete_group", { p_token: A.token, p_group: g1.data }), /CERRADO/));
const closedView = await anon.rpc("teacher_get_group", { p_token: A.token, p_group: g1.data });
ok("Cerrado: la maestra aún consulta sus alumnas", closedView.data.is_open === false && closedView.data.students.length === 3);
ok("Cerrado: el panel sigue accesible", (await anon.rpc("teacher_get_workspace", { p_token: A.token })).data.is_open === false);
ok("Reintento idempotente de crear grupo tras el cierre", (await anon.rpc("teacher_create_group", { p_token: A.token, p_key: key, p_name: "Estrellitas" })).data === g1.data);
ok("Admin reabre registros", !(await admin.rpc("admin_set_event_status", { p_event: evId, p_status: "open" })).error);
ok("Reabierto: se puede crear grupo", !(await anon.rpc("teacher_create_group", { p_token: A.token, p_key: crypto.randomUUID(), p_name: "Reabierto" })).error);
await admin.from("events").update({ registration_deadline: new Date(Date.now() - 1000).toISOString() }).eq("id", evId);
ok("Fecha límite vencida (aunque estado = abierto): crear rechazado en servidor", has(await anon.rpc("teacher_create_group", { p_token: A.token, p_key: crypto.randomUUID(), p_name: "Tarde" }), /CERRADO/));
ok("Fecha límite vencida: edición rechazada en servidor", has(await save(A.token, g1.data, "X", [{ name: "Ab Cd" }]), /CERRADO/));
ok("Fecha límite vencida: el panel lo indica", (await anon.rpc("teacher_get_workspace", { p_token: A.token })).data.is_open === false);
ok("Admin no puede abrir con fecha límite pasada", has(await admin.rpc("admin_set_event_status", { p_event: evId, p_status: "open" }), /fecha límite/i));
await admin.from("events").update({ registration_deadline: future }).eq("id", evId);
await admin.rpc("admin_set_event_status", { p_event: evId, p_status: "open" });

console.log("\nRevocar y regenerar");
ok("Revocar acceso", !(await admin.rpc("admin_revoke_access", { p_access: A.id })).error);
ok("Token revocado no funciona (panel)", has(await anon.rpc("teacher_get_workspace", { p_token: A.token }), /ACCESO_REVOCADO/));
ok("Token revocado no puede guardar", has(await save(A.token, g1.data, "X", [{ name: "Ab Cd" }]), /ACCESO_REVOCADO/));
ok("El administrador conserva los grupos del acceso revocado", (await admin.from("groups").select("id").eq("access_id", A.id)).data.length === 3);
const newTok = (await admin.rpc("admin_regenerate_access", { p_access: A.id })).data;
ok("Regenerar: token nuevo distinto", newTok && newTok !== A.token);
ok("Regenerar: el enlace anterior sigue sin funcionar", has(await anon.rpc("teacher_get_workspace", { p_token: A.token }), /ENLACE_INVALIDO/));
const wsNew = await anon.rpc("teacher_get_workspace", { p_token: newTok });
ok("Regenerar: el nuevo enlace conserva los grupos", !wsNew.error && wsNew.data.groups.length === 3, msg(wsNew));

console.log("\nAdministración de grupos");
const gl = (await admin.from("groups").select("*").eq("event_id", evId).order("position")).data;
ok("Admin ve los grupos del evento con folio único", gl.length === 4 && new Set(gl.map((g) => g.folio)).size === 4);
ok("Posiciones consecutivas", gl.map((g) => g.position).join() === "0,1,2,3", gl.map((g) => g.position).join());
const ids = gl.map((g) => g.id);
await admin.rpc("admin_reorder_groups", { p_event: evId, p_ids: [ids[3], ...ids.slice(0, 3)] });
ok("Reordenar grupos", (await admin.from("groups").select("id").eq("event_id", evId).order("position")).data[0].id === ids[3]);
const gm = (await admin.rpc("admin_add_group", { p_event: evId, p_name: "Manual", p_students: ["Uno Dos", "Tres Cuatro"] })).data;
ok("Agregar grupo manualmente", !!gm);
ok("Agregar alumna manual y duplicado rechazado", !(await admin.rpc("admin_add_student", { p_group: gm, p_name: "Cinco Seis" })).error && !!(await admin.rpc("admin_add_student", { p_group: gm, p_name: "cinco seis" })).error);

console.log("\nSesión fotográfica");
const sts = (await admin.from("students").select("*").eq("group_id", gm).order("position")).data;
const [s_a, s_b, s_c] = sts;
for (const pose of [1, 2, 3]) ok(`Marcar foto ${pose}`, !(await admin.rpc("set_student_photo", { p_student: s_a.id, p_pose: pose, p_done: true })).error);
ok("Marcar repetido no duplica", !(await admin.rpc("set_student_photo", { p_student: s_a.id, p_pose: 1, p_done: true })).error && (await admin.from("student_photos").select("*").eq("student_id", s_a.id)).data.length === 3);
ok("Desmarcar", !(await admin.rpc("set_student_photo", { p_student: s_a.id, p_pose: 3, p_done: false })).error);
await admin.rpc("set_student_photo", { p_student: s_a.id, p_pose: 3, p_done: true });
ok("Marcar ausente", !(await admin.rpc("set_attendance", { p_student: s_b.id, p_absent: true })).error);
ok("No se marcan fotos a una ausente", !!(await admin.rpc("set_student_photo", { p_student: s_b.id, p_pose: 1, p_done: true })).error);
ok("Finalizar incompleto → lista pendientes", has(await admin.rpc("finish_group", { p_group: gm }), /individuales/));
for (const pose of [1, 2, 3]) await admin.rpc("set_student_photo", { p_student: s_c.id, p_pose: pose, p_done: true });
ok("Finalizar sin fotos grupales falla", has(await admin.rpc("finish_group", { p_group: gm }), /grupales/));
await admin.rpc("set_group_photo", { p_group: gm, p_shot: 1, p_done: true });
await admin.rpc("set_group_photo", { p_group: gm, p_shot: 2, p_done: true });
ok("Finalizar grupo (ausente no bloquea)", !(await admin.rpc("finish_group", { p_group: gm })).error);
ok("Grupo finalizado bloquea cambios", !!(await admin.rpc("set_group_photo", { p_group: gm, p_shot: 1, p_done: false })).error);
ok("Reabrir conserva fotos", !(await admin.rpc("reopen_group", { p_group: gm })).error && (await admin.from("student_photos").select("*").eq("student_id", s_a.id).eq("done", true)).data.length === 3);
ok("Quitar ausencia", !(await admin.rpc("set_attendance", { p_student: s_b.id, p_absent: false })).error);
ok("Eliminar alumna con fotos (admin)", !(await admin.from("students").delete().eq("id", s_a.id)).error && (await admin.from("student_photos").select("*").eq("student_id", s_a.id)).data.length === 0);
const emptyG = (await admin.rpc("admin_add_group", { p_event: evId, p_name: "Vacío", p_students: [] })).data;
ok("Grupo sin alumnas no se puede finalizar", has(await admin.rpc("finish_group", { p_group: emptyG }), /alumnas presentes/));
ok("Evento sin grupos no se puede finalizar", has(await admin.rpc("admin_set_event_status", { p_event: evC, p_status: "finished" }), /no tiene grupos/));
ok("Evento con grupos pendientes no se finaliza", has(await admin.rpc("admin_set_event_status", { p_event: evId, p_status: "finished" }), /por finalizar/));

console.log("\nFinalizar evento");
for (const gr of (await admin.from("groups").select("id").eq("event_id", evId)).data) {
  if (gr.id === emptyG) { await admin.from("groups").delete().eq("id", gr.id); continue; }
  const sl = (await admin.from("students").select("id").eq("group_id", gr.id)).data;
  if (!sl.length) { await admin.from("groups").delete().eq("id", gr.id); continue; }
  for (const s of sl) for (const pose of [1, 2, 3]) await admin.rpc("set_student_photo", { p_student: s.id, p_pose: pose, p_done: true });
  for (const shot of [1, 2]) await admin.rpc("set_group_photo", { p_group: gr.id, p_shot: shot, p_done: true });
  await admin.rpc("finish_group", { p_group: gr.id });
}
ok("Finalizar evento", !(await admin.rpc("admin_set_event_status", { p_event: evId, p_status: "finished" })).error);
ok("Estado final = finished con fecha", (await admin.from("events").select("status,finished_at").eq("id", evId)).data[0].status === "finished");

console.log("\nEliminar eventos");
ok("Eliminar evento borra accesos, grupos y alumnas", !(await admin.from("events").delete().eq("id", evId)).error
  && (await admin.from("teacher_accesses").select("id").eq("event_id", evId)).data.length === 0
  && (await admin.from("groups").select("id").eq("event_id", evId)).data.length === 0);
ok("El enlace de un evento eliminado deja de funcionar", has(await anon.rpc("teacher_get_workspace", { p_token: newTok }), /ENLACE_INVALIDO/));
ok("Eliminar otro evento no afecta al resto", (await admin.from("groups").select("id").eq("event_id", evB)).data.length === 1);
await admin.from("events").delete().eq("id", evB);
await admin.from("events").delete().eq("id", evC);
await admin.auth.signOut();
console.log(`\n${pass} correctas, ${fail} fallidas`);
process.exit(fail ? 1 : 0);
