import { notFound } from "next/navigation";
import { isAdmin } from "@/lib/admin";

export const dynamic = "force-dynamic";

/** For anybody but an admin these addresses don't exist. Every page and action here checks it again itself. */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  if (!(await isAdmin())) notFound();
  return children;
}
