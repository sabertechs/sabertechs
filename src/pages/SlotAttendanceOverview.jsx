import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { format } from "date-fns";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2, RefreshCw, CalendarCheck } from "lucide-react";
import SlotOverviewCards from "@/components/attendance/SlotOverviewCards";
import SlotBreakdownTable from "@/components/attendance/SlotBreakdownTable";
import SupervisorRatioTable from "@/components/attendance/SupervisorRatioTable";
import SupervisorBreakdownTable from "@/components/attendance/SupervisorBreakdownTable";

export default function SlotAttendanceOverview() {
  const [workDate, setWorkDate] = useState(format(new Date(), "yyyy-MM-dd"));

  // Attendance is marked through the day, so the page keeps itself current.
  const { data, isLoading, isFetching, refetch, dataUpdatedAt } = useQuery({
    queryKey: ["slot-attendance-overview", workDate],
    queryFn: async () =>
      (await base44.functions.invoke("getSlotAttendanceOverview", { work_date: workDate })).data,
    enabled: !!workDate,
    refetchInterval: 30000,
  });

  const rows = data?.rows || [];
  const totals = data?.totals || {};
  const supervisors = data?.supervisors || [];
  const supervisorRows = data?.supervisor_rows || [];
  const updatedAt = dataUpdatedAt ? format(new Date(dataUpdatedAt), "HH:mm:ss") : null;

  return (
    <div className="space-y-4">
      <Card className="border-0 shadow-sm">
        <CardContent className="pt-6">
          <div className="flex flex-wrap items-end gap-4">
            <div>
              <Label className="text-xs text-slate-500">Work date</Label>
              <Input
                type="date"
                value={workDate}
                onChange={(e) => setWorkDate(e.target.value)}
                className="w-40"
              />
            </div>
            <Button variant="outline" onClick={() => refetch()} disabled={isFetching}>
              {isFetching ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4 mr-2" />
              )}
              Refresh
            </Button>
            <p className="text-xs text-slate-500 pb-2">
              Slot and supervisor attendance for freelancers — separate from permanent employee attendance.
            </p>
            <p className="text-xs text-slate-400 pb-2">
              Auto-refreshes every 30s{updatedAt ? ` · updated ${updatedAt}` : ""}
            </p>
          </div>
        </CardContent>
      </Card>

      <SlotOverviewCards totals={totals} />

      {isLoading ? (
        <Card className="border-0 shadow-sm">
          <CardContent className="py-16 flex items-center justify-center text-slate-500 gap-2">
            <Loader2 className="w-5 h-5 animate-spin" /> Loading overview...
          </CardContent>
        </Card>
      ) : rows.length === 0 ? (
        <Card className="border-0 shadow-sm">
          <CardContent className="py-16 text-center">
            <CalendarCheck className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <p className="text-sm text-slate-500">No slots are set up for this date.</p>
          </CardContent>
        </Card>
      ) : (
        <>
          <SlotBreakdownTable rows={rows} totals={totals} />
          <SupervisorBreakdownTable rows={supervisorRows} />
          <SupervisorRatioTable rows={supervisors} />
        </>
      )}
    </div>
  );
}