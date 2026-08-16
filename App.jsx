import { useState, useRef, useEffect, useCallback } from "react";

const DriveNowLogo = ({ height=40, sidebar=false }) => (
  <span style={{ fontFamily:"Arial Black,sans-serif", fontWeight:900, fontSize:height*0.48, lineHeight:1, whiteSpace:"nowrap", letterSpacing:"-0.5px" }}>
    <span style={{ color: sidebar ? "#FFFFFF" : "#1a4a5a" }}>DRIVE</span>
    <span style={{ color:"#E8500A" }}>|</span>
    <span style={{ color:"#E8500A" }}>NOW</span>
  </span>
);

const ZYRA_LOGO = "data:image/svg+xml;charset=utf-8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" rx="10" fill="#111827"/><text x="20" y="27" font-family="Arial Black" font-size="16" font-weight="900" fill="#F96716" text-anchor="middle">Z</text></svg>');

// ── Imágenes de la pantalla de bienvenida (NEXO) ───────────────────────────────
const WELCOME_PORSCHE_IMG = "/images/welcome-porsche.jpg";
const WELCOME_PHOTO_1 = "/images/entrega-hyundai-elantra-2020.jpg";
const WELCOME_PHOTO_2 = "/images/entrega-hyundai-elantra-value.jpg";
const WELCOME_PHOTO_3 = "/images/entrega-honda-civic-exl-2022.jpg";


// ── Supabase ──────────────────────────────────────────────────────────────────
const SUPABASE_URL = (typeof __SUPABASE_URL__ !== "undefined") ? __SUPABASE_URL__ : "";
const SUPABASE_ANON_KEY = (typeof __SUPABASE_ANON_KEY__ !== "undefined") ? __SUPABASE_ANON_KEY__ : "";

const toCamel = s => s.replace(/_([a-z])/g, (_, l) => l.toUpperCase());
const toSnake = s => s.replace(/[A-Z]/g, l => `_${l.toLowerCase()}`);
const rowToCamel = row => { if(!row) return row; const out={}; Object.keys(row).forEach(k=>{ out[toCamel(k)]=row[k]; }); return out; };
const objToSnake = obj => { const out={}; Object.keys(obj).forEach(k=>{ out[toSnake(k)]=obj[k]; }); return out; };

const SUPABASE_CONFIGURED = !!(SUPABASE_URL && SUPABASE_ANON_KEY);

// Token del usuario autenticado (se setea al iniciar sesión) — si existe, se usa
// en vez de la anon key para que las políticas RLS de Supabase (auth.uid()) apliquen.
let CURRENT_ACCESS_TOKEN = null;
const setAuthToken = (t) => { CURRENT_ACCESS_TOKEN = t || null; };

async function sbFetch(path, options={}) {
  if(!SUPABASE_URL || !SUPABASE_ANON_KEY) throw new Error("Supabase no configurado");
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...options,
    headers: {
      "apikey": SUPABASE_ANON_KEY,
      "Authorization": `Bearer ${CURRENT_ACCESS_TOKEN || SUPABASE_ANON_KEY}`,
      "Content-Type": "application/json",
      "Prefer": "return=representation",
      ...(options.headers||{})
    }
  });
  if(!res.ok) {
    let detail = "";
    try { const errBody = await res.json(); detail = errBody.message || errBody.hint || ""; } catch {}
    throw new Error(detail || `Supabase ${res.status}`);
  }
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

const sanitizeNum = v => (v===""||v==null||isNaN(Number(v))) ? 0 : Number(v);
const sanitizeDate = v => (v===""||v==null) ? null : v;
const N8N_WEBHOOK_URL = "https://zyraaiagent.app.n8n.cloud/webhook-test/4fa53770-e422-4207-b23e-ab65e7cb701d";
const SUPPORT_WHATSAPP = "18092416292";

// ── Autenticación real (Supabase Auth) ─────────────────────────────────────────
// Requiere que los usuarios existan en el proyecto de Supabase (Authentication > Users),
// con el rol guardado en user_metadata.role ("gerente" | "empleado" | "zyra").
async function sbAuthSignIn(email, password) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { "apikey": SUPABASE_ANON_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password })
  });
  const data = await res.json().catch(()=>({}));
  if(!res.ok) throw new Error(data.error_description || data.msg || "Correo o contraseña incorrectos.");
  return data; // { access_token, refresh_token, user }
}
async function sbAuthSignOut(accessToken) {
  if(!accessToken) return;
  try {
    await fetch(`${SUPABASE_URL}/auth/v1/logout`, {
      method: "POST",
      headers: { "apikey": SUPABASE_ANON_KEY, "Authorization": `Bearer ${accessToken}` }
    });
  } catch {}
}
async function sbAuthVerify(accessToken) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { "apikey": SUPABASE_ANON_KEY, "Authorization": `Bearer ${accessToken}` }
  });
  if(!res.ok) throw new Error("Sesión expirada");
  return res.json();
}

// ── Google OAuth (listo para usar — solo falta activar el proveedor "Google" ──
// en Supabase Dashboard > Authentication > Providers, con el Client ID/Secret
// de Google Cloud Console. Sin esa configuración, el botón llevará a una
// página de error de Supabase en vez de a Google — no rompe nada, solo no
// hace nada útil todavía).
function sbGoogleSignInUrl() {
  const redirectTo = window.location.origin + window.location.pathname;
  return `${SUPABASE_URL}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(redirectTo)}`;
}
// Supabase redirige de vuelta con el token en el fragmento de la URL (#access_token=...).
// Esto lo lee una sola vez al cargar la página y limpia la URL después.
function parseOAuthCallback() {
  if (!window.location.hash || !window.location.hash.includes("access_token")) return null;
  const params = new URLSearchParams(window.location.hash.slice(1));
  const access_token = params.get("access_token");
  const refresh_token = params.get("refresh_token");
  if (!access_token) return null;
  return { access_token, refresh_token };
}
const sessionFromSbUser = (authData) => {
  const u = authData.user || {};
  const meta = u.user_metadata || {};
  return {
    id: u.id, email: u.email,
    name: meta.name || (u.email ? u.email.split("@")[0] : "Usuario"),
    role: meta.role || "empleado",
    accessToken: authData.access_token, refreshToken: authData.refresh_token
  };
};

// ── Toasts (reemplaza alert() nativo) ──────────────────────────────────────────
let _toastListeners = [];
function showToast(message, type="error") {
  const t = { id: uid(), message, type };
  _toastListeners.forEach(fn=>fn(t));
}
function useToastHost() {
  const [toasts,setToasts]=useState([]);
  useEffect(()=>{
    const listener=(t)=>{ setToasts(prev=>[...prev,t]); setTimeout(()=>setToasts(prev=>prev.filter(x=>x.id!==t.id)), 4000); };
    _toastListeners.push(listener);
    return ()=>{ _toastListeners = _toastListeners.filter(l=>l!==listener); };
  },[]);
  return toasts;
}
function ToastHost({ toasts }) {
  if(!toasts.length) return null;
  return (
    <div style={{ position:"fixed", bottom:18, right:18, zIndex:9999, display:"flex", flexDirection:"column", gap:8, maxWidth:340 }}>
      {toasts.map(t=>(
        <div key={t.id} style={{ background:t.type==="error"?"#DC2626":t.type==="info"?"#2563EB":"#16A34A", color:"#fff", padding:"11px 16px", borderRadius:11, fontSize:13, fontWeight:600, boxShadow:"0 10px 30px rgba(0,0,0,0.28)", lineHeight:1.4 }}>{t.message}</div>
      ))}
    </div>
  );
}

// Ingresos reales por mes a partir de los pagos cobrados (reemplaza datos ficticios).
function monthlyRevenue(payments, monthsBack=6) {
  const now = new Date();
  const out = [];
  for(let i=monthsBack-1;i>=0;i--){
    const d = new Date(now.getFullYear(), now.getMonth()-i, 1);
    const sum = payments
      .filter(p=>{
        if(p.status!=="paid" || !p.createdAt) return false;
        const pd = new Date(p.createdAt);
        return pd.getFullYear()===d.getFullYear() && pd.getMonth()===d.getMonth();
      })
      .reduce((s,p)=>s+(p.amount||0),0);
    const label = d.toLocaleDateString("es-DO",{month:"short"}).replace(".","");
    out.push({ l: label.charAt(0).toUpperCase()+label.slice(1), v: sum });
  }
  return out;
}

// Hook reutilizable: mismo patrón para Clients, Payments, Notes, etc.
// Si Supabase no está configurado (p.ej. este entorno de vista previa), opera en modo local
// (mismo estado de React, sin red) en vez de fallar — así los formularios siguen siendo usables.
function useSupabaseTable(table, initialData=[]) {
  const [data, setData] = useState(initialData);
  const [loading, setLoading] = useState(SUPABASE_CONFIGURED);
  const [error, setError] = useState(null);

  useEffect(() => {
    if(!SUPABASE_CONFIGURED) return;
    let active = true;
    (async () => {
      try {
        const rows = await sbFetch(`${table}?select=*&order=created_at.desc`);
        if(active) setData((rows||[]).map(rowToCamel));
      } catch(e) {
        if(active) setError(e.message);
      } finally {
        if(active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [table]);

  const insert = useCallback(async (obj) => {
    if(!SUPABASE_CONFIGURED){
      const local = { ...obj, id: uid(), createdAt: new Date().toISOString() };
      setData(prev => [local, ...prev]);
      return local;
    }
    const [created] = await sbFetch(table, { method:"POST", body: JSON.stringify(objToSnake(obj)) });
    const camel = rowToCamel(created);
    setData(prev => [camel, ...prev]);
    return camel;
  }, [table]);

  const update = useCallback(async (id, patch) => {
    if(!SUPABASE_CONFIGURED){
      let updated=null;
      setData(prev => prev.map(r => { if(r.id!==id) return r; updated={...r,...patch}; return updated; }));
      return updated;
    }
    const [updated] = await sbFetch(`${table}?id=eq.${id}`, { method:"PATCH", body: JSON.stringify(objToSnake(patch)) });
    const camel = rowToCamel(updated);
    setData(prev => prev.map(r => r.id===id ? camel : r));
    return camel;
  }, [table]);

  const remove = useCallback(async (id) => {
    if(!SUPABASE_CONFIGURED){ setData(prev => prev.filter(r => r.id!==id)); return; }
    await sbFetch(`${table}?id=eq.${id}`, { method:"DELETE" });
    setData(prev => prev.filter(r => r.id!==id));
  }, [table]);

  return { data, setData, insert, update, remove, loading, error };
}

// ── Theme ─────────────────────────────────────────────────────────────────────
const THEMES = {
  light:{ bg:"#F4F6FB",surface:"#FFFFFF",border:"#E5E7EB",borderSub:"#F3F4F6",text:"#111827",textSub:"#6B7280",textMuted:"#9CA3AF",sidebar:"#111827",sidebarBorder:"rgba(255,255,255,0.07)",sidebarText:"#9CA3AF",sidebarActive:"rgba(249,103,22,0.14)",inputBg:"#FFFFFF",tablOdd:"#F9FAFB",tableHov:"#FFF7F3",cardHov:"0 8px 28px rgba(0,0,0,0.10)",shadow:"0 1px 4px rgba(0,0,0,0.05)" },
  dark:{ bg:"#0F1117",surface:"#1A1D27",border:"#2D3148",borderSub:"#252838",text:"#F1F5F9",textSub:"#94A3B8",textMuted:"#64748B",sidebar:"#0D0F18",sidebarBorder:"rgba(255,255,255,0.06)",sidebarText:"#64748B",sidebarActive:"rgba(249,103,22,0.18)",inputBg:"#252838",tablOdd:"#1E2133",tableHov:"#2A1F18",cardHov:"0 8px 28px rgba(0,0,0,0.40)",shadow:"0 1px 4px rgba(0,0,0,0.30)" }
};
const C = { orange:"#F96716",green:"#16A34A",red:"#DC2626",yellow:"#B45309",blue:"#2563EB",purple:"#7C3AED",teal:"#0F766E" };

const ROLES = {
  gerente:{ label:"Gerente", color:C.blue, perms:["dashboard","payments","checklist","calendar","notes","clients","inventory","analytics","reports","tools","ai","settings"] },
  empleado:{ label:"Empleado", color:C.teal, perms:["dashboard","payments","checklist","calendar","notes","clients","inventory","tools","ai"] },
  zyra:{ label:"Zyra AI Dev", color:C.purple, perms:["dashboard","payments","checklist","calendar","notes","clients","inventory","analytics","reports","tools","ai","settings"] },
};

// Fallback SOLO para desarrollo/preview cuando Supabase no está configurado
// (ver SUPABASE_CONFIGURED). En producción con Supabase conectado, este arreglo
// nunca se usa — el login real pasa por sbAuthSignIn(). Se recomienda además
// envolver este bloque en `if (import.meta.env.DEV)` en el proyecto real para
// que el bundler lo elimine por completo de los builds de producción.
const DEMO_USERS = [
  { id:"u1", username:"gerente",  password:"olvidemisllaves", role:"gerente",  name:"Gerente (demo)" },
  { id:"u2", username:"empleado", password:"drivenow26",      role:"empleado", name:"Empleado (demo)" },
];

const STATUS = {
  pending:{ label:"Pendiente",bg:"#FEF9C3",color:"#B45309",dot:"#B45309" },
  paid:{ label:"Pagado",bg:"#DCFCE7",color:"#16A34A",dot:"#16A34A" },
  overdue:{ label:"Vencido",bg:"#FEE2E2",color:"#DC2626",dot:"#DC2626" },
  upcoming:{ label:"Próximo",bg:"#DBEAFE",color:"#2563EB",dot:"#2563EB" },
};
const statusDark = {
  pending:{ bg:"rgba(180,83,9,0.2)",color:"#FCD34D" },
  paid:{ bg:"rgba(22,163,74,0.2)",color:"#6EE7B7" },
  overdue:{ bg:"rgba(220,38,38,0.2)",color:"#FCA5A5" },
  upcoming:{ bg:"rgba(37,99,235,0.2)",color:"#93C5FD" },
};

const uid = () => (typeof crypto!=="undefined" && crypto.randomUUID) ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2,10)}`;
const addDays = (s,d) => { if(!s) return ""; const dt=new Date(s); dt.setDate(dt.getDate()+d); return dt.toISOString().split("T")[0]; };
const fmtDate = s => { if(!s) return "—"; return new Date(s+"T00:00:00").toLocaleDateString("es-DO",{year:"numeric",month:"short",day:"numeric"}); };
const daysUntil = s => { if(!s) return null; const t=new Date(); t.setHours(0,0,0,0); return Math.round((new Date(s+"T00:00:00")-t)/86400000); };

const INIT_PAYMENTS = [
  { id:"p1",customer:"Juan Pérez",vin:"1HGCM82633A004352",tempPlate:"2026-05-01",dueDate:"2026-06-15",status:"pending",notes:"",amount:1500,createdAt:"2026-05-01" },
];
const INIT_CLIENTS = [];
const INIT_NOTES = [
  { id:"n1",title:"Reunión con proveedor",body:"Confirmar precios de flete para julio.",color:"#FEF9C3",createdAt:new Date().toISOString() },
];

function useLocalState(key, initial) {
  const [state, setState] = useState(() => {
    try { const s = localStorage.getItem(key); return s ? JSON.parse(s) : initial; } catch { return initial; }
  });
  const set = useCallback((val) => {
    setState(prev => {
      const next = typeof val === "function" ? val(prev) : val;
      try { localStorage.setItem(key, JSON.stringify(next)); } catch {}
      return next;
    });
  }, [key]);
  return [state, set];
}

function useTheme() {
  const [dark,setDark]=useState(()=>{ try{ return localStorage.getItem("dn_theme")==="dark"; }catch{ return false; } });
  const toggle=useCallback(()=>setDark(d=>{ const n=!d; try{ localStorage.setItem("dn_theme",n?"dark":"light"); }catch{} return n; }),[]);
  return { dark, toggle, T:dark?THEMES.dark:THEMES.light };
}

function useBreakpoint() {
  const [bp,setBp]=useState(()=>typeof window==="undefined"?"desktop":window.innerWidth<640?"mobile":window.innerWidth<1024?"tablet":"desktop");
  useEffect(()=>{ const h=()=>setBp(window.innerWidth<640?"mobile":window.innerWidth<1024?"tablet":"desktop"); window.addEventListener("resize",h); return()=>window.removeEventListener("resize",h); },[]);
  return bp;
}

function Badge({ status, dark }) {
  const s=STATUS[status]||STATUS.pending, ds=dark?statusDark[status]||statusDark.pending:null;
  return <span style={{ display:"inline-flex",alignItems:"center",gap:5,background:dark?ds.bg:s.bg,color:dark?ds.color:s.color,padding:"3px 10px",borderRadius:20,fontSize:11,fontWeight:700,whiteSpace:"nowrap" }}><span style={{ width:6,height:6,borderRadius:"50%",background:dark?ds.color:s.dot }}/>{s.label}</span>;
}

function SectionHeader({ icon, title, subtitle, T, badge }) {
  return (
    <div style={{ display:"flex",alignItems:"flex-start",gap:12,marginBottom:22 }}>
      <div style={{ width:38,height:38,borderRadius:11,background:C.orange+"18",display:"flex",alignItems:"center",justifyContent:"center",fontSize:18,flexShrink:0 }}>{icon}</div>
      <div style={{ flex:1 }}>
        <div style={{ display:"flex",alignItems:"center",gap:8 }}>
          <h1 style={{ fontSize:21,fontWeight:800,color:T.text,margin:"0 0 2px",letterSpacing:-0.5 }}>{title}</h1>
          {badge}
        </div>
        <p style={{ margin:0,color:T.textSub,fontSize:12 }}>{subtitle}</p>
      </div>
    </div>
  );
}

function Modal({ title, children, onClose, width=480, T }) {
  return (
    <div style={{ position:"fixed",inset:0,background:"rgba(0,0,0,0.6)",zIndex:1000,display:"flex",alignItems:"center",justifyContent:"center",padding:16 }} onClick={e=>e.target===e.currentTarget&&onClose()}>
      <div style={{ background:T.surface,borderRadius:18,width:"100%",maxWidth:width,boxShadow:"0 24px 64px rgba(0,0,0,0.3)",border:`1px solid ${T.border}`,maxHeight:"90vh",display:"flex",flexDirection:"column" }}>
        <div style={{ padding:"18px 24px",borderBottom:`1px solid ${T.border}`,display:"flex",alignItems:"center",justifyContent:"space-between",flexShrink:0 }}>
          <span style={{ fontWeight:700,fontSize:16,color:T.text }}>{title}</span>
          <button onClick={onClose} style={{ width:30,height:30,borderRadius:8,border:"none",background:T.borderSub,cursor:"pointer",fontSize:14,color:T.textSub }}>✕</button>
        </div>
        <div style={{ padding:"22px 24px",overflowY:"auto" }}>{children}</div>
      </div>
    </div>
  );
}

function ConfirmDialog({ message, onConfirm, onCancel, T }) {
  return (
    <div style={{ position:"fixed",inset:0,background:"rgba(0,0,0,0.6)",zIndex:2000,display:"flex",alignItems:"center",justifyContent:"center",padding:16 }}>
      <div style={{ background:T.surface,borderRadius:18,padding:"28px 26px",maxWidth:380,width:"100%",border:`1px solid ${T.border}`,boxShadow:"0 24px 64px rgba(0,0,0,0.3)" }}>
        <div style={{ width:48,height:48,borderRadius:14,background:"rgba(220,38,38,0.1)",display:"flex",alignItems:"center",justifyContent:"center",fontSize:22,margin:"0 auto 16px" }}>⚠</div>
        <h3 style={{ fontSize:16,fontWeight:800,color:T.text,textAlign:"center",margin:"0 0 8px" }}>¿Estás seguro?</h3>
        <p style={{ fontSize:13,color:T.textSub,textAlign:"center",margin:"0 0 22px",lineHeight:1.5 }}>{message}</p>
        <div style={{ display:"flex",gap:10 }}>
          <button onClick={onCancel} style={{ flex:1,padding:"11px 0",borderRadius:10,border:`1px solid ${T.border}`,background:T.surface,color:T.textSub,fontSize:14,fontWeight:600,cursor:"pointer" }}>Cancelar</button>
          <button onClick={onConfirm} style={{ flex:1,padding:"11px 0",borderRadius:10,border:"none",background:C.red,color:"#fff",fontSize:14,fontWeight:700,cursor:"pointer" }}>Eliminar</button>
        </div>
      </div>
    </div>
  );
}

function StatCard({ label,value,sub,icon,color,trend,T,onClick }) {
  return (
    <div onClick={onClick} style={{ background:T.surface,borderRadius:14,padding:"15px 17px",border:`1px solid ${T.border}`,boxShadow:T.shadow,position:"relative",overflow:"hidden",transition:"transform 0.2s,box-shadow 0.2s",cursor:onClick?"pointer":"default" }}
      onMouseEnter={e=>{e.currentTarget.style.transform="translateY(-2px)";e.currentTarget.style.boxShadow=T.cardHov;}} onMouseLeave={e=>{e.currentTarget.style.transform="";e.currentTarget.style.boxShadow=T.shadow;}}>
      <div style={{ position:"absolute",top:-12,right:-12,width:55,height:55,borderRadius:"50%",background:color,opacity:0.1 }}/>
      <div style={{ display:"flex",alignItems:"flex-start",justifyContent:"space-between",marginBottom:8 }}>
        <div style={{ width:32,height:32,borderRadius:9,background:color+"20",display:"flex",alignItems:"center",justifyContent:"center",fontSize:14 }}>{icon}</div>
        {trend!==undefined&&<span style={{ fontSize:10,fontWeight:600,color:trend>0?C.green:C.red,background:trend>0?"rgba(22,163,74,0.12)":"rgba(220,38,38,0.12)",padding:"2px 7px",borderRadius:20 }}>{trend>0?"+":""}{trend}%</span>}
      </div>
      <div style={{ fontSize:10,color:T.textSub,fontWeight:600,letterSpacing:0.5,textTransform:"uppercase",marginBottom:3 }}>{label}</div>
      <div style={{ fontSize:22,fontWeight:900,color:T.text,letterSpacing:-0.8,lineHeight:1 }}>{value}</div>
      {sub&&<div style={{ fontSize:11,color:T.textMuted,marginTop:4 }}>{sub}</div>}
    </div>
  );
}

function MiniBar({ data, color, T }) {
  const max=Math.max(...data.map(d=>d.v),1);
  return <div style={{ display:"flex",alignItems:"flex-end",gap:3,height:52 }}>{data.map((d,i)=><div key={i} style={{ flex:1,display:"flex",flexDirection:"column",alignItems:"center",gap:2 }}><div style={{ width:"100%",borderRadius:"3px 3px 0 0",background:i===data.length-1?color:color+"55",height:`${Math.max(3,(d.v/max)*44)}px`,transition:"height 0.6s" }}/><span style={{ fontSize:8,color:T.textMuted }}>{d.l}</span></div>)}</div>;
}

const NAV = [
  { id:"dashboard", label:"Dashboard",    icon:"⊞" },
  { id:"payments",  label:"Payments",     icon:"＄" },
  { id:"checklist", label:"Checklist",    icon:"✅" },
  { id:"calendar",  label:"Calendar",     icon:"◷" },
  { id:"notes",     label:"Notas",        icon:"📝" },
  { id:"clients",   label:"Clients",      icon:"◉" },
  { id:"inventory", label:"Inventario",   icon:"🚗" },
  { id:"analytics", label:"Analytics",    icon:"↗" },
  { id:"reports",   label:"Reportes",     icon:"📄" },
  { id:"tools",     label:"Herramientas", icon:"🔧" },
  { id:"ai",        label:"Drive Now AI", icon:"✦" },
  { id:"settings",  label:"Settings",     icon:"⚙" },
];

function Sidebar({ active,setActive,collapsed,setCollapsed,T,bp,session }) {
  const isMobile=bp==="mobile";
  if(isMobile&&collapsed) return null;
  const allowed=ROLES[session?.role||"empleado"]?.perms||[];
  const navItems=NAV.filter(n=>allowed.includes(n.id));
  return (
    <>
      {isMobile&&!collapsed&&<div style={{ position:"fixed",inset:0,background:"rgba(0,0,0,0.5)",zIndex:49 }} onClick={()=>setCollapsed(true)}/>}
      <aside style={{ width:collapsed&&!isMobile?64:240,height:"100vh",background:T.sidebar,display:"flex",flexDirection:"column",transition:"width 0.25s cubic-bezier(.4,0,.2,1)",flexShrink:0,position:isMobile?"fixed":"sticky",top:0,left:0,zIndex:50,overflowX:"hidden" }}>
        <div style={{ padding:collapsed&&!isMobile?"14px 10px":"14px 16px",borderBottom:`1px solid ${T.sidebarBorder}`,display:"flex",alignItems:"center",justifyContent:collapsed&&!isMobile?"center":"space-between" }}>
          {(!collapsed||isMobile) ? <DriveNowLogo height={18} sidebar={true}/> : <DriveNowLogo height={11} sidebar={true}/>}
          {!isMobile&&<button onClick={()=>setCollapsed(!collapsed)} style={{ width:24,height:24,borderRadius:7,border:`1px solid ${T.sidebarBorder}`,background:"rgba(255,255,255,0.05)",cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",color:"#64748B",flexShrink:0,marginLeft:8 }} onMouseEnter={e=>{e.currentTarget.style.background="rgba(255,255,255,0.12)";e.currentTarget.style.color="#F1F5F9";}} onMouseLeave={e=>{e.currentTarget.style.background="rgba(255,255,255,0.05)";e.currentTarget.style.color="#64748B";}}>
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d={collapsed?"M4 2L8 6L4 10":"M8 2L4 6L8 10"} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>
          </button>}
          {isMobile&&<button onClick={()=>setCollapsed(true)} style={{ width:26,height:26,borderRadius:8,border:"none",background:"rgba(255,255,255,0.08)",cursor:"pointer",color:"#94A3B8",fontSize:13,marginLeft:8 }}>✕</button>}
        </div>
        <nav style={{ flex:1,padding:"8px",overflowY:"auto" }}>
          {navItems.map(item=>{ const isActive=active===item.id; return (
            <button key={item.id} onClick={()=>{ setActive(item.id); if(isMobile) setCollapsed(true); }} style={{ width:"100%",display:"flex",alignItems:"center",gap:10,padding:collapsed&&!isMobile?"9px 0":"9px 12px",justifyContent:collapsed&&!isMobile?"center":"flex-start",borderRadius:9,border:"none",background:isActive?T.sidebarActive:"transparent",color:isActive?C.orange:T.sidebarText,cursor:"pointer",fontSize:13,fontWeight:isActive?600:400,transition:"all 0.12s",marginBottom:1,position:"relative",whiteSpace:"nowrap",overflow:"hidden" }}
              onMouseEnter={e=>!isActive&&(e.currentTarget.style.background="rgba(255,255,255,0.05)")} onMouseLeave={e=>!isActive&&(e.currentTarget.style.background="transparent")}>
              {isActive&&<span style={{ position:"absolute",left:0,top:"50%",transform:"translateY(-50%)",width:3,height:18,background:C.orange,borderRadius:"0 3px 3px 0" }}/>}
              <span style={{ fontSize:15,flexShrink:0,width:collapsed&&!isMobile?"100%":"auto",textAlign:collapsed&&!isMobile?"center":"left" }}>{item.icon}</span>
              {(!collapsed||isMobile)&&<span>{item.label}</span>}
            </button>
          );})}
        </nav>
        {(!collapsed||isMobile)&&<div style={{ margin:"0 8px 10px",padding:"10px 12px",background:"rgba(255,255,255,0.03)",border:`1px solid ${T.sidebarBorder}`,borderRadius:10,display:"flex",alignItems:"center",gap:8 }}>
          <div style={{ width:28,height:28,borderRadius:8,background:"rgba(249,103,22,0.2)",display:"flex",alignItems:"center",justifyContent:"center",fontSize:11,fontWeight:800,color:C.orange,flexShrink:0 }}>{session?.name?.charAt(0)||"U"}</div>
          <div style={{ flex:1,minWidth:0 }}><div style={{ fontSize:11,fontWeight:700,color:"#E2E8F0",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis" }}>{session?.name}</div><div style={{ fontSize:9,color:ROLES[session?.role]?.color||"#4B5563" }}>{ROLES[session?.role]?.label}</div></div>
        </div>}
        {collapsed&&!isMobile&&<div style={{ margin:"0 8px 10px",display:"flex",justifyContent:"center" }}>
          <div style={{ width:32,height:32,borderRadius:9,background:"rgba(249,103,22,0.2)",display:"flex",alignItems:"center",justifyContent:"center",fontSize:12,fontWeight:800,color:C.orange }}>{session?.name?.charAt(0)||"U"}</div>
        </div>}
        {(!collapsed||isMobile)&&<div style={{ margin:"0 8px 10px",padding:"8px 12px",background:"rgba(255,255,255,0.03)",border:`1px solid ${T.sidebarBorder}`,borderRadius:10,display:"flex",alignItems:"center",gap:8 }}>
          <img src={ZYRA_LOGO} alt="Zyra" style={{ width:22,height:22,borderRadius:7,objectFit:"cover",flexShrink:0 }}/>
          <div><div style={{ fontSize:8,color:"#4B5563",textTransform:"uppercase",letterSpacing:0.5,fontWeight:600 }}>Powered by</div><div style={{ fontSize:11,fontWeight:800,color:"#E2E8F0" }}>Zyra AI</div></div>
        </div>}
        {collapsed&&!isMobile&&<div style={{ margin:"0 8px 10px",display:"flex",justifyContent:"center" }}><img src={ZYRA_LOGO} alt="Zyra" style={{ width:30,height:30,borderRadius:8 }}/></div>}
      </aside>
    </>
  );
}

function MobileTopBar({ setCollapsed,T,dark,toggleTheme,active }) {
  const label=NAV.find(n=>n.id===active)?.label||"Drive Now";
  return (
    <div style={{ position:"sticky",top:0,zIndex:40,background:T.surface,borderBottom:`1px solid ${T.border}`,padding:"10px 14px",display:"flex",alignItems:"center",gap:10 }}>
      <button onClick={()=>setCollapsed(false)} style={{ width:34,height:34,borderRadius:9,border:`1px solid ${T.border}`,background:T.surface,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",color:T.text,fontSize:17 }}>☰</button>
      <DriveNowLogo height={18} sidebar={false}/>
      <span style={{ fontWeight:700,fontSize:14,color:T.text,flex:1 }}>{label}</span>
      <button onClick={toggleTheme} style={{ width:34,height:34,borderRadius:9,border:`1px solid ${T.border}`,background:T.surface,cursor:"pointer",fontSize:14 }}>{dark?"🌙":"☀️"}</button>
    </div>
  );
}

// ── Pantalla de bienvenida (NEXO) — se muestra antes del login ────────────────
// No participa en la autenticación: solo antecede al LoginPage real.
function WelcomePage({ onEnter }) {
  const carStageRef = useRef(null);
  const carImgRef = useRef(null);
  const revealRefs = useRef([]);
  revealRefs.current = [];
  const addRevealRef = (el) => { if (el && !revealRefs.current.includes(el)) revealRefs.current.push(el); };

  useEffect(() => {
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(() => {
        if (carStageRef.current && carImgRef.current) {
          const rect = carStageRef.current.getBoundingClientRect();
          const denom = window.innerHeight + rect.height;
          const progress = denom > 0 ? Math.min(Math.max((window.innerHeight - rect.top) / denom, 0), 1) : 0;
          carImgRef.current.style.transform = `translateY(${progress * 14}px)`;
        }
        ticking = false;
      });
    };
    window.addEventListener("scroll", onScroll);
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const io = new IntersectionObserver((entries) => {
      entries.forEach(e => { if (e.isIntersecting) e.target.classList.add("nx-in-view"); });
    }, { threshold: 0.2 });
    revealRefs.current.forEach(el => io.observe(el));
    return () => io.disconnect();
  }, []);

  const nx = {
    bg: "#0a1420", card: "#111d2e", card2: "#16233a",
    orange: "#f4661c", orange2: "#ff8a45",
    white: "#f5f7fa", muted: "#8996a8", line: "rgba(255,255,255,.08)",
    font: "'DM Sans',-apple-system,BlinkMacSystemFont,sans-serif",
    mono: "'DM Sans',monospace",
  };

  return (
    <div style={{ minHeight: "100vh", background: nx.bg, color: nx.white, fontFamily: nx.font, overflowX: "hidden" }}>
      <style>{`
        @keyframes nxRise{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:translateY(0)}}
        @keyframes nxCarIn{from{opacity:0;transform:translateY(30px) scale(.97)}to{opacity:1;transform:translateY(0) scale(1)}}
        @keyframes nxLineIn{from{transform:scaleX(.3);opacity:0}to{transform:scaleX(1);opacity:1}}
        .nx-reveal{opacity:0;transform:translateY(28px);transition:opacity .8s cubic-bezier(.16,.84,.24,1),transform .8s cubic-bezier(.16,.84,.24,1);}
        .nx-reveal.nx-in-view{opacity:1;transform:translateY(0);}
        .nx-gallery-fig:hover img{transform:scale(1.05);}
        .nx-gallery-fig img{transition:transform 1s cubic-bezier(.16,.84,.24,1);}
        .nx-btn-orange:hover{background:${nx.orange2} !important;}
        @media (max-width:820px){
          .nx-gallery{grid-template-columns:1fr !important;}
          .nx-benefits{grid-template-columns:1fr !important;}
        }
        @media (prefers-reduced-motion:reduce){
          .nx-anim{animation-duration:.01ms !important;}
          .nx-reveal{transition-duration:.01ms !important;}
        }
      `}</style>

      {/* NAV */}
      <nav style={{ position: "fixed", top: 0, left: 0, right: 0, zIndex: 100, display: "flex", alignItems: "center", justifyContent: "space-between", padding: "18px 5vw", background: "#000000", borderBottom: `1px solid ${nx.line}` }}>
        <DriveNowLogo height={30} sidebar={true} />
        <button onClick={onEnter} style={{ fontFamily: nx.font, fontWeight: 600, fontSize: 13, color: "#fff", background: nx.orange, border: "none", padding: "10px 22px", borderRadius: 8, cursor: "pointer", boxShadow: `0 8px 20px -6px ${nx.orange}88` }} className="nx-btn-orange">Iniciar sesión</button>
      </nav>

      {/* HERO */}
      <section style={{ position: "relative", padding: "140px 5vw 50px", display: "flex", flexDirection: "column", alignItems: "center", overflow: "hidden" }}>
        <div style={{ position: "absolute", width: 380, height: 380, background: `${nx.orange}2e`, top: -110, left: -100, borderRadius: "50%", filter: "blur(60px)", pointerEvents: "none" }} />
        <div style={{ position: "absolute", width: 340, height: 340, background: "rgba(43,90,160,.22)", top: 50, right: -110, borderRadius: "50%", filter: "blur(60px)", pointerEvents: "none" }} />

        <p className="nx-anim" style={{ position: "relative", zIndex: 2, fontFamily: nx.mono, fontSize: 12, letterSpacing: "0.28em", color: nx.orange2, textTransform: "uppercase", marginBottom: 16, animation: "nxRise .8s cubic-bezier(.16,.84,.24,1) .1s both" }}>Panel de gestión DriveNow</p>
        <h1 className="nx-anim" style={{ position: "relative", zIndex: 2, textAlign: "center", fontWeight: 800, fontSize: "clamp(1.9rem,5vw,3.6rem)", lineHeight: 1.1, color: nx.white, maxWidth: 820, margin: 0, animation: "nxRise .8s cubic-bezier(.16,.84,.24,1) .22s both" }}>Bienvenido a tu <span style={{ color: nx.orange }}>sistema CRM</span></h1>
        <p className="nx-anim" style={{ position: "relative", zIndex: 2, textAlign: "center", maxWidth: 480, margin: "18px auto 0", fontSize: 15, color: nx.muted, fontWeight: 300, lineHeight: 1.6, animation: "nxRise .8s cubic-bezier(.16,.84,.24,1) .36s both" }}>Clientes, pagos y ventas de DriveNow, organizados en un solo lugar — con la misma precisión con la que entregas cada vehículo.</p>

        <div className="nx-anim" style={{ position: "relative", zIndex: 2, width: "min(100%,1120px)", marginTop: 40, background: `linear-gradient(160deg, ${nx.card2}, ${nx.card})`, border: `1px solid ${nx.line}`, borderRadius: 20, overflow: "hidden", boxShadow: "0 30px 70px -30px rgba(0,0,0,.6)", animation: "nxRise 1s cubic-bezier(.16,.84,.24,1) .5s both" }}>
          <div ref={carStageRef} style={{ position: "relative", padding: "40px 2% 0", display: "flex", flexDirection: "column", alignItems: "center", minHeight: 340 }}>
            <div style={{ position: "relative", zIndex: 2, width: "min(100%,1050px)" }}>
              <div style={{ position: "absolute", left: "6%", right: "6%", bottom: "22%", height: 1, background: `linear-gradient(90deg,transparent,${nx.orange}80 20%,${nx.orange} 50%,${nx.orange}80 80%,transparent)`, boxShadow: `0 0 20px 1px ${nx.orange}59`, animation: "nxLineIn 1.1s cubic-bezier(.16,.84,.24,1) .95s both" }} />
              <div ref={carImgRef} style={{ position: "relative", width: "100%", filter: "drop-shadow(0 26px 30px rgba(0,0,0,.5))", animation: "nxCarIn 1.15s cubic-bezier(.16,.84,.24,1) 1.05s both" }}>
                <img src={WELCOME_PORSCHE_IMG} alt="Porsche 911" style={{ width: "100%", display: "block", borderRadius: 12, WebkitMaskImage: "linear-gradient(to bottom, black 85%, transparent 100%)", maskImage: "linear-gradient(to bottom, black 85%, transparent 100%)" }} />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* GALERÍA DE ENTREGAS */}
      <section style={{ position: "relative", padding: "90px 5vw", maxWidth: 1300, margin: "0 auto" }}>
        <div style={{ textAlign: "center", marginBottom: 48 }}>
          <span style={{ fontFamily: nx.mono, fontSize: 12, letterSpacing: "0.24em", color: nx.orange2, textTransform: "uppercase", marginBottom: 12, display: "block" }}>Entregas reales</span>
          <h2 style={{ fontWeight: 800, fontSize: "clamp(1.4rem,3vw,2.2rem)", color: nx.white, maxWidth: 620, margin: "0 auto", lineHeight: 1.25 }}>Cada cliente que sale con las llaves en la mano, ahora queda registrado en tu CRM.</h2>
        </div>

        <div className="nx-gallery" style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 20 }}>
          {[
            { img: WELCOME_PHOTO_1, cap: "Hyundai Elantra 2020" },
            { img: WELCOME_PHOTO_2, cap: "Hyundai Elantra Value" },
            { img: WELCOME_PHOTO_3, cap: "Honda Civic EXL 2022" },
          ].map((item, i) => (
            <figure key={i} ref={addRevealRef} className="nx-reveal nx-gallery-fig" style={{ position: "relative", overflow: "hidden", borderRadius: 16, border: `1px solid ${nx.line}`, aspectRatio: "4/5", background: nx.card, margin: 0 }}>
              <img src={item.img} alt={`Entrega de ${item.cap}`} style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
              <figcaption style={{ position: "absolute", left: 0, right: 0, bottom: 0, padding: "16px 18px", background: "linear-gradient(to top, rgba(10,20,32,.92), transparent)" }}>
                <span style={{ fontFamily: nx.mono, fontSize: 10, letterSpacing: "0.16em", color: nx.orange2, textTransform: "uppercase" }}>Entrega</span>
                <div style={{ fontWeight: 700, color: nx.white, fontSize: 15, marginTop: 3 }}>{item.cap}</div>
              </figcaption>
            </figure>
          ))}
        </div>

        <div className="nx-benefits" style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 18, marginTop: 60 }}>
          {[
            { n: "01", t: "Clientes ordenados", d: "Cada comprador, con su historial y sus datos de contacto siempre a la mano — sin depender de notas sueltas." },
            { n: "02", t: "Pagos al día", d: "Ve de un vistazo lo cobrado, lo pendiente y lo que está por vencer, antes de que se convierta en un problema." },
            { n: "03", t: "Todo en un solo lugar", d: "Ventas, clientes e inventario conectados — para que DriveNow crezca sin perder el control de nada." },
          ].map((b) => (
            <div key={b.n} ref={addRevealRef} className="nx-reveal" style={{ background: nx.card, border: `1px solid ${nx.line}`, borderRadius: 16, padding: "26px 22px" }}>
              <div style={{ fontFamily: nx.mono, color: nx.orange, fontSize: 12, letterSpacing: "0.1em", marginBottom: 12 }}>{b.n}</div>
              <h3 style={{ fontWeight: 700, fontSize: 16, marginBottom: 8, color: nx.white }}>{b.t}</h3>
              <p style={{ color: nx.muted, fontSize: 13, fontWeight: 300, lineHeight: 1.6, margin: 0 }}>{b.d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* CIERRE */}
      <section style={{ position: "relative", padding: "90px 5vw 50px", textAlign: "center", borderTop: `1px solid ${nx.line}` }}>
        <p style={{ fontFamily: nx.mono, fontSize: 12, letterSpacing: "0.24em", color: nx.orange2, textTransform: "uppercase", marginBottom: 16 }}>DriveNow · NEXO</p>
        <h2 style={{ fontWeight: 800, fontSize: "clamp(1.5rem,3.4vw,2.4rem)", color: nx.white, maxWidth: 640, margin: "0 auto 28px", lineHeight: 1.25 }}>Entra a tu panel y sigue moviendo el negocio.</h2>
        <button onClick={onEnter} className="nx-btn-orange" style={{ fontFamily: nx.font, fontWeight: 600, fontSize: 14, color: "#fff", background: nx.orange, border: "none", padding: "14px 34px", borderRadius: 9, cursor: "pointer", boxShadow: `0 10px 24px -8px ${nx.orange}8c` }}>Iniciar sesión</button>
        <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 8, marginTop: 60 }}>
          <img src={ZYRA_LOGO} alt="Zyra" style={{ width: 18, height: 18, borderRadius: 5 }} />
          <span style={{ fontSize: 11, color: nx.muted }}>Desarrollado por</span>
          <span style={{ fontSize: 12, fontWeight: 800, color: nx.muted }}>Zyra AI</span>
        </div>
      </section>
    </div>
  );
}

function LoginPage({ onLogin, T, dark, toggleTheme, onBack }) {
  const [user,setUser]=useState(""); const [pass,setPass]=useState(""); const [err,setErr]=useState(""); const [showPass,setShowPass]=useState(false); const [loading,setLoading]=useState(false); const [support,setSupport]=useState(false);
  const submit=async()=>{
    if(!user.trim()||!pass.trim()){ setErr("Completa todos los campos."); return; }
    setLoading(true); setErr("");
    if(SUPABASE_CONFIGURED){
      try {
        const authData = await sbAuthSignIn(user.trim(), pass);
        onLogin(sessionFromSbUser(authData));
      } catch(e) {
        setErr(e.message || "Correo o contraseña incorrectos.");
        setLoading(false);
      }
      return;
    }
    // Sin Supabase configurado (este entorno de vista previa): login local de solo-desarrollo.
    setTimeout(()=>{
      const found=DEMO_USERS.find(u=>u.username===user.trim()&&u.password===pass);
      if(found) onLogin({ id:found.id, email:found.username, name:found.name, role:found.role, accessToken:null, refreshToken:null });
      else{ setErr("Usuario o contraseña incorrectos."); setLoading(false); }
    },600);
  };
  const openWhatsApp=()=>{ window.open(`https://wa.me/${SUPPORT_WHATSAPP}?text=${encodeURIComponent("Hola, necesito ayuda para acceder al sistema Drive Now CRM.")}`,"_blank"); };
  const inp=(ex={})=>({ width:"100%",padding:"11px 14px",borderRadius:10,border:`1.5px solid ${T.border}`,fontSize:14,outline:"none",boxSizing:"border-box",color:T.text,fontFamily:"inherit",background:T.inputBg,...ex });
  const lbl={ fontSize:11,fontWeight:700,color:T.textSub,letterSpacing:0.5,textTransform:"uppercase",display:"block",marginBottom:6 };
  if(support) return (
    <div style={{ minHeight:"100vh",background:T.bg,display:"flex",alignItems:"center",justifyContent:"center",padding:16 }}>
      <button onClick={onBack} style={{ position:"fixed",top:18,left:18,zIndex:50,display:"flex",alignItems:"center",gap:6,background:"none",border:"none",cursor:"pointer",fontSize:13,fontWeight:600,color:T.textSub }}>← Volver</button>
      <div style={{ width:"100%",maxWidth:420 }}>
        <div style={{ textAlign:"center",marginBottom:26 }}>
          <div style={{ marginBottom:16 }}><DriveNowLogo height={46} sidebar={false}/></div>
        </div>
        <div style={{ background:T.surface,border:`1px solid ${T.border}`,borderRadius:20,padding:"32px 26px",boxShadow:T.cardHov,textAlign:"center" }}>
          <div style={{ width:56,height:56,borderRadius:16,background:"rgba(37,99,235,0.12)",display:"flex",alignItems:"center",justifyContent:"center",fontSize:26,margin:"0 auto 18px" }}>🔒</div>
          <h1 style={{ fontSize:19,fontWeight:900,color:T.text,margin:"0 0 10px" }}>¿Necesitas ayuda para acceder al sistema?</h1>
          <p style={{ fontSize:13,color:T.textSub,lineHeight:1.6,margin:"0 0 26px" }}>Si tienes problemas para iniciar sesión, contacta al equipo de soporte de Zyra AI. Te ayudaremos a recuperar el acceso de forma rápida y segura.</p>
          <button onClick={openWhatsApp} style={{ width:"100%",padding:"13px 0",borderRadius:12,border:"none",background:"#25D366",color:"#fff",fontSize:14,fontWeight:800,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",gap:8,marginBottom:12 }}>💬 Contactar por WhatsApp</button>
          <button onClick={()=>setSupport(false)} style={{ width:"100%",padding:"11px 0",borderRadius:11,border:`1px solid ${T.border}`,background:T.surface,color:T.textSub,fontSize:13,fontWeight:600,cursor:"pointer" }}>← Volver al inicio de sesión</button>
        </div>
        <div style={{ display:"flex",justifyContent:"center",alignItems:"center",gap:8,marginTop:16 }}>
          <img src={ZYRA_LOGO} alt="Zyra" style={{ width:18,height:18,borderRadius:5 }}/>
          <span style={{ fontSize:11,color:T.textMuted }}>Soporte técnico</span>
          <span style={{ fontSize:12,fontWeight:800,color:T.textSub }}>Zyra AI</span>
        </div>
      </div>
    </div>
  );
  return (
    <div style={{ minHeight:"100vh",background:T.bg,display:"flex",alignItems:"center",justifyContent:"center",padding:16 }}>
      <button onClick={onBack} style={{ position:"fixed",top:18,left:18,zIndex:50,display:"flex",alignItems:"center",gap:6,background:"none",border:"none",cursor:"pointer",fontSize:13,fontWeight:600,color:T.textSub }}>← Volver</button>
      <div style={{ width:"100%",maxWidth:380 }}>
        <div style={{ textAlign:"center",marginBottom:26 }}>
          <div style={{ marginBottom:16 }}><DriveNowLogo height={50} sidebar={false}/></div>
          <p style={{ margin:0,color:T.textSub,fontSize:12 }}>Sistema de Gestión Empresarial</p>
        </div>
        <div style={{ background:T.surface,border:`1px solid ${T.border}`,borderRadius:20,padding:"26px 24px",boxShadow:T.cardHov }}>
          <h2 style={{ fontSize:16,fontWeight:800,color:T.text,margin:"0 0 4px" }}>Iniciar sesión</h2>
          <p style={{ fontSize:12,color:T.textSub,margin:"0 0 20px" }}>Ingresa tus credenciales</p>
          {err&&<div style={{ background:"rgba(220,38,38,0.1)",border:"1px solid rgba(220,38,38,0.25)",borderRadius:10,padding:"9px 14px",fontSize:13,color:C.red,marginBottom:14 }}>⚠ {err}</div>}
          <div style={{ marginBottom:13 }}><label htmlFor="login-user" style={lbl}>{SUPABASE_CONFIGURED?"Correo electrónico":"Usuario"}</label><input id="login-user" value={user} onChange={e=>{setUser(e.target.value);setErr("");}} onKeyDown={e=>e.key==="Enter"&&submit()} placeholder={SUPABASE_CONFIGURED?"tu@empresa.com":"Tu usuario"} style={inp()} onFocus={e=>e.target.style.borderColor=C.orange} onBlur={e=>e.target.style.borderColor=T.border}/></div>
          <div style={{ marginBottom:6,position:"relative" }}><label htmlFor="login-pass" style={lbl}>Contraseña</label><input id="login-pass" type={showPass?"text":"password"} value={pass} onChange={e=>{setPass(e.target.value);setErr("");}} onKeyDown={e=>e.key==="Enter"&&submit()} placeholder="••••••••" style={inp({paddingRight:44})} onFocus={e=>e.target.style.borderColor=C.orange} onBlur={e=>e.target.style.borderColor=T.border}/><button onClick={()=>setShowPass(s=>!s)} style={{ position:"absolute",right:12,bottom:11,background:"none",border:"none",cursor:"pointer",fontSize:15,color:T.textMuted }}>{showPass?"🙈":"👁"}</button></div>
          <div style={{ textAlign:"right",marginBottom:18 }}><button onClick={()=>setSupport(true)} style={{ background:"none",border:"none",cursor:"pointer",fontSize:12,color:C.blue,fontWeight:600 }}>¿Problemas para iniciar sesión?</button></div>
          <button onClick={submit} disabled={loading} style={{ width:"100%",padding:"12px 0",borderRadius:11,border:"none",background:loading?T.border:C.orange,color:loading?T.textMuted:"#fff",fontSize:14,fontWeight:800,cursor:loading?"default":"pointer" }}>{loading?"Verificando...":"Entrar →"}</button>
          {!SUPABASE_CONFIGURED&&<p style={{ fontSize:11,color:T.textMuted,textAlign:"center",margin:"12px 0 0" }}>Modo de vista previa sin backend conectado.</p>}
          {SUPABASE_CONFIGURED&&(<>
            <div style={{ display:"flex",alignItems:"center",gap:10,margin:"18px 0" }}>
              <div style={{ flex:1,height:1,background:T.border }}/>
              <span style={{ fontSize:11,color:T.textMuted,fontWeight:600 }}>O</span>
              <div style={{ flex:1,height:1,background:T.border }}/>
            </div>
            <button onClick={()=>{ window.location.href = sbGoogleSignInUrl(); }} style={{ width:"100%",padding:"11px 0",borderRadius:11,border:`1.5px solid ${T.border}`,background:T.surface,color:T.text,fontSize:13.5,fontWeight:700,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",gap:10 }}>
              <svg width="17" height="17" viewBox="0 0 18 18"><path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84c-.21 1.13-.85 2.09-1.8 2.73v2.27h2.92c1.71-1.57 2.68-3.88 2.68-6.64z"/><path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.27c-.81.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.71H.96v2.33C2.44 15.98 5.48 18 9 18z"/><path fill="#FBBC05" d="M3.97 10.7A5.4 5.4 0 013.68 9c0-.59.1-1.17.29-1.7V4.97H.96A8.98 8.98 0 000 9c0 1.45.35 2.83.96 4.03l3.01-2.33z"/><path fill="#EA4335" d="M9 3.58c1.32 0 2.51.45 3.44 1.35l2.59-2.59C13.46.89 11.43 0 9 0 5.48 0 2.44 2.02.96 4.97l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58z"/></svg>
              Continuar con Google
            </button>
          </>)}
        </div>
        <div style={{ display:"flex",justifyContent:"center",alignItems:"center",gap:8,marginTop:14 }}>
          <img src={ZYRA_LOGO} alt="Zyra" style={{ width:18,height:18,borderRadius:5 }}/>
          <span style={{ fontSize:11,color:T.textMuted }}>Desarrollado por</span>
          <span style={{ fontSize:12,fontWeight:800,color:T.textSub }}>Zyra AI</span>
          <button onClick={toggleTheme} style={{ marginLeft:8,background:"none",border:"none",cursor:"pointer",fontSize:13 }}>{dark?"🌙":"☀️"}</button>
        </div>
      </div>
    </div>
  );
}

function DashboardPage({ payments,clients,setActive,T,dark,session }) {
  const paid=payments.filter(p=>p.status==="paid"); const overdue=payments.filter(p=>p.status==="overdue");
  const paidAmt=paid.reduce((s,p)=>s+(p.amount||0),0); const pendingAmt=payments.filter(p=>p.status!=="paid").reduce((s,p)=>s+(p.amount||0),0);
  const upcoming7=payments.filter(p=>{ const d=daysUntil(p.dueDate); return d!==null&&d>=0&&d<=7&&p.status!=="paid"; });
  const barD=monthlyRevenue(payments);
  return (
    <div style={{ maxWidth:1100 }}>
      <div style={{ background:"linear-gradient(135deg,#111827 0%,#1a2540 100%)",borderRadius:16,padding:"20px 24px",marginBottom:20,display:"flex",alignItems:"center",justifyContent:"space-between",flexWrap:"wrap",gap:12 }}>
        <div style={{ display:"flex",alignItems:"center",gap:14 }}>
          <DriveNowLogo height={24} sidebar={true}/>
          <div style={{ borderLeft:"1px solid rgba(255,255,255,0.15)",paddingLeft:14 }}><p style={{ margin:0,color:"#94A3B8",fontSize:12 }}>Hola, <strong style={{ color:C.orange }}>{session?.name}</strong> · {ROLES[session?.role]?.label}</p></div>
        </div>
        <div style={{ display:"flex",gap:8 }}>
          <button onClick={()=>setActive("payments")} style={{ padding:"8px 16px",borderRadius:9,border:"none",background:C.orange,color:"#fff",fontSize:12,fontWeight:700,cursor:"pointer" }}>+ Nuevo Pago</button>
        </div>
      </div>
      <div style={{ display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(145px,1fr))",gap:12,marginBottom:16 }}>
        <StatCard label="Clientes" value={clients.length} icon="◉" color={C.blue} trend={5} T={T} onClick={()=>setActive("clients")}/>
        <StatCard label="Cobrado" value={`$${paidAmt.toLocaleString()}`} sub={`${paid.length} pagos`} icon="✓" color={C.green} trend={8} T={T}/>
        <StatCard label="Pendiente" value={`$${pendingAmt.toLocaleString()}`} icon="◈" color={C.orange} T={T}/>
        <StatCard label="Vencidos" value={overdue.length} icon="⚠" color={C.red} T={T} onClick={()=>setActive("payments")}/>
        <StatCard label="Vencen 7d" value={upcoming7.length} icon="⏰" color={C.yellow} T={T}/>
      </div>
      <div style={{ display:"grid",gridTemplateColumns:"1fr 1fr",gap:14,marginBottom:14 }}>
        <div style={{ background:T.surface,border:`1px solid ${T.border}`,borderRadius:14,padding:"16px 18px" }}>
          <div style={{ fontWeight:700,fontSize:13,color:T.text,marginBottom:3 }}>Ingresos 2026</div>
          <div style={{ fontSize:11,color:T.textSub,marginBottom:12 }}>Cobros mensuales (USD)</div>
          <MiniBar data={barD} color={C.orange} T={T}/>
        </div>
        <div style={{ background:T.surface,border:`1px solid ${T.border}`,borderRadius:14,padding:"16px 18px" }}>
          <div style={{ fontWeight:700,fontSize:13,color:T.text,marginBottom:12 }}>Actividad reciente</div>
          {[...payments].sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt)).slice(0,4).map(p=>(
            <div key={p.id} style={{ display:"flex",alignItems:"center",gap:8,marginBottom:9 }}>
              <div style={{ width:26,height:26,borderRadius:7,background:p.status==="paid"?"rgba(22,163,74,0.12)":p.status==="overdue"?"rgba(220,38,38,0.12)":"rgba(249,103,22,0.12)",display:"flex",alignItems:"center",justifyContent:"center",fontSize:11,flexShrink:0 }}>{p.status==="paid"?"✓":p.status==="overdue"?"⚠":"◈"}</div>
              <div style={{ flex:1,minWidth:0 }}><div style={{ fontSize:12,fontWeight:600,color:T.text,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis" }}>{p.customer}</div><div style={{ fontSize:10,color:T.textMuted }}>${(p.amount||0).toLocaleString()}</div></div>
              <Badge status={p.status} dark={dark}/>
            </div>
          ))}
        </div>
      </div>
      {upcoming7.length>0&&<div style={{ background:T.surface,border:`1px solid ${T.border}`,borderRadius:14,overflow:"hidden" }}>
        <div style={{ padding:"11px 16px",borderBottom:`1px solid ${T.border}`,display:"flex",alignItems:"center",gap:8 }}><span>⏰</span><h2 style={{ margin:0,fontSize:13,fontWeight:700,color:T.text }}>Próximos Vencimientos</h2></div>
        {upcoming7.map(p=>{ const d=daysUntil(p.dueDate); return (
          <div key={p.id} style={{ display:"flex",alignItems:"center",gap:10,padding:"10px 16px",borderBottom:`1px solid ${T.borderSub}`,flexWrap:"wrap" }}>
            <div style={{ width:34,height:34,borderRadius:9,background:d===0?"rgba(220,38,38,0.12)":d<=3?"rgba(180,83,9,0.12)":"rgba(37,99,235,0.12)",display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",flexShrink:0 }}>
              <span style={{ fontSize:13,fontWeight:800,color:d===0?C.red:d<=3?C.yellow:C.blue }}>{d}</span><span style={{ fontSize:7,color:T.textMuted }}>DÍAS</span>
            </div>
            <div style={{ flex:1 }}><div style={{ fontWeight:600,fontSize:12,color:T.text }}>{p.customer}</div><div style={{ fontSize:10,color:T.textMuted,fontFamily:"monospace" }}>{p.vin}</div></div>
            <div style={{ textAlign:"right" }}><div style={{ fontWeight:700,fontSize:12,color:T.text }}>${(p.amount||0).toLocaleString()}</div><div style={{ fontSize:10,color:T.textMuted }}>{fmtDate(p.dueDate)}</div></div>
            <Badge status={p.status} dark={dark}/>
          </div>
        ); })}
      </div>}
    </div>
  );
}

const CL_CATS = [
  { icon:"🚫", title:"Filtración — Criterios de Rechazo", note:"Si UNO falla → NO COMPRAR SIN EXCEPCIONES", color:C.red, items:[
    { text:"Vehículo está Runs & Drive", db:true, noNo:true },
    { text:"Daño mecánico importante", db:true, invert:true },
    { text:"Suspensiones dañadas", db:true, invert:true },
    { text:"Problema eléctrico", db:true, invert:true },
    { text:"Golpe frontal", db:true, invert:true },
    { text:"Daño estructural en el chasis", db:true, invert:true },
    { text:"Hail profundo", db:true, invert:true },
    { text:"Problemas de título", db:true, invert:true },
    { text:"Vendedor no reconocido", db:true, invert:true },
    { text:"Problemas de motor", db:true, invert:true },
    { text:"Problemas de transmisión", db:true, invert:true },
    { text:"Problemas mecánicos importantes a reparar en USA", db:true, invert:true },
    { text:"Check Engine ON sin videos del motor", db:true, invert:true },
  ]},
  { icon:"🚢", title:"Condiciones de Importación", note:"Confirmaciones obligatorias antes de importar a RD", color:C.blue, items:[
    { text:"Dealer autorizado: Marhum / Autofest / Parachute", db:false },
    { text:"Aduaneros confirmados: Gexa / Enyer", db:false },
    { text:"Título claro o proceso legal claro (Rebuilt / Clean Title)", db:false },
    { text:"Carfax inspeccionado", db:false },
    { text:"Aduanas USA confirmadas: Fátima / Mercedes", db:false },
    { text:"Facturas de compra — Transacción internacional Método 1", db:false },
    { text:"Nuevo título Rebuilt impreso", db:false },
    { text:"Título físico enviado por Courier", db:false },
  ]},
  { icon:"💰", title:"Validación Financiera", note:"Requisito mínimo: 10% de ganancia estimada", color:C.green, items:[
    { text:"Precio permitido de compra definido", db:false },
    { text:"Costos estimados calculados", db:false },
    { text:"Precio de venta estimada definido", db:false },
    { text:"Ganancia estimada ≥ 10%", db:true },
  ]},
  { icon:"✅", title:"Revisión Final", note:"Todo debe estar en orden antes de proceder", color:C.teal, items:[
    { text:"Mecánica en buen estado", db:false },
    { text:"Sin daños estructurales importantes", db:false },
    { text:"Documentación de importación en orden", db:false },
    { text:"Dinero de compra disponible", db:false },
    { text:"Cálculos y validación financiera correcta", db:false },
    { text:"Gestión de importación en orden", db:false },
  ]},
];

function ChecklistPage({ T, dark }) {
  const total=CL_CATS.reduce((s,c)=>s+c.items.length,0);
  const init=()=>{ const s={}; CL_CATS.forEach((cat,ci)=>cat.items.forEach((_,ii)=>{ s[`${ci}_${ii}`]=null; })); return s; };
  const [st,setSt]=useLocalState("dn_checklist_answers",init());
  const [ev,setEv]=useLocalState("dn_checklist_evaluador",""); const [vin,setVin]=useLocalState("dn_checklist_vin",""); const [veh,setVeh]=useLocalState("dn_checklist_vehiculo","");
  const [confirmReset,setConfirmReset]=useState(false);
  const set=(key,val)=>setSt(prev=>({...prev,[key]:prev[key]===val?null:val}));
  const vals=Object.values(st); const answered=vals.filter(v=>v!==null).length;
  let yesC=0,noC=0,pendC=0,dbFail=false;
  CL_CATS.forEach((cat,ci)=>cat.items.forEach((item,ii)=>{
    const v=st[`${ci}_${ii}`];
    if(v==null) return;
    if(v==="pend"){ pendC++; return; }
    const approved = item.invert ? v==="no" : v==="yes";
    if(approved) yesC++; else noC++;
    if(item.db && !approved) dbFail=true;
  }));
  const pct=total>0?Math.round((answered/total)*100):0;
  let verdict="COMPLETA EL CHECKLIST",vE="🔍",vC="",vS=`${total-answered} puntos sin responder`;
  if(answered>=total){ if(dbFail){verdict="NO COMPRAR";vE="🚫";vC="bad";vS="Falló un criterio obligatorio";}else if(noC===0&&pendC===0){verdict="¡PROCEDER!";vE="🏆";vC="good";vS=`${yesC} de ${total} aprobados`;}else if(noC<=2){verdict="REVISAR ANTES DE PROCEDER";vE="⚠️";vC="warn";vS=`${noC} punto(s) a validar`;}else{verdict="NO RECOMENDADO";vE="❌";vC="bad";vS=`${noC} fallos detectados`;} }
  const vBg={good:"rgba(22,163,74,0.12)",warn:"rgba(180,83,9,0.12)",bad:"rgba(220,38,38,0.12)","":"rgba(0,0,0,0.04)"};
  const vBo={good:"rgba(22,163,74,0.3)",warn:"rgba(180,83,9,0.3)",bad:"rgba(220,38,38,0.3)","":T.border};
  const vCo={good:C.green,warn:C.yellow,bad:C.red,"":T.textMuted};
  const exportPDF=()=>{
    const rows = CL_CATS.map((cat,ci)=>({
      title: cat.title, icon: cat.icon,
      items: cat.items.map((item,ii)=>{
        const v=st[`${ci}_${ii}`];
        const label = v==="yes" ? "✓ SÍ" : v==="no" ? "✗ NO" : v==="pend" ? "⏳ PENDIENTE" : "— Sin responder";
        const color = v==="yes" ? "#16A34A" : v==="no" ? "#DC2626" : v==="pend" ? "#B45309" : "#9CA3AF";
        return { text:item.text, db:item.db, label, color };
      })
    }));
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Drive Now — Checklist</title><style>
      @page { margin: 22mm 16mm; }
      body{ font-family:Arial,Helvetica,sans-serif; color:#111827; font-size:12px; }
      h1{ font-size:20px; margin:0 0 2px; } .sub{ color:#6B7280; font-size:11px; margin-bottom:18px; }
      .meta{ display:flex; gap:24px; margin-bottom:18px; font-size:11px; }
      .meta b{ display:block; color:#6B7280; text-transform:uppercase; font-size:9px; letter-spacing:0.5px; margin-bottom:2px; }
      .cat{ margin-bottom:14px; page-break-inside:avoid; }
      .cat h2{ font-size:13px; margin:0 0 6px; border-bottom:1px solid #E5E7EB; padding-bottom:4px; }
      .item{ display:flex; justify-content:space-between; gap:10px; padding:3px 0; font-size:11px; }
      .badge{ padding:1px 8px; border-radius:10px; font-weight:700; font-size:10px; white-space:nowrap; }
      .db{ color:#DC2626; font-size:9px; font-weight:700; margin-left:6px; }
      .verdict{ margin-top:16px; padding:14px; border-radius:10px; text-align:center; border:1px solid #E5E7EB; }
      .verdict .v{ font-size:20px; font-weight:900; }
      .foot{ margin-top:20px; font-size:9px; color:#9CA3AF; text-align:center; }
    </style></head><body>
      <h1>Drive Now — Plan Operativo 2026</h1>
      <div class="sub">Checklist de Evaluación de Vehículo</div>
      <div class="meta">
        <div><b>Evaluador</b>${ev||"—"}</div>
        <div><b>VIN</b>${vin||"—"}</div>
        <div><b>Vehículo</b>${veh||"—"}</div>
        <div><b>Fecha</b>${new Date().toLocaleDateString("es-DO")}</div>
      </div>
      ${rows.map(cat=>`<div class="cat"><h2>${cat.icon} ${cat.title}</h2>${cat.items.map(it=>`<div class="item"><span>${it.text}${it.db?'<span class="db">OBLIGATORIO</span>':''}</span><span class="badge" style="background:${it.color}22;color:${it.color}">${it.label}</span></div>`).join("")}</div>`).join("")}
      <div class="verdict"><div class="v" style="color:${vCo[vC]}">${vE} ${verdict}</div><div style="color:#6B7280;font-size:11px;margin-top:4px">${vS} · ✓${yesC} ✗${noC} ⏳${pendC}</div></div>
      <div class="foot">Drive Now © 2026 — Generado el ${new Date().toLocaleString("es-DO")}</div>
      <script>window.onload=()=>{window.print();}</script>
    </body></html>`;
    const w = window.open("", "_blank");
    if(!w){ showToast("Permite las ventanas emergentes para generar el PDF."); return; }
    w.document.write(html); w.document.close();
  };
  const sendWA=()=>{ let msg=`🚗 *DRIVE NOW — Plan Operativo 2026*\n━━━━━━━━━━━━━━━━━━\n👤 *Evaluador:* ${ev||"—"}\n🔑 *VIN:* ${vin||"—"}\n🚘 *Vehículo:* ${veh||"—"}\n━━━━━━━━━━━━━━━━━━\n\n`; CL_CATS.forEach((cat,ci)=>{ msg+=`*${cat.icon} ${cat.title}*\n`; cat.items.forEach((item,ii)=>{ const v=st[`${ci}_${ii}`]; const ic=v==="yes"?"✅":v==="no"?"❌":"⏳"; msg+=`${ic} ${item.text}${item.db?" _(Obligatorio)_":""}\n`; }); msg+="\n"; }); msg+=`━━━━━━━━━━━━━━━━━━\n📊 ✅${yesC} ❌${noC} ⏳${pendC}\n🏁 *Resultado:* ${verdict}`; window.open(`https://wa.me/18495404879?text=${encodeURIComponent(msg)}`,"_blank"); };
  const inp={ width:"100%",padding:"9px 12px",borderRadius:9,border:`1px solid ${T.border}`,fontSize:13,outline:"none",boxSizing:"border-box",color:T.text,fontFamily:"inherit",background:T.inputBg };
  const lbl={ fontSize:11,fontWeight:700,color:T.textSub,letterSpacing:0.4,textTransform:"uppercase",display:"block",marginBottom:4 };
  return (
    <div style={{ maxWidth:860 }}>
      <SectionHeader icon="✅" title="Checklist de Evaluación" subtitle="Evalúa cada vehículo antes de importar — criterios de rechazo, importación y validación financiera" T={T}/>
      <div style={{ background:T.surface,border:`1px solid ${T.border}`,borderRadius:14,padding:"16px 18px",marginBottom:14 }}>
        <div style={{ display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))",gap:12 }}>
          <div><label htmlFor="checklist-evaluador" style={lbl}>Evaluador</label><input id="checklist-evaluador" value={ev} onChange={e=>setEv(e.target.value)} placeholder="Nombre del evaluador" style={inp}/></div>
          <div><label htmlFor="checklist-vin" style={lbl}>VIN Number</label><input id="checklist-vin" value={vin} onChange={e=>setVin(e.target.value)} placeholder="1HGBH41JXMN109186" style={{ ...inp,fontFamily:"monospace",fontSize:11 }}/></div>
          <div><label htmlFor="checklist-vehiculo" style={lbl}>Vehículo evaluado</label><input id="checklist-vehiculo" value={veh} onChange={e=>setVeh(e.target.value)} placeholder="Honda Civic 2021 — Blanco" style={inp}/></div>
        </div>
      </div>
      <div style={{ background:T.surface,border:`1px solid ${T.border}`,borderRadius:12,padding:"12px 16px",marginBottom:14 }}>
        <div style={{ display:"flex",justifyContent:"space-between",marginBottom:6 }}><span style={{ fontSize:11,fontWeight:700,color:T.textSub,textTransform:"uppercase",letterSpacing:0.5 }}>Progreso</span><span style={{ fontSize:12,fontWeight:700,color:T.text }}>{answered} / {total}</span></div>
        <div style={{ background:T.borderSub,borderRadius:8,height:6,overflow:"hidden" }}><div style={{ width:`${pct}%`,height:"100%",background:`linear-gradient(90deg,${C.orange},#FF8C42)`,borderRadius:8,transition:"width 0.4s" }}/></div>
      </div>
      {CL_CATS.map((cat,ci)=>{
        const catYes=cat.items.filter((item,ii)=>{ const v=st[`${ci}_${ii}`]; return item.invert ? v==="no" : v==="yes"; }).length;
        return (
          <div key={ci} style={{ background:T.surface,border:`1px solid ${T.border}`,borderRadius:14,overflow:"hidden",marginBottom:12 }}>
            <div style={{ padding:"12px 16px",borderBottom:`1px solid ${T.border}`,display:"flex",alignItems:"center",gap:10 }}>
              <div style={{ width:32,height:32,borderRadius:9,background:cat.color+"20",display:"flex",alignItems:"center",justifyContent:"center",fontSize:16,flexShrink:0 }}>{cat.icon}</div>
              <div style={{ flex:1 }}><div style={{ fontWeight:700,fontSize:13,color:T.text }}>{cat.title}</div>{cat.note&&<div style={{ fontSize:10,color:T.textMuted,marginTop:1 }}>{cat.note}</div>}</div>
              <span style={{ fontSize:11,fontWeight:700,color:T.textMuted }}>{catYes}/{cat.items.length}</span>
            </div>
            {cat.items.map((item,ii)=>{
              const key=`${ci}_${ii}`; const val=st[key];
              return (
                <div key={ii} style={{ padding:"11px 16px",borderBottom:`1px solid ${T.borderSub}` }}>
                  <div style={{ fontSize:13,fontWeight:500,color:T.text,marginBottom:item.db?4:8 }}>{item.text}</div>
                  {item.db&&<span style={{ display:"inline-block",fontSize:9,fontWeight:700,letterSpacing:0.8,textTransform:"uppercase",background:"rgba(220,38,38,0.12)",color:C.red,padding:"2px 8px",borderRadius:4,marginBottom:8 }}>⛔ Obligatorio</span>}
                  <div style={{ display:"flex",gap:6 }}>
                    <button onClick={()=>set(key,"yes")} style={{ flex:1,padding:"7px 0",borderRadius:8,border:`1.5px solid ${val==="yes"?"rgba(22,163,74,0.5)":T.border}`,background:val==="yes"?"rgba(22,163,74,0.15)":T.inputBg,color:val==="yes"?C.green:T.textSub,fontSize:11,fontWeight:700,cursor:"pointer",transition:"all 0.15s" }}>✓ Sí</button>
                    {!item.noNo&&<button onClick={()=>set(key,"no")} style={{ flex:1,padding:"7px 0",borderRadius:8,border:`1.5px solid ${val==="no"?"rgba(220,38,38,0.5)":T.border}`,background:val==="no"?"rgba(220,38,38,0.15)":T.inputBg,color:val==="no"?C.red:T.textSub,fontSize:11,fontWeight:700,cursor:"pointer",transition:"all 0.15s" }}>✗ No</button>}
                    <button onClick={()=>set(key,"pend")} style={{ flex:1,padding:"7px 0",borderRadius:8,border:`1.5px solid ${val==="pend"?"rgba(180,83,9,0.5)":T.border}`,background:val==="pend"?"rgba(180,83,9,0.15)":T.inputBg,color:val==="pend"?C.yellow:T.textSub,fontSize:11,fontWeight:700,cursor:"pointer",transition:"all 0.15s" }}>⏳ Pend.</button>
                  </div>
                </div>
              );
            })}
          </div>
        );
      })}
      <div style={{ display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:10,marginBottom:14 }}>
        {[{label:"Aprobados",val:yesC,color:C.green},{label:"Fallidos",val:noC,color:C.red},{label:"Pendientes",val:pendC,color:C.yellow}].map(s=><div key={s.label} style={{ background:T.surface,border:`1px solid ${T.border}`,borderRadius:11,padding:"12px",textAlign:"center" }}><div style={{ fontSize:26,fontWeight:900,color:s.color }}>{s.val}</div><div style={{ fontSize:10,fontWeight:700,color:T.textMuted,textTransform:"uppercase",letterSpacing:0.5 }}>{s.label}</div></div>)}
      </div>
      <div style={{ background:vBg[vC],border:`1px solid ${vBo[vC]}`,borderRadius:14,padding:"20px",textAlign:"center",marginBottom:14 }}>
        <div style={{ fontSize:36,marginBottom:8 }}>{vE}</div>
        <div style={{ fontSize:22,fontWeight:900,color:vCo[vC],letterSpacing:0.5,marginBottom:4 }}>{verdict}</div>
        <div style={{ fontSize:12,color:T.textSub }}>{vS}</div>
      </div>
      <div style={{ display:"grid",gridTemplateColumns:"1fr 1fr",gap:10,marginBottom:10 }}>
        <button onClick={exportPDF} style={{ padding:"12px 0",borderRadius:11,border:"none",background:C.orange,color:"#fff",fontSize:13,fontWeight:700,cursor:"pointer" }}>📥 Descargar PDF</button>
        <button onClick={sendWA} style={{ padding:"12px 0",borderRadius:11,border:"none",background:"#25D366",color:"#fff",fontSize:13,fontWeight:700,cursor:"pointer" }}>💬 WhatsApp</button>
      </div>
      {!confirmReset
        ? <button onClick={()=>setConfirmReset(true)} style={{ width:"100%",padding:"11px 0",borderRadius:11,border:`1px solid ${T.border}`,background:T.surface,color:T.textSub,fontSize:13,fontWeight:600,cursor:"pointer" }}>🔄 Reiniciar</button>
        : <div style={{ display:"flex",gap:10,alignItems:"center",flexWrap:"wrap",background:T.surface,border:`1px solid ${T.border}`,borderRadius:11,padding:"11px 14px" }}>
            <span style={{ fontSize:12,color:T.textSub,flex:1,minWidth:160 }}>¿Confirmas que quieres reiniciar el checklist?</span>
            <button onClick={()=>setConfirmReset(false)} style={{ padding:"8px 14px",borderRadius:9,border:`1px solid ${T.border}`,background:T.surface,color:T.textSub,fontSize:12,fontWeight:600,cursor:"pointer" }}>Cancelar</button>
            <button onClick={()=>{ setSt(init()); setEv(""); setVin(""); setVeh(""); setConfirmReset(false); }} style={{ padding:"8px 16px",borderRadius:9,border:"none",background:C.red,color:"#fff",fontSize:12,fontWeight:700,cursor:"pointer" }}>Sí, reiniciar</button>
          </div>}
    </div>
  );
}

function NotesPage({ T, notes, insertNote, updateNote, removeNote, loadingNotes, notesError }) {
  const [showModal,setShowModal]=useState(false); const [editNote,setEditNote]=useState(null); const [form,setForm]=useState({title:"",body:"",color:"#FFFFFF"}); const [saving,setSaving]=useState(false);
  const COLORS=["#FFFFFF","#FEF9C3","#DCFCE7","#DBEAFE","#FEE2E2","#F3E8FF","#FFEDD5"];
  const save=async()=>{
    if(!form.title.trim()&&!form.body.trim()){showToast("Escribe algo.");return;}
    setSaving(true);
    try{
      if(editNote) await updateNote(editNote.id, form);
      else await insertNote(form);
      setShowModal(false); setEditNote(null); setForm({title:"",body:"",color:"#FFFFFF"});
    }catch(e){ showToast("Error al guardar: "+e.message); }
    setSaving(false);
  };
  const open=(note=null)=>{ if(note){setEditNote(note);setForm({title:note.title,body:note.body,color:note.color});}else{setEditNote(null);setForm({title:"",body:"",color:"#FFFFFF"});} setShowModal(true); };
  const del=async id=>{ try{ await removeNote(id); }catch(e){ showToast("Error al eliminar: "+e.message); } };
  const inp={ width:"100%",padding:"10px 13px",borderRadius:9,border:`1px solid ${T.border}`,fontSize:13,outline:"none",boxSizing:"border-box",color:T.text,fontFamily:"inherit",background:T.inputBg };
  const lbl={ fontSize:11,fontWeight:700,color:T.textSub,letterSpacing:0.4,textTransform:"uppercase",display:"block",marginBottom:5 };
  const cloudBadge = <span style={{ fontSize:9,fontWeight:700,padding:"2px 8px",borderRadius:10,background:"rgba(22,163,74,0.12)",color:C.green,display:"inline-flex",alignItems:"center",gap:3 }}>☁ Nube</span>;
  return (
    <div style={{ maxWidth:900 }}>
      <div style={{ display:"flex",alignItems:"flex-start",justifyContent:"space-between",marginBottom:20,flexWrap:"wrap",gap:12 }}>
        <SectionHeader icon="📝" title="Notas" subtitle="Tu blog de pendientes — sincronizado en la nube" T={T} badge={cloudBadge}/>
        <button onClick={()=>open()} style={{ padding:"8px 16px",borderRadius:9,border:"none",background:C.orange,color:"#fff",fontSize:12,fontWeight:700,cursor:"pointer",height:"fit-content" }}>+ Nueva Nota</button>
      </div>
      {notesError&&<div style={{ background:"rgba(220,38,38,0.08)",border:"1px solid rgba(220,38,38,0.2)",borderRadius:12,padding:"12px 16px",marginBottom:16,fontSize:12,color:C.red }}>⚠ No se pudo conectar con la base de datos en la nube.</div>}
      {loadingNotes
        ? <div style={{ background:T.surface,border:`1px solid ${T.border}`,borderRadius:16,padding:"60px 24px",textAlign:"center",color:T.textMuted,fontSize:13 }}>Cargando notas desde la nube...</div>
        : notes.length===0
        ? <div style={{ background:T.surface,border:`1px solid ${T.border}`,borderRadius:16,padding:"60px 24px",textAlign:"center" }}><div style={{ fontSize:40,marginBottom:12 }}>📝</div><button onClick={()=>open()} style={{ padding:"9px 20px",borderRadius:9,border:"none",background:C.orange,color:"#fff",fontSize:13,fontWeight:700,cursor:"pointer" }}>+ Nueva Nota</button></div>
        : <div style={{ columns:"280px",gap:14 }}>{notes.map(n=>(
            <div key={n.id} style={{ background:n.color||T.surface,border:`1px solid ${T.border}`,borderRadius:14,padding:"16px",marginBottom:14,breakInside:"avoid" }} onMouseEnter={e=>{e.currentTarget.style.boxShadow=T.cardHov;e.currentTarget.style.transform="translateY(-1px)";}} onMouseLeave={e=>{e.currentTarget.style.boxShadow="";e.currentTarget.style.transform="";}}>
              <div style={{ display:"flex",alignItems:"flex-start",justifyContent:"space-between",gap:8,marginBottom:10 }}>
                <h3 style={{ fontSize:14,fontWeight:700,color:"#111",margin:0,flex:1 }}>{n.title||"Sin título"}</h3>
                <div style={{ display:"flex",gap:5 }}>
                  <button onClick={()=>open(n)} style={{ width:24,height:24,borderRadius:6,border:"1px solid rgba(0,0,0,0.1)",background:"rgba(0,0,0,0.05)",cursor:"pointer",fontSize:11,color:"#555" }}>✎</button>
                  <button onClick={()=>del(n.id)} style={{ width:24,height:24,borderRadius:6,border:"none",background:"rgba(220,38,38,0.12)",cursor:"pointer",fontSize:11,color:C.red }}>✕</button>
                </div>
              </div>
              <p style={{ fontSize:13,color:"#444",margin:"0 0 10px",lineHeight:1.6,whiteSpace:"pre-wrap" }}>{n.body}</p>
              <div style={{ fontSize:10,color:"#888" }}>{new Date(n.createdAt).toLocaleDateString("es-DO",{month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"})}</div>
            </div>
          ))}</div>}
      {showModal&&<Modal title={editNote?"Editar Nota":"Nueva Nota"} onClose={()=>{setShowModal(false);setEditNote(null);}} T={T} width={480}>
        <div style={{ marginBottom:13 }}><label htmlFor="note-title" style={lbl}>Título</label><input id="note-title" value={form.title} onChange={e=>setForm(f=>({...f,title:e.target.value}))} placeholder="Ej: Pendientes de la semana" style={inp} onFocus={e=>e.target.style.borderColor=C.orange} onBlur={e=>e.target.style.borderColor=T.border}/></div>
        <div style={{ marginBottom:13 }}><label htmlFor="note-body" style={lbl}>Contenido</label><textarea id="note-body" value={form.body} onChange={e=>setForm(f=>({...f,body:e.target.value}))} placeholder="Escribe tus pendientes aquí..." rows={5} style={{ ...inp,resize:"vertical" }}/></div>
        <div style={{ marginBottom:20 }}><label style={lbl}>Color</label><div style={{ display:"flex",gap:8 }}>{COLORS.map(clr=><button key={clr} onClick={()=>setForm(f=>({...f,color:clr}))} style={{ width:28,height:28,borderRadius:8,background:clr,border:form.color===clr?`2px solid ${C.orange}`:`1px solid ${T.border}`,cursor:"pointer" }}/>)}</div></div>
        <div style={{ display:"flex",gap:10 }}>
          <button onClick={()=>{setShowModal(false);setEditNote(null);}} style={{ flex:1,padding:"10px 0",borderRadius:9,border:`1px solid ${T.border}`,background:T.surface,color:T.textSub,fontSize:13,fontWeight:600,cursor:"pointer" }}>Cancelar</button>
          <button onClick={save} disabled={saving} style={{ flex:2,padding:"10px 0",borderRadius:9,border:"none",background:C.orange,color:"#fff",fontSize:13,fontWeight:700,cursor:"pointer",opacity:saving?0.7:1 }}>{saving?"Guardando...":editNote?"Guardar →":"Crear →"}</button>
        </div>
      </Modal>}
    </div>
  );
}

const EMPTY_FORM={ customer:"",vin:"",tempPlate:"",dueDate:"",status:"pending",notes:"",amount:"" };
function PaymentPage({ payments,insertPayment,updatePayment,removePayment,loadingPayments,paymentsError,T,dark }) {
  const [form,setForm]=useState(EMPTY_FORM); const [search,setSearch]=useState(""); const [filterStatus,setFilter]=useState("all"); const [sortBy,setSort]=useState("dueDate");
  const [saved,setSaved]=useState(false); const [editId,setEditId]=useState(null); const [showForm,setShowForm]=useState(false); const [saving,setSaving]=useState(false); const [confirmDelId,setConfirmDelId]=useState(null);
  const hChange=(f,v)=>{ const n={...form,[f]:v}; if(f==="tempPlate"&&v) n.dueDate=addDays(v,30); setForm(n); };
  const hSubmit=async()=>{
    if(!form.customer.trim()||!form.vin.trim()){showToast("Nombre y VIN requeridos.");return;}
    setSaving(true);
    const payload = { ...form, amount:sanitizeNum(form.amount), tempPlate:sanitizeDate(form.tempPlate), dueDate:sanitizeDate(form.dueDate) };
    try{
      if(editId){ await updatePayment(editId, payload); setEditId(null); }
      else{
        const created = await insertPayment(payload);
        try{ await fetch(N8N_WEBHOOK_URL,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(created)}); }catch(e){ console.log("n8n:",e); }
      }
      setForm(EMPTY_FORM);setShowForm(false);setSaved(true);setTimeout(()=>setSaved(false),3000);
    }catch(e){ showToast("Error al guardar: "+e.message); }
    setSaving(false);
  };
  const hEdit=p=>{ setForm({customer:p.customer,vin:p.vin,tempPlate:p.tempPlate,dueDate:p.dueDate,status:p.status,notes:p.notes,amount:p.amount||""}); setEditId(p.id); setShowForm(true); };
  const hDelete=id=>setConfirmDelId(id);
  const doDelete=async()=>{ try{ await removePayment(confirmDelId); }catch(e){ showToast("Error al eliminar: "+e.message); } setConfirmDelId(null); };
  const hStatus=async(id,s)=>{ try{ await updatePayment(id,{status:s}); }catch(e){ showToast("Error: "+e.message); } };
  const filtered=payments.filter(p=>(filterStatus==="all"||p.status===filterStatus)&&(p.customer.toLowerCase().includes(search.toLowerCase())||p.vin.toLowerCase().includes(search.toLowerCase()))).sort((a,b)=>sortBy==="dueDate"?new Date(a.dueDate)-new Date(b.dueDate):sortBy==="customer"?a.customer.localeCompare(b.customer):(b.amount||0)-(a.amount||0));
  const inp=(ex={})=>({ width:"100%",padding:"10px 12px",borderRadius:9,border:`1px solid ${T.border}`,fontSize:13,outline:"none",boxSizing:"border-box",color:T.text,fontFamily:"inherit",background:T.inputBg,...ex });
  const lbl={ display:"block",fontSize:11,fontWeight:700,color:T.textSub,marginBottom:4,letterSpacing:0.5,textTransform:"uppercase" };
  const ov=payments.filter(p=>p.status==="overdue").length;
  const cloudBadge = <span style={{ fontSize:9,fontWeight:700,padding:"2px 8px",borderRadius:10,background:"rgba(22,163,74,0.12)",color:C.green,display:"inline-flex",alignItems:"center",gap:3 }}>☁ Nube</span>;
  return (
    <div style={{ maxWidth:1000 }}>
      <div style={{ display:"flex",alignItems:"flex-start",justifyContent:"space-between",marginBottom:20,flexWrap:"wrap",gap:12 }}>
        <SectionHeader icon="＄" title="Payment System" subtitle="Registra pagos — sincronizado en la nube, vencimiento automático +30 días" T={T} badge={cloudBadge}/>
        <div style={{ display:"flex",gap:8,alignItems:"center" }}>
          {saved&&<span style={{ color:C.green,fontSize:12,fontWeight:600 }}>✓ Guardado</span>}
          <button onClick={()=>{ setForm(EMPTY_FORM); setEditId(null); setShowForm(!showForm); }} style={{ padding:"8px 16px",borderRadius:9,border:"none",background:showForm?T.border:C.orange,color:showForm?T.textSub:"#fff",fontSize:12,fontWeight:700,cursor:"pointer" }}>{showForm?"✕ Cancelar":"+ Nuevo Pago"}</button>
        </div>
      </div>
      {paymentsError&&<div style={{ background:"rgba(220,38,38,0.08)",border:"1px solid rgba(220,38,38,0.2)",borderRadius:12,padding:"12px 16px",marginBottom:16,fontSize:12,color:C.red }}>⚠ No se pudo conectar con la base de datos en la nube. Verifica las variables de entorno de Supabase en Vercel.</div>}
      {ov>0&&<div style={{ background:"rgba(220,38,38,0.08)",border:"1px solid rgba(220,38,38,0.2)",borderRadius:12,padding:"10px 14px",marginBottom:14,display:"flex",alignItems:"center",gap:10 }}><span>⚠</span><div><strong style={{ color:C.red,fontSize:13 }}>{ov} pago{ov>1?"s":""} vencido{ov>1?"s":""}</strong><div style={{ fontSize:11,color:T.textSub }}>Contacta a los clientes.</div></div></div>}
      {showForm&&<div style={{ background:T.surface,border:`1px solid ${T.border}`,borderRadius:14,padding:"18px 20px",marginBottom:18 }}>
        <h2 style={{ margin:"0 0 14px",fontSize:14,fontWeight:700,color:T.text }}>{editId?"Editar":"Registrar"} Pago</h2>
        <div style={{ display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(160px,1fr))",gap:11,marginBottom:11 }}>
          <div><label htmlFor="payment-customer" style={lbl}>Cliente *</label><input id="payment-customer" value={form.customer} onChange={e=>hChange("customer",e.target.value)} placeholder="Nombre" style={inp()} onFocus={e=>e.target.style.borderColor=C.orange} onBlur={e=>e.target.style.borderColor=T.border}/></div>
          <div><label htmlFor="payment-vin" style={lbl}>VIN *</label><input id="payment-vin" value={form.vin} onChange={e=>hChange("vin",e.target.value)} placeholder="17 caracteres" style={inp({fontFamily:"monospace",fontSize:11})}/></div>
          <div><label htmlFor="payment-amount" style={lbl}>Monto (USD)</label><input id="payment-amount" type="number" value={form.amount} onChange={e=>{ const n=parseFloat(e.target.value); hChange("amount", isNaN(n)?"":n); }} placeholder="1200" style={inp()}/></div>
          <div><label htmlFor="payment-tempplate" style={lbl}>Placa Provisional</label><input id="payment-tempplate" type="date" value={form.tempPlate} onChange={e=>hChange("tempPlate",e.target.value)} style={inp()}/></div>
          <div><label htmlFor="payment-duedate" style={lbl}>Vencimiento</label><input id="payment-duedate" type="date" value={form.dueDate} onChange={e=>hChange("dueDate",e.target.value)} style={inp({borderColor:form.dueDate?C.green:T.border})}/>{form.dueDate&&<div style={{ fontSize:9,color:C.green,marginTop:2,fontWeight:600 }}>✓ {fmtDate(form.dueDate)}</div>}</div>
          <div><label htmlFor="payment-status" style={lbl}>Estado</label><select id="payment-status" value={form.status} onChange={e=>hChange("status",e.target.value)} style={inp()}>{Object.entries(STATUS).map(([k,s])=><option key={k} value={k}>{s.label}</option>)}</select></div>
        </div>
        <div style={{ marginBottom:14 }}><label htmlFor="payment-notes" style={lbl}>Notas</label><textarea id="payment-notes" value={form.notes} onChange={e=>hChange("notes",e.target.value)} rows={2} style={{ ...inp(),resize:"vertical" }}/></div>
        <div style={{ display:"flex",justifyContent:"flex-end",gap:8 }}>
          <button onClick={()=>{ setForm(EMPTY_FORM); setEditId(null); setShowForm(false); }} style={{ padding:"9px 18px",borderRadius:9,border:`1px solid ${T.border}`,background:T.surface,color:T.textSub,fontSize:12,fontWeight:600,cursor:"pointer" }}>Cancelar</button>
          <button onClick={hSubmit} disabled={saving} style={{ padding:"9px 22px",borderRadius:9,border:"none",background:C.orange,color:"#fff",fontSize:12,fontWeight:700,cursor:"pointer",opacity:saving?0.7:1 }}>{saving?"Guardando...":editId?"Guardar →":"Registrar →"}</button>
        </div>
      </div>}
      <div style={{ background:T.surface,border:`1px solid ${T.border}`,borderRadius:14,overflow:"hidden" }}>
        <div style={{ padding:"11px 16px",borderBottom:`1px solid ${T.border}`,display:"flex",alignItems:"center",gap:8,flexWrap:"wrap" }}>
          <h2 style={{ margin:0,fontSize:13,fontWeight:700,color:T.text,flex:1 }}>Registros <span style={{ fontSize:11,fontWeight:500,color:T.textMuted }}>({filtered.length})</span></h2>
          <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Buscar..." style={{ padding:"6px 10px",borderRadius:8,border:`1px solid ${T.border}`,fontSize:11,outline:"none",width:120,color:T.text,background:T.inputBg }}/>
          <select value={filterStatus} onChange={e=>setFilter(e.target.value)} style={{ padding:"6px 9px",borderRadius:8,border:`1px solid ${T.border}`,fontSize:11,outline:"none",background:T.inputBg,color:T.text }}><option value="all">Todos</option>{Object.entries(STATUS).map(([k,s])=><option key={k} value={k}>{s.label}</option>)}</select>
          <select value={sortBy} onChange={e=>setSort(e.target.value)} style={{ padding:"6px 9px",borderRadius:8,border:`1px solid ${T.border}`,fontSize:11,outline:"none",background:T.inputBg,color:T.text }}><option value="dueDate">Fecha</option><option value="customer">Cliente</option><option value="amount">Monto</option></select>
        </div>
        <div style={{ overflowX:"auto" }}>
          <table style={{ width:"100%",borderCollapse:"collapse",minWidth:580 }}>
            <thead><tr style={{ background:T.borderSub }}>{["Cliente","VIN","Vencimiento","Monto","Estado","Días",""].map(h=><th key={h} style={{ padding:"8px 12px",textAlign:"left",fontSize:10,fontWeight:700,color:T.textMuted,letterSpacing:0.5,textTransform:"uppercase" }}>{h}</th>)}</tr></thead>
            <tbody>
              {loadingPayments
                ? <tr><td colSpan={7} style={{ padding:"40px",textAlign:"center",color:T.textMuted,fontSize:13 }}>Cargando pagos desde la nube...</td></tr>
                : filtered.length===0
                ? <tr><td colSpan={7} style={{ padding:"40px",textAlign:"center",color:T.textMuted,fontSize:13 }}>Sin registros.</td></tr>
                : filtered.map((p,i)=>{ const days=daysUntil(p.dueDate); const isOdd=i%2!==0; return (
                  <tr key={p.id} style={{ borderBottom:`1px solid ${T.borderSub}`,background:isOdd?T.tablOdd:T.surface }} onMouseEnter={e=>e.currentTarget.style.background=T.tableHov} onMouseLeave={e=>e.currentTarget.style.background=isOdd?T.tablOdd:T.surface}>
                    <td style={{ padding:"9px 12px" }}><div style={{ fontWeight:600,fontSize:12,color:T.text }}>{p.customer}</div>{p.notes&&<div style={{ fontSize:10,color:T.textMuted,maxWidth:110,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap" }}>{p.notes}</div>}</td>
                    <td style={{ padding:"9px 12px",fontSize:10,color:T.textMuted,fontFamily:"monospace" }}>{p.vin.substring(0,10)}…</td>
                    <td style={{ padding:"9px 12px",fontSize:11,color:T.text }}>{fmtDate(p.dueDate)}</td>
                    <td style={{ padding:"9px 12px",fontSize:12,fontWeight:700,color:T.text }}>${(p.amount||0).toLocaleString()}</td>
                    <td style={{ padding:"9px 12px" }}><select value={p.status} onChange={e=>hStatus(p.id,e.target.value)} style={{ background:"transparent",border:"none",cursor:"pointer",fontSize:10,outline:"none",color:T.textSub,display:"block",marginBottom:2 }}>{Object.entries(STATUS).map(([k,s])=><option key={k} value={k}>{s.label}</option>)}</select><Badge status={p.status} dark={dark}/></td>
                    <td style={{ padding:"9px 12px" }}>{days!==null&&p.status!=="paid"?<span style={{ fontSize:11,fontWeight:700,color:days<0?C.red:days<=3?C.yellow:days<=7?C.blue:T.textMuted }}>{days<0?`${Math.abs(days)}d venc.`:days===0?"Hoy":`${days}d`}</span>:<span style={{ color:C.green,fontSize:11,fontWeight:700 }}>✓</span>}</td>
                    <td style={{ padding:"9px 12px" }}><div style={{ display:"flex",gap:4 }}><button onClick={()=>hEdit(p)} style={{ width:24,height:24,borderRadius:6,border:`1px solid ${T.border}`,background:T.surface,cursor:"pointer",fontSize:11,color:T.textSub }}>✎</button><button onClick={()=>hDelete(p.id)} style={{ width:24,height:24,borderRadius:6,border:"none",background:"rgba(220,38,38,0.1)",cursor:"pointer",fontSize:11,color:C.red }}>✕</button></div></td>
                  </tr>
                );})}
            </tbody>
          </table>
        </div>
        <div style={{ padding:"8px 16px",background:T.borderSub,display:"flex",justifyContent:"space-between" }}>
          <span style={{ fontSize:10,color:T.textMuted }}>{filtered.length} de {payments.length}</span>
          <span style={{ fontSize:11,color:T.textSub }}>Total: <strong style={{ color:T.text }}>${filtered.reduce((s,p)=>s+(p.amount||0),0).toLocaleString()}</strong></span>
        </div>
      </div>
      {confirmDelId&&<ConfirmDialog message="¿Eliminar este pago? Esta acción no se puede deshacer." onConfirm={doDelete} onCancel={()=>setConfirmDelId(null)} T={T}/>}
    </div>
  );
}

function CalendarPage({ payments,connections,onConnectClick,T,dark }) {
  const today=new Date(); const [month,setMonth]=useState(today.getMonth()); const [year,setYear]=useState(today.getFullYear());
  const dIM=new Date(year,month+1,0).getDate(); const fD=new Date(year,month,1).getDay();
  const mN=new Date(year,month).toLocaleString("es-DO",{month:"long",year:"numeric"});
  const evD={};
  payments.forEach(p=>{ if(!p.dueDate) return; const d=new Date(p.dueDate+"T00:00:00"); if(d.getMonth()===month&&d.getFullYear()===year){ const day=d.getDate(); if(!evD[day]) evD[day]=[]; evD[day].push(p); } });
  const cells=[]; for(let i=0;i<fD;i++) cells.push(null); for(let d=1;d<=dIM;d++) cells.push(d);
  const isToday=d=>d===today.getDate()&&month===today.getMonth()&&year===today.getFullYear();
  return (
    <div style={{ maxWidth:900 }}>
      <SectionHeader icon="◷" title="Calendar" subtitle="Visualiza vencimientos — conecta Google Calendar para recordatorios automáticos" T={T}/>
      <div style={{ background:"rgba(37,99,235,0.08)",border:`1px solid rgba(37,99,235,0.25)`,borderRadius:12,padding:"10px 14px",marginBottom:16,display:"flex",alignItems:"center",gap:10,flexWrap:"wrap" }}>
        <span style={{ fontSize:16 }}>📅</span>
        <div style={{ flex:1 }}><div style={{ fontWeight:700,fontSize:12,color:C.blue }}>Google Calendar — Próximamente</div><div style={{ fontSize:11,color:T.textSub }}>La sincronización de recordatorios automáticos está en desarrollo.</div></div>
      </div>
      <div style={{ background:T.surface,border:`1px solid ${T.border}`,borderRadius:14,overflow:"hidden" }}>
        <div style={{ padding:"11px 16px",borderBottom:`1px solid ${T.border}`,display:"flex",alignItems:"center",justifyContent:"space-between" }}>
          <button onClick={()=>{ if(month===0){setMonth(11);setYear(y=>y-1);}else setMonth(m=>m-1); }} style={{ width:28,height:28,borderRadius:7,border:`1px solid ${T.border}`,background:T.surface,cursor:"pointer",fontSize:13,color:T.text }}>‹</button>
          <span style={{ fontWeight:700,fontSize:14,color:T.text,textTransform:"capitalize" }}>{mN}</span>
          <button onClick={()=>{ if(month===11){setMonth(0);setYear(y=>y+1);}else setMonth(m=>m+1); }} style={{ width:28,height:28,borderRadius:7,border:`1px solid ${T.border}`,background:T.surface,cursor:"pointer",fontSize:13,color:T.text }}>›</button>
        </div>
        <div style={{ display:"grid",gridTemplateColumns:"repeat(7,1fr)",background:T.borderSub }}>{["Dom","Lun","Mar","Mié","Jue","Vie","Sáb"].map(d=><div key={d} style={{ padding:"6px 0",textAlign:"center",fontSize:9,fontWeight:700,color:T.textMuted }}>{d}</div>)}</div>
        <div style={{ display:"grid",gridTemplateColumns:"repeat(7,1fr)" }}>
          {cells.map((day,idx)=>{ const events=day?(evD[day]||[]): []; const tF=day&&isToday(day); return (
            <div key={idx} style={{ minHeight:62,padding:"4px",borderRight:`1px solid ${T.borderSub}`,borderBottom:`1px solid ${T.borderSub}`,background:tF?dark?"rgba(249,103,22,0.08)":"#FFF7F3":T.surface }}>
              {day&&<><div style={{ width:21,height:21,borderRadius:"50%",background:tF?C.orange:"transparent",display:"flex",alignItems:"center",justifyContent:"center",marginBottom:2 }}><span style={{ fontSize:10,fontWeight:tF?700:400,color:tF?"#fff":T.textSub }}>{day}</span></div>
              {events.slice(0,2).map((ev,i)=>{ const s=STATUS[ev.status]||STATUS.pending; return <div key={i} style={{ background:dark?statusDark[ev.status]?.bg:s.bg,borderRadius:3,padding:"1px 3px",fontSize:8,color:dark?statusDark[ev.status]?.color:s.color,fontWeight:600,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis",marginBottom:1 }}>{ev.customer.split(" ")[0]}</div>; })}
              {events.length>2&&<div style={{ fontSize:8,color:T.textMuted }}>+{events.length-2}</div>}</>}
            </div>
          );})}
        </div>
      </div>
    </div>
  );
}

const VEHICLE_STATES = {
  comprado:{ label:"Comprado", color:C.blue },
  en_transito:{ label:"En Tránsito", color:C.purple },
  en_aduanas:{ label:"En Aduanas", color:"#B45309" },
  en_reparacion:{ label:"En Reparación", color:C.orange },
  listo_para_venta:{ label:"Listo para Venta", color:C.teal },
  reservado:{ label:"Reservado", color:"#0EA5E9" },
  vendido:{ label:"Vendido", color:C.green },
};

function InventoryPage({ vehicles, insertVehicle, updateVehicle, removeVehicle, loadingVehicles, vehiclesError, onOpenVehicle, T, dark }) {
  const [showModal,setShowModal]=useState(false);
  const emptyForm={ marca:"",modelo:"",anio:new Date().getFullYear(),vin:"",motor:"",color:"",precio_compra:"",moneda:"USD",estado:"comprado",ubicacion:"",fecha_adquisicion:"",precio_venta_estimado:"",notas:"" };
  const [form,setForm]=useState(emptyForm); const [editId,setEditId]=useState(null);
  const [search,setSearch]=useState(""); const [filterEstado,setFilterEstado]=useState("");
  const [confirmDel,setConfirmDel]=useState(null); const [saving,setSaving]=useState(false);
  const inp=(ex={})=>({ width:"100%",padding:"10px 12px",borderRadius:9,border:`1px solid ${T.border}`,fontSize:13,outline:"none",boxSizing:"border-box",color:T.text,fontFamily:"inherit",background:T.inputBg,...ex });
  const lbl={ fontSize:11,fontWeight:700,color:T.textSub,letterSpacing:0.4,textTransform:"uppercase",display:"block",marginBottom:5 };
  const openEdit=v=>{ setForm({ marca:v.marca,modelo:v.modelo,anio:v.anio,vin:v.vin||"",motor:v.motor||"",color:v.color||"",precio_compra:v.precioCompra||"",moneda:v.moneda||"USD",estado:v.estado,ubicacion:v.ubicacion||"",fecha_adquisicion:v.fechaAdquisicion||"",precio_venta_estimado:v.precioVentaEstimado||"",notas:v.notas||"" }); setEditId(v.id); setShowModal(true); };
  const save=async()=>{
    if(!form.marca.trim()||!form.modelo.trim()){ showToast("Marca y modelo requeridos"); return; }
    setSaving(true);
    try{
      const payload={ ...form, anio:parseInt(form.anio)||new Date().getFullYear(), precio_compra:form.precio_compra===""?null:parseFloat(form.precio_compra), precio_venta_estimado:form.precio_venta_estimado===""?null:parseFloat(form.precio_venta_estimado), fecha_adquisicion:form.fecha_adquisicion||null };
      if(editId) await updateVehicle(editId, payload);
      else await insertVehicle(payload);
      setShowModal(false); setEditId(null);
    }catch(e){ showToast("Error al guardar: "+e.message); }
    setSaving(false);
  };
  const doDelete=async()=>{ try{ await removeVehicle(confirmDel.id); }catch(e){ showToast("Error al eliminar: "+e.message); } setConfirmDel(null); };
  const filtered=vehicles.filter(v=>{
    const matchSearch=`${v.marca} ${v.modelo} ${v.vin||""}`.toLowerCase().includes(search.toLowerCase());
    const matchEstado=!filterEstado||v.estado===filterEstado;
    return matchSearch&&matchEstado;
  });
  const cloudBadge = <span style={{ fontSize:9,fontWeight:700,padding:"2px 8px",borderRadius:10,background:"rgba(22,163,74,0.12)",color:C.green,display:"inline-flex",alignItems:"center",gap:3 }}>☁ Nube</span>;
  return (
    <div style={{ maxWidth:1000 }}>
      <div style={{ display:"flex",alignItems:"flex-start",justifyContent:"space-between",marginBottom:20,flexWrap:"wrap",gap:12 }}>
        <SectionHeader icon="🚗" title="Inventario" subtitle="Vehículos en gestión — sincronizado en la nube" T={T} badge={cloudBadge}/>
        <div style={{ display:"flex",gap:8,alignItems:"center",flexWrap:"wrap" }}>
          <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Buscar marca, modelo, VIN..." style={{ padding:"8px 12px",borderRadius:9,border:`1px solid ${T.border}`,fontSize:12,outline:"none",width:190,color:T.text,background:T.inputBg }}/>
          <select value={filterEstado} onChange={e=>setFilterEstado(e.target.value)} style={{ padding:"8px 10px",borderRadius:9,border:`1px solid ${T.border}`,fontSize:12,color:T.text,background:T.inputBg }}>
            <option value="">Todos los estados</option>
            {Object.entries(VEHICLE_STATES).map(([k,s])=><option key={k} value={k}>{s.label}</option>)}
          </select>
          <button onClick={()=>{ setForm(emptyForm); setEditId(null); setShowModal(true); }} style={{ padding:"8px 16px",borderRadius:9,border:"none",background:C.orange,color:"#fff",fontSize:12,fontWeight:700,cursor:"pointer" }}>+ Nuevo</button>
        </div>
      </div>
      {vehiclesError&&<div style={{ background:"rgba(220,38,38,0.08)",border:"1px solid rgba(220,38,38,0.2)",borderRadius:12,padding:"12px 16px",marginBottom:16,fontSize:12,color:C.red }}>⚠ No se pudo conectar con la base de datos en la nube.</div>}
      {loadingVehicles
        ? <div style={{ background:T.surface,border:`1px solid ${T.border}`,borderRadius:14,padding:"44px",textAlign:"center",color:T.textMuted,fontSize:13 }}>Cargando inventario desde la nube...</div>
        : filtered.length===0
        ? <div style={{ background:T.surface,border:`1px solid ${T.border}`,borderRadius:14,padding:"44px",textAlign:"center",color:T.textMuted }}>Sin vehículos{search||filterEstado?" con ese criterio":""}</div>
        : <div style={{ display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(250px,1fr))",gap:12 }}>
          {filtered.map(v=>{ const st=VEHICLE_STATES[v.estado]||VEHICLE_STATES.comprado; return (
            <div key={v.id} onClick={()=>onOpenVehicle(v.id)} style={{ background:T.surface,border:`1px solid ${T.border}`,borderRadius:14,padding:"16px",cursor:"pointer",transition:"all 0.15s" }} onMouseEnter={e=>{e.currentTarget.style.boxShadow=T.cardHov;e.currentTarget.style.transform="translateY(-1px)";}} onMouseLeave={e=>{e.currentTarget.style.boxShadow="";e.currentTarget.style.transform="";}}>
              <div style={{ display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:8 }}>
                <div style={{ fontWeight:800,fontSize:14,color:T.text }}>{v.marca} {v.modelo}</div>
                <span style={{ fontSize:9,fontWeight:700,padding:"3px 8px",borderRadius:10,background:`${st.color}22`,color:st.color,whiteSpace:"nowrap" }}>{st.label}</span>
              </div>
              <div style={{ fontSize:11,color:T.textSub,marginBottom:6 }}>{v.anio}{v.color?` · ${v.color}`:""}{v.motor?` · ${v.motor}`:""}</div>
              {v.vin&&<div style={{ fontSize:10,color:T.textMuted,fontFamily:"monospace",marginBottom:8 }}>{v.vin}</div>}
              <div style={{ display:"flex",justifyContent:"space-between",alignItems:"center" }}>
                <span style={{ fontSize:10,color:T.textMuted }}>{v.precioCompra?`Compra: $${Number(v.precioCompra).toLocaleString()}`:"Sin precio"}</span>
                <button onClick={e=>{e.stopPropagation();openEdit(v);}} style={{ width:26,height:26,borderRadius:7,border:`1px solid ${T.border}`,background:T.surface,cursor:"pointer",fontSize:11,color:T.textSub }}>✎</button>
              </div>
            </div>
          );})}
        </div>}
      {showModal&&<Modal title={editId?"Editar Vehículo":"Nuevo Vehículo"} onClose={()=>{setShowModal(false);setEditId(null);}} T={T} width={480}>
        <div style={{ display:"grid",gridTemplateColumns:"1fr 1fr",gap:12,marginBottom:12 }}>
          <div><label htmlFor="veh-marca" style={lbl}>Marca *</label><input id="veh-marca" value={form.marca} onChange={e=>setForm(f=>({...f,marca:e.target.value}))} placeholder="Hyundai" style={inp()}/></div>
          <div><label htmlFor="veh-modelo" style={lbl}>Modelo *</label><input id="veh-modelo" value={form.modelo} onChange={e=>setForm(f=>({...f,modelo:e.target.value}))} placeholder="Accent" style={inp()}/></div>
          <div><label htmlFor="veh-anio" style={lbl}>Año *</label><input id="veh-anio" type="number" value={form.anio} onChange={e=>setForm(f=>({...f,anio:e.target.value}))} style={inp()}/></div>
          <div><label htmlFor="veh-estado" style={lbl}>Estado</label><select id="veh-estado" value={form.estado} onChange={e=>setForm(f=>({...f,estado:e.target.value}))} style={inp()}>{Object.entries(VEHICLE_STATES).map(([k,s])=><option key={k} value={k}>{s.label}</option>)}</select></div>
          <div><label htmlFor="veh-vin" style={lbl}>VIN</label><input id="veh-vin" value={form.vin} onChange={e=>setForm(f=>({...f,vin:e.target.value}))} placeholder="17 caracteres" style={inp({fontFamily:"monospace",fontSize:11})}/></div>
          <div><label htmlFor="veh-motor" style={lbl}>Motor</label><input id="veh-motor" value={form.motor} onChange={e=>setForm(f=>({...f,motor:e.target.value}))} placeholder="1.6L 4cil" style={inp()}/></div>
          <div><label htmlFor="veh-color" style={lbl}>Color</label><input id="veh-color" value={form.color} onChange={e=>setForm(f=>({...f,color:e.target.value}))} style={inp()}/></div>
          <div><label htmlFor="veh-ubicacion" style={lbl}>Ubicación</label><input id="veh-ubicacion" value={form.ubicacion} onChange={e=>setForm(f=>({...f,ubicacion:e.target.value}))} placeholder="Patio / Taller" style={inp()}/></div>
          <div><label htmlFor="veh-precio-compra" style={lbl}>Precio Compra</label><input id="veh-precio-compra" type="number" value={form.precio_compra} onChange={e=>setForm(f=>({...f,precio_compra:e.target.value}))} placeholder="5500" style={inp()}/></div>
          <div><label htmlFor="veh-precio-venta" style={lbl}>Precio Venta Est.</label><input id="veh-precio-venta" type="number" value={form.precio_venta_estimado} onChange={e=>setForm(f=>({...f,precio_venta_estimado:e.target.value}))} style={inp()}/></div>
          <div><label htmlFor="veh-fecha" style={lbl}>Fecha Adquisición</label><input id="veh-fecha" type="date" value={form.fecha_adquisicion} onChange={e=>setForm(f=>({...f,fecha_adquisicion:e.target.value}))} style={inp()}/></div>
        </div>
        <div style={{ marginBottom:18 }}><label htmlFor="veh-notas" style={lbl}>Notas</label><textarea id="veh-notas" value={form.notas} onChange={e=>setForm(f=>({...f,notas:e.target.value}))} rows={2} style={{ ...inp(),resize:"vertical" }}/></div>
        <div style={{ display:"flex",gap:10 }}>
          <button onClick={()=>{setShowModal(false);setEditId(null);}} style={{ flex:1,padding:"10px 0",borderRadius:9,border:`1px solid ${T.border}`,background:T.surface,color:T.textSub,fontSize:13,fontWeight:600,cursor:"pointer" }}>Cancelar</button>
          <button onClick={save} disabled={saving} style={{ flex:2,padding:"10px 0",borderRadius:9,border:"none",background:C.orange,color:"#fff",fontSize:13,fontWeight:700,cursor:"pointer",opacity:saving?0.7:1 }}>{saving?"Guardando...":editId?"Guardar →":"Agregar →"}</button>
        </div>
      </Modal>}
      {confirmDel&&<ConfirmDialog message={`¿Eliminar "${confirmDel.marca} ${confirmDel.modelo}"? Esto también eliminará sus costos registrados. Esta acción no se puede deshacer.`} onConfirm={doDelete} onCancel={()=>setConfirmDel(null)} T={T}/>}
    </div>
  );
}

function VehicleDetailPage({ vehicleId, vehicles, updateVehicle, onBack, T, dark, session }) {
  const [tab,setTab]=useState("resumen");
  const vehicle=vehicles.find(v=>v.id===vehicleId);
  const [costs,setCosts]=useState([]);
  const [loadingCosts,setLoadingCosts]=useState(SUPABASE_CONFIGURED);
  const [costsError,setCostsError]=useState(null);
  const [showCostModal,setShowCostModal]=useState(false);
  const [costForm,setCostForm]=useState({ categoria:"",descripcion:"",monto_usd:"",monto_rd:"",fecha:new Date().toISOString().split("T")[0] });
  const [confirmDelCost,setConfirmDelCost]=useState(null); const [savingCost,setSavingCost]=useState(false);
  const inp=(ex={})=>({ width:"100%",padding:"10px 12px",borderRadius:9,border:`1px solid ${T.border}`,fontSize:13,outline:"none",boxSizing:"border-box",color:T.text,fontFamily:"inherit",background:T.inputBg,...ex });
  const lbl={ fontSize:11,fontWeight:700,color:T.textSub,letterSpacing:0.4,textTransform:"uppercase",display:"block",marginBottom:5 };

  useEffect(() => {
    if(!SUPABASE_CONFIGURED){ setLoadingCosts(false); return; }
    let active = true;
    (async () => {
      try {
        const rows = await sbFetch(`vehicle_costs?vehicle_id=eq.${vehicleId}&select=*&order=created_at.desc`);
        if(active) setCosts((rows||[]).map(rowToCamel));
      } catch(e) { if(active) setCostsError(e.message); }
      finally { if(active) setLoadingCosts(false); }
    })();
    return () => { active = false; };
  }, [vehicleId]);

  if(!vehicle) return (
    <div style={{ maxWidth:900 }}>
      <button onClick={onBack} style={{ marginBottom:16,padding:"7px 14px",borderRadius:9,border:`1px solid ${T.border}`,background:T.surface,color:T.textSub,fontSize:12,fontWeight:600,cursor:"pointer" }}>← Volver a Inventario</button>
      <div style={{ background:T.surface,border:`1px solid ${T.border}`,borderRadius:14,padding:"44px",textAlign:"center",color:T.textMuted }}>Vehículo no encontrado.</div>
    </div>
  );

  const totalUsd=costs.reduce((s,c)=>s+(Number(c.montoUsd)||0),0);
  const totalRd=costs.reduce((s,c)=>s+(Number(c.montoRd)||0),0);

  const saveCost=async()=>{
    if(!costForm.categoria.trim()){ showToast("Categoría requerida"); return; }
    setSavingCost(true);
    const payload={ vehicle_id:vehicleId, categoria:costForm.categoria, descripcion:costForm.descripcion||null, monto_usd:costForm.monto_usd===""?null:parseFloat(costForm.monto_usd), monto_rd:costForm.monto_rd===""?null:parseFloat(costForm.monto_rd), fecha:costForm.fecha||null, created_by:session?.id };
    try{
      if(!SUPABASE_CONFIGURED){
        setCosts(prev=>[{ ...payload, id:uid(), montoUsd:payload.monto_usd, montoRd:payload.monto_rd, createdAt:new Date().toISOString() }, ...prev]);
      } else {
        const [created]=await sbFetch("vehicle_costs", { method:"POST", body: JSON.stringify(payload) });
        setCosts(prev=>[rowToCamel(created), ...prev]);
      }
      setShowCostModal(false);
      setCostForm({ categoria:"",descripcion:"",monto_usd:"",monto_rd:"",fecha:new Date().toISOString().split("T")[0] });
    }catch(e){ showToast("Error al guardar: "+e.message); }
    setSavingCost(false);
  };
  const doDeleteCost=async()=>{
    try{
      if(SUPABASE_CONFIGURED) await sbFetch(`vehicle_costs?id=eq.${confirmDelCost.id}`, { method:"DELETE" });
      setCosts(prev=>prev.filter(c=>c.id!==confirmDelCost.id));
    }catch(e){ showToast("Error al eliminar: "+e.message); }
    setConfirmDelCost(null);
  };

  const st=VEHICLE_STATES[vehicle.estado]||VEHICLE_STATES.comprado;
  const tabs=[{id:"resumen",label:"Resumen"},{id:"costos",label:"Reparaciones y Costos"},{id:"importacion",label:"Importación e Impuestos"}];

  return (
    <div style={{ maxWidth:900 }}>
      <button onClick={onBack} style={{ marginBottom:16,padding:"7px 14px",borderRadius:9,border:`1px solid ${T.border}`,background:T.surface,color:T.textSub,fontSize:12,fontWeight:600,cursor:"pointer" }}>← Volver a Inventario</button>
      <div style={{ display:"flex",alignItems:"center",gap:12,marginBottom:6,flexWrap:"wrap" }}>
        <h1 style={{ fontSize:22,fontWeight:900,color:T.text,margin:0 }}>{vehicle.marca} {vehicle.modelo} {vehicle.anio}</h1>
        <span style={{ fontSize:10,fontWeight:700,padding:"3px 10px",borderRadius:10,background:`${st.color}22`,color:st.color }}>{st.label}</span>
      </div>
      {vehicle.vin&&<div style={{ fontSize:11,color:T.textMuted,fontFamily:"monospace",marginBottom:20 }}>{vehicle.vin}</div>}

      <div style={{ display:"flex",gap:6,marginBottom:20,borderBottom:`1px solid ${T.border}`,flexWrap:"wrap" }}>
        {tabs.map(t=>(
          <button key={t.id} onClick={()=>setTab(t.id)} style={{ padding:"10px 16px",border:"none",borderBottom:tab===t.id?`2px solid ${C.orange}`:"2px solid transparent",background:"transparent",color:tab===t.id?C.orange:T.textSub,fontSize:13,fontWeight:700,cursor:"pointer" }}>{t.label}</button>
        ))}
      </div>

      {tab==="resumen"&&(
        <div style={{ display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(200px,1fr))",gap:12 }}>
          {[
            {label:"Motor",val:vehicle.motor||"—"},{label:"Color",val:vehicle.color||"—"},
            {label:"Ubicación",val:vehicle.ubicacion||"—"},
            {label:"Precio Compra",val:vehicle.precioCompra?`$${Number(vehicle.precioCompra).toLocaleString()}`:"—"},
            {label:"Precio Venta Est.",val:vehicle.precioVentaEstimado?`$${Number(vehicle.precioVentaEstimado).toLocaleString()}`:"—"},
            {label:"Fecha Adquisición",val:vehicle.fechaAdquisicion?fmtDate(vehicle.fechaAdquisicion):"—"},
            {label:"Total en Costos",val:`$${totalUsd.toLocaleString()}${totalRd?` + RD$${totalRd.toLocaleString()}`:""}`},
          ].map(f=>(
            <div key={f.label} style={{ background:T.surface,border:`1px solid ${T.border}`,borderRadius:12,padding:"14px 16px" }}>
              <div style={{ fontSize:10,color:T.textMuted,fontWeight:600,letterSpacing:0.5,textTransform:"uppercase",marginBottom:4 }}>{f.label}</div>
              <div style={{ fontSize:15,fontWeight:700,color:T.text }}>{f.val}</div>
            </div>
          ))}
          {vehicle.notas&&<div style={{ gridColumn:"1/-1",background:T.surface,border:`1px solid ${T.border}`,borderRadius:12,padding:"14px 16px" }}>
            <div style={{ fontSize:10,color:T.textMuted,fontWeight:600,letterSpacing:0.5,textTransform:"uppercase",marginBottom:4 }}>Notas</div>
            <div style={{ fontSize:13,color:T.text }}>{vehicle.notas}</div>
          </div>}
        </div>
      )}

      {tab==="costos"&&(
        <div>
          <div style={{ display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:14 }}>
            <div style={{ fontSize:13,color:T.textSub }}>Total: <strong style={{ color:T.text }}>${totalUsd.toLocaleString()}</strong>{totalRd?<> + <strong style={{ color:T.text }}>RD${totalRd.toLocaleString()}</strong></>:null}</div>
            <button onClick={()=>setShowCostModal(true)} style={{ padding:"8px 16px",borderRadius:9,border:"none",background:C.orange,color:"#fff",fontSize:12,fontWeight:700,cursor:"pointer" }}>+ Agregar costo</button>
          </div>
          {costsError&&<div style={{ background:"rgba(220,38,38,0.08)",border:"1px solid rgba(220,38,38,0.2)",borderRadius:12,padding:"12px 16px",marginBottom:16,fontSize:12,color:C.red }}>⚠ No se pudo conectar con la base de datos en la nube.</div>}
          {loadingCosts
            ? <div style={{ background:T.surface,border:`1px solid ${T.border}`,borderRadius:14,padding:"30px",textAlign:"center",color:T.textMuted,fontSize:13 }}>Cargando costos...</div>
            : costs.length===0
            ? <div style={{ background:T.surface,border:`1px solid ${T.border}`,borderRadius:14,padding:"30px",textAlign:"center",color:T.textMuted,fontSize:13 }}>Sin costos registrados para este vehículo.</div>
            : <div style={{ background:T.surface,border:`1px solid ${T.border}`,borderRadius:14,overflow:"hidden" }}>
              {costs.map((c,i)=>(
                <div key={c.id} style={{ display:"flex",justifyContent:"space-between",alignItems:"center",padding:"12px 16px",borderTop:i>0?`1px solid ${T.border}`:"none" }}>
                  <div>
                    <div style={{ fontWeight:700,fontSize:13,color:T.text }}>{c.categoria}</div>
                    <div style={{ fontSize:11,color:T.textMuted }}>{c.descripcion||""}{c.fecha?` · ${fmtDate(c.fecha)}`:""}</div>
                  </div>
                  <div style={{ display:"flex",alignItems:"center",gap:10 }}>
                    <div style={{ textAlign:"right" }}>
                      {c.montoUsd!=null&&<div style={{ fontWeight:700,fontSize:13,color:T.text }}>${Number(c.montoUsd).toLocaleString()}</div>}
                      {c.montoRd!=null&&<div style={{ fontSize:11,color:T.textMuted }}>RD${Number(c.montoRd).toLocaleString()}</div>}
                    </div>
                    <button onClick={()=>setConfirmDelCost(c)} style={{ width:24,height:24,borderRadius:6,border:"none",background:"rgba(220,38,38,0.1)",cursor:"pointer",fontSize:11,color:C.red }}>✕</button>
                  </div>
                </div>
              ))}
            </div>}
          {showCostModal&&<Modal title="Nuevo Costo" onClose={()=>setShowCostModal(false)} T={T} width={420}>
            <div style={{ marginBottom:12 }}><label htmlFor="cost-cat" style={lbl}>Categoría *</label><input id="cost-cat" value={costForm.categoria} onChange={e=>setCostForm(f=>({...f,categoria:e.target.value}))} placeholder="Ej: Grúa subasta, Storage fee, Reparación..." style={inp()}/></div>
            <div style={{ marginBottom:12 }}><label htmlFor="cost-desc" style={lbl}>Descripción</label><input id="cost-desc" value={costForm.descripcion} onChange={e=>setCostForm(f=>({...f,descripcion:e.target.value}))} style={inp()}/></div>
            <div style={{ display:"grid",gridTemplateColumns:"1fr 1fr",gap:12,marginBottom:12 }}>
              <div><label htmlFor="cost-usd" style={lbl}>Monto USD</label><input id="cost-usd" type="number" value={costForm.monto_usd} onChange={e=>setCostForm(f=>({...f,monto_usd:e.target.value}))} style={inp()}/></div>
              <div><label htmlFor="cost-rd" style={lbl}>Monto RD$</label><input id="cost-rd" type="number" value={costForm.monto_rd} onChange={e=>setCostForm(f=>({...f,monto_rd:e.target.value}))} style={inp()}/></div>
            </div>
            <div style={{ marginBottom:18 }}><label htmlFor="cost-fecha" style={lbl}>Fecha</label><input id="cost-fecha" type="date" value={costForm.fecha} onChange={e=>setCostForm(f=>({...f,fecha:e.target.value}))} style={inp()}/></div>
            <div style={{ display:"flex",gap:10 }}>
              <button onClick={()=>setShowCostModal(false)} style={{ flex:1,padding:"10px 0",borderRadius:9,border:`1px solid ${T.border}`,background:T.surface,color:T.textSub,fontSize:13,fontWeight:600,cursor:"pointer" }}>Cancelar</button>
              <button onClick={saveCost} disabled={savingCost} style={{ flex:2,padding:"10px 0",borderRadius:9,border:"none",background:C.orange,color:"#fff",fontSize:13,fontWeight:700,cursor:"pointer",opacity:savingCost?0.7:1 }}>{savingCost?"Guardando...":"Agregar →"}</button>
            </div>
          </Modal>}
          {confirmDelCost&&<ConfirmDialog message={`¿Eliminar el costo "${confirmDelCost.categoria}"?`} onConfirm={doDeleteCost} onCancel={()=>setConfirmDelCost(null)} T={T}/>}
        </div>
      )}

      {tab==="importacion"&&(
        <div style={{ background:T.surface,border:`1px solid ${T.border}`,borderRadius:14,padding:"44px",textAlign:"center" }}>
          <div style={{ fontSize:32,marginBottom:10 }}>🚧</div>
          <div style={{ fontWeight:700,fontSize:14,color:T.text,marginBottom:6 }}>Próximamente</div>
          <div style={{ fontSize:12,color:T.textMuted,maxWidth:380,margin:"0 auto" }}>La calculadora de impuestos de importación está en desarrollo — pendiente de confirmar el desglose fiscal exacto con Aduanas antes de activarla.</div>
        </div>
      )}
    </div>
  );
}


function ClientsPage({ clients, insertClient, updateClient, removeClient, loadingClients, clientsError, payments, T, dark }) {
  const [showModal,setShowModal]=useState(false); const [form,setForm]=useState({name:"",phone:"",email:"",notes:"",date:""}); const [editId,setEditId]=useState(null);
  const [search,setSearch]=useState(""); const [confirmDel,setConfirmDel]=useState(null); const [saving,setSaving]=useState(false);
  const inp=(ex={})=>({ width:"100%",padding:"10px 12px",borderRadius:9,border:`1px solid ${T.border}`,fontSize:13,outline:"none",boxSizing:"border-box",color:T.text,fontFamily:"inherit",background:T.inputBg,...ex });
  const lbl={ fontSize:11,fontWeight:700,color:T.textSub,letterSpacing:0.4,textTransform:"uppercase",display:"block",marginBottom:5 };
  const openEdit=cl=>{ setForm({name:cl.name,phone:cl.phone||"",email:cl.email||"",notes:cl.notes||"",date:cl.date||""}); setEditId(cl.id); setShowModal(true); };
  const save=async()=>{
    if(!form.name.trim()){showToast("Nombre requerido");return;}
    setSaving(true);
    try{
      if(editId) await updateClient(editId, form);
      else await insertClient(form);
      setShowModal(false); setEditId(null);
    }catch(e){ showToast("Error al guardar: "+e.message); }
    setSaving(false);
  };
  const doDelete=async()=>{
    try{ await removeClient(confirmDel.id); }catch(e){ showToast("Error al eliminar: "+e.message); }
    setConfirmDel(null);
  };
  const filtered=clients.filter(c=>c.name.toLowerCase().includes(search.toLowerCase())||(c.email||"").toLowerCase().includes(search.toLowerCase()));
  const cloudBadge = <span style={{ fontSize:9,fontWeight:700,padding:"2px 8px",borderRadius:10,background:"rgba(22,163,74,0.12)",color:C.green,display:"inline-flex",alignItems:"center",gap:3 }}>☁ Nube</span>;
  return (
    <div style={{ maxWidth:900 }}>
      <div style={{ display:"flex",alignItems:"flex-start",justifyContent:"space-between",marginBottom:20,flexWrap:"wrap",gap:12 }}>
        <SectionHeader icon="◉" title="Clients" subtitle="Gestiona tu cartera de clientes — sincronizado en la nube, disponible en todos tus dispositivos" T={T} badge={cloudBadge}/>
        <div style={{ display:"flex",gap:8,alignItems:"center" }}>
          <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Buscar..." style={{ padding:"8px 12px",borderRadius:9,border:`1px solid ${T.border}`,fontSize:12,outline:"none",width:150,color:T.text,background:T.inputBg }}/>
          <button onClick={()=>{ setForm({name:"",phone:"",email:"",notes:"",date:new Date().toISOString().split("T")[0]}); setEditId(null); setShowModal(true); }} style={{ padding:"8px 16px",borderRadius:9,border:"none",background:C.orange,color:"#fff",fontSize:12,fontWeight:700,cursor:"pointer" }}>+ Nuevo</button>
        </div>
      </div>
      {clientsError&&<div style={{ background:"rgba(220,38,38,0.08)",border:"1px solid rgba(220,38,38,0.2)",borderRadius:12,padding:"12px 16px",marginBottom:16,fontSize:12,color:C.red }}>⚠ No se pudo conectar con la base de datos en la nube. Verifica las variables de entorno de Supabase en Vercel.</div>}
      {loadingClients
        ? <div style={{ background:T.surface,border:`1px solid ${T.border}`,borderRadius:14,padding:"44px",textAlign:"center",color:T.textMuted,fontSize:13 }}>Cargando clientes desde la nube...</div>
        : filtered.length===0
        ? <div style={{ background:T.surface,border:`1px solid ${T.border}`,borderRadius:14,padding:"44px",textAlign:"center",color:T.textMuted }}>Sin clientes{search?" con ese criterio":""}</div>
        : <div style={{ display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(240px,1fr))",gap:12 }}>
          {filtered.map(cl=>{ const initials=cl.name.split(" ").map(n=>n[0]).join("").substring(0,2).toUpperCase(); const hue=(cl.name.charCodeAt(0)*37)%360; const cpCount=payments.filter(p=>p.customer===cl.name).length; return (
            <div key={cl.id} style={{ background:T.surface,border:`1px solid ${T.border}`,borderRadius:14,padding:"16px",transition:"all 0.15s" }} onMouseEnter={e=>{e.currentTarget.style.boxShadow=T.cardHov;e.currentTarget.style.transform="translateY(-1px)";}} onMouseLeave={e=>{e.currentTarget.style.boxShadow="";e.currentTarget.style.transform="";}}>
              <div style={{ display:"flex",alignItems:"center",gap:10,marginBottom:10 }}>
                <div style={{ width:38,height:38,borderRadius:11,background:`hsl(${hue},60%,${dark?25:92}%)`,display:"flex",alignItems:"center",justifyContent:"center",fontSize:13,fontWeight:800,color:`hsl(${hue},50%,${dark?70:40}%)`,flexShrink:0 }}>{initials}</div>
                <div style={{ flex:1,minWidth:0 }}><div style={{ fontWeight:700,fontSize:13,color:T.text,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap" }}>{cl.name}</div><div style={{ fontSize:10,color:T.textMuted }}>{cl.email||"Sin email"}</div></div>
              </div>
              {cl.phone&&<div style={{ fontSize:11,color:T.textSub,marginBottom:4 }}>📞 {cl.phone}</div>}
              {cl.date&&<div style={{ fontSize:11,color:T.textSub,marginBottom:4 }}>📅 {fmtDate(cl.date)}</div>}
              {cl.notes&&<div style={{ fontSize:11,color:T.textMuted,marginBottom:8,fontStyle:"italic" }}>{cl.notes}</div>}
              <div style={{ display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:10 }}><span style={{ fontSize:10,color:T.textMuted }}>Pagos registrados</span><span style={{ fontSize:12,fontWeight:700,color:T.text }}>{cpCount}</span></div>
              <div style={{ display:"flex",gap:6 }}>
                <button onClick={()=>openEdit(cl)} style={{ flex:1,padding:"6px 0",borderRadius:7,border:`1px solid ${T.border}`,background:T.surface,fontSize:11,fontWeight:600,cursor:"pointer",color:T.textSub }}>✎ Editar</button>
                <button onClick={()=>setConfirmDel(cl)} style={{ flex:1,padding:"6px 0",borderRadius:7,border:"none",background:"rgba(220,38,38,0.1)",fontSize:11,fontWeight:600,cursor:"pointer",color:C.red }}>✕ Eliminar</button>
              </div>
            </div>
          );})}
        </div>}
      {showModal&&<Modal title={editId?"Editar Cliente":"Nuevo Cliente"} onClose={()=>{setShowModal(false);setEditId(null);}} T={T} width={440}>
        <div style={{ marginBottom:12 }}><label htmlFor="client-name" style={lbl}>Nombre *</label><input id="client-name" value={form.name} onChange={e=>setForm(f=>({...f,name:e.target.value}))} placeholder="Nombre completo" style={inp()} onFocus={e=>e.target.style.borderColor=C.orange} onBlur={e=>e.target.style.borderColor=T.border}/></div>
        <div style={{ marginBottom:12 }}><label htmlFor="client-phone" style={lbl}>Teléfono</label><input id="client-phone" value={form.phone} onChange={e=>setForm(f=>({...f,phone:e.target.value}))} placeholder="809-555-0000" style={inp()}/></div>
        <div style={{ marginBottom:12 }}><label htmlFor="client-date" style={lbl}>Fecha</label><input id="client-date" type="date" value={form.date} onChange={e=>setForm(f=>({...f,date:e.target.value}))} style={inp()}/></div>
        <div style={{ marginBottom:12 }}><label htmlFor="client-email" style={lbl}>Email</label><input id="client-email" value={form.email} onChange={e=>setForm(f=>({...f,email:e.target.value}))} placeholder="cliente@email.com" style={inp()}/></div>
        <div style={{ marginBottom:18 }}><label htmlFor="client-notes" style={lbl}>Notas</label><textarea id="client-notes" value={form.notes} onChange={e=>setForm(f=>({...f,notes:e.target.value}))} rows={2} style={{ ...inp(),resize:"vertical" }}/></div>
        <div style={{ display:"flex",gap:10 }}>
          <button onClick={()=>{setShowModal(false);setEditId(null);}} style={{ flex:1,padding:"10px 0",borderRadius:9,border:`1px solid ${T.border}`,background:T.surface,color:T.textSub,fontSize:13,fontWeight:600,cursor:"pointer" }}>Cancelar</button>
          <button onClick={save} disabled={saving} style={{ flex:2,padding:"10px 0",borderRadius:9,border:"none",background:C.orange,color:"#fff",fontSize:13,fontWeight:700,cursor:"pointer",opacity:saving?0.7:1 }}>{saving?"Guardando...":editId?"Guardar →":"Agregar →"}</button>
        </div>
      </Modal>}
      {confirmDel&&<ConfirmDialog message={`¿Estás seguro de que quieres eliminar a "${confirmDel.name}"? Esta acción no se puede deshacer.`} onConfirm={doDelete} onCancel={()=>setConfirmDel(null)} T={T}/>}
    </div>
  );
}

function AnalyticsPage({ payments, T, dark }) {
  const [editing,setEditing]=useState(false);
  const [stats,setStats]=useState({monthlyGoal:5000,avgTicket:1200,convRate:68,retention:82});
  const [draft,setDraft]=useState(stats);
  const [loadingStats,setLoadingStats]=useState(true);
  const [savingStats,setSavingStats]=useState(false);
  const [statsError,setStatsError]=useState(null);

  useEffect(() => {
    if(!SUPABASE_CONFIGURED) { setLoadingStats(false); return; }
    let active = true;
    (async () => {
      try {
        const rows = await sbFetch("analytics_settings?id=eq.1&select=*");
        if(active && rows && rows[0]){
          const r = rowToCamel(rows[0]);
          setStats({ monthlyGoal:r.monthlyGoal, avgTicket:r.avgTicket, convRate:r.convRate, retention:r.retention });
        }
      } catch(e) { if(active) setStatsError(e.message); }
      finally { if(active) setLoadingStats(false); }
    })();
    return () => { active = false; };
  }, []);

  const saveStats = async () => {
    setSavingStats(true);
    if(!SUPABASE_CONFIGURED){
      setStats(draft); setEditing(false); setSavingStats(false);
      return;
    }
    try {
      await sbFetch("analytics_settings?id=eq.1", { method:"PATCH", body: JSON.stringify(objToSnake(draft)) });
      setStats(draft); setEditing(false);
    } catch(e) { showToast("Error al guardar: "+e.message); }
    setSavingStats(false);
  };

  const byStatus=Object.entries(STATUS).map(([k,s])=>({ label:s.label,count:payments.filter(p=>p.status===k).length,color:s.dot,pct:Math.round((payments.filter(p=>p.status===k).length/Math.max(payments.length,1))*100) }));
  const totalRevenue=payments.filter(p=>p.status==="paid").reduce((s,p)=>s+(p.amount||0),0);
  const pendingValue=payments.filter(p=>p.status!=="paid").reduce((s,p)=>s+(p.amount||0),0);
  const goalPct=Math.min(100,Math.round((totalRevenue/stats.monthlyGoal)*100));
  const inp=(ex={})=>({ width:"100%",padding:"9px 12px",borderRadius:9,border:`1px solid ${T.border}`,fontSize:13,outline:"none",boxSizing:"border-box",color:T.text,fontFamily:"inherit",background:T.inputBg,...ex });
  const lbl={ fontSize:11,fontWeight:700,color:T.textSub,letterSpacing:0.4,textTransform:"uppercase",display:"block",marginBottom:4 };
  const barD=monthlyRevenue(payments);
  const cloudBadge = <span style={{ fontSize:9,fontWeight:700,padding:"2px 8px",borderRadius:10,background:"rgba(22,163,74,0.12)",color:C.green,display:"inline-flex",alignItems:"center",gap:3 }}>☁ Nube</span>;
  return (
    <div style={{ maxWidth:900 }}>
      <div style={{ display:"flex",alignItems:"flex-start",justifyContent:"space-between",marginBottom:20,flexWrap:"wrap",gap:12 }}>
        <SectionHeader icon="↗" title="Analytics" subtitle="Métricas clave del negocio — metas sincronizadas en la nube" T={T} badge={cloudBadge}/>
        <button onClick={()=>{setDraft(stats);setEditing(true);}} style={{ padding:"7px 14px",borderRadius:9,border:`1px solid ${T.border}`,background:T.surface,color:T.textSub,fontSize:12,fontWeight:600,cursor:"pointer",height:"fit-content" }}>✎ Editar</button>
      </div>
      {statsError&&<div style={{ background:"rgba(220,38,38,0.08)",border:"1px solid rgba(220,38,38,0.2)",borderRadius:12,padding:"12px 16px",marginBottom:16,fontSize:12,color:C.red }}>⚠ No se pudo conectar con la base de datos en la nube.</div>}
      {loadingStats&&<div style={{ background:T.surface,border:`1px solid ${T.border}`,borderRadius:12,padding:"12px 16px",marginBottom:14,fontSize:12,color:T.textMuted,textAlign:"center" }}>Cargando metas desde la nube...</div>}
      <div style={{ display:"grid",gridTemplateColumns:"1fr 1fr",gap:12,marginBottom:14 }}>
        <div style={{ background:T.surface,border:`1px solid ${T.border}`,borderRadius:14,padding:"16px 18px" }}><div style={{ fontSize:10,color:T.textSub,fontWeight:600,letterSpacing:0.5,textTransform:"uppercase",marginBottom:5 }}>Cobrado</div><div style={{ fontSize:26,fontWeight:900,color:C.green }}>${totalRevenue.toLocaleString()}</div></div>
        <div style={{ background:T.surface,border:`1px solid ${T.border}`,borderRadius:14,padding:"16px 18px" }}><div style={{ fontSize:10,color:T.textSub,fontWeight:600,letterSpacing:0.5,textTransform:"uppercase",marginBottom:5 }}>Pendiente</div><div style={{ fontSize:26,fontWeight:900,color:C.orange }}>${pendingValue.toLocaleString()}</div></div>
      </div>
      <div style={{ background:T.surface,border:`1px solid ${T.border}`,borderRadius:14,padding:"16px 18px",marginBottom:12 }}>
        <div style={{ fontWeight:700,fontSize:13,color:T.text,marginBottom:10 }}>Ingresos por mes</div><MiniBar data={barD} color={C.orange} T={T}/>
      </div>
      <div style={{ background:T.surface,border:`1px solid ${T.border}`,borderRadius:14,padding:"16px 18px",marginBottom:12 }}>
        <div style={{ display:"flex",justifyContent:"space-between",marginBottom:5 }}><span style={{ fontWeight:700,fontSize:13,color:T.text }}>Meta Mensual</span><span style={{ fontSize:12,fontWeight:700,color:goalPct>=100?C.green:C.orange }}>{goalPct}%</span></div>
        <div style={{ background:T.borderSub,borderRadius:8,height:8,overflow:"hidden" }}><div style={{ width:`${goalPct}%`,height:"100%",background:goalPct>=100?C.green:C.orange,borderRadius:8,transition:"width 0.6s" }}/></div>
      </div>
      <div style={{ display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(150px,1fr))",gap:10,marginBottom:12 }}>
        {[{label:"Ticket Prom.",val:`${stats.avgTicket.toLocaleString()}`,color:C.purple},{label:"Conversión",val:`${stats.convRate}%`,color:C.blue},{label:"Retención",val:`${stats.retention}%`,color:C.green}].map(m=>(
          <div key={m.label} style={{ background:T.surface,border:`1px solid ${T.border}`,borderRadius:11,padding:"12px 14px" }}><div style={{ fontSize:10,color:T.textMuted,fontWeight:600,letterSpacing:0.5,textTransform:"uppercase",marginBottom:3 }}>{m.label}</div><div style={{ fontSize:18,fontWeight:800,color:m.color }}>{m.val}</div></div>
        ))}
      </div>
      <div style={{ background:T.surface,border:`1px solid ${T.border}`,borderRadius:14,padding:"16px 18px" }}>
        <h3 style={{ fontSize:13,fontWeight:700,color:T.text,margin:"0 0 12px" }}>Por Estado</h3>
        {byStatus.map(s=><div key={s.label} style={{ marginBottom:10 }}><div style={{ display:"flex",justifyContent:"space-between",marginBottom:3 }}><span style={{ fontSize:12,color:T.textSub }}>{s.label}</span><span style={{ fontSize:12,fontWeight:700,color:T.text }}>{s.count} ({s.pct}%)</span></div><div style={{ background:T.borderSub,borderRadius:8,height:7,overflow:"hidden" }}><div style={{ width:`${s.pct}%`,height:"100%",background:s.color,borderRadius:8,transition:"width 0.6s" }}/></div></div>)}
      </div>
      {editing&&<Modal title="Editar Métricas" onClose={()=>setEditing(false)} T={T} width={440}>
        <div style={{ display:"grid",gridTemplateColumns:"1fr 1fr",gap:12,marginBottom:18 }}>
          {[{label:"Meta mensual (USD)",field:"monthlyGoal"},{label:"Ticket promedio",field:"avgTicket"},{label:"Conversión (%)",field:"convRate"},{label:"Retención (%)",field:"retention"}].map(f=><div key={f.field}><label htmlFor={`analytics-${f.field}`} style={lbl}>{f.label}</label><input id={`analytics-${f.field}`} type="number" value={draft[f.field]} onChange={e=>setDraft(d=>({...d,[f.field]:parseFloat(e.target.value)||0}))} style={inp()}/></div>)}
        </div>
        <div style={{ display:"flex",gap:10 }}><button onClick={()=>setEditing(false)} style={{ flex:1,padding:"10px 0",borderRadius:9,border:`1px solid ${T.border}`,background:T.surface,color:T.textSub,fontSize:13,fontWeight:600,cursor:"pointer" }}>Cancelar</button><button onClick={saveStats} disabled={savingStats} style={{ flex:2,padding:"10px 0",borderRadius:9,border:"none",background:C.orange,color:"#fff",fontSize:13,fontWeight:700,cursor:"pointer",opacity:savingStats?0.7:1 }}>{savingStats?"Guardando...":"Guardar →"}</button></div>
      </Modal>}
    </div>
  );
}

function ReportsPage({ payments, clients, T, dark }) {
  const [period,setPeriod]=useState("all"); const [generated,setGenerated]=useState(false);
  const filtered=period==="all"?payments:payments.filter(p=>{ if(!p.createdAt) return false; const m=new Date(p.createdAt).getMonth(); const now=new Date().getMonth(); return period==="month"?m===now:m>=now-2; });
  const total=filtered.reduce((s,p)=>s+(p.amount||0),0);
  const rows=[{label:"Total registros",val:filtered.length},{label:"Monto cartera",val:`$${total.toLocaleString()}`},{label:"Cobrado",val:`$${filtered.filter(p=>p.status==="paid").reduce((s,p)=>s+(p.amount||0),0).toLocaleString()}`},{label:"Pendiente",val:`$${filtered.filter(p=>p.status!=="paid").reduce((s,p)=>s+(p.amount||0),0).toLocaleString()}`},{label:"Clientes",val:clients.length},{label:"Ticket prom.",val:filtered.length>0?`$${Math.round(total/filtered.length).toLocaleString()}`:"—"}];
  return (
    <div style={{ maxWidth:860 }}>
      <div style={{ display:"flex",alignItems:"flex-start",justifyContent:"space-between",marginBottom:20,flexWrap:"wrap",gap:12 }}>
        <SectionHeader icon="📄" title="Reportes" subtitle="Genera resúmenes financieros por período y exporta en PDF o Excel" T={T}/>
        <div style={{ display:"flex",gap:8 }}>
          <select value={period} onChange={e=>{setPeriod(e.target.value);setGenerated(false);}} style={{ padding:"7px 10px",borderRadius:9,border:`1px solid ${T.border}`,fontSize:12,outline:"none",background:T.inputBg,color:T.text }}><option value="all">Todo</option><option value="month">Este mes</option><option value="quarter">Trimestre</option></select>
          <button onClick={()=>setGenerated(true)} style={{ padding:"7px 14px",borderRadius:9,border:"none",background:C.orange,color:"#fff",fontSize:12,fontWeight:700,cursor:"pointer" }}>📄 Generar</button>
        </div>
      </div>
      <div style={{ display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(140px,1fr))",gap:10,marginBottom:14 }}>
        {rows.map(r=><div key={r.label} style={{ background:T.surface,border:`1px solid ${T.border}`,borderRadius:11,padding:"12px 14px" }}><div style={{ fontSize:10,color:T.textMuted,fontWeight:700,letterSpacing:0.5,textTransform:"uppercase",marginBottom:3 }}>{r.label}</div><div style={{ fontSize:17,fontWeight:800,color:T.text }}>{r.val}</div></div>)}
      </div>
      {generated&&<div style={{ background:dark?"rgba(22,163,74,0.08)":"#F0FDF4",border:`1px solid ${dark?"rgba(22,163,74,0.25)":"#BBF7D0"}`,borderRadius:11,padding:"12px 16px" }}>
        <div style={{ fontWeight:700,color:C.green,marginBottom:4,fontSize:13 }}>✓ Reporte generado — {new Date().toLocaleDateString("es-DO")}</div>
        <div style={{ display:"flex",gap:8,marginTop:8 }}>
          <button onClick={()=>showToast("Exportación PDF próximamente","info")} style={{ padding:"6px 13px",borderRadius:8,border:"1px solid rgba(22,163,74,0.3)",background:"transparent",color:C.green,fontSize:11,fontWeight:700,cursor:"pointer" }}>📥 PDF</button>
          <button onClick={()=>showToast("Exportación Excel próximamente","info")} style={{ padding:"6px 13px",borderRadius:8,border:"1px solid rgba(22,163,74,0.3)",background:"transparent",color:C.green,fontSize:11,fontWeight:700,cursor:"pointer" }}>📊 Excel</button>
        </div>
      </div>}
    </div>
  );
}

function USDConverter({ dolar, T }) {
  const [usd,setUsd]=useState("");
  const dop=usd?(parseFloat(usd)*parseFloat(dolar.venta)).toFixed(2):"";
  return <div style={{ display:"flex",alignItems:"center",gap:8 }}><input value={usd} onChange={e=>setUsd(e.target.value)} type="number" placeholder="USD" style={{ flex:1,padding:"8px 10px",borderRadius:8,border:`1px solid ${T.border}`,fontSize:13,outline:"none",background:T.inputBg,color:T.text }}/><span style={{ color:T.textMuted,fontSize:14,flexShrink:0 }}>→</span><input value={dop?`RD$${parseFloat(dop).toLocaleString()}`:"RD$0"} readOnly style={{ flex:1,padding:"8px 10px",borderRadius:8,border:`1px solid ${T.border}`,fontSize:12,outline:"none",background:T.borderSub,color:T.text,fontFamily:"monospace",fontWeight:700 }}/></div>;
}

// Evaluador de expresiones aritméticas simple y seguro (reemplaza Function()/eval).
// Solo entiende dígitos, ".", "+", "-", "*", "/", "%" y paréntesis — nunca ejecuta código.
function evalCalcExpr(exprRaw) {
  const expr = String(exprRaw).replace(/×/g,"*").replace(/÷/g,"/");
  let i = 0;
  const peek = () => expr[i];
  const parseNumber = () => {
    const start = i;
    if (expr[i]==="+" || expr[i]==="-") i++;
    const digitsStart = i;
    while (i<expr.length && /[0-9.]/.test(expr[i])) i++;
    if (i===digitsStart) throw new Error("Número inválido");
    return parseFloat(expr.slice(start,i));
  };
  const parseFactor = () => {
    if (peek()==="(") { i++; const v=parseExpr(); if (expr[i++]!==")") throw new Error("Falta )"); return v; }
    return parseNumber();
  };
  const parseTerm = () => {
    let v = parseFactor();
    while (peek()==="*" || peek()==="/" || peek()==="%") {
      const op = expr[i++]; const rhs = parseFactor();
      v = op==="*" ? v*rhs : op==="/" ? v/rhs : v%rhs;
    }
    return v;
  };
  function parseExpr() {
    let v = parseTerm();
    while (peek()==="+" || peek()==="-") {
      const op = expr[i++]; const rhs = parseTerm();
      v = op==="+" ? v+rhs : v-rhs;
    }
    return v;
  }
  if (!expr.trim()) throw new Error("Expresión vacía");
  const result = parseExpr();
  if (i!==expr.length) throw new Error("Expresión inválida");
  if (typeof result!=="number" || !isFinite(result)) throw new Error("Resultado inválido");
  return result;
}

function ToolsPage({ T, dark }) {
  const [calc,setCalc]=useState(""); const [expr,setExpr]=useState(""); const [result,setResult]=useState("");
  const [dolar,setDolar]=useState({ compra:"59.80",venta:"60.40",ts:null,loading:true });
  const [ic,setIc]=useState({ price:"",freight:"",insurance:"",engine:"1" }); const [ir,setIr]=useState(null);
  useEffect(()=>{
    const fetch2=async()=>{ try{ const res=await fetch("https://api.frankfurter.app/latest?from=USD&to=DOP"); const d=await res.json(); const rate=d.rates?.DOP; if(rate) setDolar({ compra:(rate-0.50).toFixed(2),venta:(rate+0.30).toFixed(2),ts:new Date().toLocaleTimeString("es-DO"),loading:false }); else throw new Error(); }catch{ setDolar(d=>({...d,loading:false,ts:new Date().toLocaleTimeString("es-DO")})); } };
    fetch2(); const iv=setInterval(fetch2,300000); return()=>clearInterval(iv);
  },[]);
  const press=(v)=>{
    if(v==="C"){ setCalc(""); setExpr(""); setResult(""); return; }
    if(v==="="){ try{ const r=evalCalcExpr(calc); setExpr(calc+" ="); setResult(String(parseFloat(r.toFixed(8)))); setCalc(String(parseFloat(r.toFixed(8)))); }catch{ setResult("Error"); setCalc(""); } return; }
    if(v==="⌫"){ setCalc(c=>c.slice(0,-1)); return; }
    setCalc(c=>(result&&!["÷","×","+","-","%"].includes(v)?v:c+v)); if(result&&!["÷","×","+","-","%"].includes(v)) setResult("");
  };
  const BTNS=[["C","⌫","%","÷"],["7","8","9","×"],["4","5","6","-"],["1","2","3","+"],["+/-","0",".","="]];
  const calcImport=()=>{ const price=parseFloat(ic.price)||0; const freight=parseFloat(ic.freight)||1200; const ins=parseFloat(ic.insurance)||150; if(!price){showToast("Ingresa el precio");return;} const cif=price+freight+ins; const ar=cif*0.20; const itbis=(cif+ar)*0.18; const sp=[0.08,0.16,0.20,0.00][parseInt(ic.engine)||1]; const sel=(cif+ar)*sp; const placa=(cif+ar+itbis+sel)*0.03; const otros=500; const total=cif+ar+itbis+sel+placa+otros; setIr({cif,ar,itbis,sel,placa,otros,total,m20:total*1.20,m25:total*1.25}); };
  const inp=(ex={})=>({ width:"100%",padding:"9px 12px",borderRadius:9,border:`1px solid ${T.border}`,fontSize:13,outline:"none",boxSizing:"border-box",color:T.text,fontFamily:"inherit",background:T.inputBg,...ex });
  const lbl={ fontSize:10,fontWeight:700,color:T.textSub,letterSpacing:0.5,textTransform:"uppercase",display:"block",marginBottom:4 };
  const bBtn=(v)=>{ const isOp=["÷","×","+","-","="].includes(v); const isSp=["C","⌫","%"].includes(v); return <button key={v} onClick={()=>press(v)} style={{ padding:"13px 0",borderRadius:10,border:`1px solid ${T.border}`,background:v==="="?C.orange:isOp?"rgba(249,103,22,0.15)":isSp?T.borderSub:T.surface,color:v==="="?"#fff":isOp?C.orange:T.text,fontSize:17,fontWeight:600,cursor:"pointer" }} onMouseEnter={e=>e.currentTarget.style.opacity="0.8"} onMouseLeave={e=>e.currentTarget.style.opacity="1"}>{v}</button>; };
  return (
    <div style={{ maxWidth:900 }}>
      <SectionHeader icon="🔧" title="Herramientas" subtitle="Calculadora, precio del dólar en tiempo real y calculadora de importación RD" T={T}/>
      <div style={{ display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(280px,1fr))",gap:16 }}>
        <div style={{ background:T.surface,border:`1px solid ${T.border}`,borderRadius:16,overflow:"hidden" }}>
          <div style={{ padding:"11px 15px",borderBottom:`1px solid ${T.border}`,display:"flex",alignItems:"center",gap:8 }}><span>🔢</span><span style={{ fontWeight:700,fontSize:13,color:T.text }}>Calculadora</span></div>
          <div style={{ padding:"14px" }}>
            <div style={{ background:T.borderSub,borderRadius:10,padding:"10px 14px",marginBottom:10,minHeight:66,textAlign:"right" }}>
              <div style={{ fontSize:11,color:T.textMuted,minHeight:14 }}>{expr}</div>
              <div style={{ fontSize:result?26:18,fontWeight:800,color:result?C.orange:T.text,fontFamily:"monospace",wordBreak:"break-all" }}>{result||calc||"0"}</div>
            </div>
            <div style={{ display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:6 }}>{BTNS.flat().map(v=>bBtn(v))}</div>
          </div>
        </div>
        <div style={{ background:T.surface,border:`1px solid ${T.border}`,borderRadius:16,overflow:"hidden" }}>
          <div style={{ padding:"11px 15px",borderBottom:`1px solid ${T.border}`,display:"flex",alignItems:"center",justifyContent:"space-between" }}>
            <div style={{ display:"flex",alignItems:"center",gap:8 }}><span>💱</span><span style={{ fontWeight:700,fontSize:13,color:T.text }}>Dólar hoy</span></div>
            <span style={{ fontSize:10,color:T.textMuted }}>{dolar.ts||"..."}</span>
          </div>
          <div style={{ padding:"18px 15px" }}>
            {dolar.loading
              ? <div style={{ textAlign:"center",padding:"20px",color:T.textMuted,fontSize:13 }}>Consultando tasa...</div>
              : <>
                <div style={{ display:"grid",gridTemplateColumns:"1fr 1fr",gap:10,marginBottom:14 }}>
                  <div style={{ background:"rgba(22,163,74,0.1)",borderRadius:11,padding:"14px",textAlign:"center" }}><div style={{ fontSize:10,fontWeight:700,color:C.green,textTransform:"uppercase",marginBottom:5 }}>Compra</div><div style={{ fontSize:26,fontWeight:900,color:C.green }}>RD${dolar.compra}</div><div style={{ fontSize:10,color:T.textMuted,marginTop:3 }}>por 1 USD</div></div>
                  <div style={{ background:"rgba(220,38,38,0.1)",borderRadius:11,padding:"14px",textAlign:"center" }}><div style={{ fontSize:10,fontWeight:700,color:C.red,textTransform:"uppercase",marginBottom:5 }}>Venta</div><div style={{ fontSize:26,fontWeight:900,color:C.red }}>RD${dolar.venta}</div><div style={{ fontSize:10,color:T.textMuted,marginTop:3 }}>por 1 USD</div></div>
                </div>
                <div style={{ background:T.borderSub,borderRadius:10,padding:"11px 12px",marginBottom:12 }}>
                  <div style={{ fontSize:11,fontWeight:700,color:T.textSub,marginBottom:8 }}>Convertir USD → DOP</div>
                  <USDConverter dolar={dolar} T={T}/>
                </div>
                <div style={{ fontSize:10,color:T.textMuted,textAlign:"center" }}>Frankfurt API · Actualiza diario</div>
              </>}
          </div>
        </div>
      </div>
      <div style={{ background:T.surface,border:`1px solid ${T.border}`,borderRadius:16,marginTop:14,overflow:"hidden" }}>
        <div style={{ padding:"11px 15px",borderBottom:`1px solid ${T.border}`,display:"flex",alignItems:"center",gap:8 }}><span>🚗</span><span style={{ fontWeight:700,fontSize:13,color:T.text }}>Calculadora de Importación RD</span></div>
        <div style={{ padding:"16px 15px" }}>
          <div style={{ display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(145px,1fr))",gap:10,marginBottom:12 }}>
            <div><label htmlFor="importcalc-price" style={lbl}>Precio compra (USD)</label><input id="importcalc-price" type="number" value={ic.price} onChange={e=>setIc(c=>({...c,price:e.target.value}))} placeholder="12000" style={inp()}/></div>
            <div><label htmlFor="importcalc-freight" style={lbl}>Flete marítimo</label><input id="importcalc-freight" type="number" value={ic.freight} onChange={e=>setIc(c=>({...c,freight:e.target.value}))} placeholder="1200" style={inp()}/></div>
            <div><label htmlFor="importcalc-insurance" style={lbl}>Seguro</label><input id="importcalc-insurance" type="number" value={ic.insurance} onChange={e=>setIc(c=>({...c,insurance:e.target.value}))} placeholder="150" style={inp()}/></div>
            <div><label htmlFor="importcalc-engine" style={lbl}>Motor</label><select id="importcalc-engine" value={ic.engine} onChange={e=>setIc(c=>({...c,engine:e.target.value}))} style={inp()}><option value="0">&lt;1,600cc (8%)</option><option value="1">1,600-2,000cc (16%)</option><option value="2">&gt;2,000cc (20%)</option><option value="3">Eléctrico (0%)</option></select></div>
          </div>
          <button onClick={calcImport} style={{ padding:"9px 20px",borderRadius:9,border:"none",background:C.orange,color:"#fff",fontSize:13,fontWeight:700,cursor:"pointer" }}>Calcular →</button>
          {ir&&<div style={{ marginTop:14,background:T.borderSub,borderRadius:11,padding:"14px" }}>
            {[["Valor CIF",ir.cif],["Arancel 20%",ir.ar],["ITBIS 18%",ir.itbis],["Selectivo",ir.sel],["Primera placa 3%",ir.placa],["Gastos locales",ir.otros]].map(([l,v])=><div key={l} style={{ display:"flex",justifyContent:"space-between",padding:"4px 0",borderBottom:`1px solid ${T.border}` }}><span style={{ fontSize:12,color:T.textSub }}>{l}</span><span style={{ fontSize:12,fontWeight:600,color:T.text }}>${Math.round(v).toLocaleString()}</span></div>)}
            <div style={{ display:"flex",justifyContent:"space-between",padding:"9px 0 4px",borderTop:`2px solid ${T.border}`,marginTop:4 }}><span style={{ fontSize:14,fontWeight:800,color:T.text }}>Costo Total</span><span style={{ fontSize:15,fontWeight:900,color:C.orange }}>${Math.round(ir.total).toLocaleString()}</span></div>
            <div style={{ display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,marginTop:10 }}>
              <div style={{ background:"rgba(22,163,74,0.1)",borderRadius:9,padding:"9px 11px" }}><div style={{ fontSize:10,color:C.green,fontWeight:700 }}>VENTA 20%</div><div style={{ fontSize:15,fontWeight:900,color:C.green }}>${Math.round(ir.m20).toLocaleString()}</div></div>
              <div style={{ background:"rgba(37,99,235,0.1)",borderRadius:9,padding:"9px 11px" }}><div style={{ fontSize:10,color:C.blue,fontWeight:700 }}>VENTA 25%</div><div style={{ fontSize:15,fontWeight:900,color:C.blue }}>${Math.round(ir.m25).toLocaleString()}</div></div>
            </div>
          </div>}
        </div>
      </div>
    </div>
  );
}

// ── Drive Now AI — Coming Soon ──────────────────────────────────────────────
function AIPage({ T, dark }) {
  return (
    <div style={{ maxWidth:640,minHeight:"60vh",display:"flex",alignItems:"center",justifyContent:"center" }}>
      <div style={{ textAlign:"center",padding:"40px 20px" }}>
        <div style={{ width:76,height:76,borderRadius:22,background:`linear-gradient(135deg,${C.orange},#FF8C42)`,display:"flex",alignItems:"center",justifyContent:"center",fontSize:34,margin:"0 auto 22px",boxShadow:"0 12px 32px rgba(249,103,22,0.35)",animation:"aiPulse 2.4s ease-in-out infinite" }}>✦</div>
        <span style={{ display:"inline-block",fontSize:10,fontWeight:800,letterSpacing:1.2,textTransform:"uppercase",color:C.orange,background:"rgba(249,103,22,0.12)",padding:"5px 14px",borderRadius:20,marginBottom:16 }}>Próximamente</span>
        <h1 style={{ fontSize:26,fontWeight:900,color:T.text,margin:"0 0 12px",letterSpacing:-0.5 }}>Drive Now AI</h1>
        <p style={{ fontSize:14,color:T.textSub,lineHeight:1.7,maxWidth:440,margin:"0 auto 6px" }}>Estamos desarrollando una nueva generación de inteligencia artificial especializada para empresas de importación y logística.</p>
        <p style={{ fontSize:14,color:T.textSub,lineHeight:1.7,maxWidth:440,margin:"0 auto 28px" }}>Muy pronto estará disponible mediante una actualización.</p>
        <div style={{ display:"flex",gap:8,justifyContent:"center" }}>
          {[0,1,2].map(i=><span key={i} style={{ width:7,height:7,borderRadius:"50%",background:C.orange,opacity:0.35,animation:`aiDot 1.4s ease-in-out ${i*0.2}s infinite` }}/>)}
        </div>
      </div>
    </div>
  );
}

function IntegrationModal({ service, onClose, onConnect, T }) {
  const [email,setEmail]=useState(""); const [step,setStep]=useState(1);
  const isSheets=service==="Google Sheets";
  const connect=()=>{ if(!email){showToast("Email requerido");return;} setStep(2); setTimeout(()=>{onConnect(service);onClose();},1800); };
  const inp={ width:"100%",padding:"10px 12px",borderRadius:9,border:`1px solid ${T.border}`,fontSize:13,outline:"none",boxSizing:"border-box",color:T.text,fontFamily:"inherit",background:T.inputBg };
  const lbl={ fontSize:11,fontWeight:700,color:T.textSub,letterSpacing:0.4,textTransform:"uppercase",display:"block",marginBottom:5 };
  if(step===2) return <Modal title={`Conectando ${service}...`} onClose={onClose} T={T}><div style={{ textAlign:"center",padding:"20px 0" }}><div style={{ fontSize:40,marginBottom:12 }}>{isSheets?"📊":"📅"}</div><div style={{ fontWeight:700,color:T.text,marginBottom:12 }}>Verificando...</div><div style={{ height:5,background:T.border,borderRadius:4,overflow:"hidden" }}><div style={{ height:"100%",background:isSheets?C.green:C.blue,borderRadius:4,animation:"progress 1.6s ease forwards" }}/></div></div></Modal>;
  return (
    <Modal title={`Conectar ${service}`} onClose={onClose} T={T} width={420}>
      <div style={{ textAlign:"center",marginBottom:18 }}>
        <div style={{ width:52,height:52,borderRadius:14,background:(isSheets?C.green:C.blue)+"18",display:"flex",alignItems:"center",justifyContent:"center",fontSize:24,margin:"0 auto 12px" }}>{isSheets?"📊":"📅"}</div>
        <p style={{ fontSize:12,color:T.textSub,margin:0,lineHeight:1.5 }}>{isSheets?"Sincroniza tus pagos automáticamente con Google Sheets.":"Recibe recordatorios automáticos en tu Google Calendar."}</p>
      </div>
      <div style={{ marginBottom:20 }}><label htmlFor="integration-email" style={lbl}>Correo de Google *</label><input id="integration-email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="tu@gmail.com" style={inp} onFocus={e=>e.target.style.borderColor=C.orange} onBlur={e=>e.target.style.borderColor=T.border}/></div>
      <div style={{ display:"flex",gap:10 }}><button onClick={onClose} style={{ flex:1,padding:"10px 0",borderRadius:9,border:`1px solid ${T.border}`,background:T.surface,color:T.textSub,fontSize:13,fontWeight:600,cursor:"pointer" }}>Cancelar</button><button onClick={connect} style={{ flex:2,padding:"10px 0",borderRadius:9,border:"none",background:isSheets?C.green:C.blue,color:"#fff",fontSize:13,fontWeight:700,cursor:"pointer" }}>Conectar →</button></div>
    </Modal>
  );
}

function SettingsPage({ connections, onConnectClick, T, dark, toggleTheme, session, onLogout }) {
  const integrations=[{name:"Google Sheets",desc:"Sincroniza pagos automáticamente",icon:"📊",color:C.green,key:"sheets",soon:true},{name:"Google Calendar",desc:"Recordatorios automáticos por pago",icon:"📅",color:C.blue,key:"calendar",soon:true},{name:"WhatsApp API",desc:"Notificaciones automáticas a clientes",icon:"💬",color:C.green,key:"whatsapp",soon:true}];
  const [confirmLogout,setConfirmLogout]=useState(false);
  return (
    <div style={{ maxWidth:700,margin:"0 auto" }}>
      <SectionHeader icon="⚙" title="Settings" subtitle="Configura integraciones, tema y preferencias del sistema" T={T}/>
      <div style={{ background:T.surface,border:`1px solid ${T.border}`,borderRadius:14,padding:"14px 18px",marginBottom:12,display:"flex",alignItems:"center",justifyContent:"space-between" }}>
        <div><div style={{ fontWeight:600,fontSize:13,color:T.text }}>Modo {dark?"Oscuro 🌙":"Claro ☀️"}</div><div style={{ fontSize:11,color:T.textSub }}>Se guarda en este navegador</div></div>
        <button onClick={toggleTheme} style={{ width:50,height:27,borderRadius:14,border:"none",background:dark?C.orange:"rgba(0,0,0,0.1)",cursor:"pointer",position:"relative",transition:"background 0.3s" }}><span style={{ position:"absolute",top:2,left:dark?25:2,width:23,height:23,borderRadius:"50%",background:"#fff",transition:"left 0.3s",display:"flex",alignItems:"center",justifyContent:"center",fontSize:11 }}>{dark?"🌙":"☀️"}</span></button>
      </div>
      <div style={{ background:T.surface,border:`1px solid ${T.border}`,borderRadius:14,overflow:"hidden",marginBottom:12 }}>
        <div style={{ padding:"12px 18px",borderBottom:`1px solid ${T.border}` }}><h3 style={{ margin:0,fontSize:13,fontWeight:700,color:T.text }}>Integraciones</h3></div>
        {integrations.map((int,i)=>{ const connected=connections[int.key]; return (
          <div key={i} style={{ display:"flex",alignItems:"center",gap:11,padding:"13px 18px",borderBottom:i<integrations.length-1?`1px solid ${T.borderSub}`:"none",flexWrap:"wrap" }}>
            <div style={{ width:38,height:38,borderRadius:10,background:int.color+"18",display:"flex",alignItems:"center",justifyContent:"center",fontSize:17,flexShrink:0 }}>{int.icon}</div>
            <div style={{ flex:1,minWidth:110 }}><div style={{ fontWeight:600,fontSize:13,color:T.text }}>{int.name}</div><div style={{ fontSize:11,color:T.textSub }}>{int.desc}</div></div>
            {int.soon?<span style={{ fontSize:10,color:T.textMuted,background:T.borderSub,padding:"3px 9px",borderRadius:20,fontWeight:600 }}>PRÓXIMO</span>
            :connected?<div style={{ display:"flex",alignItems:"center",gap:7 }}><span style={{ fontSize:11,fontWeight:700,color:C.green }}>✓ Conectado</span><button onClick={()=>onConnectClick(int.name,true)} style={{ padding:"4px 9px",borderRadius:7,border:`1px solid ${T.border}`,background:T.surface,color:T.textMuted,fontSize:10,cursor:"pointer" }}>Desconectar</button></div>
            :<button onClick={()=>onConnectClick(int.name)} style={{ padding:"6px 14px",borderRadius:8,border:"none",background:int.color,color:"#fff",fontSize:11,fontWeight:700,cursor:"pointer" }}>Conectar →</button>}
          </div>
        ); })}
      </div>
      {session?.role==="zyra"&&<div style={{ background:T.surface,border:`1px solid ${C.purple}66`,borderRadius:14,overflow:"hidden",marginBottom:12 }}>
        <div style={{ padding:"12px 18px",borderBottom:`1px solid ${T.border}`,display:"flex",alignItems:"center",gap:8 }}>
          <span style={{ fontSize:9,fontWeight:800,color:C.purple,background:C.purple+"18",padding:"3px 9px",borderRadius:20,letterSpacing:0.6,textTransform:"uppercase" }}>Dev Only</span>
          <h3 style={{ margin:0,fontSize:13,fontWeight:700,color:T.text }}>Configuración Técnica</h3>
        </div>
        <div style={{ padding:"14px 18px" }}>
          {[
            {label:"Webhook n8n (Payments)", val:N8N_WEBHOOK_URL},
            {label:"Supabase URL", val:SUPABASE_URL||"No configurado"},
            {label:"Supabase Anon Key", val: SUPABASE_ANON_KEY ? SUPABASE_ANON_KEY.slice(0,28)+"..." : "No configurado"},
            {label:"WhatsApp de soporte", val:"+"+SUPPORT_WHATSAPP},
          ].map(r=>(
            <div key={r.label} style={{ marginBottom:10 }}>
              <div style={{ fontSize:10,fontWeight:700,color:T.textMuted,letterSpacing:0.5,textTransform:"uppercase",marginBottom:3 }}>{r.label}</div>
              <div style={{ fontSize:11,color:T.text,fontFamily:"monospace",background:T.borderSub,padding:"7px 10px",borderRadius:7,wordBreak:"break-all" }}>{r.val}</div>
            </div>
          ))}
        </div>
      </div>}
      <div style={{ background:T.surface,border:`1px solid ${T.border}`,borderRadius:14,padding:"14px 18px",marginBottom:12 }}>
        <h3 style={{ fontSize:13,fontWeight:700,color:T.text,margin:"0 0 10px" }}>Estado</h3>
        <div style={{ display:"grid",gridTemplateColumns:"1fr 1fr",gap:8 }}>
          {[{label:"Versión",val:"v4.2"},{label:"Usuario",val:session?.name},{label:"Rol",val:ROLES[session?.role]?.label},{label:"Sheets",val:connections.sheets?"✓ ON":"OFF"},{label:"Calendar",val:connections.calendar?"✓ ON":"OFF"},{label:"Tema",val:dark?"Oscuro":"Claro"}].map(r=><div key={r.label} style={{ background:T.borderSub,borderRadius:8,padding:"8px 11px" }}><div style={{ fontSize:10,color:T.textMuted,fontWeight:700,letterSpacing:0.5,textTransform:"uppercase" }}>{r.label}</div><div style={{ fontSize:12,fontWeight:600,color:T.text,marginTop:2 }}>{r.val}</div></div>)}
        </div>
      </div>
      <div style={{ background:T.surface,border:`1px solid rgba(220,38,38,0.25)`,borderRadius:14,overflow:"hidden" }}>
        <div style={{ padding:"12px 18px",borderBottom:"1px solid rgba(220,38,38,0.15)" }}><h3 style={{ margin:0,fontSize:13,fontWeight:700,color:C.red }}>Sesión</h3></div>
        <div style={{ padding:"14px 18px" }}>
          {!confirmLogout
            ? <button onClick={()=>setConfirmLogout(true)} style={{ display:"flex",alignItems:"center",gap:10,padding:"10px 14px",borderRadius:10,border:"1px solid rgba(220,38,38,0.25)",background:"rgba(220,38,38,0.06)",color:C.red,fontSize:13,fontWeight:700,cursor:"pointer",width:"100%" }}>⏻ Cerrar sesión</button>
            : <div style={{ display:"flex",gap:10,alignItems:"center",flexWrap:"wrap" }}>
                <span style={{ fontSize:12,color:T.textSub,flex:1,minWidth:160 }}>¿Confirmas que quieres cerrar sesión?</span>
                <button onClick={()=>setConfirmLogout(false)} style={{ padding:"8px 14px",borderRadius:9,border:`1px solid ${T.border}`,background:T.surface,color:T.textSub,fontSize:12,fontWeight:600,cursor:"pointer" }}>Cancelar</button>
                <button onClick={onLogout} style={{ padding:"8px 16px",borderRadius:9,border:"none",background:C.red,color:"#fff",fontSize:12,fontWeight:700,cursor:"pointer" }}>Sí, cerrar sesión</button>
              </div>}
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const { dark,toggle:toggleTheme,T } = useTheme();
  const bp = useBreakpoint();
  const isMobile = bp==="mobile";
  const [session,setSession]=useLocalState("dn_session",null);
  const [showWelcome,setShowWelcome]=useState(true);
  const [active,setActive]=useState("dashboard");
  const [collapsed,setCollapsed]=useState(isMobile);
  const { data:payments, insert:insertPayment, update:updatePayment, remove:removePayment, loading:loadingPayments, error:paymentsError } = useSupabaseTable("payments", INIT_PAYMENTS);
  const { data:clients, insert:insertClient, update:updateClient, remove:removeClient, loading:loadingClients, error:clientsError } = useSupabaseTable("clients", INIT_CLIENTS);
  const { data:notes, insert:insertNote, update:updateNote, remove:removeNote, loading:loadingNotes, error:notesError } = useSupabaseTable("notes", INIT_NOTES);
  const { data:vehicles, insert:insertVehicle, update:updateVehicle, remove:removeVehicle, loading:loadingVehicles, error:vehiclesError } = useSupabaseTable("vehicles", []);
  const [openVehicleId,setOpenVehicleId]=useState(null);
  useEffect(()=>{ if(active!=="inventory") setOpenVehicleId(null); },[active]);
  const [connections,setConnections]=useLocalState("dn_connections",{sheets:false,calendar:false});
  const [connectModal,setConnectModal]=useState(null);
  const toasts=useToastHost();

  useEffect(()=>{ if(isMobile) setCollapsed(true); },[isMobile]);

  // Si Google acaba de redirigir de vuelta con un token en la URL, lo procesa una sola vez.
  useEffect(()=>{
    if(!SUPABASE_CONFIGURED) return;
    const oauth = parseOAuthCallback();
    if(!oauth) return;
    (async()=>{
      try {
        const user = await sbAuthVerify(oauth.access_token);
        setSession(sessionFromSbUser({ access_token:oauth.access_token, refresh_token:oauth.refresh_token, user }));
      } catch { showToast("No se pudo completar el inicio de sesión con Google."); }
      finally { window.history.replaceState(null, "", window.location.pathname); }
    })();
  },[]);

  // Aplica el token de la sesión guardada a sbFetch, y valida que siga vigente
  // (los access tokens de Supabase expiran; si ya no es válido, se cierra sesión).
  useEffect(()=>{
    if(!session) { setAuthToken(null); return; }
    setAuthToken(session.accessToken);
    if(SUPABASE_CONFIGURED && session.accessToken){
      sbAuthVerify(session.accessToken).catch(()=>{ setAuthToken(null); setSession(null); });
    }
  },[session?.accessToken]);

  const handleLogin=u=>setSession(u);
  const handleLogout=()=>{ if(SUPABASE_CONFIGURED&&session?.accessToken) sbAuthSignOut(session.accessToken); setAuthToken(null); setSession(null); setActive("dashboard"); };
  const handleConnectClick=(service,disconnect=false)=>{ if(disconnect){ const k=service==="Google Sheets"?"sheets":"calendar"; setConnections(prev=>({...prev,[k]:false})); }else{ setConnectModal(service); } };
  const handleConnected=service=>{ const k=service==="Google Sheets"?"sheets":"calendar"; setConnections(prev=>({...prev,[k]:true})); };

  const role=session?.role||"empleado";
  const allowed=ROLES[role]?.perms||[];
  const safeActive=allowed.includes(active)?active:"dashboard";

  if(!session){
    if(showWelcome) return <WelcomePage onEnter={()=>setShowWelcome(false)}/>;
    return <LoginPage onLogin={handleLogin} T={T} dark={dark} toggleTheme={toggleTheme} onBack={()=>setShowWelcome(true)}/>;
  }

  const pp={ T, dark, session };
  const page=()=>{ switch(safeActive){
    case"dashboard": return <DashboardPage payments={payments} clients={clients} setActive={setActive} {...pp}/>;
    case"payments":  return <PaymentPage payments={payments} insertPayment={insertPayment} updatePayment={updatePayment} removePayment={removePayment} loadingPayments={loadingPayments} paymentsError={paymentsError} {...pp}/>;
    case"checklist": return <ChecklistPage {...pp}/>;
    case"calendar":  return <CalendarPage payments={payments} connections={connections} onConnectClick={handleConnectClick} {...pp}/>;
    case"notes":     return <NotesPage notes={notes} insertNote={insertNote} updateNote={updateNote} removeNote={removeNote} loadingNotes={loadingNotes} notesError={notesError} T={T} dark={dark}/>;
    case"clients":   return <ClientsPage clients={clients} insertClient={insertClient} updateClient={updateClient} removeClient={removeClient} loadingClients={loadingClients} clientsError={clientsError} payments={payments} {...pp}/>;
    case"inventory": return openVehicleId
      ? <VehicleDetailPage vehicleId={openVehicleId} vehicles={vehicles} updateVehicle={updateVehicle} onBack={()=>setOpenVehicleId(null)} {...pp}/>
      : <InventoryPage vehicles={vehicles} insertVehicle={insertVehicle} updateVehicle={updateVehicle} removeVehicle={removeVehicle} loadingVehicles={loadingVehicles} vehiclesError={vehiclesError} onOpenVehicle={setOpenVehicleId} {...pp}/>;
    case"analytics": return <AnalyticsPage payments={payments} {...pp}/>;
    case"reports":   return <ReportsPage payments={payments} clients={clients} {...pp}/>;
    case"tools":     return <ToolsPage {...pp}/>;
    case"ai":        return <AIPage {...pp}/>;
    case"settings":  return <SettingsPage connections={connections} onConnectClick={handleConnectClick} toggleTheme={toggleTheme} onLogout={handleLogout} {...pp}/>;
    default:         return <DashboardPage payments={payments} clients={clients} setActive={setActive} {...pp}/>;
  }};

  return (
    <div style={{ display:"flex",minHeight:"100vh",background:T.bg,fontFamily:"'DM Sans',-apple-system,BlinkMacSystemFont,sans-serif",transition:"background 0.3s" }}>
      <Sidebar active={safeActive} setActive={setActive} collapsed={collapsed} setCollapsed={setCollapsed} connections={connections} T={T} dark={dark} toggleTheme={toggleTheme} bp={bp} session={session} onLogout={handleLogout}/>
      <div style={{ flex:1,display:"flex",flexDirection:"column",minWidth:0,overflow:"hidden" }}>
        {isMobile&&<MobileTopBar setCollapsed={setCollapsed} T={T} dark={dark} toggleTheme={toggleTheme} active={safeActive}/>}
        <main style={{ flex:1,padding:isMobile?"14px":bp==="tablet"?"22px 26px":"30px 38px",overflowY:"auto" }}>
          <div key={safeActive} style={{ animation:"fadeIn 0.2s ease" }}>{page()}</div>
        </main>
      </div>
      {connectModal&&<IntegrationModal service={connectModal} onClose={()=>setConnectModal(null)} onConnect={handleConnected} T={T}/>}
      <ToastHost toasts={toasts}/>
      <style>{`
        @keyframes fadeIn{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}
        @keyframes progress{from{width:0}to{width:100%}}
        @keyframes bounce{0%,80%,100%{transform:scale(0)}40%{transform:scale(1)}}
        @keyframes aiPulse{0%,100%{transform:scale(1);box-shadow:0 12px 32px rgba(249,103,22,0.35)}50%{transform:scale(1.05);box-shadow:0 16px 40px rgba(249,103,22,0.5)}}
        @keyframes aiDot{0%,60%,100%{opacity:0.35;transform:scale(1)}30%{opacity:1;transform:scale(1.3)}}
        *{box-sizing:border-box;margin:0;padding:0;}
        ::-webkit-scrollbar{width:4px;height:4px;}
        ::-webkit-scrollbar-track{background:transparent;}
        ::-webkit-scrollbar-thumb{background:${dark?"#374151":"#D1D5DB"};border-radius:10px;}
        select{-webkit-appearance:none;appearance:none;}
      `}</style>
    </div>
  );
}
