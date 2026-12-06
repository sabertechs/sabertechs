import React, { useCallback, useEffect, useRef, useState } from "react";
import { base44 } from "@/api/base44Client";
import { format } from "date-fns";
import { AlertTriangle, Loader2, RefreshCw, UserX } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import SlotCard from "@/components/supervisor/SlotCard";
import StatsStrip from "@/components/supervisor/StatsStrip";
import SupervisorOtpPanel from "@/components/supervisor/SupervisorOtpPanel";
import AddReplacementDialog from "@/components/supervisor/AddReplacementDialog";
import ReassignSupervisorDialog from "@/components/supervisor/ReassignSupervisorDialog";

const istToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

export default function SupervisorWorkspace() {
  const [date, setDate] = useState(istToday());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState(null);
  const [addSlot, setAddSlot] = useState(null);
  const [reassignTarget, setReassignTarget] = useState(null);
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
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-slate-800">Supervisor Workspace</h2>
          <p className="truncate text-xs text-slate-500">
            {data?.supervisor
              ? `${data.supervisor.full_name} (${data.supervisor.freelancer_id})`
              : "Your assigned slots and freelancers"}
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
          <Loader2 className="w-5 h-5 animate-spin mr-2" /> Loading your slots...
        </div>
      )}

      {data && !data.supervisor && (
        <Card className="border-slate-200 shadow-none">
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
          <StatsStrip stats={data.stats} />

          {data.pending_slots?.length > 0 && (
            <div className="flex flex-col gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 flex-shrink-0" />
                <p className="text-xs leading-relaxed text-amber-900">
                  <span className="font-medium">Previous slot not completed · </span>
                  {data.pending_slots
                    .map(
                      (pending) =>
                        `${pending.slot_name} (${pending.start_time}–${pending.end_time}) — ${pending.pending} not marked`
                    )
                    .join(" · ")}
                </p>
              </div>
              <Button
                size="sm"
                className="h-8 bg-amber-600 text-xs hover:bg-amber-700"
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
            </div>
          )}

          <div className="grid gap-3 lg:grid-cols-3 lg:items-start">
            <div className="lg:col-start-3 lg:row-start-1 lg:sticky lg:top-4">
              <SupervisorOtpPanel date={data.date} />
            </div>

            <div className="space-y-3 lg:col-span-2 lg:col-start-1 lg:row-start-1">
              {data.slots.length === 0 && (
                <Card className="border-slate-200 shadow-none">
                  <CardContent className="py-10 text-center text-sm text-slate-500">
                    No slots assigned to you on this date.
                  </CardContent>
                </Card>
              )}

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
                      onReassign={(targetSlot, freelancer) => setReassignTarget({ slot: targetSlot, freelancer })}
                      busyKey={busyKey}
                      isActive={data.active_slot_key === key}
                    />
                  </div>
                );
              })}
            </div>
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

      {reassignTarget && (
        <ReassignSupervisorDialog
          key={`${reassignTarget.slot.project_id}|${reassignTarget.slot.slot_code}|${reassignTarget.freelancer.freelancer_id}`}
          open={!!reassignTarget}
          onOpenChange={(open) => {
            if (!open) setReassignTarget(null);
          }}
          slot={reassignTarget.slot}
          freelancer={reassignTarget.freelancer}
          workDate={data?.date}
          onDone={async () => {
            setReassignTarget(null);
            await load();
          }}
        />
      )}
    </div>
  );
}