import { createRoot } from "react-dom/client";
import { useState, useEffect } from "react";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  onAuthStateChanged,
  sendEmailVerification,
  updateProfile,
  type User,
} from "firebase/auth";
import { connect, type Backend } from "./firebase";
import Core from "./Core";
import Workspace from "./Workspace";
import { redeemInvitation } from "./modelClient";
import "./style.css";

const inviteStorage = "alpha.pending-invite";
function pendingInvitation() {
  const fragment=location.hash.match(/^#invite=([a-f0-9]{64})$/)?.[1];
  if(fragment) return fragment;
  try {
    const stored=sessionStorage.getItem(inviteStorage);
    return stored && /^[a-f0-9]{64}$/.test(stored) ? stored : "";
  } catch { return ""; }
}
function App() {
  const [backend, set] = useState<Backend | null>(null),
    [user, session] = useState<User | null>(null),
    [demo, preview] = useState(false),
    [loading, load] = useState(true);
  const [invite,setInvite]=useState(pendingInvitation);
  const [mode, change] = useState("Sign in"),
    [busy, wait] = useState(false),
    [message, notice] = useState("");
  useEffect(()=>{
    if(invite){
      try{sessionStorage.setItem(inviteStorage,invite);}catch{/* page state still holds it */}
      if(location.hash.startsWith("#invite=")) history.replaceState(null,"",location.pathname+location.search);
    }
  },[invite]);
  function clearInvitation(){
    setInvite("");
    try{sessionStorage.removeItem(inviteStorage);}catch{/* best effort */}
  }
  async function acceptInvitation(){
    if(!backend || !user || !invite)return;
    wait(true);notice("");
    try{
      await redeemInvitation(backend,invite);
      clearInvitation();
    }catch(e){notice((e as Error).message);}
    finally{wait(false);}
  }
  useEffect(() => {
    let cancel = () => {};
    connect()
      .then((b) => {
        set(b);
        cancel = onAuthStateChanged(b.auth, (u) => {
          session(u);
          load(false);
        });
      })
      .catch(() => load(false));
    return () => cancel();
  }, []);
  const signup = mode === "Create account",
    reset = mode === "Reset password";
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!backend) return;
    const data = new FormData(e.currentTarget),
      email = String(data.get("email")).trim(),
      pass = String(data.get("password"));
    wait(true);
    notice("");
    try {
      if (reset) {
        await sendPasswordResetEmail(backend.auth, email);
        notice(
          "Check your inbox for a recovery link if the address is registered.",
        );
        return;
      }
      if (signup) {
        if (!String(data.get("name")).trim()) throw Error("missing name");
        const { user } = await createUserWithEmailAndPassword(
          backend.auth,
          email,
          pass,
        );
        await updateProfile(user, {
          displayName: String(data.get("name")).trim(),
        });
        await sendEmailVerification(user);
      } else await signInWithEmailAndPassword(backend.auth, email, pass);
    } catch (err) {
      const code = (err as { code?: string }).code;
      notice(
        code === "auth/email-already-in-use"
          ? "Try signing in or resetting your password."
          : code === "auth/invalid-credential"
            ? "Check your email and password."
            : code === "auth/operation-not-allowed"
              ? "Enable Email/Password in Firebase Authentication."
              : code === "auth/too-many-requests"
                ? "Too many attempts. Try again later."
                : code === "auth/weak-password"
                  ? "Choose a stronger password."
                  : "Could not finish. Check your details, Firebase settings and connection.",
      );
    } finally {
      wait(false);
    }
  }
  if (loading) return <div className="splash">Opening The Alpha Ai…</div>;
  if (user && busy)
    return <div className="splash">Preparing your workspace…</div>;
  if(user && invite) return <main className="login invitation-login">
    <section className="gate">
      <div className="settings-card">
        <div className="eyebrow">Private invitation</div>
        <h1>Accept AI access</h1>
        <p>Redeem this single-use invitation for <strong>{user.email || user.displayName || "your current account"}</strong>. Access is limited to free cloud providers and may be revoked by the administrator.</p>
        <button className="primary full" type="button" disabled={busy} onClick={()=>void acceptInvitation()}>Accept invitation</button>
        <button className="secondary full" type="button" disabled={busy} onClick={()=>{notice("");void backend?.auth.signOut();}}>Use a different account</button>
        <button className="link" type="button" disabled={busy} onClick={()=>{clearInvitation();notice("");}}>Continue without invitation</button>
        {message&&<p role="alert">{message}</p>}
      </div>
    </section>
  </main>;
  if (user || demo)
    return (
      <Workspace
        key={user?.uid || "demo"}
        backend={user ? backend : null}
        user={user}
        exit={() => {
          preview(false);
          change("Sign in");
          notice("");
          if (backend) void backend.auth.signOut();
        }}
      />
    );
  return (
    <main className="login">
      <section className="intro">
        <div className="brand">
          <img src="/alpha.svg" alt="" />
          The Alpha Ai
        </div>
        <div className="art">
          <Core active={false} />
        </div>
        <h1>Your work starts with a conversation.</h1>
        <p>
          Ask questions, explore ideas and manage your work in one conversation.
        </p>
      </section>
      <section className="gate">
        <form onSubmit={submit} key={mode}>
          <div className="eyebrow">Your workspace</div>
          <h1>
            {!backend
              ? "Explore The Alpha Ai"
              : signup
                ? "Create your account"
                : reset
                  ? "Reset your password"
                  : "Welcome back"}
          </h1>
          {invite && <p role="status">You have a private AI invitation. Sign in or create an account to accept it.</p>}
          {backend ? (
            <>
              {signup && (
                <label>
                  Name
                  <input
                    name="name"
                    required
                    maxLength={60}
                    autoComplete="name"
                  />
                </label>
              )}
              <label>
                Email address
                <input
                  required
                  type="email"
                  name="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                />
              </label>
              {!reset && (
                <label>
                  Password
                  <input
                    name="password"
                    type="password"
                    minLength={signup ? 8 : 1}
                    placeholder={
                      signup ? "At least 8 characters" : "Your password"
                    }
                    autoComplete={signup ? "new-password" : "current-password"}
                    required
                  />
                </label>
              )}
              {!signup && !reset && (
                <button
                  type="button"
                  className="link"
                  onClick={() => {
                    notice("");
                    change("Reset password");
                  }}
                >
                  Forgot password?
                </button>
              )}
              <button className="primary full" disabled={busy}>
                {busy ? "Please wait…" : reset ? "Send reset link" : mode}
              </button>
              {message && <p role="status">{message}</p>}
              <div className="switch">
                {signup || reset
                  ? "Already have an account?"
                  : "New to The Alpha Ai?"}{" "}
                <button
                  type="button"
                  className="link"
                  onClick={() => {
                    change(signup || reset ? "Sign in" : "Create account");
                    notice("");
                  }}
                >
                  {signup || reset ? "Sign in" : "Create account"}
                </button>
              </div>
            </>
          ) : (
            <p>
              Try the chat and available workspaces in this browser. Sign-in and cross-device
              sync require a Firebase connection.
            </p>
          )}
          <button
            className={backend ? "secondary full" : "primary full"}
            type="button"
            onClick={() => preview(true)}
          >
            Explore local demo
          </button>
          <p className="hint">
            Demo data stays in this browser and is separate from your account.
          </p>
        </form>
      </section>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
