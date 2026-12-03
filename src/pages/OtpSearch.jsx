import React, { useState } from "react";
import { Input } from "@/components/ui/input";
import SupervisorOtpPanel from "@/components/supervisor/SupervisorOtpPanel";

const istToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

export default function OtpSearch() {
  const [date, setDate] = useState(istToday());

  return (
    <div className="mx-auto max-w-3xl space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-800">OTP Search</h2>
          <p className="text-xs text-slate-500">
            Look up the latest login OTP for any project login ID from the OTP mailbox.
          </p>
        </div>
        <div>
          <label className="mb-1 block text-[11px] uppercase tracking-wide text-slate-400">Date</label>
          <Input
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
            className="h-9 w-40 text-sm"
          />
        </div>
      </div>

      <SupervisorOtpPanel date={date} searchOnly />
    </div>
  );
}