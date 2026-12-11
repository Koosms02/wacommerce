"use client";

import { useEffect, useRef, useState } from "react";
import type { WhatsAppView } from "@wacommerce/shared";
import { api } from "@/lib/api";
import { META_APP_ID, META_ES_CONFIG_ID, META_GRAPH_VERSION } from "@/lib/config";
import { loadFacebookSdk, parseSignupMessage, type FacebookSdk } from "@/lib/facebookSdk";
import { Banner, Button } from "@/components/ui";

type State = { k: "loading" } | { k: "ready" } | { k: "waiting" } | { k: "saving" } | { k: "error"; message: string };

/** "Connect WhatsApp" button running Meta Embedded Signup (v4). */
export function EmbeddedSignup({ onConnected }: { onConnected: (w: WhatsAppView) => void }) {
  const [state, setState] = useState<State>({ k: "loading" });
  const fb = useRef<FacebookSdk | null>(null);
  const session = useRef<{ wabaId?: string; phoneNumberId?: string } | null>(null);

  const configured = Boolean(META_APP_ID && META_ES_CONFIG_ID && META_GRAPH_VERSION);

  // Load the SDK up front: FB.login must run directly in the click handler or popups get blocked.
  useEffect(() => {
    if (!configured) return;
    let live = true;
    loadFacebookSdk(META_APP_ID, META_GRAPH_VERSION)
      .then((sdk) => {
        if (!live) return;
        fb.current = sdk;
        setState({ k: "ready" });
      })
      .catch((e: Error) => live && setState({ k: "error", message: e.message }));
    return () => {
      live = false;
    };
  }, [configured]);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      const msg = parseSignupMessage(e);
      if (!msg) return;
      if (msg.kind === "finish") session.current = { wabaId: msg.wabaId, phoneNumberId: msg.phoneNumberId };
      if (msg.kind === "cancel") setState({ k: "error", message: "You closed WhatsApp setup before the end. Try again when you are ready." });
      if (msg.kind === "error") setState({ k: "error", message: msg.message ?? "WhatsApp setup failed. Please try again." });
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  async function finish(code: string) {
    setState({ k: "saving" });
    // The session message and the login callback can arrive in either order.
    for (let i = 0; i < 25 && !session.current?.phoneNumberId; i++) await new Promise((r) => setTimeout(r, 200));
    const s = session.current;
    if (!s?.wabaId || !s.phoneNumberId) {
      return setState({ k: "error", message: "We did not receive your WhatsApp number from Meta. Please try again." });
    }
    const res = await api<{ whatsapp: WhatsAppView }>("/seller/whatsapp/connect", {
      method: "POST",
      body: { code, wabaId: s.wabaId, phoneNumberId: s.phoneNumberId },
    });
    if (res.ok) return onConnected(res.data.whatsapp);
    setState({ k: "error", message: res.error.message });
  }

  function start() {
    if (!fb.current) return;
    session.current = null;
    setState({ k: "waiting" });
    // Callback must not be async (SDK requirement).
    fb.current.login(
      (response) => {
        const code = response.authResponse?.code;
        if (code) void finish(code);
        else setState({ k: "error", message: "WhatsApp setup was not completed. Try again when you are ready." });
      },
      {
        config_id: META_ES_CONFIG_ID,
        response_type: "code",
        override_default_response_type: true,
        extras: { setup: {} },
      },
    );
  }

  if (!configured) {
    return <Banner>WhatsApp connection is switched on but not configured (Meta app ID, configuration ID or Graph version missing).</Banner>;
  }

  return (
    <div className="flex flex-col gap-3">
      {state.k === "error" && <Banner>{state.message}</Banner>}
      <Button
        onClick={start}
        loading={state.k === "loading" || state.k === "waiting" || state.k === "saving"}
        disabled={state.k === "loading"}
        className="w-full sm:w-auto"
      >
        {state.k === "saving" ? "Connecting your number…" : state.k === "waiting" ? "Finish in the Meta window…" : "Connect WhatsApp"}
      </Button>
    </div>
  );
}
