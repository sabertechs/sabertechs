import React, { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CheckCircle, XCircle, Star, UserX } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { format } from "date-fns";
import { updateEntity } from "@/lib/entityMutations";
import { logActivity } from "@/lib/activityLog";

export default function ProjectApplicationsTab({ projectId, applications, status }) {
  const queryClient = useQueryClient();
  const [searchTerm, setSearchTerm] = useState('');

  // When an application is accepted/rejected, recalculate the project's
  // filled_slots counter from the full accepted-application set so the
  // Project Management and Analytics pages stay in sync. Without this,
  // filled_slots stays at 0 forever and assigned-freelancer counts are wrong.
  const updateStatusMutation = useMutation({
    mutationFn: async ({ id, status, projectId: pid }) => {
      const cachedApplications = queryClient.getQueryData(['projectApplications', pid]) || applications;
      const app = cachedApplications.find(a => a.id === id) || applications.find(a => a.id === id);
      await updateEntity('ProjectApplication', id, { status });

      // Adjust the accepted count from the already-loaded project list.
      // Do not issue another full ProjectApplication list request for every decision.
      const wasAccepted = app?.status === 'accepted';
      const willBeAccepted = status === 'accepted';
      const acceptedCount = cachedApplications.filter(a => a.status === 'accepted').length
        + (willBeAccepted && !wasAccepted ? 1 : 0)
        - (!willBeAccepted && wasAccepted ? 1 : 0);
      await updateEntity('Project', pid, { filled_slots: Math.max(0, acceptedCount) });
      logActivity({
        module: 'projects',
        action: status === 'accepted' ? 'accepted' : 'rejected',
        entity_type: 'Project application',
        entity_id: id,
        entity_name: app?.freelancer_name || app?.freelancer_email,
        details: `${status === 'accepted' ? 'Accepted' : 'Rejected'} freelancer "${app?.freelancer_name || app?.freelancer_email || 'applicant'}" for project "${app?.project_name || ''}"`,
        source: 'Project details — Applications'
      });
    },
    onSuccess: (_result, variables) => {
      queryClient.setQueryData(['projectApplications', variables.projectId], (current = []) =>
        current.map(app => app.id === variables.id ? { ...app, status: variables.status } : app)
      );
      queryClient.invalidateQueries({ queryKey: ['project', variables.projectId], exact: true });
      toast.success('Application status updated');
    },
    onError: (error) => {
      toast.error(error?.message || error?.response?.data?.error || 'Could not update application. Please try again.');
    }
  });

  const updateRatingMutation = useMutation({
    mutationFn: ({ id, rating }) => updateEntity('ProjectApplication', id, { rating }),
    onSuccess: (_result, variables) => {
      queryClient.setQueryData(['projectApplications', projectId], (current = []) =>
        current.map(app => app.id === variables.id ? { ...app, rating: variables.rating } : app)
      );
    },
    onError: (error) => {
      toast.error(error?.message || error?.response?.data?.error || 'Could not update rating. Please try again.');
    }
  });

  const filteredApplications = applications.filter(app => 
    app.freelancer_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    app.freelancer_email?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <Card className="border-0 shadow-sm">
      <CardContent className="pt-6">
        <div className="flex justify-between items-center mb-4">
          <h3 className="text-lg font-semibold">Project Application List</h3>
          <Input
            placeholder="Search..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="max-w-xs"
          />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-slate-50">
              <tr>
                <th className="text-left px-4 py-3 text-sm font-medium text-slate-500">STATUS</th>
                <th className="text-left px-4 py-3 text-sm font-medium text-slate-500">NAME</th>
                <th className="text-left px-4 py-3 text-sm font-medium text-slate-500">EMAIL</th>
                <th className="text-left px-4 py-3 text-sm font-medium text-slate-500">PHONE NUMBER</th>
                <th className="text-left px-4 py-3 text-sm font-medium text-slate-500">RATING</th>
                <th className="text-left px-4 py-3 text-sm font-medium text-slate-500">CREATED AT</th>
                <th className="text-left px-4 py-3 text-sm font-medium text-slate-500">ACTION</th>
              </tr>
            </thead>
            <tbody>
              {filteredApplications.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-center py-8 text-slate-500">
                    {applications.length === 0 ? 'No applications yet' : 'No matching applications'}
                  </td>
                </tr>
              ) : (
                filteredApplications.map((app) => (
                  <tr key={app.id} className="border-b border-slate-100 hover:bg-slate-50">
                    <td className="px-4 py-4">
                      <Badge className={
                        app.status === 'accepted' ? 'bg-green-100 text-green-700' :
                        app.status === 'rejected' ? 'bg-red-100 text-red-700' :
                        'bg-amber-100 text-amber-700'
                      }>
                        {app.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-4 font-medium">{app.freelancer_name}</td>
                    <td className="px-4 py-4 text-slate-600">{app.freelancer_email}</td>
                    <td className="px-4 py-4 text-slate-600">{app.freelancer_phone || '-'}</td>
                    <td className="px-4 py-4">
                      <div className="flex items-center gap-1">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <button
                            key={star}
                            onClick={() => updateRatingMutation.mutate({ id: app.id, rating: star })}
                            className="focus:outline-none"
                          >
                            <Star
                              className={`w-4 h-4 ${
                                app.rating && star <= app.rating
                                  ? 'fill-amber-400 text-amber-400'
                                  : 'text-slate-300'
                              }`}
                            />
                          </button>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-4 text-slate-600">
                      {app.created_date ? format(new Date(app.created_date), 'MMM d, yyyy') : '-'}
                    </td>
                    <td className="px-4 py-4">
                     <div className="flex gap-2">
                       {app.status === 'pending' && (
                         <>
                           <Button
                             size="sm"
                             onClick={() => updateStatusMutation.mutate({ id: app.id, status: 'accepted', projectId: app.project_id })}
                             className="bg-green-600 hover:bg-green-700"
                           >
                             <CheckCircle className="w-4 h-4" />
                           </Button>
                           <Button
                             size="sm"
                             variant="outline"
                             onClick={() => updateStatusMutation.mutate({ id: app.id, status: 'rejected', projectId: app.project_id })}
                             className="text-red-600 hover:bg-red-50"
                           >
                             <XCircle className="w-4 h-4" />
                           </Button>
                         </>
                       )}
                       {app.status === 'accepted' && (
                         <AlertDialog>
                           <AlertDialogTrigger asChild>
                             <Button size="sm" variant="outline" className="text-red-600 hover:bg-red-50 border-red-200">
                               <UserX className="w-4 h-4 mr-1" /> Unassign
                             </Button>
                           </AlertDialogTrigger>
                           <AlertDialogContent>
                             <AlertDialogHeader>
                               <AlertDialogTitle>Unassign Freelancer?</AlertDialogTitle>
                               <AlertDialogDescription>
                                 This will remove <strong>{app.freelancer_name}</strong> from the project and mark their application as rejected. This action cannot be undone.
                               </AlertDialogDescription>
                             </AlertDialogHeader>
                             <AlertDialogFooter>
                               <AlertDialogCancel>Cancel</AlertDialogCancel>
                               <AlertDialogAction
                                 className="bg-red-600 hover:bg-red-700"
                                 onClick={() => updateStatusMutation.mutate({ id: app.id, status: 'rejected', projectId: app.project_id })}
                               >
                                 Unassign
                               </AlertDialogAction>
                             </AlertDialogFooter>
                           </AlertDialogContent>
                         </AlertDialog>
                       )}
                       {app.status === 'rejected' && (
                         <Button
                           size="sm"
                           variant="outline"
                           onClick={() => updateStatusMutation.mutate({ id: app.id, status: 'accepted', projectId: app.project_id })}
                           className="text-green-600 hover:bg-green-50 border-green-200"
                         >
                           <CheckCircle className="w-4 h-4 mr-1" /> Re-assign
                         </Button>
                       )}
                     </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}