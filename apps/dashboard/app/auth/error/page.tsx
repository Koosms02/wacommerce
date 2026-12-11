import { AuthMessage } from "@/components/AuthMessage";

export default function AuthErrorPage() {
  return <AuthMessage title="We could not sign you in" text="The sign-in link may have expired. Please try again." />;
}
