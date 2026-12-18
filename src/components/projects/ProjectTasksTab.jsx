import React, { useState } from "react";
import { base44 } from "@/api/base44Client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Plus, Edit, Trash2, FileText, Image, MapPin, Hash, AlertCircle, CheckCircle, Clock, GitBranch, ArrowRight, LayoutTemplate, ChevronDown, ChevronUp, UserMinus } from "lucide-react";
import { Slider } from "@/components/ui/slider";
import { toast } from "sonner";
import { format, addDays } from "date-fns";
import { Progress } from "@/components/ui/progress";
import { createEntity, updateEntity, deleteEntity } from "@/lib/entityMutations";
import { listEntities, listAllEntities } from "@/lib/entityQueries";
import { logActivity, diffFields, describeChanges } from "@/lib/activityLog";
import GroupTaskCard from "./GroupTaskCard";

export default function ProjectTasksTab({ projectId, project }) {
  const queryClient = useQueryClient();
  const [showDialog, setShowDialog] = useState(false);
  const [editingTask, setEditingTask] = useState(null);
  const [showSubTaskDialog, setShowSubTaskDialog] = useState(false);
  const [parentTask, setParentTask] = useState(null);
  const [editingGroupIds, setEditingGroupIds] = useState([]);
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    task_type: 'text_entry',
    due_date: '',
    is_required: true,
    assigned_to: '',
    group_id: '',
    depends_on_task_id: '',
    priority: 'medium',
    progress_percentage: 0
  });

  const [showTemplateDialog, setShowTemplateDialog] = useState(false);
  const [importProgress, setImportProgress] = useState({ active: false, current: 0, total: 0, templateName: '' });

  // Group tasks create one record per member, so a project can easily exceed the default
  // filter limit (~100). Paginate through the full set so every member's task is included.
  const { data: tasks = [] } = useQuery({
    queryKey: ['projectTasks', projectId],
    queryFn: () => listAllEntities('ProjectTask', { project_id: projectId }, 'created_date'),
    enabled: !!projectId,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
    retry: false
  });

  const { data: taskTemplates = [] } = useQuery({
    queryKey: ['taskTemplates'],
    queryFn: () => base44.entities.TaskTemplate.filter({ is_active: true }),
    enabled: showTemplateDialog,
    staleTime: 10 * 60 * 1000,
    refetchOnWindowFocus: false
  });

  const { data: applications = [] } = useQuery({
    queryKey: ['acceptedApplications', projectId],
    queryFn: () => listEntities('ProjectApplication', { project_id: projectId, status: 'accepted' }),
    enabled: !!projectId && (showDialog || showSubTaskDialog),
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false
  });

  const { data: groups = [] } = useQuery({
    queryKey: ['projectGroups', projectId],
    queryFn: () => listEntities('ProjectGroup', { project_id: projectId }),
    enabled: !!projectId,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false
  });

  // Group-task cards need submission status per member. Load responses only
  // when this project actually contains group tasks to avoid extra reads
  // for ordinary projects while keeping group projects fully functional.
  const hasGroupTasks = tasks.some(task => Boolean(task.group_id));
  const { data: responses = [] } = useQuery({
    queryKey: ['taskResponses', projectId],
    queryFn: () => listAllEntities('TaskResponse', { project_id: projectId }, '-created_date'),
    enabled: !!projectId && hasGroupTasks,
    staleTime: 60 * 1000,
    refetchOnWindowFocus: false,
    retry: false
  });

  const createMutation = useMutation({
    mutationFn: async (data) => {
      const parent = data.parent_task_id ? tasks.find(t => t.id === data.parent_task_id) : null;
      const effectiveGroupId = data.group_id || parent?.group_id || "";
      const effectiveAssignee = data.assigned_to || parent?.assigned_to || "";
      const group = effectiveGroupId ? groups.find(g => g.id === effectiveGroupId) : null;
      const assignedEmails = effectiveAssignee
        ? [effectiveAssignee.toLowerCase()]
        : (group?.members || []).map(email => email.toLowerCase());
      const baseTask = {
        ...data,
        group_id: effectiveGroupId,
        assigned_to: effectiveAssignee,
        assigned_emails: assignedEmails,
        project_id: projectId,
        project_name: project.name,
        status: 'pending'
      };

      if (data.group_id && !data.assigned_to) {
        // Create a SINGLE shared group task — all group members see it via the
        // group_id filter in FreelancerTasksView. Each member submits their own
        // TaskResponse with their freelancer_email, so per-member status is
        // tracked via TaskResponse records (not per-member task copies).
        const task = await createEntity('ProjectTask', {
          ...baseTask,
          assigned_to: '',
          assigned_to_name: '',
          group_id: data.group_id,
          assigned_emails: assignedEmails,
        });

        logActivity({
          module: 'projects',
          action: 'created',
          entity_type: 'Project task',
          entity_id: task?.id,
          entity_name: data.title,
          details: `Created group task "${data.title}" in project "${project.name}"`,
          source: 'Project details — Tasks'
        });
        return task;
      }

      // Individual assignment
      const task = await createEntity('ProjectTask', baseTask);
      logActivity({
        module: 'projects',
        action: 'created',
        entity_type: 'Project task',
        entity_id: task?.id,
        entity_name: data.title,
        details: `Created task "${data.title}" in project "${project.name}"${data.assigned_to ? ` assigned to ${data.assigned_to_name || data.assigned_to}` : ''}`,
        source: 'Project details — Tasks'
      });
      return task;
    },
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ['projectTasks', projectId], exact: true });
      setShowDialog(false);
      setShowSubTaskDialog(false);
      resetForm();
      toast.success('Task created');
    },
    onError: (error) => toast.error(error?.message || error?.response?.data?.error || 'Could not create task. Please try again.')
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, data, ids }) => {
      const selectedGroup = data.group_id ? groups.find(g => g.id === data.group_id) : null;
      const updateData = {
        ...data,
        assigned_emails: data.assigned_to
          ? [data.assigned_to.toLowerCase()]
          : (selectedGroup?.members || []).map(email => email.toLowerCase()),
      };
      if (ids && ids.length > 1) {
        await Promise.all(ids.map(tid => updateEntity('ProjectTask', tid, updateData)));
        logActivity({
          module: 'projects',
          action: 'updated',
          entity_type: 'Project task',
          entity_id: id,
          entity_name: data.title,
          details: `Updated ${ids.length} tasks together in project "${project.name}"`,
          source: 'Project details — Tasks'
        });
      } else {
        const oldTask = tasks.find(t => t.id === id);
        const oldAssignee = oldTask?.assigned_to;
        await updateEntity('ProjectTask', id, updateData);
        const changes = diffFields(oldTask, data, [
          'title', 'description', 'task_type', 'due_date', 'priority', 'status',
          'progress_percentage', 'assigned_to_name', 'is_required'
        ]);
        if (oldAssignee && data.assigned_to && oldAssignee !== data.assigned_to) {
          changes.push({ field: 'assigned_to', from: oldAssignee, to: data.assigned_to });
        }
        logActivity({
          module: 'projects',
          action: 'updated',
          entity_type: 'Project task',
          entity_id: id,
          entity_name: data.title || oldTask?.title,
          details: `Updated task "${data.title || oldTask?.title}" in project "${project.name}"${changes.length ? ` — ${describeChanges(changes)}` : ''}`,
          changes,
          source: 'Project details — Tasks'
        });
        // If the individual assignee changed, remove the previous assignee's
        // submissions so the task fully moves to the new assignee and the old
        // assignee no longer sees any trace of it.
        if (oldAssignee && data.assigned_to && oldAssignee !== data.assigned_to) {
          try {
            const oldResponses = await listEntities('TaskResponse', { task_id: id, freelancer_email: oldAssignee });
            await Promise.all(oldResponses.map(r => deleteEntity('TaskResponse', r.id)));
          } catch (e) { /* best-effort cleanup */ }
        }
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['projectTasks', projectId], exact: true });
      queryClient.invalidateQueries({ queryKey: ['taskResponses', projectId], exact: true });
      setShowDialog(false);
      setEditingTask(null);
      setEditingGroupIds([]);
      resetForm();
      toast.success('Task updated');
    },
    onError: (error) => toast.error(error?.message || error?.response?.data?.error || 'Could not update task. Please try again.')
  });

  const deleteMutation = useMutation({
    mutationFn: async (id) => {
      const task = tasks.find(t => t.id === id);
      const result = await deleteEntity('ProjectTask', id);
      logActivity({
        module: 'projects',
        action: 'deleted',
        entity_type: 'Project task',
        entity_id: id,
        entity_name: task?.title,
        details: `Deleted task "${task?.title || 'task'}" from project "${project.name}"`,
        source: 'Project details — Tasks'
      });
      return result;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['projectTasks', projectId], exact: true });
      toast.success('Task deleted');
    },
    onError: (error) => toast.error(error?.message || error?.response?.data?.error || 'Could not delete task. Please try again.')
  });

  const deleteGroupMutation = useMutation({
    mutationFn: async (ids) => {
      await Promise.all(ids.map(id => deleteEntity('ProjectTask', id)));
      logActivity({
        module: 'projects',
        action: 'deleted',
        entity_type: 'Project task',
        entity_id: ids[0],
        entity_name: `${ids.length} tasks`,
        details: `Deleted group task (${ids.length} member tasks) from project "${project.name}"`,
        source: 'Project details — Tasks'
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['projectTasks', projectId], exact: true });
      toast.success('Group task deleted for all members');
    },
    onError: (error) => toast.error(error?.message || error?.response?.data?.error || 'Could not delete group task. Please try again.')
  });

  const resetForm = () => {
    setFormData({
      title: '',
      description: '',
      task_type: 'text_entry',
      due_date: '',
      is_required: true,
      assigned_to: '',
      group_id: '',
      depends_on_task_id: '',
      priority: 'medium',
      progress_percentage: 0
    });
    setEditingTask(null);
    setParentTask(null);
    setEditingGroupIds([]);
  };

  const openAddDialog = () => {
    resetForm();
    setShowDialog(true);
  };

  const openEditDialog = (task) => {
    setEditingTask(task);
    setFormData({
      title: task.title,
      description: task.description || '',
      task_type: task.task_type,
      due_date: task.due_date || '',
      is_required: task.is_required ?? true,
      assigned_to: task.assigned_to || '',
      group_id: task.group_id || '',
      depends_on_task_id: task.depends_on_task_id || '',
      priority: task.priority || 'medium',
      progress_percentage: task.progress_percentage || 0
    });
    setShowDialog(true);
  };

  const openEditGroupDialog = (taskGroup) => {
    const first = taskGroup[0];
    setEditingTask(first);
    setEditingGroupIds(taskGroup.map(t => t.id));
    setFormData({
      title: first.title,
      description: first.description || '',
      task_type: first.task_type,
      due_date: first.due_date || '',
      is_required: first.is_required ?? true,
      assigned_to: '',
      group_id: first.group_id || '',
      depends_on_task_id: first.depends_on_task_id || '',
      priority: first.priority || 'medium',
      progress_percentage: first.progress_percentage || 0
    });
    setShowDialog(true);
  };

  const openSubTaskDialog = (task) => {
    resetForm();
    setParentTask(task);
    setShowSubTaskDialog(true);
  };

  const handleSubmit = () => {
    if (editingTask) {
      if (editingGroupIds.length > 1) {
        // Group edit: preserve per-member assignment, update shared fields only
        const { assigned_to, assigned_to_name, ...sharedFields } = formData;
        updateMutation.mutate({ id: editingTask.id, data: sharedFields, ids: editingGroupIds });
      } else {
        updateMutation.mutate({ id: editingTask.id, data: formData });
      }
    } else {
      const taskData = parentTask 
        ? { ...formData, parent_task_id: parentTask.id }
        : formData;
      createMutation.mutate(taskData);
    }
  };

  const handleImportTemplate = async (template) => {
    const projectStartDate = project?.start_date ? new Date(project.start_date) : new Date();
    const total = template.tasks?.length || 0;
    if (total === 0) return;

    setImportProgress({ active: true, current: 0, total, templateName: template.template_name });

    let successCount = 0;
    for (const task of template.tasks) {
      const dueDate = task.due_days_offset > 0
        ? format(addDays(projectStartDate, task.due_days_offset), 'yyyy-MM-dd')
        : project?.start_date || '';
      await createEntity('ProjectTask', {
        title: task.title,
        description: task.description || '',
        task_type: task.task_type || 'text_entry',
        priority: task.priority || 'medium',
        is_required: task.is_required ?? true,
        due_date: dueDate,
        assigned_to: '',
        group_id: '',
        depends_on_task_id: '',
        progress_percentage: 0,
        project_id: projectId,
        project_name: project.name,
        status: 'pending'
      });
      successCount++;
      setImportProgress(prev => ({ ...prev, current: successCount }));
    }

    setImportProgress({ active: false, current: 0, total: 0, templateName: '' });
    setShowTemplateDialog(false);
    queryClient.invalidateQueries({ queryKey: ['projectTasks', projectId], exact: true });
    toast.success(`Imported ${successCount} tasks from "${template.template_name}"`);
  };

  const taskIcons = {
    file_upload: FileText,
    image_upload: Image,
    geo_location: MapPin,
    number_entry: Hash,
    text_entry: FileText
  };

  const getStatusColor = (status) => {
    const colors = {
      pending: 'bg-gray-100 text-gray-700',
      in_progress: 'bg-blue-100 text-blue-700',
      completed: 'bg-green-100 text-green-700',
      blocked: 'bg-red-100 text-red-700',
      archived: 'bg-slate-100 text-slate-700'
    };
    return colors[status] || colors.pending;
  };

  const getPriorityColor = (priority) => {
    const colors = {
      low: 'bg-green-100 text-green-700',
      medium: 'bg-yellow-100 text-yellow-700',
      high: 'bg-orange-100 text-orange-700',
      urgent: 'bg-red-100 text-red-700'
    };
    return colors[priority] || colors.medium;
  };

  const isOverdue = (dueDate) => {
    if (!dueDate) return false;
    // Overdue only after end of the due date (11:59:59 PM)
    const endOfDueDate = new Date(dueDate);
    endOfDueDate.setHours(23, 59, 59, 999);
    return endOfDueDate < new Date();
  };

  const unassignMutation = useMutation({
    mutationFn: ({ id }) => updateEntity('ProjectTask', id, { assigned_to: '', assigned_to_name: '', group_id: '' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['projectTasks', projectId], exact: true });
      toast.success('Assignment removed');
    },
    onError: (error) => toast.error(error?.message || error?.response?.data?.error || 'Could not remove assignment. Please try again.')
  });

  // Separate main tasks and sub-tasks
  const mainTasks = tasks.filter(t => !t.parent_task_id);
  const getSubTasks = (taskId) => tasks.filter(t => t.parent_task_id === taskId);
  const getDependentTask = (taskId) => tasks.find(t => t.id === taskId);

  // Split main tasks into individual vs group tasks; group tasks sharing the
  // same title + group are consolidated into a single card showing per-member status.
  const individualTasks = mainTasks.filter(t => !t.group_id);
  const groupTaskMap = mainTasks
    .filter(t => t.group_id)
    .reduce((acc, t) => {
      const key = `${t.title}__${t.group_id}`;
      if (!acc[key]) acc[key] = [];
      acc[key].push(t);
      return acc;
    }, {});

  return (
    <>
      <Card className="border-0 shadow-sm">
        <CardContent className="pt-6">
          <div className="flex justify-between items-center mb-6">
            <div>
              <h3 className="text-lg font-semibold">Project Tasks</h3>
              <p className="text-sm text-slate-500">{mainTasks.length} main tasks, {tasks.length - mainTasks.length} sub-tasks</p>
            </div>
            <div className="flex gap-2">
              <Button onClick={() => setShowTemplateDialog(true)} size="sm" variant="outline" className="border-purple-400 text-purple-700 hover:bg-purple-50">
                <LayoutTemplate className="w-4 h-4 mr-2" />
                Import Template
              </Button>
              <Button onClick={openAddDialog} size="sm" className="bg-indigo-600 hover:bg-indigo-700">
                <Plus className="w-4 h-4 mr-2" />
                Add Task
              </Button>
            </div>
          </div>

          <div className="space-y-4">
            {mainTasks.length === 0 ? (
              <div className="text-center py-8 text-slate-500">
                No tasks created yet
              </div>
            ) : (
              <>
              {individualTasks.map((task) => {
                const Icon = taskIcons[task.task_type] || FileText;
                const subTasks = getSubTasks(task.id);
                const dependsOnTask = task.depends_on_task_id ? getDependentTask(task.depends_on_task_id) : null;
                const overdueTask = isOverdue(task.due_date);

                return (
                  <div key={task.id} className="border border-slate-200 rounded-lg overflow-hidden">
                    {/* Main Task */}
                    <div className={`p-4 ${overdueTask && task.status !== 'completed' ? 'bg-red-50' : 'bg-white'}`}>
                      <div className="flex items-start gap-3">
                        <div className={`p-2 rounded-lg ${
                          task.status === 'completed' ? 'bg-green-100' : 
                          task.status === 'in_progress' ? 'bg-blue-100' : 
                          'bg-indigo-100'
                        }`}>
                          <Icon className={`w-5 h-5 ${
                            task.status === 'completed' ? 'text-green-600' : 
                            task.status === 'in_progress' ? 'text-blue-600' : 
                            'text-indigo-600'
                          }`} />
                        </div>
                        
                        <div className="flex-1">
                          <div className="flex items-start justify-between">
                            <div className="flex-1">
                              <div className="flex items-center gap-2 mb-1">
                                <h4 className="font-semibold">{task.title}</h4>
                                {overdueTask && task.status !== 'completed' && (
                                  <Badge className="bg-red-500 text-white">Overdue</Badge>
                                )}
                              </div>
                              
                              <p className="text-sm text-slate-600 mb-2">{task.description}</p>
                              
                              <div className="flex flex-wrap gap-2 mb-3">
                                <Badge className={getStatusColor(task.status)}>
                                  {task.status?.replace('_', ' ')}
                                </Badge>
                                <Badge className={getPriorityColor(task.priority)}>
                                  {task.priority}
                                </Badge>
                                <Badge variant="outline">{task.task_type.replace('_', ' ')}</Badge>
                                {task.is_required && <Badge className="bg-red-100 text-red-700">Required</Badge>}
                                {task.due_date && (
                                  <Badge variant="outline" className={overdueTask ? 'border-red-500 text-red-700' : ''}>
                                    Due: {format(new Date(task.due_date), 'MMM d')}
                                  </Badge>
                                )}
                                {task.assigned_to && (
                                  <Badge variant="outline">
                                    Assigned: {task.assigned_to_name || task.assigned_to}
                                  </Badge>
                                )}
                                {task.group_id && (() => {
                                  const grp = groups.find(g => g.id === task.group_id);
                                  return grp ? (
                                    <Badge className="bg-purple-100 text-purple-700">
                                      Group: {grp.group_name}
                                    </Badge>
                                  ) : null;
                                })()}
                              </div>

                              {/* Dependencies */}
                              {dependsOnTask && (
                                <div className="flex items-center gap-2 text-sm text-slate-600 mb-2">
                                  <ArrowRight className="w-4 h-4" />
                                  <span>Depends on: <strong>{dependsOnTask.title}</strong></span>
                                </div>
                              )}

                              {/* Progress Bar */}
                              <div className="space-y-1 mt-2">
                                <div className="flex justify-between text-sm">
                                  <span className="text-slate-600">Progress</span>
                                  <span className={`font-semibold ${task.progress_percentage === 100 ? 'text-green-600' : 'text-indigo-600'}`}>
                                    {task.progress_percentage || 0}%
                                  </span>
                                </div>
                                <Progress value={task.progress_percentage || 0} className="h-2.5" />
                              </div>
                            </div>
                            
                            <div className="flex gap-1">
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => openSubTaskDialog(task)}
                                title="Add Sub-task"
                              >
                                <GitBranch className="w-4 h-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => openEditDialog(task)}
                              >
                                <Edit className="w-4 h-4" />
                              </Button>
                              {(task.assigned_to || task.group_id) && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  title="Remove assignment"
                                  className="text-orange-500 hover:bg-orange-50"
                                  onClick={() => unassignMutation.mutate({ id: task.id })}
                                >
                                  <UserMinus className="w-4 h-4" />
                                </Button>
                              )}
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => deleteMutation.mutate(task.id)}
                                className="text-red-500"
                              >
                                <Trash2 className="w-4 h-4" />
                              </Button>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Sub-tasks */}
                    {subTasks.length > 0 && (
                      <div className="bg-slate-50 border-t border-slate-200">
                        <div className="px-4 py-2 text-sm font-medium text-slate-600">
                          Sub-tasks ({subTasks.length})
                        </div>
                        <div className="px-4 pb-4 space-y-2">
                          {subTasks.map((subTask) => {
                            const SubIcon = taskIcons[subTask.task_type];
                            return (
                              <div key={subTask.id} className="flex items-center gap-3 p-3 bg-white rounded-lg border border-slate-200">
                                <SubIcon className="w-4 h-4 text-slate-400" />
                                <div className="flex-1">
                                  <div className="flex items-center gap-2">
                                    <span className="text-sm font-medium">{subTask.title}</span>
                                    <Badge className={`text-xs ${getStatusColor(subTask.status)}`}>
                                      {subTask.status}
                                    </Badge>
                                  </div>
                                  {subTask.description && (
                                    <p className="text-xs text-slate-500 mt-1">{subTask.description}</p>
                                  )}
                                </div>
                                <div className="flex gap-1">
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => openEditDialog(subTask)}
                                  >
                                    <Edit className="w-3 h-3" />
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => deleteMutation.mutate(subTask.id)}
                                    className="text-red-500"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </Button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
              {Object.entries(groupTaskMap).map(([key, taskGroup]) => {
                const grp = groups.find(g => g.id === taskGroup[0].group_id);
                return (
                  <GroupTaskCard
                    key={key}
                    taskGroup={taskGroup}
                    groupName={grp?.group_name || 'Group'}
                    groupMembers={grp?.members || []}
                    responses={responses}
                    applications={applications}
                    onEdit={(group) => openEditGroupDialog(group)}
                    onDelete={(ids) => deleteGroupMutation.mutate(ids)}
                  />
                );
              })}
              </>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Template Import Dialog */}
      <Dialog open={showTemplateDialog} onOpenChange={(open) => { if (!importProgress.active) setShowTemplateDialog(open); }}>
        <DialogContent className="max-w-lg max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Import Tasks from Template</DialogTitle>
          </DialogHeader>

          {/* Import Progress */}
          {importProgress.active && (
            <div className="py-4 space-y-3">
              <p className="text-sm font-medium text-slate-700">
                Importing from <span className="text-purple-700">"{importProgress.templateName}"</span>...
              </p>
              <Progress value={(importProgress.current / importProgress.total) * 100} className="h-3" />
              <p className="text-xs text-slate-500 text-center">
                {importProgress.current} of {importProgress.total} tasks imported
              </p>
            </div>
          )}

          {!importProgress.active && (
            <div className="space-y-3 py-2">
              {taskTemplates.length === 0 ? (
                <p className="text-center text-slate-500 py-8">No active templates found. Create templates in the Task Templates page.</p>
              ) : taskTemplates.map((t) => (
                <div key={t.id} className="border border-slate-200 rounded-lg p-4 hover:border-purple-400 transition-colors">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="font-medium">{t.template_name}</p>
                      {t.project_type && <span className="text-xs text-slate-500">{t.project_type} · </span>}
                      <span className="text-xs text-slate-500">{t.tasks?.length || 0} tasks</span>
                      {t.description && <p className="text-sm text-slate-500 mt-1">{t.description}</p>}
                      <div className="mt-2 space-y-1">
                        {t.tasks?.slice(0, 4).map((task, i) => (
                          <p key={i} className="text-xs text-slate-600">• {task.title}</p>
                        ))}
                        {t.tasks?.length > 4 && <p className="text-xs text-slate-400">+{t.tasks.length - 4} more...</p>}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      className="bg-purple-600 hover:bg-purple-700 ml-4 flex-shrink-0"
                      onClick={() => handleImportTemplate(t)}
                    >
                      Import
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {!importProgress.active && (
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowTemplateDialog(false)}>Cancel</Button>
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>

      {/* Add/Edit Task Dialog */}
      <Dialog open={showDialog || showSubTaskDialog} onOpenChange={(open) => {
        if (!open) {
          setShowDialog(false);
          setShowSubTaskDialog(false);
          resetForm();
        }
      }}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editingTask ? (editingGroupIds.length > 1 ? `Edit Group Task (${editingGroupIds.length} members)` : 'Edit Task') : parentTask ? `Add Sub-task to "${parentTask.title}"` : 'Add Task'}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>Task Title *</Label>
              <Input
                value={formData.title}
                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                placeholder="e.g., Upload attendance photo"
              />
            </div>

            <div className="space-y-2">
              <Label>Description</Label>
              <Textarea
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                placeholder="Task instructions..."
                rows={3}
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Task Type *</Label>
                <Select value={formData.task_type} onValueChange={(v) => setFormData({ ...formData, task_type: v })}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="text_entry">Text Entry</SelectItem>
                    <SelectItem value="number_entry">Number Entry</SelectItem>
                    <SelectItem value="file_upload">File Upload</SelectItem>
                    <SelectItem value="image_upload">Image Upload</SelectItem>
                    <SelectItem value="geo_location">Geo Location</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>Priority</Label>
                <Select value={formData.priority} onValueChange={(v) => setFormData({ ...formData, priority: v })}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="low">Low</SelectItem>
                    <SelectItem value="medium">Medium</SelectItem>
                    <SelectItem value="high">High</SelectItem>
                    <SelectItem value="urgent">Urgent</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Assign To (Freelancer)</Label>
                <Select value={formData.assigned_to} onValueChange={(v) => {
                  const app = applications.find(a => a.freelancer_email === v);
                  setFormData({ 
                    ...formData, 
                    assigned_to: v === '__none__' ? '' : v,
                    assigned_to_name: app?.freelancer_name || '',
                    group_id: v !== '__none__' ? '' : formData.group_id // clear group if individual selected
                  });
                }}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select freelancer" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">Unassigned</SelectItem>
                    {applications.map((app) => (
                      <SelectItem key={app.id} value={app.freelancer_email}>
                        {app.freelancer_name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>Assign to Group</Label>
                <Select value={formData.group_id} onValueChange={(v) => {
                  setFormData({ 
                    ...formData, 
                    group_id: v === '__none__' ? '' : v,
                    assigned_to: v !== '__none__' ? '' : formData.assigned_to, // clear individual if group selected
                    assigned_to_name: v !== '__none__' ? '' : formData.assigned_to_name
                  });
                }}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select group" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">No group</SelectItem>
                    {groups.map((g) => (
                      <SelectItem key={g.id} value={g.id}>
                        {g.group_name} ({g.members?.length || 0} members)
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-2">
              <Label>Due Date</Label>
              <Input
                type="date"
                value={formData.due_date}
                onChange={(e) => setFormData({ ...formData, due_date: e.target.value })}
              />
            </div>

            {!parentTask && (
              <div className="space-y-2">
                <Label>Depends On Task</Label>
                <Select value={formData.depends_on_task_id} onValueChange={(v) => setFormData({ ...formData, depends_on_task_id: v })}>
                  <SelectTrigger>
                    <SelectValue placeholder="No dependency" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={null}>No dependency</SelectItem>
                    {mainTasks.filter(t => !editingTask || t.id !== editingTask.id).map((task) => (
                      <SelectItem key={task.id} value={task.id}>
                        {task.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="space-y-3">
              <Label>Progress: <span className="font-semibold text-indigo-600">{formData.progress_percentage}%</span></Label>
              <Slider
                min={0}
                max={100}
                step={5}
                value={[formData.progress_percentage]}
                onValueChange={([v]) => setFormData({ ...formData, progress_percentage: v })}
                className="w-full"
              />
              <Progress value={formData.progress_percentage} className="h-2" />
            </div>

            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="required"
                checked={formData.is_required}
                onChange={(e) => setFormData({ ...formData, is_required: e.target.checked })}
                className="w-4 h-4"
              />
              <Label htmlFor="required">This task is required</Label>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => {
              setShowDialog(false);
              setShowSubTaskDialog(false);
              resetForm();
            }}>Cancel</Button>
            <Button onClick={handleSubmit} className="bg-indigo-600 hover:bg-indigo-700">
              {editingTask ? 'Update Task' : 'Create Task'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}