import { WizardProgress } from "@/components/WizardProgress";
import { APP_NAME } from "@/lib/config";

export default function OnboardingLayout({ children }: LayoutProps<"/onboarding">) {
  return (
    <div className="flex flex-1 flex-col">
      <div className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex w-full max-w-xl flex-col gap-3 px-5 py-4">
          <p className="text-sm font-bold tracking-tight text-brand-800">{APP_NAME}</p>
          <WizardProgress />
        </div>
      </div>
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 px-5 pt-6 pb-2 sm:pb-10">{children}</main>
    </div>
  );
}
