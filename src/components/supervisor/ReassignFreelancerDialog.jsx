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

export default function ReassignFreelancerDialog({ open, onOpenChange, slot, workDate, onDone }) {
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const handleSubmit = async () => {
    setError("");
    const freelancerName = name.trim();
    const freelancerEmail = email.trim().toLowerCase();

    if (!freelancerName) {
      setError("Enter the freelancer name");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(freelancerEmail)) {
      setError("Enter a valid freelancer email");
      return;
    }

    setSaving(true);
    try {
      const res = await base44.functions.invoke("reassignSlotSupervisor", {
        project_id: slot.project_id,
        work_date: workDate,
        slot_code: slot.slot_code,
        freelancer_email: freelancerEmail,
        freelancer_name: freelancerName,
      });
      const displayName = res.data?.freelancer?.full_name || freelancerName;
      toast({
        title: res.data?.already ? "Already in your list" : "Freelancer reassigned to you",
        description: `${displayName} is now aligned to ${slot.slot_name}`,
      });
      setName("");
      setEmail("");
      onDone?.();
    } catch (err) {
      setError(
        err?.response?.data?.error ||
          err?.data?.error ||
          err?.message ||
          "Could not reassign the freelancer"
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Reassign freelancer to you</DialogTitle>
          <DialogDescription>
            {slot?.project_id} · {slot?.slot_name} ({slot?.start_time}–{slot?.end_time})
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div>
            <Label className="text-sm">Freelancer name</Label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Full name"
              autoFocus
            />
          </div>
          <div>
            <Label className="text-sm">Freelancer email</Label>
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
            />
            <p className="mt-1 text-xs text-slate-500">
              The freelancer is moved into this slot under you, replacing their current supervisor.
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
            Reassign to me
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}