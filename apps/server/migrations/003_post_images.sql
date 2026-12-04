CREATE TABLE post_images (
  id uuid PRIMARY KEY,
  post_id text NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
  media_type text NOT NULL CHECK (media_type IN ('image/png', 'image/jpeg', 'image/webp')),
  data bytea NOT NULL CHECK (octet_length(data) BETWEEN 1 AND 524288),
  in_public_version boolean NOT NULL DEFAULT false
);

CREATE INDEX post_images_owner_idx ON post_images (post_id);
