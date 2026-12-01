import { requireAdminPage } from "@/lib/auth/guard";
import GalleryClient from "./GalleryClient";

export default async function GalleryPage() {
  await requireAdminPage("gallery");
  return <GalleryClient />;
}
