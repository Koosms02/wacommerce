/** Re-mounts on every step, so each step's content settles in (see .step-enter in globals.css). */
export default function OnboardingTemplate({ children }: { children: React.ReactNode }) {
  return <div className="step-enter flex flex-1 flex-col gap-7">{children}</div>;
}
