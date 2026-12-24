-- Raw payment callbacks, written by cf/queue-webhook-worker before queueing.
-- Append-only: one order can receive several callbacks.
CREATE TABLE IF NOT EXISTS PaymentCallbacks (
    Id INTEGER PRIMARY KEY AUTOINCREMENT,
    OrderId TEXT NOT NULL,
    Body TEXT NOT NULL,
    CreatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS IX_PaymentCallbacks_OrderId ON PaymentCallbacks (OrderId);
