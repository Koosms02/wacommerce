import { StepNav } from "./StepNav";
import { Button, Icon } from "./ui";

/** Save button for settings-style pages after onboarding; confirms the save in place. */
export function SaveBar({ saving, saved }: { saving: boolean; saved: boolean }) {
  return (
    <StepNav>
      <div className="flex w-full items-center justify-end gap-3">
        <p role="status" className="flex items-center gap-1.5 text-[0.9375rem] font-semibold text-brand-800">
          {saved && (
            <>
              <Icon name="check" className="tick-in size-[1.125rem]" />
              Saved
            </>
          )}
        </p>
        <Button type="submit" loading={saving} className="flex-1 sm:flex-none">
          Save changes
        </Button>
      </div>
    </StepNav>
  );
}
