INSERT INTO "User" (
  id,
  email,
  "passwordHash",
  role,
  "emailVerified",
  "twoFactorEnabled",
  "twoFactorEmailEnabled",
  "twoFactorTotpEnabled",
  "failedLoginCount",
  credits,
  "subscriptionTier",
  banned,
  "createdAt",
  "updatedAt"
)
VALUES (
  'usr_superadmin',
  'admin@zakrom.io',
  '$2a$10$vI8aWBnW3fID.ZQ4/zo1G.q1lRps.9cGLcZEiGDMVr5yUP1KUOYTa',
  'SUPER_ADMIN',
  NOW(),
  true,
  true,
  false,
  0,
  9999,
  'FREE',
  false,
  NOW(),
  NOW()
)
ON CONFLICT (email) DO UPDATE SET
  "passwordHash" = EXCLUDED."passwordHash",
  role = EXCLUDED.role,
  "twoFactorEnabled" = EXCLUDED."twoFactorEnabled",
  "twoFactorEmailEnabled" = EXCLUDED."twoFactorEmailEnabled",
  "twoFactorTotpEnabled" = EXCLUDED."twoFactorTotpEnabled";
