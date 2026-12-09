-- Community: group picture and description.
--
-- The group admin (owner) can set a picture and a short description for a group chat. They
-- live in their own backend-only table (see docs/architecture-security-review-notes.md): RLS
-- on, no client policy. The backend checks membership and the owner role itself and sends
-- the values with the conversation. The picture is stored in the private profile-avatars
-- bucket under groups/<conversation_id>/ and only ever served as a signed URL.

CREATE TABLE public.community_group_profiles (
  conversation_id uuid PRIMARY KEY REFERENCES public.conversations(id) ON DELETE CASCADE,
  avatar_path text,
  description text,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT community_group_profiles_description_check
    CHECK (description IS NULL OR char_length(description) BETWEEN 1 AND 300),
  CONSTRAINT community_group_profiles_avatar_path_check
    CHECK (avatar_path IS NULL OR (char_length(avatar_path) <= 200 AND avatar_path LIKE 'groups/%'))
);

ALTER TABLE public.community_group_profiles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.community_group_profiles FROM anon, authenticated;
GRANT ALL ON TABLE public.community_group_profiles TO service_role;

COMMENT ON TABLE public.community_group_profiles IS
  'Group chat picture (storage path) and description; written by the backend for the group owner only.';
