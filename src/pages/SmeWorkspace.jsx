import React, { useCallback, useEffect, useRef, useState } from "react";
import { base44 } from "@/api/base44Client";
import { format } from "date-fns";
import { Clock, Loader2, RefreshCw, ShieldAlert } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import SupervisorRatioBreakup from "@/components/sme/SupervisorRatioBreakup";

const istToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

export default function SmeWorkspace() {
  const [date, setDate] = useState(istToday());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState(null);
  const inFlight = useRef(null);

  const load = useCallback(async () => {
    // Never stack requests: the 60s refresh, a manual refresh and a reload
    // after marking must not run the same call twice at once.
    if (inFlight.current) return;
    inFlight.current = base44.functions.invoke("getSmeWorkspace", { date });
    setLoading(true);
    try {
      const res = await inFlight.current;
      setData(res.data);
    } finally {
      inFlight.current = null;
      setLoading(false);
    }
  }, [date]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const timer = setInterval(load, 60000);
    return () => clearInterval(timer);
  }, [load]);

  const handleMark = async (slot, row, status) => {
    const key = `${slot.project_id}|${slot.slot_code}|${row.supervisor_id}`;
    setBusyKey(key);
    try {
      await base44.functions.invoke("markSupervisorAttendance", {
        project_id: slot.project_id,
        work_date: data.date,
        slot_code: slot.slot_code,
        supervisor_id: row.supervisor_id,
        status,
      });
      if (inFlight.current) await inFlight.current.catch(() => {});
      await load();
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-slate-800">SME Workspace</h2>
          <p className="truncate text-xs text-slate-500">
            {data?.sme_name ? `${data.sme_name} · proctor attendance` : "Proctor attendance"}
            {data?.date ? ` · ${format(new Date(`${data.date}T00:00:00`), "EEE, d MMM yyyy")}` : ""}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Input
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
            className="h-9 w-40 text-sm"
          />
          <Button variant="outline" size="sm" className="h-9 px-2" disabled={loading} onClick={load} title="Refresh">
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
          </Button>
        </div>
      </div>

      {loading && !data && (
        <div className="flex items-center justify-center py-16 text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin mr-2" /> Loading supervisors...
        </div>
      )}

      {data && !data.authorized && (
        <Card className="border-slate-200 shadow-none">
          <CardContent className="py-10 text-center">
            <ShieldAlert className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <p className="font-medium text-slate-800">SME Workspace is limited to SMEs</p>
            <p className="text-sm text-slate-500 mt-1">
              Only SMEs named in the alignment sheet can open this page.
            </p>
          </CardContent>
        </Card>
      )}

      {data?.authorized && (
        <>
          {data.note && (
            <div className="flex items-center gap-2 rounded-lg border border-indigo-100 bg-indigo-50 px-3 py-2 text-xs font-medium text-indigo-700">
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{data.note}</span>
            </div>
          )}

          <SupervisorRatioBreakup
            rows={data.supervisors || []}
            onMark={handleMark}
            busyKey={busyKey}
          />
        </>
      )}
    </div>
  );
}