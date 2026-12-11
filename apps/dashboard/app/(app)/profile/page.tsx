import { ProfileForm } from "@/components/profile/ProfileForm";
import { StepHeader } from "@/components/StepHeader";

export default function BusinessProfilePage() {
  return (
    <>
      <StepHeader title="Business profile">
        <p>Your assistant uses this to introduce your shop to customers.</p>
      </StepHeader>
      <ProfileForm variant="page" />
    </>
  );
}
