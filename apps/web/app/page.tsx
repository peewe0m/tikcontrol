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
import { Overview } from "./dashboard";
export type Account = {
  email: string;
  events: { createdAt: string; action: string }[];
};
const url = "/api/v1/auth";
const headers = { "Content-Type": "application/json", "X-TikControl": "1" };
export default function Home() {
  const [account, set] = useState<Account>();
  const [setup, init] = useState<boolean>();
  const [error, warn] = useState("");
  const [busy, wait] = useState(false);
  const [visible, reveal] = useState(false);
  async function load() {
    try {
      const r = await fetch(url, { cache: "no-store" });
      if (!r.ok) throw Error();
      const data = await r.json();
      if (data.email) set(data);
      else if (typeof data.setup === "boolean") {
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
      const r = await fetch(url + "/logout", {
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
  if (account) return <Overview account={account} logout={logout} />;
  return (
    <div className="access">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          const fields = new FormData(e.currentTarget);
          if (setup && fields.get("repeat") !== fields.get("password"))
            return warn("Passwords must match.");
          wait(true);
          warn("");
          try {
            const r = await fetch(url, {
              method: "POST",
              headers,
              body: JSON.stringify({
                email: fields.get("email"),
                password: fields.get("password"),
                setup,
              }),
            });
            if (r.ok) {
              reveal(false);
              await load();
            } else if (r.status === 409) {
              await load();
              warn("Account status changed. Please try again.");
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
            <h1>{setup ? "Create owner account" : "Welcome back"}</h1>
            <p>
              {setup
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
                  autoComplete={setup ? "new-password" : "current-password"}
                  placeholder={
                    setup ? "At least 12 characters" : "Enter your password"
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
            {setup && (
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
            {error && <p role="alert">{error}</p>}
            <button disabled={busy} className="refresh">
              {busy ? "Please wait…" : setup ? "Create account" : "Sign in"}
              <ArrowRight />
            </button>
          </>
        )}
      </form>
    </div>
  );
}
