import type { User } from "@supabase/supabase-js";

export const LOCAL_PREVIEW_USER_ID = "local-preview";

export function createLocalPreviewUser(): User {
  return {
    id: LOCAL_PREVIEW_USER_ID,
    app_metadata: {},
    user_metadata: {},
    aud: "authenticated",
    created_at: "2026-01-01T00:00:00.000Z",
    email: "local@preview.local",
  };
}

export function isLocalPreviewUser(user: Pick<User, "id"> | null | undefined): boolean {
  return user?.id === LOCAL_PREVIEW_USER_ID;
}
