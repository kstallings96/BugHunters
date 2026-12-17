import { StartFlow } from "@/components/StartFlow";
import { readStudySettings } from "@/config/study";

export const dynamic = "force-dynamic";

export default function Home() {
  const settings = readStudySettings();
  // The public key can only encrypt; it's safe in the page (device backups use it).
  return (
    <StartFlow
      publicKey={process.env.NAMES_PUBLIC_KEY?.trim().replace(/^"|"$/g, "") || null}
      nameLogin={settings.nameLogin}
      periods={settings.periods}
    />
  );
}
