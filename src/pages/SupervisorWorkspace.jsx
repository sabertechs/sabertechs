import React, { useCallback, useEffect, useRef, useState } from "react";
import { base44 } from "@/api/base44Client";
import { format } from "date-fns";
import { AlertTriangle, CalendarDays, Loader2, RefreshCw, UserX } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import SlotCard from "@/components/supervisor/SlotCard";
import SupervisorOtpPanel from "@/components/supervisor/SupervisorOtpPanel";
import AddReplacementDialog from "@/components/supervisor/AddReplacementDialog";

const istToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

export default function SupervisorWorkspace() {
  const [date, setDate] = useState(istToday());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState(null);
  const [addSlot, setAddSlot] = useState(null);
  const slotRefs = useRef({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await base44.functions.invoke("getSupervisorWorkspace", { date });
      setData(res.data);
    } finally {
      setLoading(false);
    }
  }, [date]);

  useEffect(() => {
    load();
  }, [load]);

  // Slots roll over during the day: refresh every minute so the page moves to
  // the new slot on its own.
  useEffect(() => {
    const timer = setInterval(load, 60000);
    return () => clearInterval(timer);
  }, [load]);

  // Bring the live (or next) slot into view when it changes.
  useEffect(() => {
    const key = data?.active_slot_key;
    if (!key) return;
    const node = slotRefs.current[key];
    if (node) node.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [data?.active_slot_key]);

  const handleMark = async (slot, freelancer, status) => {
    const key = `${slot.project_id}|${slot.slot_code}|${freelancer.freelancer_id}`;
    setBusyKey(key);
    try {
      await base44.functions.invoke("manageSlotAttendance", {
        project_id: slot.project_id,
        work_date: data.date,
        slot_code: slot.slot_code,
        freelancer_id: freelancer.freelancer_id,
        status,
      });
      await load();
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-800">Supervisor Workspace</h2>
          <p className="text-slate-500 text-sm">
            {data?.supervisor
              ? `${data.supervisor.full_name} (${data.supervisor.freelancer_id})`
              : "Your assigned slots and freelancers"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Input
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
            className="w-40"
          />
          <Button variant="outline" size="icon" disabled={loading} onClick={load}>
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
          </Button>
        </div>
      </div>

      {loading && !data && (
        <div className="flex items-center justify-center py-16 text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin mr-2" /> Loading your slots...
        </div>
      )}

      {data && !data.supervisor && (
        <Card className="border-0 shadow-sm">
          <CardContent className="py-10 text-center">
            <UserX className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <p className="font-medium text-slate-800">No supervisor record found for your account</p>
            <p className="text-sm text-slate-500 mt-1">
              Ask an admin to add your email to the alignment freelancer master so your slots appear here.
            </p>
          </CardContent>
        </Card>
      )}

      {data?.supervisor && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="text-slate-600">
              <CalendarDays className="w-3 h-3 mr-1" />
              {format(new Date(`${data.date}T00:00:00`), "EEE, d MMM yyyy")}
            </Badge>
            <Badge className="bg-slate-100 text-slate-700">{data.stats.total} freelancers</Badge>
            <Badge className="bg-indigo-100 text-indigo-700">{data.stats.marked} marked</Badge>
            <Badge className="bg-green-100 text-green-700">{data.stats.present} present</Badge>
            <Badge className="bg-red-100 text-red-700">{data.stats.absent} absent</Badge>
          </div>

          {data.pending_slots?.length > 0 && (
            <Card className="border-amber-200 bg-amber-50 shadow-sm">
              <CardContent className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 text-amber-600 mt-0.5 flex-shrink-0" />
                  <div>
                    <p className="font-medium text-amber-900">Previous slot not completed</p>
                    <ul className="text-sm text-amber-800 mt-1 space-y-0.5">
                      {data.pending_slots.map((pending) => (
                        <li key={`${pending.project_id}|${pending.slot_code}`}>
                          {pending.slot_name} ({pending.start_time}–{pending.end_time}) —{" "}
                          {pending.pending} freelancer{pending.pending > 1 ? "s" : ""} not marked
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
                <Button
                  className="bg-amber-600 hover:bg-amber-700"
                  onClick={() => {
                    const first = data.pending_slots[0];
                    slotRefs.current[`${first.project_id}|${first.slot_code}`]?.scrollIntoView({
                      behavior: "smooth",
                      block: "center",
                    });
                  }}
                >
                  Complete now
                </Button>
              </CardContent>
            </Card>
          )}

          <SupervisorOtpPanel date={data.date} />

          {data.slots.length === 0 && (
            <Card className="border-0 shadow-sm">
              <CardContent className="py-10 text-center text-slate-500">
                No slots assigned to you on this date.
              </CardContent>
            </Card>
          )}

          <div className="space-y-3">
            {data.slots.map((slot) => {
              const key = `${slot.project_id}|${slot.slot_code}`;
              return (
                <div
                  key={key}
                  ref={(node) => {
                    slotRefs.current[key] = node;
                  }}
                >
                  <SlotCard
                    slot={slot}
                    onMark={handleMark}
                    onAdd={() => setAddSlot(slot)}
                    busyKey={busyKey}
                    isActive={data.active_slot_key === key}
                  />
                </div>
              );
            })}
          </div>
        </>
      )}

      {addSlot && (
        <AddReplacementDialog
          key={`${addSlot.project_id}|${addSlot.slot_code}`}
          open={!!addSlot}
          onOpenChange={(open) => {
            if (!open) setAddSlot(null);
          }}
          slot={addSlot}
          workDate={data?.date}
          onAdded={async () => {
            setAddSlot(null);
            await load();
          }}
        />
      )}
    </div>
  );
}