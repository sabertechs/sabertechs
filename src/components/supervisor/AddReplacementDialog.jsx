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

export default function AddReplacementDialog({ open, onOpenChange, slot, workDate, onAdded }) {
  const { toast } = useToast();
  const [email, setEmail] = useState("");
  const [mobile, setMobile] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const handleSubmit = async () => {
    setError("");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError("Enter a valid freelancer email");
      return;
    }
    if (mobile.length !== 10) {
      setError("Enter a 10-digit phone number");
      return;
    }

    setSaving(true);
    try {
      const res = await base44.functions.invoke("addSlotReplacement", {
        project_id: slot.project_id,
        work_date: workDate,
        slot_code: slot.slot_code,
        email: email.trim(),
        mobile,
      });
      const name = res.data?.freelancer?.full_name || email.trim();
      toast({ title: "Freelancer added", description: `${name} is now aligned to ${slot.slot_name}` });
      setEmail("");
      setMobile("");
      onAdded?.();
    } catch (err) {
      setError(
        err?.response?.data?.error ||
          err?.data?.error ||
          err?.message ||
          "Could not add the freelancer"
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add replacement freelancer</DialogTitle>
          <DialogDescription>
            {slot?.project_id} · {slot?.slot_name} ({slot?.start_time}–{slot?.end_time})
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div>
            <Label className="text-sm">Freelancer email</Label>
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              autoFocus
            />
          </div>
          <div>
            <Label className="text-sm">Phone number (10 digits)</Label>
            <Input
              inputMode="numeric"
              value={mobile}
              onChange={(e) => setMobile(e.target.value.replace(/\D/g, "").slice(0, 10))}
              placeholder="9876543210"
            />
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} disabled={saving}>
            {saving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
            Add to slot
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}