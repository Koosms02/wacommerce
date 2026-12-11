/** Re-mounts on every navigation, so each page gets the short enter animation. */
export default function AppTemplate({ children }: { children: React.ReactNode }) {
  return <div className="step-enter flex flex-1 flex-col gap-7">{children}</div>;
}
