-- =====================================================================
--  Seed: wallets, groups, categories, aliases (from the 2026 workbook)
--  Project: Revelio
-- =====================================================================
SET search_path = finance, public;

-- Wallets -------------------------------------------------------------
INSERT INTO wallets (code, name, short_name, wallet_type, institution, is_spendable, credit_limit, sort_order) VALUES
  ('cash',        'Cash',                     'Cash',         'cash',        NULL,          true,  NULL,     1),
  ('vcb',         'Banking (Vietcombank)',    'Vietcombank',  'bank',        'Vietcombank', true,  NULL,     2),
  ('vcb_saving',  'Banking (VCB - Saving)',   'VCB Saving',   'savings',     'Vietcombank', false, NULL,     3),
  ('scb',         'Banking (Sacombank)',      'Sacombank',    'bank',        'Sacombank',   true,  NULL,     4),
  ('momo',        'Momo',                     'Momo',         'ewallet',     'MoMo',        true,  NULL,     5),
  ('momo_saving', 'Momo (Saving)',            'Momo Saving',  'savings',     'MoMo',        false, NULL,     6),
  ('fund_cert',   'Fund Certificates',        'Fund Cert.',   'investment',  NULL,          false, NULL,     7),
  ('cc_scb',      'Credit Card (Sacombank)',  'CC Sacombank', 'credit_card', 'Sacombank',   false, 40000000, 8),
  ('cc_vib',      'Credit Card (VIB)',        'CC VIB',       'credit_card', 'VIB',         false, 40000000, 9);

UPDATE wallets SET allow_in_ledger = false WHERE code = 'vcb_saving';   -- not in the sheet's Payment dropdown

INSERT INTO wallet_aliases (alias, wallet_id)
SELECT a, w.id FROM (VALUES
  ('Cash','cash'), ('cas','cash'), ('tien mat','cash'),
  ('Banking (Vietcombank)','vcb'), ('Vietcombank','vcb'), ('VCB','vcb'),
  ('Banking (VCB - Saving)','vcb_saving'),
  ('Banking (Sacombank)','scb'), ('Sacombank','scb'), ('SCB','scb'),
  ('Momo','momo'), ('Momo (Saving)','momo_saving'),
  ('Fund Certificates','fund_cert'),
  ('Credit Card (Sacombank)','cc_scb'), ('CC Sacombank','cc_scb'),
  ('Credit Card (VIB)','cc_vib'), ('CC VIB','cc_vib')
) v(a, code) JOIN wallets w ON w.code = v.code;

-- Category groups (nhóm chi tiêu) -------------------------------------
INSERT INTO category_groups (code, name, name_vi, flow, sort_order) VALUES
  ('food',      'Food & Dining',            'Ăn uống',              'expense',  1),
  ('housing',   'Housing & Utilities',      'Nhà ở & tiện ích',     'expense',  2),
  ('transport', 'Transport & Travel',       'Di chuyển & du lịch',  'expense',  3),
  ('shopping',  'Shopping',                 'Mua sắm',              'expense',  4),
  ('health',    'Health & Sports',          'Sức khỏe & thể thao',  'expense',  5),
  ('lifestyle', 'Entertainment & Services', 'Giải trí & dịch vụ',   'expense',  6),
  ('family',    'Family',                   'Gia đình',             'expense',  7),
  ('education', 'Education',                'Học tập',              'expense',  8),
  ('debt',      'Debt & Credit',            'Nợ & tín dụng',        'expense',  9),
  ('saving',    'Savings & Investment',     'Tích lũy & đầu tư',    'transfer', 10),
  ('income',    'Income',                   'Thu nhập',             'income',   11),
  ('other',     'Other',                    'Khác',                 'expense',  12);

-- Group colors — Revelio design system (plan §8b.2) ---------------------
UPDATE category_groups g SET color = v.color FROM (VALUES
  ('food','#DC3434'), ('housing','#FF8700'), ('transport','#B548C6'),
  ('shopping','#32A7E2'), ('lifestyle','#4BA83D'), ('health','#E0457B'),
  ('family','#F2B705'), ('education','#5B6CF0'), ('debt','#2D4E76'),
  ('saving','#31BA96'), ('income','#1F8A6E'), ('other','#8A94A6')
) v(code, color) WHERE g.code = v.code;

-- Categories (tên giữ đúng như sheet để import khớp) -------------------
INSERT INTO categories (group_id, code, name, name_vi, default_type, default_nature, default_behavior, color, sort_order)
SELECT g.id, v.code, v.name, v.name_vi, v.t::txn_type, v.n::spending_nature, v.b::cost_behavior, v.color, v.s
FROM (VALUES
  ('food',      'food',          'Food',                 'Ăn uống chung',      'expense','essential',    'variable','#EAB7B7', 1),
  ('food',      'breakfast',     'Breakfast',            'Ăn sáng',            'expense','essential',    'variable','#EAC6B7', 2),
  ('food',      'lunch',         'Lunch',                'Ăn trưa',            'expense','essential',    'variable','#EAD4B7', 3),
  ('food',      'dinner',        'Dinner',               'Ăn tối',             'expense','essential',    'variable','#EAE3B7', 4),
  ('food',      'coffee',        'Coffee & Drinks',      'Cà phê & đồ uống',   'expense','discretionary','variable','#E3EAB7', 5),
  ('housing',   'rent',          'Rent',                 'Tiền nhà',           'expense','essential',    'fixed',   '#B7E3EA', 1),
  ('housing',   'utilities',     'Utilities',            'Điện nước, internet','expense','essential',    'variable','#B7EAB7', 2),
  ('transport', 'transport',     'Transport',            'Đi lại',             'expense','essential',    'variable','#C6EAB7', 1),
  ('transport', 'travel',        'Travel',               'Du lịch',            'expense','discretionary','variable','#B7D4EA', 2),
  ('shopping',  'shopping',      'Shopping',             'Mua sắm',            'expense','discretionary','variable','#D4EAB7', 1),
  ('health',    'healthcare',    'Healthcare',           'Y tế',               'expense','essential',    'variable','#B7EAC6', 1),
  ('health',    'sports',        'Sports',               'Thể thao',           'expense','discretionary','fixed',   '#B7D4EA', 2),
  ('lifestyle', 'entertainment', 'Entertainment',        'Giải trí',           'expense','discretionary','variable','#B7C6EA', 1),
  ('lifestyle', 'subscription',  'Service Subscription', 'Dịch vụ định kỳ',    'expense','discretionary','fixed',   '#E3B7EA', 2),
  ('family',    'family',        'Family Res',           'Hỗ trợ gia đình',    'expense','obligation',   'variable','#B7EAD4', 1),
  ('education', 'education',     'Education',            'Học tập',            'expense','essential',    'variable','#B7B7EA', 1),
  ('debt',      'credit',        'Credit',               'Thẻ tín dụng / phí', 'expense','obligation',   'variable','#B7EAE3', 1),
  ('debt',      'cc_refill',     'Credit Card Refill',   'Trả thẻ tín dụng',   'transfer','obligation',   'variable',NULL,      4),
  ('debt',      'installment',   'Installment',          'Trả góp',            'expense','obligation',   'fixed',   '#EAB7E3', 2),
  ('debt',      'debt',          'Debt Repayment',       'Trả nợ',             'expense','obligation',   'variable',NULL,      3),
  ('saving',    'savings',       'Savings',              'Tiết kiệm',          'transfer','saving',      'variable','#D4B7EA', 1),
  ('saving',    'investment',    'Investment',           'Đầu tư',             'transfer','saving',      'variable','#C6B7EA', 2),
  ('saving',    'emergency',     'Emergency Fund',       'Quỹ dự phòng',       'transfer','saving',      'variable',NULL,      3),
  ('income',    'salary',        'Salary',               'Lương',              'income','other',         'fixed',   NULL,      1),
  ('income',    'freelance',     'Freelance',            'Thu nhập ngoài',     'income','other',         'variable',NULL,      2),
  ('income',    'other_income',  'Other Income',         'Thu khác',           'income','other',         'variable',NULL,      3),
  ('other',     'ambiguous',     'Ambiguous cost',       'Chi phí chưa rõ',    'expense','other',        'variable','#EAB7D4', 1),
  ('other',     'other',         'Other',                'Khác',               'expense','other',        'variable','#EAB7C6', 2)
) v(grp, code, name, name_vi, t, n, b, color, s)
JOIN category_groups g ON g.code = v.grp;

INSERT INTO category_aliases (alias, category_id)
SELECT a, c.id FROM (VALUES
  ('Ambigous cost','ambiguous'), ('ambigous','ambiguous'),
  ('Dept','debt'), ('Dept Billing','debt'),
  ('Traveling','travel'),
  ('Ăn uống','food'), ('Tiết kiệm','savings'),
  ('Credit Card Refill','cc_refill'), ('Emergency Fund','emergency')
) v(a, code) JOIN categories c ON c.code = v.code;

-- Budgets 2026 (Budget Overview B48:C57) ------------------------------
INSERT INTO budgets (year, group_id, amount, note)
SELECT 2026, g.id, v.amount, v.note FROM (VALUES
  ('food',      2500000, 'Food & Dining — Ăn uống'),
  ('transport',  800000, 'Transport — Đi lại'),
  ('health',     500000, 'Healthcare — Sức khỏe'),
  ('lifestyle',  600000, 'Entertainment — Giải trí'),
  ('shopping',   700000, 'Shopping — Mua sắm'),
  ('other',      300000, 'Other — Khác')
) v(grp, amount, note) JOIN category_groups g ON g.code = v.grp;

INSERT INTO budgets (year, category_id, amount, note)
SELECT 2026, c.id, v.amount, v.note FROM (VALUES
  ('utilities', 1200000, 'Utilities & Bills — Điện nước, internet'),
  ('savings',   1500000, 'Savings — Tiết kiệm'),
  ('emergency',  500000, 'Emergency Fund — Dự phòng'),
  ('cc_refill', 2000000, 'Credit Card Refill — Trả thẻ tín dụng')
) v(code, amount, note) JOIN categories c ON c.code = v.code;

-- Subscriptions -------------------------------------------------------
INSERT INTO subscriptions (service, amount, billing_day, category_id, account_label)
SELECT s, a, d, (SELECT id FROM categories WHERE code = 'subscription'), l FROM (VALUES
  ('ChatGPT',        532500, 29, 'dev account'),
  ('YouTube',        175556,  1, 'personal'),
  ('Adobe',          227140,  3, 'school account'),
  ('iCloud',          25000,  4, 'personal'),
  ('GitHub Copilot',      0, 29, 'personal'),
  ('Grab',            25000,  7, 'personal')
) v(s, a, d, l);
