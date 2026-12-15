-- A small shop database with a few deliberate data problems, for the RowGuard demo.
CREATE TABLE customers (
  id      INTEGER PRIMARY KEY,
  email   TEXT,
  name    TEXT,
  country TEXT
);
INSERT INTO customers VALUES
  (1, 'ana@example.com',   'Ana Lima',     'BR'),
  (2, 'ben@example.com',   'Ben Okafor',   'NG'),
  (3, 'chen@example.com',  'Chen Wei',     'CN'),
  (4, 'ana@example.com',   'Ana L.',       'BR'),   -- duplicate email
  (5, NULL,                'Dev Patel',    'IN'),   -- missing email
  (6, 'eva@example.com',   '   ',          'DE');   -- blank name

CREATE TABLE products (
  id    INTEGER PRIMARY KEY,
  sku   TEXT,
  name  TEXT,
  price REAL
);
INSERT INTO products VALUES
  (1, 'MUG-01',  'Coffee mug',  9.5),
  (2, 'TEE-01',  'T-shirt',     19.0),
  (3, 'CAP-01',  'Cap',         -4.0),          -- negative price
  (4, 'BAG-01',  'Tote bag',    12.0);

CREATE TABLE orders (
  id          INTEGER PRIMARY KEY,
  customer_id INTEGER,
  product_id  INTEGER,
  quantity    INTEGER,
  status      TEXT,
  shipped_at  TEXT
);
INSERT INTO orders VALUES
  (100, 1,   1, 2,  'shipped', '2026-11-02'),
  (101, 2,   2, 1,  'shipped', '2026-11-03'),
  (102, 3,   4, 1,  'pending', NULL),
  (103, 999, 1, 1,  'pending', NULL),           -- customer does not exist
  (104, 2,   3, 0,  'shipped', NULL);           -- shipped without a date, quantity 0
