import { useEffect, useState } from "react";

// OTP search is only available during working hours: 07:00 to 20:30 IST.
const OPEN_MINUTES = 7 * 60;
const CLOSE_MINUTES = 20 * 60 + 30;

const istMinutesOfDay = (date) => {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);

  const value = (type) => Number(parts.find((part) => part.type === type)?.value || 0);
  return (value("hour") % 24) * 60 + value("minute");
};

export default function useIstWorkingHours() {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    // Re-check every 30s so the gate flips at the boundary without a reload.
    const id = setInterval(() => setNow(Date.now()), 30 * 1000);
    return () => clearInterval(id);
  }, []);

  const minutes = istMinutesOfDay(new Date(now));
  const isOpen = minutes >= OPEN_MINUTES && minutes < CLOSE_MINUTES;

  return {
    isOpen,
    windowLabel: "07:00 AM – 08:30 PM IST",
  };
}