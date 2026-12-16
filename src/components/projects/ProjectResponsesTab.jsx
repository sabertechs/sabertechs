import React, { useState, useMemo } from "react";
import { base44 } from "@/api/base44Client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { CheckCircle, XCircle, MapPin, FileText, Image as ImageIcon, Download, ExternalLink, Archive, FolderOpen, RefreshCw } from "lucide-react";
import { downloadFile } from "./downloadFile";
import JSZip from "jszip";

import { toast } from "sonner";
import { format } from "date-fns";
import { updateEntity } from "@/lib/entityMutations";
import { listAllEntities } from "@/lib/entityQueries";

export default function ProjectResponsesTab({ projectId, project }) {
  const queryClient = useQueryClient();
  const [selectedResponse, setSelectedResponse] = useState(null);
  const [adminNotes, setAdminNotes] = useState('');
  const [previewResponse, setPreviewResponse] = useState(null);

  const { data: allResponses = [] } = useQuery({
    queryKey: ['taskResponses', projectId],
    queryFn: () => listAllEntities('TaskResponse', { project_id: projectId }, '-created_date'),
    enabled: !!projectId,
    staleTime: 30000,
    refetchOnWindowFocus: false,
    retry: false
  });

  // Deduplicate: show only the latest response per (task_id + freelancer_email) pair
  const responses = React.useMemo(() => {
    const map = new Map();
    const sorted = [...allResponses].sort((a, b) => new Date(b.created_date) - new Date(a.created_date));
    sorted.forEach(r => {
      const key = `${r.task_id}_${r.freelancer_email}`;
      if (!map.has(key)) map.set(key, r);
    });
    return Array.from(map.values());
  }, [allResponses]);

  const { data: tasks = [] } = useQuery({
    queryKey: ['projectTasks', projectId],
    queryFn: () => listAllEntities('ProjectTask', { project_id: projectId }, 'created_date'),
    enabled: !!projectId,
    staleTime: 30000,
    refetchOnWindowFocus: false,
    retry: false
  });

  // Task completion is handled once in the approval mutation below.
  // Do not run a per-response repair loop on every render: large projects can
  // otherwise trigger hundreds of writes and repeated query refreshes.

  const updateStatusMutation = useMutation({
    mutationFn: async ({ id, status, notes, taskId }) => {
      await updateEntity('TaskResponse', id, { status, admin_notes: notes });
      // Only mark task completed when explicitly approved AND no other pending submissions exist for same task
      if (status === 'approved' && taskId) {
        const pendingForTask = responses.filter(r => r.id !== id && r.task_id === taskId && r.status === 'submitted');
        if (pendingForTask.length === 0) {
          await updateEntity('ProjectTask', taskId, { status: 'completed', progress_percentage: 100 });
        }
      }
    },
    onSuccess: (_result, variables) => {
      // Update the already-loaded project datasets locally. Invalidating these
      // queries after every approval caused two full entity_list reads per click
      // (TaskResponse + ProjectTask), quickly exhausting Base44's per-caller
      // 140-requests/minute limit during bulk reviews.
      queryClient.setQueryData(['taskResponses', projectId], (current = []) =>
        current.map(response =>
          response.id === variables.id
            ? { ...response, status: variables.status, admin_notes: variables.notes }
            : response
        )
      );

      if (variables.status === 'approved' && variables.taskId) {
        const remainingSubmitted = responses.some(
          response =>
            response.id !== variables.id &&
            response.task_id === variables.taskId &&
            response.status === 'submitted'
        );
        if (!remainingSubmitted) {
          queryClient.setQueryData(['projectTasks', projectId], (current = []) =>
            current.map(task =>
              task.id === variables.taskId
                ? { ...task, status: 'completed', progress_percentage: 100 }
                : task
            )
          );
        }
      }

      setSelectedResponse(null);
      setAdminNotes('');
      toast.success('Response updated');
    },
    onError: (error) => {
      toast.error(error?.message || error?.response?.data?.error || 'Could not update response. Please try again.');
    }
  });

  const getTaskName = (taskId) => {
    const task = tasks.find(t => t.id === taskId);
    return task?.title || '[Deleted Task]';
  };

  // Parse response_value: may be a JSON array of URLs or a single URL string
  const parseUrls = (value) => {
    if (!value) return [];
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) {
        // Filter out null/undefined values
        return parsed.filter(url => url && url !== 'null');
      }
      return value && value !== 'null' ? [value] : [];
    } catch {
      return value && value !== 'null' ? [value] : [];
    }
  };

  const [zipping, setZipping] = useState(false);
  const [openingFolder, setOpeningFolder] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const syncOldFiles = async () => {
    setSyncing(true);
    try {
      const res = await base44.functions.invoke('backfillResponsesToDrive', { project_id: projectId });
      const d = res.data;
      if (d?.success) {
        const pendingNote = d.pending ? ` · ${d.pending} file(s) still pending, run again` : '';
        toast.success(`Backed up ${d.uploaded} file(s) to Drive${d.failed ? ` (${d.failed} failed)` : ''}${pendingNote}`);
        queryClient.invalidateQueries({ queryKey: ['taskResponses', projectId], exact: true });
      } else {
        toast.error(d?.error || 'Sync failed');
      }
    } catch (err) {
      toast.error(err?.response?.data?.error || err?.message || 'Sync failed');
    } finally {
      setSyncing(false);
    }
  };

  const openDriveFolder = async () => {
    setOpeningFolder(true);
    try {
      const res = await base44.functions.invoke('getProjectDriveFolder', {
        project_id: projectId,
        project_name: project?.name,
      });
      if (res.data?.folder_url) {
        window.open(res.data.folder_url, '_blank', 'noopener,noreferrer');
      } else {
        toast.error(res.data?.error || 'Could not open Drive folder');
      }
    } catch (err) {
      toast.error(err?.response?.data?.error || err?.message || 'Could not open Drive folder');
    } finally {
      setOpeningFolder(false);
    }
  };

  const sanitizeName = (name) => (name || '').replace(/[^a-z0-9]/gi, '_').toLowerCase();

  const getDownloadName = (response, index, ext) => {
    const taskName = sanitizeName(getTaskName(response.task_id));
    const freelancer = sanitizeName(response.freelancer_name);
    const suffix = index > 0 ? `_${index + 1}` : '';
    return `${taskName}_${freelancer}${suffix}.${ext}`;
  };

  const downloadAllAsZip = async () => {
    const fileResponses = responses.filter(r => r.response_type === 'image' || r.response_type === 'file');
    if (fileResponses.length === 0) return toast.error('No files to download');
    setZipping(true);
    try {
      const zip = new JSZip();
      for (const response of fileResponses) {
        const taskName = sanitizeName(getTaskName(response.task_id)) || 'unknown_task';
        const folder = zip.folder(taskName);
        const urls = parseUrls(response.response_value);
        for (let i = 0; i < urls.length; i++) {
          const url = urls[i];
          const ext = response.response_type === 'image' ? 'jpg' : (url.split('.').pop()?.split('?')[0] || 'file');
          const filename = getDownloadName(response, i, ext);
          try {
            const res = await fetch(url);
            const blob = await res.blob();
            folder.file(filename, blob);
          } catch {
            // skip files that fail to fetch
          }
        }
      }
      const content = await zip.generateAsync({ type: 'blob' });
      const location = project?.location ? sanitizeName(project.location) : `project_${projectId}`;
      const link = document.createElement('a');
      link.href = URL.createObjectURL(content);
      link.download = `${location}.zip`;
      link.click();
      URL.revokeObjectURL(link.href);
    } catch (e) {
      toast.error('Failed to create ZIP: ' + e.message);
    } finally {
      setZipping(false);
    }
  };

  const renderResponseValue = (response) => {
    if (response.response_type === 'location') {
      return (
        <a
          href={`https://maps.google.com/?q=${response.latitude},${response.longitude}`}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-2 text-green-600 hover:underline"
        >
          <MapPin className="w-4 h-4" />
          <span>{Number(response.latitude).toFixed(5)}, {Number(response.longitude).toFixed(5)}</span>
          <ExternalLink className="w-3 h-3" />
        </a>
      );
    } else if (response.response_type === 'image') {
      const urls = parseUrls(response.response_value);
      
      if (urls.length === 0) {
        return (
          <div className="flex flex-col gap-1">
            <span className="text-sm text-red-600 italic">Image upload failed</span>
            {response.latitude && (
              <a
                href={`https://maps.google.com/?q=${response.latitude},${response.longitude}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1 text-green-600 hover:underline text-xs"
              >
                <MapPin className="w-3 h-3" />
                {Number(response.latitude).toFixed(5)}, {Number(response.longitude).toFixed(5)}
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        );
      }
      
      return (
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setPreviewResponse(response)}
              className="flex items-center gap-2 text-indigo-600 hover:underline text-sm"
            >
              <ImageIcon className="w-4 h-4" />
              View {urls.length > 1 ? `${urls.length} Images` : 'Image'}
            </button>
            {urls.map((url, i) => (
              <button
                key={i}
                onClick={() => downloadFile(url, getDownloadName(response, i, 'jpg'))}
                className="text-slate-400 hover:text-indigo-600"
                title={`Download image ${urls.length > 1 ? i + 1 : ''}`}
              >
                <Download className="w-3.5 h-3.5" />
              </button>
            ))}
          </div>
          {response.latitude && (
            <a
              href={`https://maps.google.com/?q=${response.latitude},${response.longitude}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1 text-green-600 hover:underline text-xs"
            >
              <MapPin className="w-3 h-3" />
              {Number(response.latitude).toFixed(5)}, {Number(response.longitude).toFixed(5)}
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      );
    } else if (response.response_type === 'file') {
      const urls = parseUrls(response.response_value);
      return (
        <div className="flex flex-col gap-1">
          {urls.map((url, i) => (
            <div key={i} className="flex items-center gap-2">
              <a href={url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-indigo-600 hover:underline text-sm">
                <FileText className="w-3 h-3" />
                File {urls.length > 1 ? i + 1 : ''}
              </a>
              <button onClick={() => downloadFile(url, getDownloadName(response, i, url.split('.').pop() || 'file'))} className="text-slate-400 hover:text-slate-600" title="Download">
                <Download className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      );
    }
    return <span className="text-sm text-slate-700">{response.response_value}</span>;
  };

  return (
    <>
      <Card className="border-0 shadow-sm">
        <CardContent className="pt-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-semibold">Task Responses</h3>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={downloadAllAsZip}
                disabled={zipping || responses.length === 0}
              >
                {zipping ? (
                  <span className="flex items-center gap-2"><Archive className="w-4 h-4 animate-pulse" />Zipping...</span>
                ) : (
                  <span className="flex items-center gap-2"><Archive className="w-4 h-4" />Download All as ZIP</span>
                )}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={syncOldFiles}
                disabled={syncing}
                className="border-blue-600 text-blue-700 hover:bg-blue-50"
                title="Copy all previously submitted files to Google Drive"
              >
                {syncing ? (
                  <span className="flex items-center gap-2"><RefreshCw className="w-4 h-4 animate-spin" />Syncing...</span>
                ) : (
                  <span className="flex items-center gap-2"><RefreshCw className="w-4 h-4" />Sync Old Files</span>
                )}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={openDriveFolder}
                disabled={openingFolder}
                className="border-green-600 text-green-700 hover:bg-green-50"
              >
                {openingFolder ? (
                  <span className="flex items-center gap-2"><FolderOpen className="w-4 h-4 animate-pulse" />Opening...</span>
                ) : (
                  <span className="flex items-center gap-2"><FolderOpen className="w-4 h-4" />View on Drive</span>
                )}
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-slate-50">
                <tr>
                  <th className="text-left px-4 py-3 text-sm font-medium text-slate-500">TASK</th>
                  <th className="text-left px-4 py-3 text-sm font-medium text-slate-500">FREELANCER</th>
                  <th className="text-left px-4 py-3 text-sm font-medium text-slate-500">RESPONSE</th>
                  <th className="text-left px-4 py-3 text-sm font-medium text-slate-500">STATUS</th>
                  <th className="text-left px-4 py-3 text-sm font-medium text-slate-500">SUBMITTED</th>
                  <th className="text-left px-4 py-3 text-sm font-medium text-slate-500">ACTION</th>
                </tr>
              </thead>
              <tbody>
                {responses.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center py-8 text-slate-500">
                      No responses submitted yet
                    </td>
                  </tr>
                ) : (
                  responses.map((response) => (
                    <tr key={response.id} className="border-b border-slate-100">
                      <td className="px-4 py-4 font-medium">{getTaskName(response.task_id)}</td>
                      <td className="px-4 py-4">{response.freelancer_name}</td>
                      <td className="px-4 py-4">
                        {renderResponseValue(response)}
                        {response.drive_file_urls?.length > 0 && (
                          <a
                            href={response.drive_file_urls[0]}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-1 inline-flex items-center gap-1 text-xs text-green-700 hover:underline"
                            title="Saved in the project's Google Drive backup folder"
                          >
                            <FolderOpen className="w-3 h-3" /> On Drive
                          </a>
                        )}
                      </td>
                      <td className="px-4 py-4">
                        <Badge className={
                          response.status === 'approved' ? 'bg-green-100 text-green-700' :
                          response.status === 'resubmit_required' ? 'bg-red-100 text-red-700' :
                          'bg-amber-100 text-amber-700'
                        }>
                          {response.status.replace('_', ' ')}
                        </Badge>
                      </td>
                      <td className="px-4 py-4 text-slate-600">
                        {response.submission_date ? format(new Date(response.submission_date), 'MMM d, h:mm a') : '-'}
                      </td>
                      <td className="px-4 py-4">
                        {(response.status === 'submitted' || response.status === 'resubmit_required') && (
                          <div className="flex gap-2">
                            <Button
                              size="sm"
                              disabled={updateStatusMutation.isPending}
                              onClick={() => updateStatusMutation.mutate({ 
                                id: response.id, 
                                status: 'approved',
                                notes: '',
                                taskId: response.task_id
                              })}
                              className="bg-green-600 hover:bg-green-700"
                            >
                              <CheckCircle className="w-4 h-4" />
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setSelectedResponse(response);
                                setAdminNotes(response.admin_notes || '');
                              }}
                              className="text-red-600 hover:bg-red-50"
                            >
                              <XCircle className="w-4 h-4" />
                            </Button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Image Preview Dialog */}
      <Dialog open={!!previewResponse} onOpenChange={() => setPreviewResponse(null)}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{previewResponse && `${getTaskName(previewResponse.task_id)} — ${previewResponse.freelancer_name}`}</DialogTitle>
            <DialogDescription className="sr-only">View submitted images</DialogDescription>
          </DialogHeader>
          {previewResponse && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {parseUrls(previewResponse.response_value).map((url, i) => (
                <div key={i} className="relative group">
                  <img src={url} alt={`Submission ${i + 1}`} className="w-full rounded-lg object-contain max-h-72 bg-slate-50" />
                  <button
                    onClick={() => downloadFile(url, getDownloadName(previewResponse, i, 'jpg'))}
                    className="absolute top-2 right-2 bg-white/80 hover:bg-white rounded p-1 opacity-0 group-hover:opacity-100 transition-opacity"
                    title="Download"
                  >
                    <Download className="w-4 h-4 text-slate-700" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Resubmit Dialog */}
      <Dialog open={!!selectedResponse} onOpenChange={() => setSelectedResponse(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Request Resubmission</DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <p className="text-sm text-slate-600">
              Provide feedback for <strong>{selectedResponse?.freelancer_name}</strong> to resubmit their response.
            </p>
            <Textarea
              value={adminNotes}
              onChange={(e) => setAdminNotes(e.target.value)}
              placeholder="Explain what needs to be corrected..."
              rows={4}
            />
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setSelectedResponse(null)}>Cancel</Button>
            <Button 
              disabled={updateStatusMutation.isPending}
              onClick={() => updateStatusMutation.mutate({
                id: selectedResponse?.id,
                status: 'resubmit_required',
                notes: adminNotes
              })}
              className="bg-red-600 hover:bg-red-700"
            >
              Request Resubmission
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}