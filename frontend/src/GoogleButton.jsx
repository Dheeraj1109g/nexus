import { useEffect, useRef } from "react";

let gsiInitialized = false;
const latestHandler = { api: "", onSuccess: null };

/** Renders the Google Sign-In button while ensuring GSI initializes once. */
export default function GoogleButton({ api, onSuccess }) {
  const box = useRef(null);

  useEffect(() => {
    latestHandler.api = api;
    latestHandler.onSuccess = onSuccess;
  }, [api, onSuccess]);

  useEffect(() => {
    const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
    if (!clientId) return;

    let timer;
    let cancelled = false;

    const init = () => {
      if (cancelled) return;
      if (!window.google?.accounts?.id) {
        timer = setTimeout(init, 200);
        return;
      }
      if (!gsiInitialized) {
        gsiInitialized = true;
        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: async (res) => {
            try {
              const r = await fetch(`${latestHandler.api}/api/v1/auth/google`, {
                method: "POST",
                credentials: "include",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ credential: res.credential }),
              });
              const data = await r.json().catch(() => null);
              if (r.ok && data?.access_token) {
                latestHandler.onSuccess?.(data.access_token);
              } else {
                alert(data?.detail || "Google sign-in failed");
              }
            } catch {
              alert("Google sign-in failed");
            }
          },
        });
      }
      if (box.current) {
        box.current.innerHTML = "";
        window.google.accounts.id.renderButton(box.current, {
          theme: "outline",
          size: "large",
          width: 280,
        });
      }
    };

    init();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, []);

  return <div ref={box} style={{ marginTop: 12 }} />;
}