"use client";

import { useEffect, useRef } from "react";
import { DeezyConnection, type Role } from "./ws";
import { bindConnection, usePartyStore } from "@/store/party";
import type { ClientMessages } from "@/protocol/messages";

/** Ouvre la connexion temps réel d'une page et la relie au store. */
export function useConnection(
  code: string | null,
  role: Role,
  opts: {
    guestId?: string | null;
    hello?: Partial<ClientMessages["hello"]>;
    enabled?: boolean;
  } = {},
): DeezyConnection | null {
  const ref = useRef<DeezyConnection | null>(null);
  const enabled = opts.enabled ?? true;
  const helloKey = JSON.stringify(opts.hello ?? {});

  useEffect(() => {
    if (!code || !enabled) return;
    const conn = new DeezyConnection({
      code,
      role,
      guestId: opts.guestId,
      hello: JSON.parse(helloKey) as Partial<ClientMessages["hello"]>,
      onStatus: (status) => usePartyStore.setState({ status }),
    });
    ref.current = conn;
    const unbind = bindConnection(conn);
    conn.connect();
    return () => {
      unbind();
      conn.close();
      ref.current = null;
    };
    // guestId volontairement exclu : la reconnexion garde le même invité.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, role, enabled, helloKey]);

  return usePartyStore((s) => s.conn);
}
