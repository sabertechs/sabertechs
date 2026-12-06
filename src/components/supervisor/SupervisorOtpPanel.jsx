import React, { useCallback, useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Clock, KeyRound, Loader2, RefreshCw, Search, X } from "lucide-react";
import useIstWorkingHours from "@/hooks/useIstWorkingHours";

// Mailbox timestamps are stored in UTC; supervisors work in IST.
const istTime = (value) =>
  value
    ? new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Kolkata",
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).format(new Date(value))
    : "-";

// OTP search is a temporary facility: it switches off on 22 December 2026 (IST).
const OTP_SEARCH_EXPIRY = "2026-12-22";

const istDate = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

export default function SupervisorOtpPanel({ date, searchOnly = false }) {
  const searchEnabled = istDate() < OTP_SEARCH_EXPIRY;
  const { isOpen: withinWorkingHours, windowLabel } = useIstWorkingHours();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [term, setTerm] = useState("");
  const [activeSearch, setActiveSearch] = useState("");

  const load = useCallback(
    async (searchTerm = "") => {
      setLoading(true);
      try {
        const res = await base44.functions.invoke("getSupervisorOtp", {
          limit: 10,
          date,
          ...(searchTerm ? { search: searchTerm } : {}),
        });
        setData(res.data);
      } catch (error) {
        setData({ available: false, reason: "error", error: error.message });
      } finally {
        setLoading(false);
      }
    },
    [date]
  );

  useEffect(() => {
    setTerm("");
    setActiveSearch("");
    // Search-only mode shows nothing until a login ID is searched.
    if (searchOnly) {
      setData(null);
      setLoading(false);
      return;
    }
    load("");
  }, [load, searchOnly]);

  const runSearch = (value) => {
    if (!withinWorkingHours) return;
    const query = value.trim();
    setActiveSearch(query);
    load(query);
  };

  const noMatches = data?.available && (data.messages?.length || 0) === 0;

  return (
    <Card className="border-slate-200 shadow-none">
      <CardHeader className="border-b border-slate-100 px-4 py-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <CardTitle className="flex items-center gap-2 text-sm font-semibold text-slate-800">
              <KeyRound className="w-4 h-4 text-indigo-600" />
              OTP Inbox
            </CardTitle>
            <p className="text-[11px] text-slate-400 mt-0.5">
              {searchEnabled
                ? "Search any project login ID to see its latest OTP"
                : "Codes for your freelancers assigned today"}
            </p>
          </div>
          <Button
            size="sm"
            variant="ghost"
            className="h-8 px-2 text-slate-500"
            disabled={loading || (searchOnly && !activeSearch)}
            onClick={() => load(activeSearch)}
            title="Refresh"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
          </Button>
        </div>

        {searchEnabled && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            runSearch(term);
          }}
          className="mt-2 flex items-center gap-1.5"
        >
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <Input
              value={term}
              onChange={(event) => setTerm(event.target.value)}
              placeholder="Search any project login ID or email"
              className="h-9 pl-8 pr-7 text-sm"
            />
            {term && (
              <button
                type="button"
                onClick={() => {
                  setTerm("");
                  if (activeSearch) runSearch("");
                }}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                title="Clear"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <Button
            type="submit"
            size="sm"
            className="h-9 bg-indigo-600 hover:bg-indigo-700"
            disabled={loading || !withinWorkingHours}
            title={withinWorkingHours ? "Search" : `Search is available ${windowLabel}`}
          >
            Search
          </Button>
        </form>
        )}

        {searchEnabled && !withinWorkingHours && (
          <p className="mt-2 flex items-start gap-1.5 rounded-lg bg-amber-50 px-2.5 py-2 text-[11px] text-amber-800">
            <Clock className="mt-px h-3.5 w-3.5 shrink-0" />
            OTP search is available only during working hours ({windowLabel}). Please try again later.
          </p>
        )}
      </CardHeader>

      <CardContent className="px-4 py-3">
        {loading && !data && (
          <p className="text-sm text-slate-500 flex items-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" /> Reading the OTP mailbox...
          </p>
        )}

        {!loading && !data && (
          <p className="text-sm text-slate-500">Search a project login ID above to see its OTP.</p>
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
            {noMatches ? (
              <p className="text-sm text-slate-500">
                {data.search_required
                  ? "Search a project login ID above to see its OTP."
                  : activeSearch
                  ? `No OTP received for "${activeSearch}" yet.`
                  : data.scoped && !data.mapped_count
                    ? "No login IDs are mapped to your freelancers for this date yet."
                    : "No OTP received yet for your freelancers."}
              </p>
            ) : (
              <>
                <div className="hidden sm:grid grid-cols-[minmax(0,1.3fr)_minmax(0,1.5fr)_auto_auto] gap-3 border-b border-slate-100 pb-1 text-[10px] uppercase tracking-wide text-slate-400">
                  <span>Freelancer</span>
                  <span>Login ID</span>
                  <span>OTP</span>
                  <span className="text-right">Received</span>
                </div>
                <div className="divide-y divide-slate-100 sm:max-h-72 sm:overflow-y-auto">
                  {data.messages?.map((msg) => (
                    <div
                      key={msg.id}
                      className="flex items-center justify-between gap-3 py-2 sm:grid sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1.5fr)_auto_auto] sm:gap-3"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm text-slate-800">
                          {msg.freelancer_name || msg.login_id || msg.subject || "(no subject)"}
                        </p>
                        <p className="truncate text-[11px] text-slate-400 sm:hidden">
                          {msg.login_id || msg.from}
                        </p>
                      </div>
                      <p className="hidden truncate text-xs text-slate-500 sm:block">
                        {msg.login_id || msg.from}
                      </p>
                      <Badge className="shrink-0 justify-self-start border border-green-200 bg-green-50 font-mono text-sm tracking-widest text-green-700">
                        {msg.otp}
                      </Badge>
                      <p className="hidden text-right text-[11px] tabular-nums text-slate-400 sm:block">
                        {istTime(msg.received_at)}
                      </p>
                      <p className="shrink-0 text-[11px] tabular-nums text-slate-400 sm:hidden">
                        {istTime(msg.received_at)}
                      </p>
                    </div>
                  ))}
                </div>
              </>
            )}
            {data.checked_at && (
              <p className="text-[10px] text-slate-400">Last read {istTime(data.checked_at)} IST</p>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}