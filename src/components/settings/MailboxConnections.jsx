import React, { useCallback, useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AlertCircle, CheckCircle, Loader2, Mail, Plug, Unplug } from "lucide-react";
import OtpReadTest from "@/components/settings/OtpReadTest";

const MAILBOXES = [
  {
    key: "mettl_otp",
    connectorId: "6b1103f96d9a4909ace9c41a",
    label: "METTL OTP Mailbox",
    address: "mettl@sabertechs.com",
    purpose: "Receives OTP emails for verification flows.",
  },
  {
    key: "sabercbt_projects",
    connectorId: "6b11041f18836cd933d5cbe7",
    label: "SaberCBT Projects Mailbox",
    address: "sabercbt@gmail.com",
    purpose: "Receives project operations emails and attachments.",
  },
];

export default function MailboxConnections() {
  const [status, setStatus] = useState({});
  const [busy, setBusy] = useState({});

  const check = useCallback(async (mailbox) => {
    const res = await base44.functions.invoke("getMailboxStatus", { connector: mailbox.key });
    return res.data;
  }, []);

  const refreshAll = useCallback(async () => {
    const entries = await Promise.all(
      MAILBOXES.map(async (mailbox) => [mailbox.key, await check(mailbox)])
    );
    setStatus(Object.fromEntries(entries));
  }, [check]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  const connect = async (mailbox) => {
    setBusy((prev) => ({ ...prev, [mailbox.key]: true }));
    try {
      const url = await base44.connectors.connectAppUser(mailbox.connectorId);
      const popup = window.open(url, "_blank");
      const timer = setInterval(async () => {
        if (!popup || popup.closed) {
          clearInterval(timer);
          const result = await check(mailbox);
          setStatus((prev) => ({ ...prev, [mailbox.key]: result }));
          setBusy((prev) => ({ ...prev, [mailbox.key]: false }));
        }
      }, 500);
    } catch (error) {
      setBusy((prev) => ({ ...prev, [mailbox.key]: false }));
      setStatus((prev) => ({ ...prev, [mailbox.key]: { connected: false, error: error.message } }));
    }
  };

  const disconnect = async (mailbox) => {
    setBusy((prev) => ({ ...prev, [mailbox.key]: true }));
    try {
      await base44.connectors.disconnectAppUser(mailbox.connectorId);
    } finally {
      const result = await check(mailbox);
      setStatus((prev) => ({ ...prev, [mailbox.key]: result }));
      setBusy((prev) => ({ ...prev, [mailbox.key]: false }));
    }
  };

  return (
    <Card className="border-0 shadow-sm">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <Mail className="w-5 h-5 text-blue-600" />
          Shared Mailbox Connections
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="bg-slate-50 rounded-lg p-4">
          <p className="text-sm text-slate-600">
            Each mailbox is connected separately through Google sign-in — no passwords are stored.
            These connections are read-only: no emails are sent from either mailbox in this phase.
          </p>
        </div>

        {MAILBOXES.map((mailbox) => {
          const state = status[mailbox.key];
          const isBusy = busy[mailbox.key];
          const wrongAccount = state?.connected && state.email && state.email.toLowerCase() !== mailbox.address;

          return (
            <div key={mailbox.key} className="border border-slate-200 rounded-xl p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-800">{mailbox.label}</p>
                  <p className="text-sm text-slate-500">{mailbox.address}</p>
                  <p className="text-xs text-slate-400 mt-1">{mailbox.purpose}</p>
                </div>

                <div className="flex items-center gap-2">
                  {!state && (
                    <Badge variant="outline" className="text-slate-500">
                      <Loader2 className="w-3 h-3 mr-1 animate-spin" /> Checking
                    </Badge>
                  )}
                  {state && !state.connected && (
                    <Badge variant="outline" className="text-slate-500 border-slate-300">
                      Not connected
                    </Badge>
                  )}
                  {state?.connected && !wrongAccount && (
                    <Badge className="bg-green-100 text-green-700">
                      <CheckCircle className="w-3 h-3 mr-1" /> Connected
                    </Badge>
                  )}
                  {wrongAccount && (
                    <Badge className="bg-amber-100 text-amber-700">
                      <AlertCircle className="w-3 h-3 mr-1" /> Wrong account
                    </Badge>
                  )}

                  {state?.connected ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isBusy}
                      onClick={() => disconnect(mailbox)}
                    >
                      {isBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Unplug className="w-4 h-4 mr-1" />}
                      Disconnect
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      className="bg-indigo-600 hover:bg-indigo-700"
                      disabled={isBusy}
                      onClick={() => connect(mailbox)}
                    >
                      {isBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plug className="w-4 h-4 mr-1" />}
                      Connect
                    </Button>
                  )}
                </div>
              </div>

              {state?.connected && (
                <p className="text-xs text-slate-500 mt-3">
                  Signed in as <span className="font-medium text-slate-700">{state.email}</span>
                  {wrongAccount && ` — expected ${mailbox.address}. Disconnect and sign in with the correct account.`}
                </p>
              )}
              {state?.error && <p className="text-xs text-red-600 mt-3">{state.error}</p>}

              {state?.connected && <OtpReadTest connectorKey={mailbox.key} />}
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}