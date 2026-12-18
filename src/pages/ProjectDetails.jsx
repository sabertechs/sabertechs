import React, { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { listAllEntities } from "@/lib/entityQueries";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Users, CheckCircle, ListTodo, DollarSign, ArrowLeft, ClipboardCheck, Clock, AlertCircle } from "lucide-react";
import ProjectApplicationsTab from "@/components/projects/ProjectApplicationsTab";
import ProjectTasksTab from "@/components/projects/ProjectTasksTab";
import ProjectGroupsTab from "@/components/projects/ProjectGroupsTab";
import ProjectResponsesTab from "@/components/projects/ProjectResponsesTab";
import ProjectPayrollTab from "@/components/projects/ProjectPayrollTab";
import CentreAttendanceTab from "@/components/projects/CentreAttendanceTab";
import { Link } from "react-router-dom";
import { createPageUrl } from "@/utils";

export default function ProjectDetails() {
  const queryClient = useQueryClient();
  const urlParams = new URLSearchParams(window.location.search);
  const projectId = urlParams.get('id');
  const [activeTab, setActiveTab] = useState('applications');

  const { data: project, isLoading: projectLoading, error: projectError } = useQuery({
    queryKey: ['project', projectId],
    queryFn: () => base44.entities.Project.get(projectId),
    enabled: !!projectId
  });

  // Load application records only while an application-related tab is open.
  // Other tabs own their own queries and are mounted on demand.
  const { data: applications = [] } = useQuery({
    queryKey: ['projectApplications', projectId],
    queryFn: () => listAllEntities('ProjectApplication', { project_id: projectId }, '-created_date'),
    // Load once when Project Details opens. No polling or focus refetch.
    enabled: !!projectId,
    staleTime: 0,
    refetchOnMount: true,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false
  });

  // Load the project task snapshot once on page load/refresh. No background polling.
  const { data: projectTasks = [] } = useQuery({
    queryKey: ['projectTaskSummary', projectId],
    queryFn: () => listAllEntities('ProjectTask', { project_id: projectId }, 'created_date'),
    enabled: !!projectId,
    staleTime: 0,
    refetchOnMount: true,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false
  });

  // Pending approvals are submitted TaskResponse records awaiting review.
  const { data: projectResponses = [] } = useQuery({
    queryKey: ['projectResponseSummary', projectId],
    queryFn: () => listAllEntities('TaskResponse', { project_id: projectId }, '-created_date'),
    enabled: !!projectId,
    staleTime: 0,
    refetchOnMount: true,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false
  });

  const taskSummary = {
    total: projectTasks.filter(task => task.status !== 'archived').length,
    completed: projectTasks.filter(task => task.status === 'completed').length,
    pending: projectTasks.filter(task => !['completed', 'archived'].includes(task.status)).length,
    pendingApprovals: projectResponses.filter(response => response.status === 'submitted').length,
  };

  const applicationSummary = {
    total: applications.length,
    accepted: applications.filter(application => application.status === 'accepted').length,
    pending: applications.filter(application => application.status === 'pending').length,
  };

  if (!projectId) {
    return <div className="p-8 text-center text-slate-500">No project ID provided in the URL.</div>;
  }
  if (projectLoading) {
    return <div className="p-8 text-center text-slate-500">Loading...</div>;
  }
  if (projectError) {
    return <div className="p-8 text-center text-red-500">Error loading project: {projectError.message}</div>;
  }
  if (!project) {
    return <div className="p-8 text-center text-slate-500">Project not found.</div>;
  }

  return (
    <div className="space-y-6">
      {/* Back Button */}
      <Link to={createPageUrl("ProjectManagement")}>
        <Button variant="outline" className="mb-4">
          <ArrowLeft className="w-4 h-4 mr-2" />
          Back to Projects
        </Button>
      </Link>

      {/* Project Header */}
      <Card className="border-0 shadow-sm">
        <CardContent className="pt-6">
          <div className="flex justify-between items-start mb-4">
            <div>
              <div className="flex items-center gap-3 mb-2">
                {project.project_code && (
                  <Badge variant="outline" className="font-mono text-sm border-indigo-300 text-indigo-700">
                    {project.project_code}
                  </Badge>
                )}
                <h1 className="text-2xl font-bold">{project.name}</h1>
                <Badge className={
                  project.status === 'open' ? 'bg-green-100 text-green-700' :
                  project.status === 'in_progress' ? 'bg-blue-100 text-blue-700' :
                  'bg-slate-100 text-slate-700'
                }>
                  {project.status}
                </Badge>
                {project.priority === 'high' && (
                  <Badge className="bg-red-100 text-red-700">High Priority</Badge>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
            <div>
              <p className="text-slate-500">Supervisor</p>
              <p className="font-medium">{project.supervisor_name || 'Not assigned'}</p>
            </div>
            <div>
              <p className="text-slate-500">Payout</p>
              <p className="font-medium">₹{project.payout?.toLocaleString()}</p>
            </div>
            <div>
              <p className="text-slate-500">Location</p>
              <p className="font-medium">{project.location}</p>
            </div>
            <div>
              <p className="text-slate-500">Applications</p>
              <p className="font-medium">
                {format(new Date(project.application_start_date), 'MM/dd/yyyy h:mm a')} - {format(new Date(project.application_end_date), 'MM/dd/yyyy h:mm a')}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm mt-4">
            <div>
              <p className="text-slate-500">Start Date</p>
              <p className="font-medium">{format(new Date(project.start_date), 'MM/dd/yyyy')}</p>
            </div>
            <div>
              <p className="text-slate-500">End Date</p>
              <p className="font-medium">{format(new Date(project.end_date), 'MM/dd/yyyy')}</p>
            </div>
          </div>
        </CardContent>
      </Card>



      {/* Project and application overview */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <div className="h-5 w-1 rounded-full bg-violet-500" />
          <h3 className="text-base font-semibold text-slate-800">Project & Application Overview</h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Card className="border-0 shadow-sm">
          <CardContent className="pt-5 pb-5 flex items-center justify-between">
            <div>
              <p className="text-sm text-slate-500">Project Requirement</p>
              <p className="text-3xl font-bold text-slate-900">{Number(project.total_slots || 0)}</p>
            </div>
            <div className="rounded-xl bg-violet-100 p-3"><Users className="h-6 w-6 text-violet-600" /></div>
          </CardContent>
        </Card>
        <Card className="border-0 shadow-sm">
          <CardContent className="pt-5 pb-5 flex items-center justify-between">
            <div>
              <p className="text-sm text-slate-500">Applications</p>
              <p className="text-3xl font-bold text-slate-900">{applicationSummary.total}</p>
            </div>
            <div className="rounded-xl bg-indigo-100 p-3"><ClipboardCheck className="h-6 w-6 text-indigo-600" /></div>
          </CardContent>
        </Card>
        <Card className="border-0 shadow-sm">
          <CardContent className="pt-5 pb-5 flex items-center justify-between">
            <div>
              <p className="text-sm text-slate-500">Accepted</p>
              <p className="text-3xl font-bold text-green-600">{applicationSummary.accepted}</p>
            </div>
            <div className="rounded-xl bg-green-100 p-3"><CheckCircle className="h-6 w-6 text-green-600" /></div>
          </CardContent>
        </Card>
        <Card className="border-0 shadow-sm">
          <CardContent className="pt-5 pb-5 flex items-center justify-between">
            <div>
              <p className="text-sm text-slate-500">Pending Applications</p>
              <p className="text-3xl font-bold text-amber-600">{applicationSummary.pending}</p>
            </div>
            <div className="rounded-xl bg-amber-100 p-3"><Clock className="h-6 w-6 text-amber-600" /></div>
          </CardContent>
        </Card>
        </div>
      </section>

      {/* Task and response overview */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <div className="h-5 w-1 rounded-full bg-blue-500" />
          <h3 className="text-base font-semibold text-slate-800">Task & Response Overview</h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Card className="border-0 shadow-sm">
          <CardContent className="pt-5 pb-5 flex items-center justify-between">
            <div>
              <p className="text-sm text-slate-500">Total Tasks</p>
              <p className="text-3xl font-bold text-slate-900">{taskSummary.total}</p>
            </div>
            <div className="rounded-xl bg-indigo-100 p-3"><ListTodo className="h-6 w-6 text-indigo-600" /></div>
          </CardContent>
        </Card>
        <Card className="border-0 shadow-sm">
          <CardContent className="pt-5 pb-5 flex items-center justify-between">
            <div>
              <p className="text-sm text-slate-500">Completed</p>
              <p className="text-3xl font-bold text-green-600">{taskSummary.completed}</p>
            </div>
            <div className="rounded-xl bg-green-100 p-3"><CheckCircle className="h-6 w-6 text-green-600" /></div>
          </CardContent>
        </Card>
        <Card className="border-0 shadow-sm">
          <CardContent className="pt-5 pb-5 flex items-center justify-between">
            <div>
              <p className="text-sm text-slate-500">Pending Approval Responses</p>
              <p className="text-3xl font-bold text-blue-600">{taskSummary.pendingApprovals}</p>
            </div>
            <div className="rounded-xl bg-blue-100 p-3"><ClipboardCheck className="h-6 w-6 text-blue-600" /></div>
          </CardContent>
        </Card>
        <Card className="border-0 shadow-sm">
          <CardContent className="pt-5 pb-5 flex items-center justify-between">
            <div>
              <p className="text-sm text-slate-500">Pending</p>
              <p className="text-3xl font-bold text-amber-600">{taskSummary.pending}</p>
            </div>
            <div className="rounded-xl bg-amber-100 p-3"><AlertCircle className="h-6 w-6 text-amber-600" /></div>
          </CardContent>
        </Card>
        </div>
      </section>

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList>
          <TabsTrigger value="applications">Applications</TabsTrigger>
          <TabsTrigger value="accepted">Accepted Applications</TabsTrigger>
          <TabsTrigger value="groups">Groups</TabsTrigger>
          <TabsTrigger value="tasks">Tasks</TabsTrigger>
          <TabsTrigger value="attendance">Attendance</TabsTrigger>
          <TabsTrigger value="responses">Responses</TabsTrigger>
          <TabsTrigger value="payroll">Payroll</TabsTrigger>
        </TabsList>

        <TabsContent value="applications">
          <ProjectApplicationsTab projectId={projectId} applications={applications} status="all" />
        </TabsContent>

        <TabsContent value="accepted">
          <ProjectApplicationsTab projectId={projectId} applications={applications.filter(a => a.status === 'accepted')} status="accepted" />
        </TabsContent>

        <TabsContent value="groups">
          <ProjectGroupsTab projectId={projectId} project={project} />
        </TabsContent>

        <TabsContent value="tasks">
          <ProjectTasksTab projectId={projectId} project={project} />
        </TabsContent>

        <TabsContent value="attendance">
          <CentreAttendanceTab projectId={projectId} project={project} />
        </TabsContent>

        <TabsContent value="responses">
          <ProjectResponsesTab projectId={projectId} project={project} />
        </TabsContent>

        <TabsContent value="payroll">
          <ProjectPayrollTab projectId={projectId} project={project} />
        </TabsContent>
      </Tabs>
    </div>
  );
}