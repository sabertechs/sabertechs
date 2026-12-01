import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Search, User } from "lucide-react";
import ReportShell from "./ReportShell";
import { downloadCSV } from "./reportUtils";

const MODULE_OPTIONS = [
  { value: "all", label: "All modules" },
  { value: "projects", label: "Projects" },
  { value: "freelancers", label: "Freelancers" },
  { value: "payroll", label: "Payroll" },
];

const ACTION_OPTIONS = [
  { value: "all", label: "All actions" },
  { value: "created", label: "Created" },
  { value: "updated", label: "Updated" },
  { value: "deleted", label: "Deleted" },
  { value: "deactivated", label: "Deactivated" },
  { value: "uploaded", label: "Bulk upload" },
  { value: "accepted", label: "Accepted" },
  { value: "rejected", label: "Rejected" },
  { value: "payment_status", label: "Payment status" },
];

const ACTION_STYLES = {
  created: "bg-green-100 text-green-700",
  updated: "bg-blue-100 text-blue-700",
  deleted: "bg-red-100 text-red-700",
  deactivated: "bg-slate-200 text-slate-700",
  uploaded: "bg-purple-100 text-purple-700",
  assigned: "bg-amber-100 text-amber-700",
  accepted: "bg-green-100 text-green-700",
  rejected: "bg-red-100 text-red-700",
  payment_status: "bg-amber-100 text-amber-700",
  status_changed: "bg-blue-100 text-blue-700",
};

function formatIST(value) {
  if (!value) return "";
  return new Date(value).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function ActivityLogReport({ onBack }) {
  const [moduleFilter, setModuleFilter] = useState("all");
  const [actionFilter, setActionFilter] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [search, setSearch] = useState("");

  const { data: logs = [], isLoading } = useQuery({
    queryKey: ["activity-logs", moduleFilter, actionFilter, dateFrom, dateTo],
    queryFn: async () => {
      const query = {};
      const range = [];
      if (moduleFilter !== "all") query.module = moduleFilter;
      if (actionFilter !== "all") query.action = actionFilter;
      if (dateFrom) range.push({ created_date: { $gte: new Date(`${dateFrom}T00:00:00`).toISOString() } });
      if (dateTo) range.push({ created_date: { $lte: new Date(`${dateTo}T23:59:59`).toISOString() } });
      if (range.length) query.$and = range;
      const page = await base44.entities.ActivityLog.filter(query, { sort: "-created_date", limit: 500 });
      return page.items || [];
    },
  });

  const filtered = logs.filter((log) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return [log.details, log.entity_name, log.actor_name, log.actor_email, log.source, log.entity_type]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(q));
  });

  const handleDownload = () => {
    downloadCSV(
      filtered.map((log) => ({
        "Date & Time (IST)": formatIST(log.created_date),
        Module: log.module,
        Action: log.action,
        "Record Type": log.entity_type || "",
        Record: log.entity_name || "",
        "What Happened": log.details || "",
        Changes: (log.changes || []).map((c) => `${c.field}: ${c.from} -> ${c.to}`).join(" | "),
        "Done By": log.actor_name || "",
        "Actor Email": log.actor_email || "",
        "Actor ID": log.actor_id || "",
        Source: log.source || "",
      })),
      `activity_log_${new Date().toISOString().slice(0, 10)}.csv`
    );
  };

  return (
    <ReportShell
      title="Activity Log"
      description="Every project and freelancer action with who did it, when and what changed"
      onBack={onBack}
      onDownload={handleDownload}
      loading={isLoading}
      rowCount={filtered.length}
    >
      <Card className="border-0 shadow-sm">
        <CardContent className="p-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="relative">
            <Label className="text-xs text-slate-500">Search</Label>
            <Search className="absolute left-3 top-[34px] w-4 h-4 text-slate-400" />
            <Input
              className="pl-9 mt-1"
              placeholder="Name, email, detail..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div>
            <Label className="text-xs text-slate-500">Module</Label>
            <Select value={moduleFilter} onValueChange={setModuleFilter}>
              <SelectTrigger className="mt-1">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MODULE_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs text-slate-500">Action</Label>
            <Select value={actionFilter} onValueChange={setActionFilter}>
              <SelectTrigger className="mt-1">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ACTION_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs text-slate-500">From</Label>
            <Input type="date" className="mt-1" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
          </div>
          <div>
            <Label className="text-xs text-slate-500">To</Label>
            <Input type="date" className="mt-1" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
          </div>
        </CardContent>
      </Card>

      <Card className="border-0 shadow-sm">
        <CardContent className="p-0">
          {isLoading ? (
            <div className="py-16 text-center text-slate-500">Loading activity log...</div>
          ) : filtered.length === 0 ? (
            <div className="py-16 text-center text-slate-500">No activity found for these filters</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-100">
                  <tr className="text-left text-xs uppercase tracking-wide text-slate-500">
                    <th className="px-4 py-3 font-semibold">Date &amp; Time (IST)</th>
                    <th className="px-4 py-3 font-semibold">Module</th>
                    <th className="px-4 py-3 font-semibold">Action</th>
                    <th className="px-4 py-3 font-semibold">What happened</th>
                    <th className="px-4 py-3 font-semibold">Done by</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50 align-top">
                      <td className="px-4 py-3 whitespace-nowrap text-slate-600">{formatIST(log.created_date)}</td>
                      <td className="px-4 py-3">
                        <span className="capitalize text-slate-700">{log.module}</span>
                      </td>
                      <td className="px-4 py-3">
                        <Badge className={`border-0 ${ACTION_STYLES[log.action] || "bg-slate-100 text-slate-700"}`}>
                          {log.action?.replace(/_/g, " ")}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-slate-700 max-w-md">
                        <p>{log.details}</p>
                        {log.changes?.length > 0 && (
                          <ul className="mt-1 space-y-0.5 text-xs text-slate-500">
                            {log.changes.map((c, idx) => (
                              <li key={idx}>
                                <span className="font-medium text-slate-600">{c.field}:</span> {c.from} → {c.to}
                              </li>
                            ))}
                          </ul>
                        )}
                        {log.source && <p className="mt-1 text-xs text-slate-400">{log.source}</p>}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 text-slate-700">
                          <User className="w-3.5 h-3.5 text-slate-400" />
                          <span>{log.actor_name || "Unknown"}</span>
                        </div>
                        <p className="text-xs text-slate-500">{log.actor_email}</p>
                        {log.actor_id && <p className="text-[10px] text-slate-400">ID: {log.actor_id}</p>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </ReportShell>
  );
}