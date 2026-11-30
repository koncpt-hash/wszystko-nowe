import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase, configured } from "./supabase";
import Login from "./Login";
import Atlas from "./Atlas";
import { DEMO } from "./data";

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  // KA-L3: sesja z adresem spoza allowed_users nie dostaje widoku danych.
  const [access, setAccess] = useState<"checking" | "ok" | "denied">("checking");

  useEffect(() => {
    if (!session) { setAccess("checking"); return; }
    let alive = true;
    supabase.rpc("is_allowed").then(({ data, error }) => {
      if (!alive) return;
      // Błąd sieci nie wylogowuje: offline aplikacja ma działać na zapisanych danych.
      setAccess(error || data ? "ok" : "denied");
    });
    return () => { alive = false; };
  }, [session?.user.id]);

  useEffect(() => {
    if (!configured) { setReady(true); return; }
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  if (DEMO) return <Atlas />;
  if (!configured) {
    return (
      <main className="wn-app center">
        <div className="wn-stack" style={{ maxWidth: 420 }}>
          <span className="title-m">Wszystko nowe</span>
          <p className="wn-muted">Brakuje kluczy Supabase. Uzupełnij VITE_SUPABASE_URL i VITE_SUPABASE_ANON_KEY (instrukcja w docs/SETUP.md).</p>
        </div>
      </main>
    );
  }
  if (!ready) return <main className="wn-app center"><p className="wn-muted">Ładuję…</p></main>;
  if (!session) return <Login />;
  if (access === "checking") return <main className="wn-app center"><p className="wn-muted">Ładuję…</p></main>;
  if (access === "denied") {
    return (
      <main className="wn-app center">
        <div className="wn-stack" style={{ justifyItems: "center" }}>
          <p className="err" role="alert">Ten adres nie ma dostępu</p>
          <button className="wn-btn secondary" onClick={() => supabase.auth.signOut()}>Wyloguj</button>
        </div>
      </main>
    );
  }
  return <Atlas />;
}
