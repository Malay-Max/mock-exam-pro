import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getStudyTrackerData } from "@/app/actions/study-tracker";
import { StudyBanner } from "@/components/study/StudyBanner";
import { StudyTrackerClient } from "@/components/study/StudyTrackerClient";

export default async function StudyTrackerPage() {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/login");
  }

  const data = await getStudyTrackerData(session.user.id);
  if (!data.enabled) {
    redirect("/");
  }

  return (
    <>
      <StudyBanner banner={data.activeBanner} showTrackerLink={false} />
      <StudyTrackerClient
        token={data.token}
        goals={data.goals}
        subjects={data.subjects}
        units={data.units}
        sessions={data.sessions}
        syncLogs={data.syncLogs}
        totalStudySeconds={data.totalStudySeconds}
      />
    </>
  );
}
