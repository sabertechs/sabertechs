import React, { useCallback, useEffect, useMemo, useState } from "react";
import { base44 } from "@/api/base44Client";
import { format } from "date-fns";
import { Clock, Loader2, RefreshCw, ShieldAlert } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import SmeAttendanceRatio from "@/components/sme/SmeAttendanceRatio";
import SupervisorBreakupTable from "@/components/sme/SupervisorBreakupTable";
import SupervisorSlotCard from "@/components/sme/SupervisorSlotCard";

const istToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

export default function SmeWorkspace() {
  const [date, setDate] = useState(istToday());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await base44.functions.invoke("getSmeWorkspace", { date });
      setData(res.data);
    } finally {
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

  const slots = useMemo(() => {
    const groups = new Map();
    (data?.rows || []).forEach((row) => {
      const key = `${row.project_id}|${row.slot_code}`;
      if (!groups.has(key)) {
        groups.set(key, {
          project_id: row.project_id,
          project_name: row.project_name,
          slot_code: row.slot_code,
          slot_name: row.slot_name,
          start_time: row.start_time,
          end_time: row.end_time,
          supervisors: [],
        });
      }
      groups.get(key).supervisors.push(row);
    });
    return [...groups.values()];
  }, [data?.rows]);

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
            {data?.sme_name ? `${data.sme_name} · supervisor attendance` : "Supervisor attendance"}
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

          <SmeAttendanceRatio stats={data.stats} />

          <SupervisorBreakupTable supervisors={data.supervisors || []} />

          {slots.length === 0 ? (
            <Card className="border-slate-200 shadow-none">
              <CardContent className="py-10 text-center text-sm text-slate-500">
                No supervisors aligned to you for this slot.
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-3 lg:grid-cols-2">
              {slots.map((slot) => (
                <SupervisorSlotCard
                  key={`${slot.project_id}|${slot.slot_code}`}
                  slot={slot}
                  onMark={handleMark}
                  busyKey={busyKey}
                />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}