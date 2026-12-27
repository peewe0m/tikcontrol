"use client";
import { useState, useEffect } from "react";
import {
  Layers,
  Mail,
  LockKeyhole,
  ArrowRight,
  Eye,
  EyeOff,
} from "lucide-react";
import { api, usePreviewToken } from "./session";
import { Admin, Activation } from "./registrations";
import { Overview } from "./dashboard";
export type Account = {
  master: boolean;
  activatedAt: string | null;
  validUntil?: string | null;
  email: string;
  events: { createdAt: string; action: string }[];
};
const url = "auth";
const headers = { "Content-Type": "application/json", "X-TikControl": "1" };
export default function Home() {
  const [account, set] = useState<Account>();
  const [setup, init] = useState<boolean>();
  const [error, warn] = useState("");
  const [busy, wait] = useState(false);
  const [visible, reveal] = useState(false);
  const [register, change] = useState(false);
  const [notice, note] = useState("");
  const creating = setup || register;
  async function load() {
    try {
      const r = await api(url, { cache: "no-store" });
      if (!r.ok) throw Error();
      const data = await r.json();
      if (data.email) {
        set(data);
        return true;
      } else if (typeof data.setup === "boolean") {
        set(undefined);
        init(data.setup);
      } else throw Error();
    } catch {
      warn("Could not check your session. Refresh to retry.");
    }
  }
  useEffect(() => {
    document.body.classList.toggle(
      "light",
      localStorage.getItem("theme") === "light",
    );
    void load();
    window.addEventListener("focus", load);
    return () => window.removeEventListener("focus", load);
  }, []);
  async function logout() {
    try {
      const r = await api(url + "/logout", {
        method: "POST",
        headers,
        body: "{}",
      });
      if (!r.ok) throw Error();
      location.reload();
    } catch {
      alert("Sign-out failed. Check connectivity and try again.");
    }
  }
  const [personal, switchView] = useState(false);
  useEffect(() => {
    if (!account || account.master) return;
    const ping = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const r = await api("presence", {
          method: "POST",
          headers,
          body: "{}",
        });
        if (r.status === 401) location.reload();
      } catch {}
    };
    void ping();
    const timer = setInterval(ping, 60000);
    document.addEventListener("visibilitychange", ping);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", ping);
    };
  }, [account?.email, account?.master]);
  const expired =
    !!account?.validUntil && Date.parse(account.validUntil) <= Date.now();
  useEffect(() => {
    if (!account?.validUntil || account.master) return;
    const timer = setInterval(() => {
      if (Date.parse(account.validUntil!) <= Date.now()) void load();
    }, 15000);
    return () => clearInterval(timer);
  }, [account?.validUntil, account?.master]);
  if (expired && !account?.master)
    return (
      <div className="access">
        <section>
          <h1>Subscription expired</h1>
          <p>
            Contact your master admin to renew access. Your saved data is
            retained.
          </p>
          <button className="refresh" onClick={load}>
            Check renewal
          </button>
          <button className="alternate" onClick={logout}>
            Sign out
          </button>
        </section>
      </div>
    );
  if (account?.master && !personal)
    return <Admin workspace={() => switchView(true)} logout={logout} />;
  if (account && !account.master && !account.activatedAt)
    return <Activation logout={logout} done={load} />;
  if (account)
    return (
      <Overview
        admin={() => switchView(false)}
        account={account}
        logout={logout}
      />
    );
  return (
    <div className="access">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          const form = e.currentTarget;
          const fields = new FormData(e.currentTarget);
          if (creating && fields.get("repeat") !== fields.get("password"))
            return warn("Passwords must match.");
          wait(true);
          note("");
          warn("");
          try {
            const r = await api(url, {
              method: "POST",
              headers: { ...headers, "x-tik-preview": "1" },
              body: JSON.stringify({
                email: fields.get("email"),
                password: fields.get("password"),
                otp: fields.get("otp"),
                setupCode: setup ? fields.get("setupCode") : undefined,
                setup,
                register,
              }),
            });
            if (r.ok) {
              reveal(false);
              const result = await r.json();
              form.reset();
              if (result.pending) {
                change(false);
                note(
                  "Registration submitted. A master admin must approve it before you can sign in.",
                );
                return;
              }
              usePreviewToken("");
              if (!(await load())) {
                if (result.previewSession) {
                  usePreviewToken(result.previewSession);
                  if (await load()) return;
                }
                warn(
                  "Session could not be saved. Open this preview in a separate browser tab.",
                );
              }
            } else if (r.status === 403) {
              const result = await r.json();
              warn(
                result.message === "SETUP_CODE"
                  ? "Enter the private setup code from the server .env file."
                  : result.message === "PENDING"
                    ? "Your registration is awaiting approval."
                    : result.message === "REJECTED"
                      ? "Your registration was declined. Contact the administrator."
                      : "Open the preview in a new tab and try again.",
              );
            } else if (r.status === 409) {
              await load();
              warn(
                register
                  ? "This email is already registered. Sign in instead."
                  : "Account status changed. Please try again.",
              );
            } else
              warn(
                r.status === 429
                  ? "Too many attempts. Try again in one minute."
                  : r.status === 401
                    ? "Incorrect email or password."
                    : "Could not continue. Check the form and try again.",
              );
          } catch {
            warn("Connection lost. Please retry.");
          } finally {
            wait(false);
          }
        }}
      >
        <div className="brand">
          <Layers />
          TikControl
        </div>
        {setup === undefined ? (
          <p>{error || "Checking your session…"}</p>
        ) : (
          <>
            <h1>
              {register
                ? "Register for TikControl"
                : setup
                  ? "Create master admin"
                  : "Welcome back"}
            </h1>
            <p>
              {register
                ? "Request access to your own workspace."
                : setup
                  ? "Set up your private TikControl dashboard."
                  : "Sign in to manage your hotspot network."}
            </p>
            <label>
              Email address
              <span>
                <Mail />
                <input
                  required
                  name="email"
                  type="email"
                  maxLength={254}
                  autoComplete="username"
                  placeholder="you@example.com"
                />
              </span>
            </label>
            <label>
              Password
              <span>
                <LockKeyhole />
                <input
                  required
                  name="password"
                  type={visible ? "text" : "password"}
                  minLength={12}
                  maxLength={128}
                  autoComplete={creating ? "new-password" : "current-password"}
                  placeholder={
                    creating ? "At least 12 characters" : "Enter your password"
                  }
                />
                <button
                  type="button"
                  aria-label={visible ? "Hide password" : "Show password"}
                  onClick={() => reveal(!visible)}
                >
                  {visible ? <EyeOff /> : <Eye />}
                </button>
              </span>
            </label>
            {!creating && (
              <label>
                Authenticator code (if enabled)
                <span>
                  <LockKeyhole />
                  <input
                    name="otp"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6}"
                    placeholder="6 digits"
                  />
                </span>
              </label>
            )}
            {setup && (
              <label>
                Server setup code
                <span>
                  <LockKeyhole />
                  <input
                    required
                    type="password"
                    name="setupCode"
                    autoComplete="off"
                    placeholder="TIK_SETUP_CODE from .env"
                  />
                </span>
              </label>
            )}
            {creating && (
              <label>
                Confirm password
                <span>
                  <LockKeyhole />
                  <input
                    required
                    name="repeat"
                    autoComplete="new-password"
                    type="password"
                    placeholder="Repeat your password"
                  />
                </span>
              </label>
            )}
            {notice && <p role="status">{notice}</p>}
            {error && <p role="alert">{error}</p>}
            <button disabled={busy} className="refresh">
              {busy
                ? "Please wait…"
                : register
                  ? "Submit registration"
                  : setup
                    ? "Create account"
                    : "Sign in"}
              <ArrowRight />
            </button>
            {!setup && (
              <button
                type="button"
                className="alternate"
                onClick={(e) => {
                  e.currentTarget.form?.reset();
                  change(!register);
                  warn("");
                  note("");
                  reveal(false);
                }}
              >
                {register ? "Back to sign in" : "Register a new account"}
              </button>
            )}
          </>
        )}
      </form>
    </div>
  );
}
