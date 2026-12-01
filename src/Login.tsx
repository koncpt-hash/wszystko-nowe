import { useState, type FormEvent } from "react";
import { supabase } from "./supabase";
import Logo from "./Logo";

// Logowanie kodem z maila (SPEC: Logowanie, KA-L1–L3).
// Kod zamiast linku: aplikacja z ikony na iPhonie ma osobną pamięć od Safari,
// a kod wpisuje się w tym samym oknie, więc działa w obu miejscach.

type Step = "email" | "code";
type Msg = { kind: "err" | "info"; text: string; resend?: boolean } | null;

const NO_ACCESS = "Ten adres nie ma dostępu";
const BAD_CODE = "Kod jest nieprawidłowy lub wygasł";

function sendErrorText(message: string) {
  // Supabase pozwala wysłać kolejny kod dopiero po chwili.
  if (/seconds|rate limit|too many/i.test(message)) return "Kod został wysłany przed chwilą. Odczekaj minutę i spróbuj ponownie.";
  return `Nie udało się wysłać kodu: ${message}`;
}

export default function Login() {
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);

  async function sendCode() {
    setBusy(true);
    setMsg(null);
    const address = email.trim();
    const { data: allowed, error: checkError } = await supabase.rpc("email_allowed", { e: address });
    if (checkError) {
      setBusy(false);
      setMsg({ kind: "err", text: `Nie udało się sprawdzić adresu: ${checkError.message}` });
      return;
    }
    if (!allowed) {
      setBusy(false);
      setMsg({ kind: "err", text: NO_ACCESS });
      return;
    }
    const { error } = await supabase.auth.signInWithOtp({ email: address });
    setBusy(false);
    if (error) {
      setMsg({ kind: "err", text: sendErrorText(error.message) });
      return;
    }
    setCode("");
    setStep("code");
    setMsg({ kind: "info", text: `Wysłaliśmy kod na ${address}.` });
  }

  async function verify() {
    setBusy(true);
    setMsg(null);
    const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code, type: "email" });
    setBusy(false);
    // Po sukcesie App dostaje sesję z onAuthStateChange i sam przełącza widok.
    if (error) setMsg({ kind: "err", text: BAD_CODE, resend: true });
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (step === "email") sendCode();
    else verify();
  }

  return (
    <div className="wn-app login">
      <main className="login-main">
        <h1><Logo height={40} /></h1>
        <form onSubmit={onSubmit}>
          {step === "email" ? (
            <>
              <label htmlFor="email">Adres e-mail</label>
              <input id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
              <button className="wn-btn primary block" type="submit" disabled={busy}>{busy ? "Wysyłam…" : "Wyślij kod"}</button>
            </>
          ) : (
            <>
              <label htmlFor="code">Kod z maila</label>
              <input id="code" className="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6,10}" maxLength={10}
                required autoFocus placeholder="000000" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
              <button className="wn-btn primary block" type="submit" disabled={busy || code.length < 6}>{busy ? "Sprawdzam…" : "Zaloguj"}</button>
              <button type="button" className="wn-link" style={{ justifySelf: "start" }} onClick={() => { setStep("email"); setMsg(null); }}>Zmień adres</button>
            </>
          )}
          {msg && <p className={msg.kind === "err" ? "err" : "info"} role={msg.kind === "err" ? "alert" : "status"}>{msg.text}</p>}
          {msg?.resend && <button type="button" className="wn-btn secondary block" onClick={sendCode} disabled={busy}>Wyślij nowy kod</button>}
        </form>
      </main>
      <footer className="login-band">Atlas nowych obiektów w Polsce: mapa, wyjazdy i archiwum sesji.</footer>
    </div>
  );
}
