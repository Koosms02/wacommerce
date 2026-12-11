const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

export function timeOfDay(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-ZA", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** "Today", "Yesterday", or "Mon 8 Dec". */
export function dayLabel(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(d, now)) return "Today";
  if (sameDay(d, yesterday)) return "Yesterday";
  return d.toLocaleDateString("en-ZA", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

/** Short time for the chat list: "14:05", "Yesterday", "8 Dec". */
export function listTime(iso: string): string {
  const d = new Date(iso);
  const label = dayLabel(iso);
  if (label === "Today") return timeOfDay(iso);
  if (label === "Yesterday") return label;
  return d.toLocaleDateString("en-ZA", { day: "numeric", month: "short" });
}

export function initials(name?: string, phone?: string): string {
  const n = name?.trim();
  if (n) {
    const parts = n.split(/\s+/).filter(Boolean);
    return (parts[0][0] + (parts[1]?.[0] ?? "")).toUpperCase();
  }
  return phone ? phone.slice(-2) : "?";
}
