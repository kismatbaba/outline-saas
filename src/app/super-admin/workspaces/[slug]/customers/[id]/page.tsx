import { Suspense } from "react";
import CustomerProfileClient from "@/components/super-admin/CustomerProfileClient";

async function CustomerProfileContent({
  params,
}: {
  params: Promise<{ slug: string; id: string }>;
}) {
  const { slug, id } = await params;
  return <CustomerProfileClient slug={slug} customerId={id} />;
}

export default function SuperAdminCustomerProfilePage({
  params,
}: {
  params: Promise<{ slug: string; id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F9FAFB] flex items-center justify-center text-xs text-[#6B7280]">
          Loading customer profile…
        </div>
      }
    >
      <CustomerProfileContent params={params} />
    </Suspense>
  );
}
