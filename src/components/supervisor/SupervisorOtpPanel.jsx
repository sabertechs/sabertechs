import React, { useCallback, useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { KeyRound, Loader2, RefreshCw } from "lucide-react";

// Mailbox timestamps are stored in UTC; supervisors work in IST.
const istTime = (value, withSeconds = false) =>
  value
    ? new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Kolkata",
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        ...(withSeconds ? { second: "2-digit" } : {}),
        hour12: false,
      }).format(new Date(value))
    : "-";

export default function SupervisorOtpPanel({ date }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await base44.functions.invoke("getSupervisorOtp", { limit: 10, date });
      setData(res.data);
    } catch (error) {
      setData({ available: false, reason: "error", error: error.message });
    } finally {
      setLoading(false);
    }
  }, [date]);

  useEffect(() => {
    load();
  }, [load]);

  const noMatches = data?.available && (data.messages?.length || 0) === 0;

  return (
    <Card className="border-0 shadow-sm">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <KeyRound className="w-4 h-4 text-indigo-600" />
              OTP Inbox
            </CardTitle>
            <p className="text-xs text-slate-400 mt-1">Only OTPs for the login IDs of your freelancers</p>
          </div>
          <Button size="sm" variant="outline" disabled={loading} onClick={load}>
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {loading && !data && (
          <p className="text-sm text-slate-500 flex items-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" /> Reading the OTP mailbox...
          </p>
        )}

        {data && !data.available && (
          <p className="text-sm text-amber-700">
            {data.reason === "not_connected"
              ? "The OTP mailbox is not connected for supervisor access yet — ask an admin to connect it in Settings → Mailboxes."
              : data.error || "Could not read the OTP mailbox right now."}
          </p>
        )}

        {data?.available && (
          <div className="space-y-2">
            {noMatches && (
              <p className="text-sm text-slate-500">
                {data.scoped && !data.mapped_count
                  ? "No login IDs are mapped to your freelancers for this date yet."
                  : "No OTP received yet for your freelancers."}
              </p>
            )}
            {data.messages?.map((msg) => (
              <div
                key={msg.id}
                className="flex items-start justify-between gap-3 bg-slate-50 rounded-lg px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-800 truncate">
                    {msg.freelancer_name || msg.login_id || msg.subject || "(no subject)"}
                  </p>
                  <p className="text-xs text-slate-400 truncate">{msg.login_id || msg.from}</p>
                </div>
                <div className="text-right shrink-0">
                  <Badge className="bg-green-100 text-green-700 font-mono tracking-widest text-sm">
                    {msg.otp}
                  </Badge>
                  <p className="text-[11px] text-slate-400 mt-1">
                    {istTime(msg.received_at)}
                  </p>
                </div>
              </div>
            ))}
            {data.checked_at && (
              <p className="text-[11px] text-slate-400">
                Last read {istTime(data.checked_at, true)} IST
              </p>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}