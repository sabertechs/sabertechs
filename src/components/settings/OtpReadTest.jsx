import React, { useState } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { format } from "date-fns";
import { FlaskConical, Loader2 } from "lucide-react";

export default function OtpReadTest({ connectorKey }) {
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);

  const run = async () => {
    setLoading(true);
    try {
      const res = await base44.functions.invoke("readMailboxOtps", {
        connector: connectorKey,
        limit: 5,
      });
      setResult(res.data);
    } catch (error) {
      setResult({ connected: false, error: error.message });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mt-3 pt-3 border-t border-slate-100">
      <div className="flex items-center gap-2">
        <Button size="sm" variant="secondary" disabled={loading} onClick={run}>
          {loading ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <FlaskConical className="w-4 h-4 mr-1" />}
          Test reading
        </Button>
        {result?.checked_at && (
          <span className="text-xs text-slate-400">
            Checked {format(new Date(result.checked_at), "d MMM, HH:mm:ss")}
          </span>
        )}
      </div>

      {result && !result.connected && !result.error && (
        <p className="text-xs text-amber-700 mt-2">
          No mailbox connection found for this account — connect it above first.
        </p>
      )}
      {result?.error && <p className="text-xs text-red-600 mt-2">{result.error}</p>}

      {result?.connected && (
        <div className="mt-2 space-y-1.5">
          <p className="text-xs text-slate-500">
            {result.message_count === 0
              ? "Mailbox read OK, but it returned no messages."
              : `Mailbox read OK — latest ${result.message_count} message(s):`}
          </p>
          {result.messages?.map((msg) => (
            <div key={msg.id} className="bg-slate-50 rounded-lg px-3 py-2">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-700 truncate">{msg.subject || "(no subject)"}</p>
                  <p className="text-xs text-slate-400 truncate">{msg.from}</p>
                </div>
                <div className="text-right shrink-0">
                  {msg.otp ? (
                    <Badge className="bg-green-100 text-green-700 font-mono tracking-wider">{msg.otp}</Badge>
                  ) : (
                    <Badge variant="outline" className="text-slate-400">
                      no code
                    </Badge>
                  )}
                  <p className="text-[11px] text-slate-400 mt-1">
                    {msg.received_at ? format(new Date(msg.received_at), "d MMM, HH:mm") : "-"}
                  </p>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}