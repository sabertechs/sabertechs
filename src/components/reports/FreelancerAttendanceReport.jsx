import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { format, startOfMonth } from "date-fns";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Download, Loader2 } from "lucide-react";
import ReportShell from "./ReportShell";
import { downloadCSV } from "./reportUtils";

const PREVIEW_LIMIT = 200;

const STATUS_STYLES = {
  present: "bg-green-100 text-green-700",
  absent: "bg-red-100 text-red-700",
  half_day: "bg-amber-100 text-amber-700",
  not_marked: "bg-orange-100 text-orange-700",
};

export default function FreelancerAttendanceReport({ onBack }) {
  const today = format(new Date(), "yyyy-MM-dd");
  const [fromDate, setFromDate] = useState(format(startOfMonth(new Date()), "yyyy-MM-dd"));
  const [toDate, setToDate] = useState(today);
  const [projectFilter, setProjectFilter] = useState("all");
  const [slotFilter, setSlotFilter] = useState("all");
  const [downloading, setDownloading] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["freelancer-attendance-report", fromDate, toDate, projectFilter, slotFilter],
    queryFn: async () =>
      (
        await base44.functions.invoke("getFreelancerAttendanceReport", {
          from_date: fromDate,
          to_date: toDate,
          project_id: projectFilter,
          slot_code: slotFilter,
          mode: "summary",
        })
      ).data,
    enabled: !!fromDate && !!toDate && fromDate <= toDate,
  });

  const rows = data?.summary || [];
  const totals = data?.totals || {};
  const projects = data?.projects || [];
  const slotCodes = data?.slot_codes || [];
  const previewRows = rows.slice(0, PREVIEW_LIMIT);

  const handleDownloadSummary = () => {
    downloadCSV(
      rows.map((row) => ({
        Freelancer_ID: row.freelancer_id,
        Freelancer_Name: row.freelancer_name,
        Freelancer_Email: row.freelancer_email,
        Projects: row.projects.join(" | "),
        Supervisors: row.supervisors.join(" | "),
        Aligned_Slots: row.aligned,
        Marked: row.marked,
        Present: row.present,
        Absent: row.absent,
        Half_Day: row.half_day,
        Not_Marked: row.not_marked,
        Marking_Percent: row.attendance_percent,
      })),
      `freelancer_attendance_summary_${fromDate}_to_${toDate}.csv`
    );
  };

  const handleDownloadDetails = async () => {
    setDownloading(true);
    try {
      const res = await base44.functions.invoke("getFreelancerAttendanceReport", {
        from_date: fromDate,
        to_date: toDate,
        project_id: projectFilter,
        slot_code: slotFilter,
        mode: "details",
      });
      downloadCSV(
        res.data?.details || [],
        `freelancer_attendance_detail_${fromDate}_to_${toDate}.csv`
      );
    } finally {
      setDownloading(false);
    }
  };

  const stats = [
    { label: "Freelancers", value: totals.freelancers ?? 0, tone: "text-slate-800" },
    { label: "Aligned slots", value: totals.aligned ?? 0, tone: "text-slate-800" },
    { label: "Marked", value: totals.marked ?? 0, tone: "text-indigo-600" },
    { label: "Present", value: totals.present ?? 0, tone: "text-green-600" },
    { label: "Absent", value: totals.absent ?? 0, tone: "text-red-600" },
    { label: "Half day", value: totals.half_day ?? 0, tone: "text-amber-600" },
    { label: "Not marked", value: totals.not_marked ?? 0, tone: "text-orange-600" },
  ];

  return (
    <ReportShell
      title="Freelancer Attendance"
      description="Alignment vs supervisor-marked attendance for every freelancer"
      onBack={onBack}
      onDownload={handleDownloadSummary}
      loading={isLoading}
      rowCount={rows.length}
      extraActions={
        <Button
          variant="outline"
          onClick={handleDownloadDetails}
          disabled={downloading || isLoading || rows.length === 0}
        >
          {downloading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Download className="w-4 h-4 mr-2" />}
          Detailed CSV
        </Button>
      }
    >
      <Card className="border-0 shadow-sm">
        <CardContent className="pt-6">
          <div className="flex flex-wrap items-end gap-4">
            <div>
              <Label className="text-xs text-slate-500">From</Label>
              <Input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="w-40" />
            </div>
            <div>
              <Label className="text-xs text-slate-500">To</Label>
              <Input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="w-40" />
            </div>
            <div>
              <Label className="text-xs text-slate-500">Project</Label>
              <Select value={projectFilter} onValueChange={setProjectFilter}>
                <SelectTrigger className="w-52">
                  <SelectValue placeholder="All projects" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All projects</SelectItem>
                  {projects.map((p) => (
                    <SelectItem key={p} value={p}>{p}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs text-slate-500">Slot</Label>
              <Select value={slotFilter} onValueChange={setSlotFilter}>
                <SelectTrigger className="w-40">
                  <SelectValue placeholder="All slots" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All slots</SelectItem>
                  {slotCodes.map((code) => (
                    <SelectItem key={code} value={code}>{code}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {isLoading && (
              <span className="text-sm text-slate-500 flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" /> Loading...
              </span>
            )}
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
        {stats.map((stat) => (
          <Card key={stat.label} className="border-0 shadow-sm text-center py-4">
            <div className={`text-2xl font-bold ${stat.tone}`}>{stat.value}</div>
            <div className="text-xs text-slate-500 mt-1">{stat.label}</div>
          </Card>
        ))}
      </div>

      <Card className="border-0 shadow-sm">
        <CardContent className="p-0">
          {!isLoading && rows.length === 0 ? (
            <p className="text-sm text-slate-500 py-10 text-center">
              No aligned freelancers found for this date range.
            </p>
          ) : (
            <>
              <div className="overflow-x-auto max-h-[520px] overflow-y-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 sticky top-0">
                    <tr className="text-left text-slate-500">
                      <th className="px-4 py-3 font-medium">Freelancer</th>
                      <th className="px-4 py-3 font-medium">Project</th>
                      <th className="px-4 py-3 font-medium">Supervisor</th>
                      <th className="px-4 py-3 font-medium text-right">Aligned</th>
                      <th className="px-4 py-3 font-medium text-right">Present</th>
                      <th className="px-4 py-3 font-medium text-right">Absent</th>
                      <th className="px-4 py-3 font-medium text-right">Half day</th>
                      <th className="px-4 py-3 font-medium text-right">Not marked</th>
                      <th className="px-4 py-3 font-medium text-right">Marked %</th>
                    </tr>
                  </thead>
                  <tbody>
                    {previewRows.map((row) => (
                      <tr key={row.freelancer_id} className="border-b border-slate-100 hover:bg-slate-50">
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-800">{row.freelancer_name}</div>
                          <div className="text-xs text-slate-400">{row.freelancer_email || row.freelancer_id}</div>
                        </td>
                        <td className="px-4 py-3 text-slate-600 text-xs max-w-[150px] truncate">
                          {row.projects.join(", ") || "—"}
                        </td>
                        <td className="px-4 py-3 text-slate-600 text-xs max-w-[150px] truncate">
                          {row.supervisors.join(", ") || "—"}
                        </td>
                        <td className="px-4 py-3 text-right text-slate-700">{row.aligned}</td>
                        <td className="px-4 py-3 text-right text-green-700 font-medium">{row.present}</td>
                        <td className="px-4 py-3 text-right text-red-600 font-medium">{row.absent}</td>
                        <td className="px-4 py-3 text-right text-amber-600">{row.half_day}</td>
                        <td className="px-4 py-3 text-right">
                          <Badge className={row.not_marked > 0 ? STATUS_STYLES.not_marked : STATUS_STYLES.present}>
                            {row.not_marked}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-right text-slate-700">{row.attendance_percent}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {rows.length > PREVIEW_LIMIT && (
                <p className="text-xs text-slate-500 px-4 py-3 border-t border-slate-100">
                  Showing first {PREVIEW_LIMIT} of {rows.length} freelancers. Download the CSV for the full list.
                </p>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </ReportShell>
  );
}