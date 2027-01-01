import mysql from "mysql2/promise";
import { mysqlConnectionConfig } from "./client";

const DDL = [
  // Domain (12 tabel)
  `CREATE TABLE IF NOT EXISTS partners (
    id VARCHAR(36) PRIMARY KEY, name VARCHAR(120) NOT NULL, kind VARCHAR(20) NOT NULL,
    capacity_kg DOUBLE NOT NULL, grades VARCHAR(10) NOT NULL, base_price INT NOT NULL,
    yesterday_price INT NOT NULL, tengkulak_price INT NOT NULL, phone VARCHAR(20) NULL,
    created_at DATETIME NOT NULL,
    UNIQUE KEY idx_partner_phone (phone)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS batches (
    id VARCHAR(36) PRIMARY KEY, species VARCHAR(60) NOT NULL, kg DOUBLE NOT NULL,
    grade VARCHAR(1) NOT NULL, ice VARCHAR(10) NOT NULL, status VARCHAR(20) NOT NULL DEFAULT 'confirmed',
    ask_price_per_kg INT NULL, bound_partner_id VARCHAR(36) NULL, bound_reason VARCHAR(20) NULL,
    origin_label VARCHAR(160) NULL, condition_note TEXT NULL, photos JSON NULL,
    landed_at DATETIME NOT NULL, created_at DATETIME NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS partner_demands (
    id VARCHAR(36) PRIMARY KEY, partner_id VARCHAR(36) NOT NULL, species VARCHAR(60) NULL,
    grade VARCHAR(1) NOT NULL, kg_per_day DOUBLE NOT NULL, max_price_per_kg INT NOT NULL,
    active TINYINT(1) NOT NULL DEFAULT 1, created_at DATETIME NOT NULL,
    UNIQUE KEY idx_demand_partner (partner_id, species, grade)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS partner_requests (
    id VARCHAR(36) PRIMARY KEY, partner_id VARCHAR(36) NOT NULL,
    species VARCHAR(60) NOT NULL, grade VARCHAR(1) NOT NULL,
    requested_kg DOUBLE NOT NULL, fulfilled_kg DOUBLE NOT NULL DEFAULT 0,
    price_per_kg INT NOT NULL DEFAULT 0, subtotal INT NOT NULL DEFAULT 0,
    proposed_price_per_kg INT NULL, below_floor TINYINT(1) NOT NULL DEFAULT 0,
    status VARCHAR(20) NOT NULL DEFAULT 'quoted',
    source VARCHAR(20) NOT NULL DEFAULT 'direct', waitlist_id VARCHAR(36) NULL,
    quote_expires_at DATETIME NOT NULL, hold_expires_at DATETIME NULL,
    decided_at DATETIME NULL, created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL,
    INDEX idx_request_partner_status (partner_id, status),
    INDEX idx_request_hold_expires (hold_expires_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS partner_request_lines (
    id VARCHAR(36) PRIMARY KEY, request_id VARCHAR(36) NOT NULL,
    batch_id VARCHAR(36) NOT NULL, kg DOUBLE NOT NULL, price_per_kg INT NOT NULL,
    created_at DATETIME NOT NULL,
    INDEX idx_request_line_request (request_id), INDEX idx_request_line_batch (batch_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS partner_waitlist (
    id VARCHAR(36) PRIMARY KEY, seq INT NOT NULL AUTO_INCREMENT,
    partner_id VARCHAR(36) NOT NULL,
    species VARCHAR(60) NOT NULL, grade VARCHAR(1) NULL,
    requested_kg DOUBLE NOT NULL, remaining_kg DOUBLE NOT NULL,
    proposed_price_per_kg INT NULL, max_price_per_kg INT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'waiting',
    matched_request_id VARCHAR(36) NULL, last_stock_signature VARCHAR(500) NULL,
    not_before DATETIME NULL, expires_at DATETIME NOT NULL,
    created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL,
    UNIQUE KEY idx_waitlist_seq (seq),
    INDEX idx_waitlist_status_created (status, seq),
    INDEX idx_waitlist_partner_status (partner_id, status),
    INDEX idx_waitlist_expires (expires_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS critical_batch_alerts (
    id VARCHAR(36) PRIMARY KEY, batch_id VARCHAR(36) NOT NULL,
    signature VARCHAR(500) NOT NULL, partner_id VARCHAR(36) NOT NULL,
    waitlist_id VARCHAR(36) NULL, free_kg DOUBLE NOT NULL, kg DOUBLE NOT NULL,
    price_per_kg INT NOT NULL, subtotal INT NOT NULL,
    downgrade TINYINT(1) NOT NULL DEFAULT 0, below_floor TINYINT(1) NOT NULL DEFAULT 0,
    remaining_minutes INT NOT NULL, status VARCHAR(20) NOT NULL DEFAULT 'pending',
    pending_id VARCHAR(36) NULL, offer_id VARCHAR(36) NULL,
    expires_at DATETIME NOT NULL, decided_at DATETIME NULL,
    created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL,
    INDEX idx_critical_alert_batch (batch_id, created_at),
    INDEX idx_critical_alert_status (status, expires_at),
    INDEX idx_critical_alert_signature (signature)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS allocations (
    id VARCHAR(36) PRIMARY KEY, status VARCHAR(20) NOT NULL DEFAULT 'draft',
    created_at DATETIME NOT NULL, approved_at DATETIME NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS allocation_lines (
    id VARCHAR(36) PRIMARY KEY, allocation_id VARCHAR(36) NOT NULL, batch_id VARCHAR(36) NOT NULL,
    partner_id VARCHAR(36) NOT NULL, kg DOUBLE NOT NULL, price_per_kg INT NOT NULL,
    yesterday_price INT NOT NULL, tengkulak_price INT NOT NULL, reason TEXT NOT NULL,
    INDEX idx_line_alloc (allocation_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS offers (
    id VARCHAR(36) PRIMARY KEY, allocation_id VARCHAR(36) NOT NULL, batch_id VARCHAR(36) NOT NULL,
    partner_id VARCHAR(36) NOT NULL, kg DOUBLE NOT NULL, price_per_kg INT NOT NULL,
    negotiated_price_per_kg INT NULL, negotiated_kg DOUBLE NULL,
    redistributed_offer_id VARCHAR(36) NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'sent', deadline_at DATETIME NOT NULL, created_at DATETIME NOT NULL,
    INDEX idx_offer_partner (partner_id), INDEX idx_offer_status (status), INDEX idx_offer_deadline (deadline_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS deals (
    id VARCHAR(36) PRIMARY KEY, offer_id VARCHAR(36) NOT NULL, batch_id VARCHAR(36) NOT NULL,
    partner_id VARCHAR(36) NOT NULL, kg DOUBLE NOT NULL, actual_kg DOUBLE NULL,
    price_per_kg INT NOT NULL, receivable INT NOT NULL, paid_amount INT NOT NULL DEFAULT 0,
    ticket_code VARCHAR(16) NULL, pickup_location VARCHAR(160) NULL, pickup_deadline_at DATETIME NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'locked', created_at DATETIME NOT NULL,
    INDEX idx_deal_batch (batch_id),
    UNIQUE KEY idx_deal_ticket_code (ticket_code)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS day_closings (
    business_date VARCHAR(10) PRIMARY KEY, report JSON NOT NULL,
    closed_by VARCHAR(36) NULL, closed_at DATETIME NOT NULL, created_at DATETIME NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS events (
    id VARCHAR(36) PRIMARY KEY, type VARCHAR(60) NOT NULL, entity_id VARCHAR(36) NOT NULL,
    payload JSON NULL, actor_role VARCHAR(20) NULL, actor_id VARCHAR(36) NULL,
    run_id VARCHAR(36) NULL, created_at DATETIME NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS agent_runs (
    id VARCHAR(36) PRIMARY KEY, goal TEXT NOT NULL, tasks JSON NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'running',
    actor_role VARCHAR(20) NULL, actor_id VARCHAR(36) NULL, token_usage JSON NULL,
    created_at DATETIME NOT NULL, finished_at DATETIME NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS idempotency_keys (
    idem_key VARCHAR(120) PRIMARY KEY, route VARCHAR(160) NOT NULL, method VARCHAR(10) NOT NULL,
    status INT NOT NULL, response JSON NULL, created_at DATETIME NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS agent_trace (
    id VARCHAR(36) PRIMARY KEY, run_id VARCHAR(36) NOT NULL, allocation_id VARCHAR(36) NULL,
    step INT NOT NULL DEFAULT 0, tool VARCHAR(60) NOT NULL, thinking TEXT NULL,
    input JSON NULL, output TEXT NOT NULL, kind VARCHAR(20) NOT NULL DEFAULT 'tool',
    error_code VARCHAR(60) NULL, created_at DATETIME NOT NULL,
    INDEX idx_trace_run (run_id), INDEX idx_trace_alloc (allocation_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS outbox (
    id VARCHAR(36) PRIMARY KEY, partner_id VARCHAR(36) NOT NULL, target_phone VARCHAR(20) NULL, target_chat_id VARCHAR(32) NULL, channel VARCHAR(20) NOT NULL DEFAULT 'whatsapp',
    text TEXT NOT NULL, dedupe_key VARCHAR(160) NOT NULL UNIQUE,
    status VARCHAR(20) NOT NULL DEFAULT 'simulated', attempts INT NOT NULL DEFAULT 0,
    sent_at DATETIME NULL, error TEXT NULL, created_at DATETIME NOT NULL,
    INDEX idx_outbox_status_created (status, created_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS inbound_messages (
    id VARCHAR(36) PRIMARY KEY, wa_message_id VARCHAR(120) NOT NULL, from_phone VARCHAR(20) NOT NULL,
    text TEXT NOT NULL, partner_id VARCHAR(36) NULL, offer_id VARCHAR(36) NULL, action VARCHAR(20) NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'received', error TEXT NULL,
    received_at DATETIME NOT NULL, created_at DATETIME NOT NULL,
    UNIQUE KEY idx_inbound_wa_message (wa_message_id), INDEX idx_inbound_from_phone (from_phone)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS wa_pending_actions (
    id VARCHAR(36) PRIMARY KEY, actor_id VARCHAR(36) NOT NULL, role VARCHAR(20) NOT NULL,
    kind VARCHAR(40) NOT NULL, summary VARCHAR(500) NOT NULL, payload JSON NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'pending', result TEXT NULL,
    expires_at DATETIME NOT NULL, consumed_at DATETIME NULL, created_at DATETIME NOT NULL,
    INDEX idx_wa_pending_actor (actor_id, status), INDEX idx_wa_pending_expires (expires_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS wa_accounts (
    phone VARCHAR(20) PRIMARY KEY, role VARCHAR(20) NOT NULL, user_id VARCHAR(36) NOT NULL,
    partner_id VARCHAR(36) NULL, status VARCHAR(20) NOT NULL DEFAULT 'verified',
    verification_method VARCHAR(20) NOT NULL DEFAULT 'directory',
    verified_at DATETIME NULL, created_at DATETIME NOT NULL,
    INDEX idx_wa_account_user (user_id), INDEX idx_wa_account_partner (partner_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS wa_onboardings (
    phone VARCHAR(20) NOT NULL, role VARCHAR(20) NOT NULL,
    partner_id VARCHAR(36) NULL, created_at DATETIME NOT NULL,
    PRIMARY KEY (phone, role)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS partner_invites (
    id VARCHAR(36) PRIMARY KEY, token VARCHAR(64) NOT NULL, partner_id VARCHAR(36) NOT NULL,
    email VARCHAR(255) NULL, created_by VARCHAR(36) NULL, expires_at DATETIME NOT NULL,
    used_at DATETIME NULL, used_by_user_id VARCHAR(36) NULL, created_at DATETIME NOT NULL,
    UNIQUE KEY idx_invite_token (token), INDEX idx_invite_partner (partner_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS telegram_accounts (
    id VARCHAR(36) PRIMARY KEY, telegram_user_id VARCHAR(32) NULL,
    telegram_chat_id VARCHAR(32) NULL, role VARCHAR(20) NOT NULL,
    partner_id VARCHAR(36) NULL, phone VARCHAR(20) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'pending_code',
    registration_code_hash VARCHAR(64) NULL, code_expires_at DATETIME NULL,
    code_used_at DATETIME NULL, display_name VARCHAR(120) NULL,
    registered_at DATETIME NULL, created_at DATETIME NOT NULL,
    UNIQUE KEY idx_telegram_user (telegram_user_id),
    UNIQUE KEY idx_telegram_code_hash (registration_code_hash),
    INDEX idx_telegram_partner (partner_id, status),
    INDEX idx_telegram_role_status (role, status)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS telegram_state (
    state_key VARCHAR(64) PRIMARY KEY, state_value VARCHAR(255) NOT NULL,
    updated_at DATETIME NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  // Better Auth (4 tabel)
  `CREATE TABLE IF NOT EXISTS \`user\` (
    id VARCHAR(36) PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    email VARCHAR(191) NOT NULL,
    email_verified TINYINT(1) NOT NULL DEFAULT 0,
    image TEXT NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    role VARCHAR(20) NOT NULL DEFAULT 'mitra',
    partner_id VARCHAR(36) NULL,
    UNIQUE KEY user_email_unique (email)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS session (
    id VARCHAR(36) PRIMARY KEY,
    expires_at DATETIME NOT NULL,
    token VARCHAR(255) NOT NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    ip_address VARCHAR(64) NULL,
    user_agent TEXT NULL,
    user_id VARCHAR(36) NOT NULL,
    UNIQUE KEY session_token_unique (token),
    INDEX session_user_id_idx (user_id),
    CONSTRAINT fk_session_user FOREIGN KEY (user_id) REFERENCES \`user\`(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS account (
    id VARCHAR(36) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    provider_id VARCHAR(64) NOT NULL,
    user_id VARCHAR(36) NOT NULL,
    access_token TEXT NULL,
    refresh_token TEXT NULL,
    id_token TEXT NULL,
    access_token_expires_at DATETIME NULL,
    refresh_token_expires_at DATETIME NULL,
    scope TEXT NULL,
    password TEXT NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    INDEX account_user_id_idx (user_id),
    CONSTRAINT fk_account_user FOREIGN KEY (user_id) REFERENCES \`user\`(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS verification (
    id VARCHAR(36) PRIMARY KEY,
    identifier VARCHAR(191) NOT NULL,
    value TEXT NOT NULL,
    expires_at DATETIME NOT NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    INDEX verification_identifier_idx (identifier)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
];

const ALTERS = [
  "ALTER TABLE agent_trace ADD COLUMN step INT NOT NULL DEFAULT 0",
  "ALTER TABLE agent_trace ADD COLUMN thinking TEXT NULL",
  "ALTER TABLE agent_trace ADD COLUMN allocation_id VARCHAR(36) NULL",
  "ALTER TABLE agent_trace ADD COLUMN kind VARCHAR(20) NOT NULL DEFAULT 'tool'",
  "ALTER TABLE agent_trace ADD COLUMN error_code VARCHAR(60) NULL",
  "ALTER TABLE agent_trace ADD INDEX idx_trace_alloc (allocation_id)",
  "ALTER TABLE offers ADD INDEX idx_offer_deadline (deadline_at)",
  "ALTER TABLE offers ADD COLUMN negotiated_price_per_kg INT NULL",
  "ALTER TABLE offers ADD COLUMN negotiated_kg DOUBLE NULL",
  "ALTER TABLE partners ADD COLUMN phone VARCHAR(20) NULL",
  "ALTER TABLE partners ADD UNIQUE KEY idx_partner_phone (phone)",
  "ALTER TABLE outbox ADD COLUMN attempts INT NOT NULL DEFAULT 0",
  "ALTER TABLE outbox ADD COLUMN target_phone VARCHAR(20) NULL",
  "ALTER TABLE outbox ADD COLUMN target_chat_id VARCHAR(32) NULL",
  "ALTER TABLE outbox ADD COLUMN sent_at DATETIME NULL",
  "ALTER TABLE outbox ADD COLUMN error TEXT NULL",
  "ALTER TABLE outbox ADD INDEX idx_outbox_status_created (status, created_at)",
  "ALTER TABLE batches ADD COLUMN ask_price_per_kg INT NULL",
  "ALTER TABLE batches ADD COLUMN bound_partner_id VARCHAR(36) NULL",
  "ALTER TABLE batches ADD COLUMN bound_reason VARCHAR(20) NULL",
  "ALTER TABLE events ADD COLUMN actor_role VARCHAR(20) NULL",
  "ALTER TABLE events ADD COLUMN actor_id VARCHAR(36) NULL",
  "ALTER TABLE events ADD COLUMN run_id VARCHAR(36) NULL",
  "ALTER TABLE agent_runs ADD COLUMN actor_role VARCHAR(20) NULL",
  "ALTER TABLE agent_runs ADD COLUMN actor_id VARCHAR(36) NULL",
  "ALTER TABLE agent_runs ADD COLUMN token_usage JSON NULL",
  "ALTER TABLE batches ADD COLUMN origin_label VARCHAR(160) NULL",
  "ALTER TABLE batches ADD COLUMN condition_note TEXT NULL",
  "ALTER TABLE batches ADD COLUMN photos JSON NULL",
  "ALTER TABLE offers ADD COLUMN redistributed_offer_id VARCHAR(36) NULL",
  "ALTER TABLE deals ADD COLUMN ticket_code VARCHAR(16) NULL",
  "ALTER TABLE deals ADD COLUMN pickup_location VARCHAR(160) NULL",
  "ALTER TABLE deals ADD COLUMN pickup_deadline_at DATETIME NULL",
  "ALTER TABLE deals ADD UNIQUE KEY idx_deal_ticket_code (ticket_code)",
  "ALTER TABLE inbound_messages ADD COLUMN kind VARCHAR(20) NULL",
  "ALTER TABLE partner_requests ADD COLUMN source VARCHAR(20) NOT NULL DEFAULT 'direct'",
  "ALTER TABLE partner_requests ADD COLUMN waitlist_id VARCHAR(36) NULL",
  "ALTER TABLE partner_waitlist ADD COLUMN seq INT NOT NULL AUTO_INCREMENT UNIQUE",
];

const CHECK_CONSTRAINTS: Array<[string, string, string]> = [
  ["partners", "chk_partner_capacity", "capacity_kg >= 0"],
  [
    "partners",
    "chk_partner_prices",
    "base_price >= 0 AND yesterday_price >= 0 AND tengkulak_price >= 0",
  ],
  ["partner_demands", "chk_demand_amounts", "kg_per_day >= 0 AND max_price_per_kg >= 0"],
  ["batches", "chk_batch_kg", "kg > 0"],
  [
    "partner_requests",
    "chk_request_amounts",
    "requested_kg > 0 AND fulfilled_kg >= 0 AND fulfilled_kg <= requested_kg AND price_per_kg >= 0 AND subtotal >= 0",
  ],
  ["partner_request_lines", "chk_request_line_amounts", "kg > 0 AND price_per_kg >= 0"],
  [
    "partner_waitlist",
    "chk_waitlist_amounts",
    "requested_kg > 0 AND remaining_kg >= 0 AND remaining_kg <= requested_kg",
  ],
  [
    "critical_batch_alerts",
    "chk_critical_alert_amounts",
    "free_kg >= 0 AND kg > 0 AND price_per_kg >= 0 AND subtotal >= 0",
  ],
  ["allocation_lines", "chk_line_amounts", "kg > 0 AND price_per_kg >= 0"],
  ["offers", "chk_offer_amounts", "kg > 0 AND price_per_kg >= 0"],
  [
    "deals",
    "chk_deal_amounts",
    "kg > 0 AND (actual_kg IS NULL OR actual_kg > 0) AND price_per_kg >= 0 AND receivable >= 0 AND paid_amount >= 0",
  ],
];

const UNIQUE_INDEXES: Array<[string, string, string]> = [
  ["partner_request_lines", "idx_request_line_unique_batch", "request_id, batch_id"],
  ["allocation_lines", "idx_line_unique_batch_partner", "allocation_id, batch_id, partner_id"],
  ["deals", "idx_deal_offer_unique", "offer_id"],
];

/**
 * Constraint aman dipasang hanya bila belum ada. Bila data lama melanggar,
 * ALTER gagal keras saat migrate, bukan diam-diam membersihkan data manusia.
 * FK dan unique parsial pending/waitlist sengaja belum dipaksakan: payload
 * pending generik dan status aktif tidak bisa diwakili unique biasa MariaDB
 * tanpa generated column yang mengubah model data.
 */
async function ensureConstraints(conn: mysql.Connection): Promise<void> {
  for (const [table, name, expression] of CHECK_CONSTRAINTS) {
    const [rows] = await conn.query(
      "SELECT CONSTRAINT_NAME FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = ? AND CONSTRAINT_NAME = ?",
      [table, name],
    );
    if (Array.isArray(rows) && rows.length === 0) {
      await conn.query(`ALTER TABLE \`${table}\` ADD CONSTRAINT \`${name}\` CHECK (${expression})`);
    }
  }
  for (const [table, name, columns] of UNIQUE_INDEXES) {
    const [rows] = await conn.query(
      "SELECT INDEX_NAME FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?",
      [table, name],
    );
    if (Array.isArray(rows) && rows.length === 0) {
      await conn.query(`ALTER TABLE \`${table}\` ADD UNIQUE KEY \`${name}\` (${columns})`);
    }
  }
}

/** Kolom atau index yang sudah ada di database lama bukan error. */
const ALREADY_EXISTS = new Set(["ER_DUP_FIELDNAME", "ER_DUP_KEYNAME"]);

export async function migrate(): Promise<void> {
  const conn = await mysql.createConnection(mysqlConnectionConfig());
  for (const ddl of DDL) await conn.query(ddl);
  for (const alter of ALTERS) {
    try {
      await conn.query(alter);
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (!code || !ALREADY_EXISTS.has(code)) throw e;
    }
  }
  await ensureConstraints(conn);
  await conn.end();
}
