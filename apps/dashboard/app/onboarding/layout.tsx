import { WizardProgress } from "@/components/WizardProgress";
import { BrandMark } from "@/components/ui";
import { APP_NAME } from "@/lib/config";

export default function OnboardingLayout({ children }: LayoutProps<"/onboarding">) {
  return (
    <div className="flex flex-1 flex-col">
      <div className="border-b border-ink-200 bg-white">
        <div className="mx-auto flex w-full max-w-xl flex-col gap-3.5 px-5 pt-3.5 pb-4">
          <p className="flex items-center gap-2">
            <BrandMark className="size-7" />
            <span className="font-display text-base font-bold tracking-tight text-ink-950">{APP_NAME}</span>
          </p>
          <WizardProgress />
        </div>
      </div>
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-7 px-5 pt-7 pb-2 sm:pb-12">{children}</main>
    </div>
  );
}
