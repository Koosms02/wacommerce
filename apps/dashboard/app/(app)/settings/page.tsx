import { SettingsForm } from "@/components/settings/SettingsForm";
import { StepHeader } from "@/components/StepHeader";

export default function AssistantSettingsPage() {
  return (
    <>
      <StepHeader title="Assistant settings">
        <p>These answers help your assistant reply like you would.</p>
      </StepHeader>
      <SettingsForm variant="page" />
    </>
  );
}
