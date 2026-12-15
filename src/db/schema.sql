-- Esquema inicial. Todos los tiempos se guardan como timestamptz (UTC).
-- El día/período local se calcula usando America/Montevideo.

CREATE TABLE IF NOT EXISTS groups (
  jid TEXT PRIMARY KEY,
  subject TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS participants (
  id BIGSERIAL PRIMARY KEY,
  group_jid TEXT NOT NULL REFERENCES groups(jid) ON DELETE CASCADE,
  participant_jid TEXT NOT NULL,
  phone_number TEXT,
  display_name TEXT NOT NULL,
  first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  left_at TIMESTAMPTZ,
  UNIQUE (group_jid, participant_jid)
);

CREATE INDEX IF NOT EXISTS participants_group_name_idx
  ON participants (group_jid, display_name);

CREATE TABLE IF NOT EXISTS counted_messages (
  id BIGSERIAL PRIMARY KEY,
  group_jid TEXT NOT NULL REFERENCES groups(jid) ON DELETE CASCADE,
  participant_jid TEXT NOT NULL,
  whatsapp_message_id TEXT NOT NULL,
  sent_at TIMESTAMPTZ NOT NULL,
  local_date DATE NOT NULL,
  message_kind TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (group_jid, whatsapp_message_id),
  FOREIGN KEY (group_jid, participant_jid)
    REFERENCES participants(group_jid, participant_jid)
    ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS counted_messages_group_date_idx
  ON counted_messages (group_jid, local_date, sent_at);
CREATE INDEX IF NOT EXISTS counted_messages_participant_idx
  ON counted_messages (group_jid, participant_jid, sent_at);

CREATE TABLE IF NOT EXISTS group_settings (
  group_jid TEXT PRIMARY KEY REFERENCES groups(jid) ON DELETE CASCADE,
  silence_automatic BOOLEAN NOT NULL DEFAULT FALSE,
  silence_rankings BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ranking_publications (
  id BIGSERIAL PRIMARY KEY,
  group_jid TEXT NOT NULL REFERENCES groups(jid) ON DELETE CASCADE,
  ranking_type TEXT NOT NULL CHECK (ranking_type IN ('daily','global','weekly','monthly','yearly')),
  period_key TEXT NOT NULL,
  published_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  payload JSONB NOT NULL,
  UNIQUE (group_jid, ranking_type, period_key)
);

CREATE TABLE IF NOT EXISTS admin_events (
  id BIGSERIAL PRIMARY KEY,
  group_jid TEXT REFERENCES groups(jid) ON DELETE SET NULL,
  actor_jid TEXT,
  event_type TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS bot_errors (
  id BIGSERIAL PRIMARY KEY,
  group_jid TEXT,
  operation TEXT NOT NULL,
  message TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS bot_errors_created_idx ON bot_errors (created_at DESC);

-- Extensión idempotente para publicaciones: permite reintentar fallos
-- sin duplicar los mensajes ya enviados.
ALTER TABLE ranking_publications
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'sent'
    CHECK (status IN ('sending', 'sent', 'failed')),
  ADD COLUMN IF NOT EXISTS attempts INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS locked_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS message_index INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_error TEXT;

CREATE INDEX IF NOT EXISTS ranking_publications_retry_idx
  ON ranking_publications (group_jid, status, locked_at);


CREATE TABLE IF NOT EXISTS user_feedback (
  id BIGSERIAL PRIMARY KEY,
  group_jid TEXT NOT NULL REFERENCES groups(jid) ON DELETE CASCADE,
  participant_jid TEXT NOT NULL,
  display_name TEXT NOT NULL,
  feedback_type TEXT NOT NULL CHECK (feedback_type IN ('suggestion', 'report')),
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  admin_notified_at TIMESTAMPTZ,
  notification_error TEXT
);

CREATE INDEX IF NOT EXISTS user_feedback_group_created_idx
  ON user_feedback (group_jid, created_at DESC);


CREATE TABLE IF NOT EXISTS admin_notifications (
  id BIGSERIAL PRIMARY KEY,
  group_jid TEXT,
  admin_jid TEXT NOT NULL,
  event_type TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent')),
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  sent_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS admin_notifications_pending_idx
  ON admin_notifications (admin_jid, status, id);

ALTER TABLE admin_notifications
  ADD COLUMN IF NOT EXISTS last_attempt_at TIMESTAMPTZ;


-- Última conexión confirmada por grupo. Se usa como límite inferior
-- para revisar mensajes entregados por la sincronización incremental.
CREATE TABLE IF NOT EXISTS whatsapp_recovery_state (
  group_jid TEXT PRIMARY KEY REFERENCES groups(jid) ON DELETE CASCADE,
  last_connected_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
