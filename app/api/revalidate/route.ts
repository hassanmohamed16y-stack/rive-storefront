import { revalidatePath, revalidateTag } from "next/cache";
import { handleRevalidate } from "@/lib/revalidate-handler";

// Called by the backend after an admin edit (see lib/revalidate-handler.ts). Never cached.
export const dynamic = "force-dynamic";

export function POST(request: Request): Response {
  return handleRevalidate(request, { revalidateTag, revalidatePath });
}

export function GET(request: Request): Response {
  return handleRevalidate(request, { revalidateTag, revalidatePath });
}
