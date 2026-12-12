import React, { useState } from "react";
import { base44 } from "@/api/base44Client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Users, Trash2, UserPlus, X } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { createEntity, updateEntity, deleteEntity } from "@/lib/entityMutations";
import { logActivity } from "@/lib/activityLog";

export default function ProjectGroupsTab({ projectId, project }) {
  const queryClient = useQueryClient();
  const [showDialog, setShowDialog] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [managingGroup, setManagingGroup] = useState(null); // group being managed
  const [draftMembers, setDraftMembers] = useState([]); // unsaved selection

  const { data: groups = [] } = useQuery({
    queryKey: ['projectGroups', projectId],
    queryFn: () => base44.entities.ProjectGroup.filter({ project_id: projectId }),
    enabled: !!projectId
  });

  const { data: acceptedApplications = [] } = useQuery({
    queryKey: ['acceptedApplications', projectId],
    queryFn: async () => {
      const all = [];
      let skip = 0;
      const pageSize = 500;
      while (true) {
        const batch = await base44.entities.ProjectApplication.filter({ project_id: projectId, status: "accepted" }, "-created_date", pageSize, skip);
        all.push(...batch);
        if (batch.length < pageSize) break;
        skip += pageSize;
      }
      return all;
    },
    enabled: !!projectId
  });

  const createMutation = useMutation({
    mutationFn: async (data) => {
      const group = await createEntity('ProjectGroup', data);
      logActivity({
        module: 'projects',
        action: 'created',
        entity_type: 'Project group',
        entity_id: group?.id,
        entity_name: data.group_name,
        details: `Created group "${data.group_name}" in project "${project?.name || ''}"`,
        source: 'Project details — Groups'
      });
      return group;
    },
    onSuccess: () => {
      queryClient.invalidateQueries(['projectGroups']);
      setShowDialog(false);
      setGroupName('');
      toast.success('Group created');
    }
  });

  const deleteMutation = useMutation({
    mutationFn: async (id) => {
      const group = groups.find(g => g.id === id);
      const result = await deleteEntity('ProjectGroup', id);
      logActivity({
        module: 'projects',
        action: 'deleted',
        entity_type: 'Project group',
        entity_id: id,
        entity_name: group?.group_name,
        details: `Deleted group "${group?.group_name || 'group'}" from project "${project?.name || ''}"`,
        source: 'Project details — Groups'
      });
      return result;
    },
    onSuccess: () => {
      queryClient.invalidateQueries(['projectGroups']);
      toast.success('Group deleted');
    }
  });

  const saveMembersMutation = useMutation({
    mutationFn: async ({ id, members }) => {
      const group = groups.find(g => g.id === id);
      const result = await updateEntity('ProjectGroup', id, { members });
      logActivity({
        module: 'projects',
        action: 'updated',
        entity_type: 'Project group',
        entity_id: id,
        entity_name: group?.group_name,
        details: `Updated members of group "${group?.group_name || 'group'}" in project "${project?.name || ''}" — now ${members.length} member(s)`,
        changes: [{ field: 'members', from: `${group?.members?.length ?? 0} member(s)`, to: `${members.length} member(s)` }],
        source: 'Project details — Groups'
      });
      return result;
    },
    onSuccess: (_, vars) => {
      queryClient.invalidateQueries(['projectGroups']);
      setManagingGroup(null);
      setDraftMembers([]);
      toast.success(`Members updated — ${vars.members.length} selected`);
    }
  });

  // Selection stays local until Save: one write per session instead of one per
  // click, which previously raced and could persist a stale (shorter) list.
  const openManage = (group) => {
    setManagingGroup(group);
    setDraftMembers(group.members || []);
  };

  const closeManage = () => {
    setManagingGroup(null);
    setDraftMembers([]);
  };

  const toggleMember = (email) => {
    setDraftMembers(prev =>
      prev.includes(email) ? prev.filter(e => e !== email) : [...prev, email]
    );
  };

  const handleSaveMembers = () => {
    if (!managingGroup) return;
    saveMembersMutation.mutate({ id: managingGroup.id, members: draftMembers });
  };

  const handleCreate = () => {
    createMutation.mutate({
      project_id: projectId,
      group_name: groupName,
      members: [],
      status: 'active'
    });
  };

  return (
    <>
      <Card className="border-0 shadow-sm">
        <CardContent className="pt-6">
          <div className="flex justify-between items-center mb-4">
            <h3 className="text-lg font-semibold">Project Groups</h3>
            <Button onClick={() => setShowDialog(true)} size="sm" className="bg-green-600 hover:bg-green-700">
              <Plus className="w-4 h-4 mr-2" />
              Create Group
            </Button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {groups.length === 0 ? (
              <div className="col-span-3 text-center py-8 text-slate-500">
                No groups created yet
              </div>
            ) : (
              groups.map((group) => (
                <Card key={group.id} className="border-2">
                  <CardContent className="pt-4">
                    <div className="flex items-start justify-between mb-3">
                      <div className="flex items-center gap-2">
                        <div className="p-2 bg-green-100 rounded-lg">
                          <Users className="w-5 h-5 text-green-600" />
                        </div>
                        <div>
                          <h4 className="font-semibold">{group.group_name}</h4>
                          <p className="text-sm text-slate-500">{group.members?.length || 0} members</p>
                        </div>
                      </div>
                      <div className="flex gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openManage(group)}
                          className="text-green-600"
                          title="Manage Members"
                        >
                          <UserPlus className="w-4 h-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => deleteMutation.mutate(group.id)}
                          className="text-red-500"
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1 mb-2">
                      {(group.members || []).map(email => {
                        const app = acceptedApplications.find(a => a.freelancer_email === email);
                        return (
                          <Badge key={email} variant="outline" className="text-xs">
                            {app?.freelancer_name || email}
                          </Badge>
                        );
                      })}
                    </div>
                    <Badge className={
                      group.status === 'active' ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-700'
                    }>
                      {group.status}
                    </Badge>
                  </CardContent>
                </Card>
              ))
            )}
          </div>
        </CardContent>
      </Card>

      {/* Manage Members Dialog */}
      <Dialog open={!!managingGroup} onOpenChange={(open) => !open && closeManage()}>
        <DialogContent className="max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              Manage Members — {managingGroup?.group_name}
              <span className="ml-2 text-sm font-normal text-slate-500">
                {draftMembers.length} selected
              </span>
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-4">
            {acceptedApplications.length === 0 ? (
              <p className="text-sm text-slate-500 text-center py-4">No accepted freelancers yet</p>
            ) : (
              acceptedApplications.map((app) => {
                const isMember = draftMembers.includes(app.freelancer_email);
                return (
                  <div key={app.id} className="flex items-center justify-between p-3 rounded-lg border border-slate-200 hover:bg-slate-50">
                    <div>
                      <p className="font-medium text-sm">{app.freelancer_name}</p>
                      <p className="text-xs text-slate-500">{app.freelancer_email}</p>
                    </div>
                    <Button
                      size="sm"
                      variant={isMember ? "destructive" : "outline"}
                      onClick={() => toggleMember(app.freelancer_email)}
                      className={isMember ? '' : 'text-green-600 border-green-300 hover:bg-green-50'}
                    >
                      {isMember ? <><X className="w-3 h-3 mr-1" /> Remove</> : <><UserPlus className="w-3 h-3 mr-1" /> Add</>}
                    </Button>
                  </div>
                );
              })
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={closeManage} disabled={saveMembersMutation.isPending}>
              Cancel
            </Button>
            <Button
              onClick={handleSaveMembers}
              disabled={saveMembersMutation.isPending}
              className="bg-green-600 hover:bg-green-700"
            >
              {saveMembersMutation.isPending ? 'Saving...' : `Save Members (${draftMembers.length})`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Create Group Dialog */}
      <Dialog open={showDialog} onOpenChange={setShowDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Group</DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>Group Name *</Label>
              <Input
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="e.g., Team A"
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowDialog(false)}>Cancel</Button>
            <Button onClick={handleCreate} className="bg-green-600 hover:bg-green-700">
              Create Group
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}