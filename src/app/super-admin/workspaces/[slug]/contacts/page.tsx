import { Suspense } from "react";
import ContactsDirectoryClient from "@/components/super-admin/ContactsDirectoryClient";

async function ContactsContent({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <ContactsDirectoryClient slug={slug} />;
}

export default function SuperAdminWorkspaceContactsPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F9FAFB] flex items-center justify-center text-xs text-[#6B7280]">
          Loading contacts directory…
        </div>
      }
    >
      <ContactsContent params={params} />
    </Suspense>
  );
}
