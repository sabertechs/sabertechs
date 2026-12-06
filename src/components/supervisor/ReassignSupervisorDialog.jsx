import React, { useState } from "react";
import { base44 } from "@/api/base44Client";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2 } from "lucide-react";
import { useToast } from "@/components/ui/use-toast";

export default function ReassignSupervisorDialog({ open, onOpenChange, slot, freelancer, workDate, onDone }) {
  const { toast } = useToast();
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const handleSubmit = async () => {
    setError("");
    const supervisorEmail = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(supervisorEmail)) {
      setError("Enter a valid supervisor email");
      return;
    }

    setSaving(true);
    try {
      const res = await base44.functions.invoke("reassignSlotSupervisor", {
        project_id: slot.project_id,
        work_date: workDate,
        slot_code: slot.slot_code,
        freelancer_id: freelancer.freelancer_id,
        supervisor_email: supervisorEmail,
      });
      const name = res.data?.supervisor?.full_name || supervisorEmail;
      toast({
        title: "Freelancer reassigned",
        description: `${freelancer.full_name} is now under ${name}`,
      });
      setEmail("");
      onDone?.();
    } catch (err) {
      setError(
        err?.response?.data?.error || err?.data?.error || err?.message || "Could not reassign the freelancer"
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Reassign freelancer</DialogTitle>
          <DialogDescription>
            {freelancer?.full_name} · {slot?.project_id} {slot?.slot_name} ({slot?.slot_code})
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div>
            <Label className="text-sm">New supervisor email</Label>
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="supervisor@example.com"
              autoFocus
            />
            <p className="mt-1 text-xs text-slate-500">
              The freelancer is moved to this supervisor and removed from the current one.
            </p>
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} disabled={saving}>
            {saving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
            Reassign
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}