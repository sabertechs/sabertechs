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
import ReassignFreelancerDialog from "@/components/supervisor/ReassignFreelancerDialog";

const istToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

export default function SupervisorWorkspace() {
  const [date, setDate] = useState(istToday());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [busyKey, setBusyKey] = useState(null);
  const [addSlot, setAddSlot] = useState(null);
  const [reassignSlot, setReassignSlot] = useState(null);
  // Ended slots disappear from the list; a pending one can be brought back to
  // finish marking attendance.
  const [revealedSlots, setRevealedSlots] = useState({});
  const [scrollTarget, setScrollTarget] = useState(null);
  const slotRefs = useRef({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await base44.functions.invoke("getSupervisorWorkspace", { date });
      setData(res.data);
      setLoadError(null);
      // Once an ended slot is fully marked it is no longer pending, so hide it again.
      const pendingKeys = new Set(
        (res.data?.pending_slots || []).map((p) => `${p.project_id}|${p.slot_code}`)
      );
      setRevealedSlots((prev) => {
        const next = {};
        Object.keys(prev).forEach((key) => {
          if (pendingKeys.has(key)) next[key] = true;
        });
        return next;
      });
    } catch (err) {
      // Keep the last good view instead of crashing the page on a failed refresh.
      setLoadError(err?.response?.data?.error || err?.message || "Could not load your slots.");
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

  useEffect(() => {
    if (!scrollTarget) return;
    slotRefs.current[scrollTarget]?.scrollIntoView({ behavior: "smooth", block: "center" });
    setScrollTarget(null);
  }, [scrollTarget, revealedSlots]);

  const revealSlot = (key) => {
    setRevealedSlots((prev) => ({ ...prev, [key]: true }));
    setScrollTarget(key);
  };

  const visibleSlots = (data?.slots || []).filter((slot) => {
    const key = `${slot.project_id}|${slot.slot_code}`;
    return slot.state !== "past" || !!revealedSlots[key];
  });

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
    } catch (err) {
      setLoadError(err?.response?.data?.error || err?.message || "Attendance could not be saved. Please try again.");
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

      {loadError && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
          <AlertTriangle className="mt-px h-4 w-4 shrink-0" />
          <span>{loadError}</span>
        </div>
      )}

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
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 flex-shrink-0 text-amber-600" />
                <p className="text-xs font-medium text-amber-900">
                  Attendance not marked for {data.pending_slots.length === 1 ? "an ended slot" : "ended slots"}
                </p>
              </div>
              <div className="mt-1.5 space-y-1">
                {data.pending_slots.map((pending) => {
                  const key = `${pending.project_id}|${pending.slot_code}`;
                  return (
                    <div key={key} className="flex items-center justify-between gap-2">
                      <p className="truncate text-xs text-amber-900">
                        {pending.slot_name} ({pending.start_time}–{pending.end_time}) · {pending.pending} not marked
                      </p>
                      <Button
                        size="sm"
                        className="h-7 shrink-0 bg-amber-600 px-2 text-xs hover:bg-amber-700"
                        onClick={() => revealSlot(key)}
                      >
                        Complete
                      </Button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="grid gap-3 lg:grid-cols-3 lg:items-start">
            <div className="lg:col-start-3 lg:row-start-1 lg:sticky lg:top-4">
              <SupervisorOtpPanel date={data.date} />
            </div>

            <div className="space-y-3 lg:col-span-2 lg:col-start-1 lg:row-start-1">
              {visibleSlots.length === 0 && (
                <Card className="border-slate-200 shadow-none">
                  <CardContent className="py-10 text-center text-sm text-slate-500">
                    {data.slots.length === 0
                      ? "No slots assigned to you on this date."
                      : "All slots for this date are over."}
                  </CardContent>
                </Card>
              )}

              {visibleSlots.map((slot) => {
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
                      onReassign={setReassignSlot}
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

      {reassignSlot && (
        <ReassignFreelancerDialog
          key={`${reassignSlot.project_id}|${reassignSlot.slot_code}`}
          open={!!reassignSlot}
          onOpenChange={(open) => {
            if (!open) setReassignSlot(null);
          }}
          slot={reassignSlot}
          workDate={data?.date}
          onDone={async () => {
            setReassignSlot(null);
            await load();
          }}
        />
      )}
    </div>
  );
}