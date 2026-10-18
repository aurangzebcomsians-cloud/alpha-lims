One file per area, e.g. a-frontoffice.js. Each exports ({ db, addCol, colsOf }) => { ... } and must be idempotent (CREATE TABLE IF NOT EXISTS, addCol).
