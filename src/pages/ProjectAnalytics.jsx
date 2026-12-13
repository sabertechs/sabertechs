import React, { useState, useMemo } from "react";
import { base44 } from "@/api/base44Client";
import { useQuery } from "@tanstack/react-query";
import { format, parseISO, isAfter } from "date-fns";

const getTodayIST = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
import { fetchAllRecords } from "@/lib/paginatedFetch";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend } from "recharts";
import { Briefcase, CheckCircle, Clock, AlertTriangle, TrendingUp, IndianRupee, MapPin, Trophy, TrendingDown, Users, XCircle, Camera } from "lucide-react";

const STATUS_COLORS = {
  draft: "#94a3b8",
  open: "#22c55e",
  in_progress: "#a855f7",
  completed: "#3b82f6",
  cancelled: "#ef4444",
};

const PRIORITY_COLORS = {
  low: "#22c55e",
  medium: "#f59e0b",
  high: "#ef4444",
};

export default function ProjectAnalytics() {
  const [dateFrom, setDateFrom] = useState(getTodayIST);
  const [dateTo, setDateTo] = useState(getTodayIST);
  const [workMode, setWorkMode] = useState("all");
  const [priority, setPriority] = useState("all");

  // All four data sources are paginated through fetchAllRecords to bypass the
  // ~100 record default cap on list()/filter(). Without this, approved
  // applications and attendance tasks beyond the first ~100 records are
  // silently dropped, causing undercounted metrics.
  const { data: projects = [], isLoading } = useQuery({
    queryKey: ["projects"],
    queryFn: () => fetchAllRecords(base44.entities.Project),
  });

  const { data: applications = [] } = useQuery({
    queryKey: ["allApplications"],
    queryFn: () => fetchAllRecords(base44.entities.ProjectApplication),
  });

  const { data: allTasks = [] } = useQuery({
    queryKey: ["allProjectTasks"],
    queryFn: () => fetchAllRecords(base44.entities.ProjectTask),
  });

  const { data: allResponses = [] } = useQuery({
    queryKey: ["allTaskResponses"],
    queryFn: () => fetchAllRecords(base44.entities.TaskResponse),
  });

  // Apply filters
  const filtered = useMemo(() => {
    return projects.filter((p) => {
      if (workMode !== "all" && p.work_mode !== workMode) return false;
      if (priority !== "all" && p.priority !== priority) return false;
      if (dateFrom || dateTo) {
        const projectStart = p.start_date ? parseISO(p.start_date) : null;
        const projectEnd = p.end_date ? parseISO(p.end_date) : null;
        // Project must overlap the selected date range
        if (dateFrom && projectEnd && projectEnd < parseISO(dateFrom)) return false;
        if (dateTo && projectStart && projectStart > parseISO(dateTo)) return false;
        // If project has no dates, exclude it when a date filter is active
        if (!projectStart && !projectEnd) return false;
      }
      return true;
    });
  }, [projects, workMode, priority, dateFrom, dateTo]);

  // Key metrics
  const metrics = useMemo(() => {
    const total = filtered.length;
    const byStatus = filtered.reduce((acc, p) => {
      acc[p.status] = (acc[p.status] || 0) + 1;
      return acc;
    }, {});

    const payouts = filtered.filter((p) => p.payout > 0).map((p) => p.payout);
    const avgPayout = payouts.length ? payouts.reduce((a, b) => a + b, 0) / payouts.length : 0;
    const totalPayout = payouts.reduce((a, b) => a + b, 0);

    const completed = filtered.filter((p) => p.status === "completed");
    const completedOnTime = completed.filter((p) => {
      if (!p.end_date) return true;
      // If updated_date (proxy for completion date) is before or on end_date, it's on time
      return !isAfter(parseISO(p.updated_date), parseISO(p.end_date));
    });
    const completedOverdue = completed.length - completedOnTime.length;

    const totalSlots = filtered.reduce((sum, p) => sum + (p.total_slots || 0), 0);
    const filledSlots = filtered.reduce((sum, p) => sum + (p.filled_slots || 0), 0);

    return {
      total,
      byStatus,
      avgPayout,
      totalPayout,
      completedOnTime: completedOnTime.length,
      completedOverdue,
      totalSlots,
      filledSlots,
    };
  }, [filtered]);

  // Chart data
  const statusChartData = Object.entries(metrics.byStatus).map(([status, count]) => ({
    name: status.replace("_", " "),
    count,
    fill: STATUS_COLORS[status] || "#94a3b8",
  }));

  const priorityChartData = useMemo(() => {
    const byPriority = filtered.reduce((acc, p) => {
      const key = p.priority || "medium";
      acc[key] = (acc[key] || 0) + 1;
      return acc;
    }, {});
    return Object.entries(byPriority).map(([key, count]) => ({
      name: key,
      count,
      fill: PRIORITY_COLORS[key] || "#94a3b8",
    }));
  }, [filtered]);

  const workModeChartData = useMemo(() => {
    const byMode = filtered.reduce((acc, p) => {
      const key = p.work_mode || "unknown";
      acc[key] = (acc[key] || 0) + 1;
      return acc;
    }, {});
    return Object.entries(byMode).map(([key, count]) => ({
      name: key === "centre" ? "Centre Based" : key.charAt(0).toUpperCase() + key.slice(1),
      value: count,
    }));
  }, [filtered]);

  const onTimeData = [
    { name: "On Time", value: metrics.completedOnTime, fill: "#22c55e" },
    { name: "Overdue", value: metrics.completedOverdue, fill: "#ef4444" },
  ].filter((d) => d.value > 0);

  // --- Manpower & Centre Attendance ---
  // Attendance respects the date-range filter. When no range is set, it counts
  // all submissions (all-time) so historical check-ins remain visible.
  const attendanceRangeLabel = dateFrom || dateTo
    ? `${dateFrom || 'Start'} → ${dateTo || 'Today'}`
    : 'All Time';
  const inAttendanceRange = (submissionDate) => {
    if (!submissionDate) return false;
    const d = format(new Date(submissionDate), 'yyyy-MM-dd');
    if (dateFrom && d < dateFrom) return false;
    if (dateTo && d > dateTo) return false;
    return true;
  };

  // Identify attendance task IDs per project: tasks whose title indicates a
  // selfie / attendance / geotag check-in (any task type).
  const attendanceTaskIdsByProject = useMemo(() => {
    const map = {};
    allTasks.forEach(t => {
      if (/selfie|attendance|geotag/i.test(t.title || '')) {
        if (!map[t.project_id]) map[t.project_id] = [];
        map[t.project_id].push(t.id);
      }
    });
    return map;
  }, [allTasks]);

  // Accepted applications grouped by project
  const acceptedByProject = useMemo(() => {
    const map = {};
    applications.forEach(a => {
      if (a.status === 'accepted') {
        if (!map[a.project_id]) map[a.project_id] = [];
        map[a.project_id].push(a);
      }
    });
    return map;
  }, [applications]);

  // Today's attendance per project (for filtered projects with assigned freelancers)
  const attendanceByProject = useMemo(() => {
    return filtered.map(p => {
      const assigned = acceptedByProject[p.id] || [];
      const taskIds = attendanceTaskIdsByProject[p.id] || [];
      const checkedInEmails = new Set();
      allResponses.forEach(r => {
        if (taskIds.includes(r.task_id) && inAttendanceRange(r.submission_date)) {
          checkedInEmails.add(r.freelancer_email);
        }
      });
      const checkedIn = assigned.filter(a => checkedInEmails.has(a.freelancer_email));
      return {
        id: p.id,
        name: p.name.length > 20 ? p.name.slice(0, 20) + '…' : p.name,
        fullName: p.name,
        location: p.location,
        requirement: p.total_slots || 0,
        assigned: assigned.length,
        checkedIn: checkedIn.length,
        absent: assigned.length - checkedIn.length,
        rate: assigned.length > 0 ? Math.round((checkedIn.length / assigned.length) * 100) : 0,
        requirementMet: (p.total_slots || 0) > 0 ? assigned.length >= p.total_slots : true,
        shortfall: (p.total_slots || 0) > 0 ? Math.max(0, p.total_slots - assigned.length) : 0,
      };
    }).filter(p => p.assigned > 0 || p.requirement > 0);
  }, [filtered, acceptedByProject, attendanceTaskIdsByProject, allResponses, dateFrom, dateTo]);

  const totalAssignedToday = attendanceByProject.reduce((s, p) => s + p.assigned, 0);
  const totalCheckedInToday = attendanceByProject.reduce((s, p) => s + p.checkedIn, 0);
  const totalAbsentToday = attendanceByProject.reduce((s, p) => s + p.absent, 0);
  const totalRequirement = attendanceByProject.reduce((s, p) => s + p.requirement, 0);
  const totalShortfall = attendanceByProject.reduce((s, p) => s + p.shortfall, 0);
  const requirementMetCount = attendanceByProject.filter(p => p.requirementMet).length;
  const requirementNotMetCount = attendanceByProject.length - requirementMetCount;
  const overallAttendanceRate = totalAssignedToday > 0 ? Math.round((totalCheckedInToday / totalAssignedToday) * 100) : 0;

  // Task metrics per project
  const tasksByProject = useMemo(() => {
    const map = {};
    allTasks.forEach((t) => {
      if (!map[t.project_id]) map[t.project_id] = { total: 0, completed: 0 };
      map[t.project_id].total += 1;
      if (t.status === "completed") map[t.project_id].completed += 1;
    });
    return map;
  }, [allTasks]);

  // Remaining vs total tasks chart data (per filtered project, top 10 by total tasks)
  const taskCompletionData = useMemo(() => {
    return filtered
      .map((p) => {
        const t = tasksByProject[p.id] || { total: 0, completed: 0 };
        return {
          name: p.name.length > 20 ? p.name.slice(0, 20) + "…" : p.name,
          fullName: p.name,
          completed: t.completed,
          remaining: t.total - t.completed,
          total: t.total,
          completionPct: t.total > 0 ? Math.round((t.completed / t.total) * 100) : 0,
        };
      })
      .filter((d) => d.total > 0)
      .sort((a, b) => b.total - a.total)
      .slice(0, 10);
  }, [filtered, tasksByProject]);

  // Project performance (best/worst) by task completion %
  const projectPerformance = useMemo(() => {
    const withTasks = filtered
      .map((p) => {
        const t = tasksByProject[p.id] || { total: 0, completed: 0 };
        return {
          ...p,
          totalTasks: t.total,
          completedTasks: t.completed,
          remainingTasks: t.total - t.completed,
          completionPct: t.total > 0 ? Math.round((t.completed / t.total) * 100) : null,
        };
      })
      .filter((p) => p.totalTasks > 0);

    const sorted = [...withTasks].sort((a, b) => (b.completionPct ?? 0) - (a.completionPct ?? 0));
    return {
      best: sorted.slice(0, 3),
      worst: sorted.slice(-3).reverse(),
    };
  }, [filtered, tasksByProject]);

  // Supervisor-level project performance using the supervisor selected on each project.
  const supervisorPerformance = useMemo(() => {
    const map = {};
    filtered.forEach(project => {
      const key = (project.supervisor_email || project.supervisor_name || '').trim();
      if (!key) return;
      if (!map[key]) map[key] = {
        key, supervisor: project.supervisor_name || project.supervisor_email,
        email: project.supervisor_email || '', projects: 0, completedProjects: 0,
        totalTasks: 0, completedTasks: 0, acceptedFreelancers: 0, approvedResponses: 0
      };
      const row = map[key];
      row.projects += 1;
      if (project.status === 'completed') row.completedProjects += 1;
      const taskStats = tasksByProject[project.id] || { total: 0, completed: 0 };
      row.totalTasks += taskStats.total;
      row.completedTasks += taskStats.completed;
      row.acceptedFreelancers += (acceptedByProject[project.id] || []).length;
      row.approvedResponses += allResponses.filter(r => r.project_id === project.id && r.status === 'approved').length;
    });
    return Object.values(map).map(row => ({
      ...row,
      taskCompletionPct: row.totalTasks ? Math.round(row.completedTasks / row.totalTasks * 100) : 0
    })).sort((a, b) => b.taskCompletionPct - a.taskCompletionPct || b.projects - a.projects);
  }, [filtered, tasksByProject, acceptedByProject, allResponses]);

  // Center performance (group by location)
  const centerPerformance = useMemo(() => {
    const map = {};
    filtered.forEach((p) => {
      const center = p.location || "Unknown";
      if (!map[center]) map[center] = { location: center, totalTasks: 0, completedTasks: 0, projects: 0 };
      const t = tasksByProject[p.id] || { total: 0, completed: 0 };
      map[center].totalTasks += t.total;
      map[center].completedTasks += t.completed;
      map[center].projects += 1;
    });
    return Object.values(map)
      .map((c) => ({
        ...c,
        completionPct: c.totalTasks > 0 ? Math.round((c.completedTasks / c.totalTasks) * 100) : 0,
      }))
      .filter((c) => c.totalTasks > 0)
      .sort((a, b) => b.completionPct - a.completionPct);
  }, [filtered, tasksByProject]);

  // Payout by month
  const payoutByMonth = useMemo(() => {
    const map = {};
    filtered.forEach((p) => {
      if (!p.start_date || !p.payout) return;
      const month = format(parseISO(p.start_date), "MMM yyyy");
      if (!map[month]) map[month] = { month, totalPayout: 0, count: 0 };
      map[month].totalPayout += p.payout;
      map[month].count += 1;
    });
    return Object.values(map).slice(-8);
  }, [filtered]);

  const statCards = [
    {
      label: "Total Projects",
      value: metrics.total,
      icon: Briefcase,
      color: "text-indigo-600",
      bg: "bg-indigo-50",
    },
    {
      label: "Completed",
      value: metrics.byStatus["completed"] || 0,
      icon: CheckCircle,
      color: "text-blue-600",
      bg: "bg-blue-50",
    },
    {
      label: "In Progress",
      value: metrics.byStatus["in_progress"] || 0,
      icon: Clock,
      color: "text-purple-600",
      bg: "bg-purple-50",
    },
    {
      label: "Open",
      value: metrics.byStatus["open"] || 0,
      icon: TrendingUp,
      color: "text-green-600",
      bg: "bg-green-50",
    },
    {
      label: "Completed On Time",
      value: metrics.completedOnTime,
      icon: CheckCircle,
      color: "text-green-600",
      bg: "bg-green-50",
    },
    {
      label: "Completed Overdue",
      value: metrics.completedOverdue,
      icon: AlertTriangle,
      color: "text-red-600",
      bg: "bg-red-50",
    },
  ];

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64 text-slate-400">
        Loading analytics...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h2 className="text-2xl font-bold text-slate-800">Project Analytics</h2>
        <p className="text-slate-500 text-sm mt-1">Overview of project performance and metrics</p>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-lg border border-slate-200 p-4">
        <div className="flex flex-wrap gap-4 items-end">
          <div className="space-y-1">
            <Label className="text-xs text-slate-500">From Date</Label>
            <DatePicker
              value={dateFrom}
              onChange={setDateFrom}
              placeholder="From date"
              className="w-44"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs text-slate-500">To Date</Label>
            <DatePicker
              value={dateTo}
              onChange={setDateTo}
              placeholder="To date"
              className="w-44"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs text-slate-500">Work Type</Label>
            <Select value={workMode} onValueChange={setWorkMode}>
              <SelectTrigger className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Modes</SelectItem>
                <SelectItem value="online">Online</SelectItem>
                <SelectItem value="centre">Centre Based</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs text-slate-500">Priority</Label>
            <Select value={priority} onValueChange={setPriority}>
              <SelectTrigger className="w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Priorities</SelectItem>
                <SelectItem value="low">Low</SelectItem>
                <SelectItem value="medium">Medium</SelectItem>
                <SelectItem value="high">High</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {(dateFrom || dateTo || workMode !== "all" || priority !== "all") && (
            <button
              onClick={() => { const today = getTodayIST(); setDateFrom(today); setDateTo(today); setWorkMode("all"); setPriority("all"); }}
              className="text-sm text-indigo-600 hover:underline mt-5"
            >
              Clear filters
            </button>
          )}
          <div className="ml-auto text-sm text-slate-500 mt-5">
            Showing <span className="font-semibold text-slate-700">{filtered.length}</span> of {projects.length} projects
          </div>
        </div>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {statCards.map((card) => (
          <Card key={card.label} className="border border-slate-200">
            <CardContent className="p-4 flex items-center gap-3">
              <div className={`p-2 rounded-lg ${card.bg}`}>
                <card.icon className={`w-5 h-5 ${card.color}`} />
              </div>
              <div>
                <p className="text-xs text-slate-500">{card.label}</p>
                <p className="text-xl font-bold text-slate-800">{card.value}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Charts Row 1 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Projects by Status */}
        <Card className="border border-slate-200">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-semibold text-slate-700">Projects by Status</CardTitle>
          </CardHeader>
          <CardContent>
            {statusChartData.length === 0 ? (
              <div className="h-48 flex items-center justify-center text-slate-400 text-sm">No data</div>
            ) : (
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={statusChartData} barSize={36}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                  <XAxis dataKey="name" tick={{ fontSize: 12 }} tickLine={false} axisLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} tickLine={false} axisLine={false} />
                  <Tooltip formatter={(val) => [val, "Projects"]} />
                  <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                    {statusChartData.map((entry, i) => (
                      <Cell key={i} fill={entry.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* Completed On Time vs Overdue */}
        <Card className="border border-slate-200">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-semibold text-slate-700">Completed: On Time vs Overdue</CardTitle>
          </CardHeader>
          <CardContent>
            {onTimeData.length === 0 ? (
              <div className="h-48 flex items-center justify-center text-slate-400 text-sm">No completed projects</div>
            ) : (
              <ResponsiveContainer width="100%" height={220}>
                <PieChart>
                  <Pie
                    data={onTimeData}
                    cx="50%"
                    cy="50%"
                    outerRadius={80}
                    dataKey="value"
                    label={({ name, value }) => `${name}: ${value}`}
                    labelLine={false}
                  >
                    {onTimeData.map((entry, i) => (
                      <Cell key={i} fill={entry.fill} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Charts Row 2 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* Work Mode & Priority Split */}
        <div className="space-y-4">
          <Card className="border border-slate-200">
            <CardHeader className="pb-1">
              <CardTitle className="text-base font-semibold text-slate-700">Work Type Split</CardTitle>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={90}>
                <PieChart>
                  <Pie data={workModeChartData} cx="50%" cy="50%" outerRadius={38} dataKey="value" label={({ name, value }) => `${name}: ${value}`} labelLine={false}>
                    <Cell fill="#6366f1" />
                    <Cell fill="#a855f7" />
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
          <Card className="border border-slate-200">
            <CardHeader className="pb-1">
              <CardTitle className="text-base font-semibold text-slate-700">Priority Breakdown</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                {priorityChartData.map((d) => (
                  <div key={d.name} className="flex items-center gap-3">
                    <span className="w-16 text-xs capitalize text-slate-600">{d.name}</span>
                    <div className="flex-1 bg-slate-100 rounded-full h-3">
                      <div
                        className="h-3 rounded-full transition-all"
                        style={{
                          width: `${metrics.total ? (d.count / metrics.total) * 100 : 0}%`,
                          backgroundColor: d.fill,
                        }}
                      />
                    </div>
                    <span className="text-xs font-semibold text-slate-700 w-6 text-right">{d.count}</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Manpower & Centre Attendance */}
      {attendanceByProject.length > 0 && (
        <>
          {/* Attendance stat cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <Card className="border border-slate-200">
              <CardContent className="p-4 flex items-center gap-3">
                <div className="p-2 rounded-lg bg-blue-50">
                  <Briefcase className="w-5 h-5 text-blue-600" />
                </div>
                <div>
                  <p className="text-xs text-slate-500">Total Requirement</p>
                  <p className="text-xl font-bold text-slate-800">{totalRequirement}</p>
                </div>
              </CardContent>
            </Card>
            <Card className="border border-slate-200">
              <CardContent className="p-4 flex items-center gap-3">
                <div className="p-2 rounded-lg bg-indigo-50">
                  <Users className="w-5 h-5 text-indigo-600" />
                </div>
                <div>
                  <p className="text-xs text-slate-500">Total Assigned</p>
                  <p className="text-xl font-bold text-slate-800">{totalAssignedToday}</p>
                </div>
              </CardContent>
            </Card>
            <Card className="border border-slate-200">
              <CardContent className="p-4 flex items-center gap-3">
                <div className="p-2 rounded-lg bg-green-50">
                  <CheckCircle className="w-5 h-5 text-green-600" />
                </div>
                <div>
                  <p className="text-xs text-slate-500">Checked In</p>
                  <p className="text-xl font-bold text-slate-800">{totalCheckedInToday}</p>
                </div>
              </CardContent>
            </Card>
            <Card className="border border-slate-200">
              <CardContent className="p-4 flex items-center gap-3">
                <div className="p-2 rounded-lg bg-amber-50">
                  <Camera className="w-5 h-5 text-amber-600" />
                </div>
                <div>
                  <p className="text-xs text-slate-500">Overall Attendance</p>
                  <p className="text-xl font-bold text-slate-800">{overallAttendanceRate}%</p>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Requirement vs Assigned status banner */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Card className="border border-slate-200">
              <CardContent className="p-4">
                <p className="text-xs text-slate-500 mb-1">Requirement vs Assigned</p>
                <div className="flex items-baseline gap-2">
                  <span className="text-2xl font-bold text-slate-800">{totalAssignedToday}</span>
                  <span className="text-sm text-slate-400">/ {totalRequirement} required</span>
                </div>
                <div className="mt-2 h-2 bg-slate-100 rounded-full">
                  <div
                    className="h-2 rounded-full"
                    style={{
                      width: `${totalRequirement > 0 ? Math.min(100, Math.round((totalAssignedToday / totalRequirement) * 100)) : 100}%`,
                      backgroundColor: totalShortfall === 0 ? "#22c55e" : totalAssignedToday >= totalRequirement ? "#22c55e" : "#f59e0b",
                    }}
                  />
                </div>
                <p className="text-xs text-slate-500 mt-2">
                  {totalShortfall === 0
                    ? "Requirement fully met"
                    : `Short by ${totalShortfall} freelancer${totalShortfall !== 1 ? 's' : ''}`}
                </p>
              </CardContent>
            </Card>
            <Card className="border border-slate-200">
              <CardContent className="p-4 flex items-center gap-3">
                <div className="p-2 rounded-lg bg-green-50">
                  <CheckCircle className="w-5 h-5 text-green-600" />
                </div>
                <div>
                  <p className="text-xs text-slate-500">Requirements Met</p>
                  <p className="text-xl font-bold text-slate-800">{requirementMetCount} <span className="text-sm font-normal text-slate-400">projects</span></p>
                </div>
              </CardContent>
            </Card>
            <Card className="border border-slate-200">
              <CardContent className="p-4 flex items-center gap-3">
                <div className="p-2 rounded-lg bg-red-50">
                  <XCircle className="w-5 h-5 text-red-600" />
                </div>
                <div>
                  <p className="text-xs text-slate-500">Requirements Not Met</p>
                  <p className="text-xl font-bold text-slate-800">{requirementNotMetCount} <span className="text-sm font-normal text-slate-400">projects</span></p>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Per-project attendance table */}
          <Card className="border border-slate-200">
            <CardHeader className="pb-2">
              <div className="flex items-center gap-2">
                <Camera className="w-5 h-5 text-indigo-500" />
                <CardTitle className="text-base font-semibold text-slate-700">Centre Attendance — {attendanceRangeLabel}</CardTitle>
              </div>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50">
                      <th className="text-left px-3 py-2 text-slate-500 font-medium">Project</th>
                      <th className="text-left px-3 py-2 text-slate-500 font-medium">Location</th>
                      <th className="text-left px-3 py-2 text-slate-500 font-medium">Requirement</th>
                      <th className="text-left px-3 py-2 text-slate-500 font-medium">Assigned</th>
                      <th className="text-left px-3 py-2 text-slate-500 font-medium">Checked In</th>
                      <th className="text-left px-3 py-2 text-slate-500 font-medium">Absent</th>
                      <th className="text-left px-3 py-2 text-slate-500 font-medium">Status</th>
                      <th className="text-left px-3 py-2 text-slate-500 font-medium">Rate</th>
                    </tr>
                  </thead>
                  <tbody>
                    {attendanceByProject.map(p => (
                      <tr key={p.id} className="border-b border-slate-50 hover:bg-slate-50">
                        <td className="px-3 py-2 font-medium text-slate-800">{p.fullName}</td>
                        <td className="px-3 py-2 text-slate-600">{p.location || '—'}</td>
                        <td className="px-3 py-2 text-slate-600 font-medium">{p.requirement || '—'}</td>
                        <td className="px-3 py-2 text-slate-600">{p.assigned}</td>
                        <td className="px-3 py-2 text-green-600 font-medium">{p.checkedIn}</td>
                        <td className="px-3 py-2 text-red-500 font-medium">{p.absent}</td>
                        <td className="px-3 py-2">
                          {p.requirement > 0 ? (
                            <Badge className={p.requirementMet ? "bg-green-100 text-green-700 text-xs" : "bg-amber-100 text-amber-700 text-xs"}>
                              {p.requirementMet ? "Met" : `Short by ${p.shortfall}`}
                            </Badge>
                          ) : (
                            <span className="text-slate-400 text-xs">No req.</span>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-2">
                            <div className="flex-1 h-2 bg-slate-100 rounded-full w-20">
                              <div className="h-2 rounded-full" style={{ width: `${p.rate}%`, backgroundColor: p.rate >= 75 ? "#22c55e" : p.rate >= 40 ? "#f59e0b" : "#ef4444" }} />
                            </div>
                            <span className="font-semibold text-slate-700">{p.rate}%</span>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </>
      )}

      {/* Tasks: Remaining vs Completed per Project */}
      {taskCompletionData.length > 0 && (
        <Card className="border border-slate-200">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-semibold text-slate-700">Tasks: Completed vs Remaining (Top Projects)</CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={taskCompletionData} barSize={24} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f1f5f9" />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                <YAxis type="category" dataKey="name" width={140} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                <Tooltip
                  formatter={(val, name) => [val, name === "completed" ? "Completed" : "Remaining"]}
                  labelFormatter={(label, payload) => payload?.[0]?.payload?.fullName || label}
                />
                <Legend formatter={(val) => val === "completed" ? "Completed" : "Remaining"} />
                <Bar dataKey="completed" stackId="a" fill="#22c55e" radius={[0, 0, 0, 0]} name="completed" />
                <Bar dataKey="remaining" stackId="a" fill="#fca5a5" radius={[0, 4, 4, 0]} name="remaining" />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      )}

      {/* Best & Worst Performing Projects */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="border border-slate-200">
          <CardHeader className="pb-2">
            <div className="flex items-center gap-2">
              <Trophy className="w-5 h-5 text-amber-500" />
              <CardTitle className="text-base font-semibold text-slate-700">Best Performing Projects</CardTitle>
            </div>
          </CardHeader>
          <CardContent>
            {projectPerformance.best.length === 0 ? (
              <p className="text-sm text-slate-400 py-4 text-center">No task data available</p>
            ) : (
              <div className="space-y-3">
                {projectPerformance.best.map((p, i) => (
                  <div key={p.id} className="flex items-center gap-3">
                    <span className="text-lg font-bold text-amber-400 w-6">#{i + 1}</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-slate-800 truncate">{p.name}</p>
                      <p className="text-xs text-slate-500">{p.completedTasks}/{p.totalTasks} tasks · {p.location}</p>
                      <div className="mt-1 h-2 bg-slate-100 rounded-full">
                        <div className="h-2 bg-green-500 rounded-full" style={{ width: `${p.completionPct}%` }} />
                      </div>
                    </div>
                    <span className="text-sm font-bold text-green-600">{p.completionPct}%</span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="border border-slate-200">
          <CardHeader className="pb-2">
            <div className="flex items-center gap-2">
              <TrendingDown className="w-5 h-5 text-red-500" />
              <CardTitle className="text-base font-semibold text-slate-700">Least Performing Projects</CardTitle>
            </div>
          </CardHeader>
          <CardContent>
            {projectPerformance.worst.length === 0 ? (
              <p className="text-sm text-slate-400 py-4 text-center">No task data available</p>
            ) : (
              <div className="space-y-3">
                {projectPerformance.worst.map((p, i) => (
                  <div key={p.id} className="flex items-center gap-3">
                    <span className="text-lg font-bold text-red-300 w-6">#{i + 1}</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-slate-800 truncate">{p.name}</p>
                      <p className="text-xs text-slate-500">{p.completedTasks}/{p.totalTasks} tasks · {p.location}</p>
                      <div className="mt-1 h-2 bg-slate-100 rounded-full">
                        <div className="h-2 bg-red-400 rounded-full" style={{ width: `${p.completionPct}%` }} />
                      </div>
                    </div>
                    <span className="text-sm font-bold text-red-500">{p.completionPct}%</span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Supervisor Performance */}
      <Card className="border border-slate-200">
        <CardHeader className="pb-2">
          <CardTitle className="text-base font-semibold text-slate-700">Supervisor-wise Project Performance</CardTitle>
          <p className="text-xs text-slate-500">Metrics are grouped by the supervisor assigned to each project in the selected date range.</p>
        </CardHeader>
        <CardContent>
          {supervisorPerformance.length === 0 ? (
            <p className="text-sm text-slate-400 py-4 text-center">No supervisor assignments found for this date range.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="border-b bg-slate-50">
                  <th className="text-left px-3 py-2">Supervisor</th>
                  <th className="text-right px-3 py-2">Projects</th>
                  <th className="text-right px-3 py-2">Completed</th>
                  <th className="text-right px-3 py-2">Accepted Freelancers</th>
                  <th className="text-right px-3 py-2">Tasks</th>
                  <th className="text-right px-3 py-2">Completed Tasks</th>
                  <th className="text-right px-3 py-2">Task Completion</th>
                  <th className="text-right px-3 py-2">Approved Responses</th>
                </tr></thead>
                <tbody>{supervisorPerformance.map(row => (
                  <tr key={row.key} className="border-b border-slate-50">
                    <td className="px-3 py-2"><div className="font-medium text-slate-800">{row.supervisor}</div><div className="text-xs text-slate-400">{row.email}</div></td>
                    <td className="px-3 py-2 text-right">{row.projects}</td>
                    <td className="px-3 py-2 text-right">{row.completedProjects}</td>
                    <td className="px-3 py-2 text-right">{row.acceptedFreelancers}</td>
                    <td className="px-3 py-2 text-right">{row.totalTasks}</td>
                    <td className="px-3 py-2 text-right text-green-600">{row.completedTasks}</td>
                    <td className="px-3 py-2 text-right font-semibold">{row.taskCompletionPct}%</td>
                    <td className="px-3 py-2 text-right">{row.approvedResponses}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Center Performance */}
      {centerPerformance.length > 0 && (
        <Card className="border border-slate-200">
          <CardHeader className="pb-2">
            <div className="flex items-center gap-2">
              <MapPin className="w-5 h-5 text-indigo-500" />
              <CardTitle className="text-base font-semibold text-slate-700">Center / Location Performance</CardTitle>
            </div>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50">
                    <th className="text-left px-3 py-2 text-slate-500 font-medium">Location</th>
                    <th className="text-left px-3 py-2 text-slate-500 font-medium">Projects</th>
                    <th className="text-left px-3 py-2 text-slate-500 font-medium">Total Tasks</th>
                    <th className="text-left px-3 py-2 text-slate-500 font-medium">Completed</th>
                    <th className="text-left px-3 py-2 text-slate-500 font-medium">Remaining</th>
                    <th className="text-left px-3 py-2 text-slate-500 font-medium">Completion</th>
                    <th className="text-left px-3 py-2 text-slate-500 font-medium"></th>
                  </tr>
                </thead>
                <tbody>
                  {centerPerformance.map((c, i) => (
                    <tr key={c.location} className="border-b border-slate-50 hover:bg-slate-50">
                      <td className="px-3 py-2 font-medium text-slate-800">{c.location}</td>
                      <td className="px-3 py-2 text-slate-600">{c.projects}</td>
                      <td className="px-3 py-2 text-slate-600">{c.totalTasks}</td>
                      <td className="px-3 py-2 text-green-600 font-medium">{c.completedTasks}</td>
                      <td className="px-3 py-2 text-red-500 font-medium">{c.totalTasks - c.completedTasks}</td>
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-2 bg-slate-100 rounded-full w-20">
                            <div className="h-2 rounded-full" style={{ width: `${c.completionPct}%`, backgroundColor: c.completionPct >= 75 ? "#22c55e" : c.completionPct >= 40 ? "#f59e0b" : "#ef4444" }} />
                          </div>
                          <span className="font-semibold text-slate-700">{c.completionPct}%</span>
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        {i === 0 && <Badge className="bg-green-100 text-green-700 text-xs">Best</Badge>}
                        {i === centerPerformance.length - 1 && centerPerformance.length > 1 && (
                          <Badge className="bg-red-100 text-red-700 text-xs">Lowest</Badge>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Project list summary */}
      <Card className="border border-slate-200">
        <CardHeader className="pb-2">
          <CardTitle className="text-base font-semibold text-slate-700">Filtered Projects Summary</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50">
                  <th className="text-left px-3 py-2 text-slate-500 font-medium">Name</th>
                  <th className="text-left px-3 py-2 text-slate-500 font-medium">Status</th>
                  <th className="text-left px-3 py-2 text-slate-500 font-medium">Priority</th>
                  <th className="text-left px-3 py-2 text-slate-500 font-medium">Mode</th>
                  <th className="text-left px-3 py-2 text-slate-500 font-medium">Start</th>
                  <th className="text-left px-3 py-2 text-slate-500 font-medium">End</th>
                </tr>
              </thead>
              <tbody>
                {filtered.slice(0, 20).map((p) => (
                  <tr key={p.id} className="border-b border-slate-50 hover:bg-slate-50">
                    <td className="px-3 py-2 font-medium text-slate-800 max-w-xs truncate">{p.name}</td>
                    <td className="px-3 py-2">
                      <Badge style={{ backgroundColor: STATUS_COLORS[p.status], color: "#fff" }} className="capitalize text-xs">
                        {p.status?.replace("_", " ")}
                      </Badge>
                    </td>
                    <td className="px-3 py-2 capitalize text-slate-600">{p.priority || "—"}</td>
                    <td className="px-3 py-2 text-slate-600 capitalize">{p.work_mode?.replace("_", " ")}</td>
                    <td className="px-3 py-2 text-slate-500">
                      {p.start_date ? format(parseISO(p.start_date), "dd MMM yy") : "—"}
                    </td>
                    <td className="px-3 py-2 text-slate-500">
                      {p.end_date ? format(parseISO(p.end_date), "dd MMM yy") : "—"}
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={6} className="text-center py-8 text-slate-400">
                      No projects match the current filters
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            {filtered.length > 20 && (
              <p className="text-xs text-slate-400 text-right mt-2">Showing first 20 of {filtered.length}</p>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}