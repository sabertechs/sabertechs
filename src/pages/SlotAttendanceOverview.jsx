import React from "react";
import { useQuery } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { format } from "date-fns";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Loader2, RefreshCw, Clock } from "lucide-react";
import SlotOverviewCards from "@/components/attendance/SlotOverviewCards";
import SlotBreakdownTable from "@/components/attendance/SlotBreakdownTable";
import SupervisorRatioTable from "@/components/attendance/SupervisorRatioTable";
import SmeBreakdownTable from "@/components/attendance/SmeBreakdownTable";

export default function SlotAttendanceOverview() {
  // Attendance is marked through the day, so the page keeps itself current and
  // only ever shows the slot that is running right now.
  const { data, isLoading, isFetching, refetch, dataUpdatedAt } = useQuery({
    queryKey: ["slot-attendance-overview"],
    queryFn: async () => (await base44.functions.invoke("getSlotAttendanceOverview", {})).data,
    refetchInterval: 60000,
  });

  const rows = data?.rows || [];
  const totals = data?.totals || {};
  const supervisors = data?.supervisors || [];
  const smeRows = data?.sme_rows || [];
  const activeSlots = data?.active_slots || [];
  const updatedAt = dataUpdatedAt ? format(new Date(dataUpdatedAt), "HH:mm:ss") : null;

  return (
    <div className="space-y-4">
      <Card className="border-0 shadow-sm">
        <CardContent className="pt-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-indigo-50 flex items-center justify-center">
                <Clock className="w-5 h-5 text-indigo-600" />
              </div>
              <div>
                <p className="text-xs text-slate-500">
                  Slot in progress · {format(new Date(), "dd MMM yyyy")}
                </p>
                {activeSlots.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-2 mt-1">
                    {activeSlots.map((slot) => (
                      <Badge
                        key={`${slot.project_id}|${slot.slot_code}`}
                        className="bg-indigo-600 text-white"
                      >
                        {[slot.slot_code, slot.slot_name].filter(Boolean).join(" ")} · {slot.start_time}–
                        {slot.end_time}
                      </Badge>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-slate-600 mt-0.5">No slot in progress</p>
                )}
              </div>
            </div>
            <div className="flex items-center gap-3">
              <p className="text-xs text-slate-400">
                Auto-refreshes every 60s{updatedAt ? ` · updated ${updatedAt}` : ""}
              </p>
              <Button variant="outline" onClick={() => refetch()} disabled={isFetching}>
                {isFetching ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <RefreshCw className="w-4 h-4 mr-2" />
                )}
                Refresh
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {isLoading ? (
        <Card className="border-0 shadow-sm">
          <CardContent className="py-16 flex items-center justify-center text-slate-500 gap-2">
            <Loader2 className="w-5 h-5 animate-spin" /> Loading current slot...
          </CardContent>
        </Card>
      ) : activeSlots.length === 0 ? (
        <Card className="border-0 shadow-sm">
          <CardContent className="py-16 text-center">
            <Clock className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <p className="text-sm font-medium text-slate-700">No slot is running right now</p>
            <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
              This page shows only the slot in progress. For earlier slots and dates, open Reports →
              Freelancer Attendance.
            </p>
          </CardContent>
        </Card>
      ) : (
        <>
          <SlotOverviewCards totals={totals} />
          <SlotBreakdownTable rows={rows} totals={totals} />
          <SmeBreakdownTable rows={smeRows} note={data?.note} />
          <SupervisorRatioTable rows={supervisors} />
        </>
      )}
    </div>
  );
}