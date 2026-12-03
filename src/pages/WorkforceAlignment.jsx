import React, { useCallback, useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Loader2, CalendarClock } from "lucide-react";
import { fetchAllRecords } from "@/lib/paginatedFetch";
import AlignmentImportPanel from "@/components/alignment/AlignmentImportPanel";
import AlignmentTable from "@/components/alignment/AlignmentTable";

const TABS = [
  { id: "import", label: "Import" },
  { id: "slots", label: "Slots" },
  { id: "freelancers", label: "Freelancers" },
  { id: "availability", label: "Availability" },
  { id: "supervisors", label: "Supervisors" },
  { id: "assignments", label: "Alignment" },
  { id: "centres", label: "Centres" },
];

const fmtDate = (v) => {
  if (!v) return "—";
  const [y, m, d] = String(v).slice(0, 10).split("-");
  return y && m && d ? `${d}-${m}-${y}` : v;
};

const COLUMNS = {
  slots: [
    { key: "project_id", label: "Project" },
    { key: "work_date", label: "Date", render: (r) => fmtDate(r.work_date) },
    { key: "slot_code", label: "Slot" },
    { key: "slot_name", label: "Name" },
    { key: "start_time", label: "Start" },
    { key: "end_time", label: "End" },
    { key: "work_mode", label: "Mode" },
  ],
  freelancers: [
    { key: "freelancer_id", label: "ID" },
    { key: "full_name", label: "Name" },
    { key: "email", label: "Email" },
    { key: "mobile", label: "Mobile" },
    { key: "work_type", label: "Work type" },
    { key: "default_centre_id", label: "Centre" },
    { key: "status", label: "Status" },
  ],
  availability: [
    { key: "project_id", label: "Project" },
    { key: "work_date", label: "Date", render: (r) => fmtDate(r.work_date) },
    { key: "slot_code", label: "Slot" },
    { key: "freelancer_id", label: "Freelancer" },
    { key: "availability", label: "Availability", render: (r) => <Badge variant="outline">{r.availability}</Badge> },
    { key: "work_mode", label: "Mode" },
    { key: "centre_id", label: "Centre" },
    { key: "remarks", label: "Remarks" },
  ],
  supervisors: [
    { key: "project_id", label: "Project" },
    { key: "supervisor_id", label: "Supervisor" },
    { key: "supervisor_mode", label: "Mode" },
    { key: "max_team_size", label: "Max team" },
    { key: "can_work_as_freelancer", label: "Can freelance", render: (r) => (r.can_work_as_freelancer ? "Yes" : "No") },
    { key: "supervisor_status", label: "Status" },
    { key: "notes", label: "Notes" },
  ],
  assignments: [
    { key: "project_id", label: "Project" },
    { key: "work_date", label: "Date", render: (r) => fmtDate(r.work_date) },
    { key: "slot_code", label: "Slot" },
    { key: "freelancer_id", label: "Freelancer" },
    { key: "supervisor_id", label: "Supervisor" },
    { key: "work_mode", label: "Mode" },
    { key: "centre_id", label: "Centre" },
    { key: "lock_assignment", label: "Locked", render: (r) => (r.lock_assignment ? "Yes" : "No") },
  ],
  centres: [
    { key: "centre_id", label: "Centre ID" },
    { key: "centre_name", label: "Name" },
    { key: "address", label: "Address" },
    { key: "status", label: "Status" },
  ],
};

const ENTITY_FOR_TAB = {
  slots: "WorkSlot",
  freelancers: "AlignmentFreelancer",
  availability: "SlotAvailability",
  supervisors: "SlotSupervisor",
  assignments: "SlotAssignment",
  centres: "CentreMaster",
};

export default function WorkforceAlignment() {
  const [activeTab, setActiveTab] = useState("import");
  const [data, setData] = useState({});
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    const [slots, freelancers, availability, supervisors, assignments, centres] = await Promise.all([
      fetchAllRecords(base44.entities.WorkSlot, {}, "-work_date"),
      fetchAllRecords(base44.entities.AlignmentFreelancer, {}, "freelancer_id"),
      fetchAllRecords(base44.entities.SlotAvailability, {}, "-work_date"),
      fetchAllRecords(base44.entities.SlotSupervisor, {}, "project_id"),
      fetchAllRecords(base44.entities.SlotAssignment, {}, "-work_date"),
      fetchAllRecords(base44.entities.CentreMaster, {}, "centre_id"),
    ]);
    setData({ slots, freelancers, availability, supervisors, assignments, centres });
    setLoading(false);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const entity = ENTITY_FOR_TAB[activeTab];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
          <CalendarClock className="w-7 h-7 text-indigo-600" />
          Workforce Alignment
        </h1>
        <p className="text-slate-500 mt-1">
          Phase 1 — project slots, freelancer availability, supervisors and initial alignment
        </p>
      </div>

      <div className="flex gap-1 overflow-x-auto pb-1">
        {TABS.map((tab) => {
          const count = data[tab.id]?.length;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${
                activeTab === tab.id
                  ? "bg-indigo-600 text-white"
                  : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
              }`}
            >
              {tab.label}
              {typeof count === "number" && (
                <span className={activeTab === tab.id ? "ml-1.5 text-indigo-200" : "ml-1.5 text-slate-400"}>
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {activeTab === "import" ? (
        <AlignmentImportPanel onImported={loadData} />
      ) : (
        <Card className="border-0 shadow-sm">
          <CardContent className="p-4 sm:p-6">
            {loading ? (
              <div className="py-10 text-center">
                <Loader2 className="w-6 h-6 mx-auto text-indigo-500 animate-spin" />
                <p className="text-slate-500 text-sm mt-2">Loading...</p>
              </div>
            ) : (
              <AlignmentTable
                columns={COLUMNS[activeTab]}
                rows={data[activeTab] || []}
                emptyMessage={`No ${TABS.find((t) => t.id === activeTab)?.label.toLowerCase()} yet — import the alignment workbook to add them.`}
              />
            )}
            {!loading && entity && (
              <p className="text-xs text-slate-400 mt-4">
                Showing all {data[activeTab]?.length || 0} records
              </p>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}