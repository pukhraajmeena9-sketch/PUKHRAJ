# Security Specification — PUKHRAJ Team Real-Time Database (Firestore)

## 1. Data Invariants

1. **Authenticated Session Gate (Verified Google + Explicit Anonymous Auth)**:
   - Unauthenticated requests (`request.auth == null`) and unverified email accounts (`email_verified == false` when not anonymous) have zero read/write access across all collections.
   - Because the user explicitly enabled Firebase Anonymous Authentication, `sign_in_provider == 'anonymous'` sessions are authenticated for central `'pukhraj-team'` collaboration with Tier 2 permissions.
   - Personal workspaces (`workspaceId != 'pukhraj-team'`) remain strictly isolated to `ownerId == request.auth.uid`.
2. **Tiered Identity & Admin Protection**:
   - Tier 1 (Bootstrapped Admin `mosampukhraj@gmail.com` with `email_verified == true` or workspace owner): controls `leaderPins`, `teamEmails`, `authorizedMembers`, `challengeStartDate`, and Google Sheets config.
   - Tier 2 (Anonymous Auth / Authorized Team Members on `'pukhraj-team'`): can collaborate on `leaders`, `leaderMembers`, `completedTrainees`, `prospects`, `dailyLogs`, and `trainingRecords`, but cannot modify `ownerId`, `leaderPins`, `teamEmails`, `spreadsheetId`, `spreadsheetTitle`, or `authorizedMembers`.
3. **Subcollection Master Gate & Secure List Queries**:
   - Single-document operations enforce parent workspace existence (`exists(...)`) and membership (`isWorkspaceMember(workspaceId)`).
   - List queries never invoke `get()` or `exists()` and strictly evaluate `resource.data` (`existing()`).
4. **Strict Schema & No Ghost Fields**:
   - Every create and update must pass `isValidWorkspace`, `isValidAuthorizedMember`, `isValidProspectRecord`, `isValidDailyLogRecord`, or `isValidTrainingRecordDoc` with exact `hasAll` / `hasOnly` key allowlists and `.size()` bounds.
5. **Immutable & Server-Enforced Timestamps**:
   - `ownerId`, `id`, `traineeName`, and `createdAt` are immutable once created.
   - `createdAt == request.time` on create; `updatedAt == request.time` on both create and update.

## 2. The "Dirty Dozen" Adversarial Test Payloads

1. **Unauthenticated Read/Write**: Read `/workspaces/pukhraj-team/prospects/p_1` with `auth: null` -> `PERMISSION_DENIED`.
2. **Unverified Email Spoof**: Write as `{ email: "mosampukhraj@gmail.com", email_verified: false }` -> `PERMISSION_DENIED`.
3. **Cross-Tenant Read**: User B (`uid: "user_b"`) reads User A's `/workspaces/user_a/prospects/p_1` -> `PERMISSION_DENIED`.
4. **Cross-Tenant List Scraping**: User B runs `list` on `/workspaces/user_a/prospects` without matching `ownerId` -> `PERMISSION_DENIED`.
5. **Anonymous / Non-Admin Privilege Escalation in authorizedMembers**: Anonymous user tries to create `/workspaces/pukhraj-team/authorizedMembers/evil_gmail_com` -> `PERMISSION_DENIED`.
6. **Shadow / Ghost Field Injection**: User creates prospect with extra field `{ isVerifiedAdmin: true }` -> `PERMISSION_DENIED`.
7. **ID Poisoning**: Write to `/workspaces/user_b/prospects/bad$id!!` or 200-char ID -> `PERMISSION_DENIED`.
8. **Resource Exhaustion (1MB String)**: Create prospect with `note` of 5,000 characters (`> 1000`) -> `PERMISSION_DENIED`.
9. **Client Timestamp Forgery**: Create prospect with client-supplied `createdAt: Timestamp(2020-01-01)` instead of `request.time` -> `PERMISSION_DENIED`.
10. **Immutable Owner Tampering on Update**: Update prospect changing `ownerId` -> `PERMISSION_DENIED`.
11. **Tier 2 / Anonymous Tampering on Admin Workspace Fields**: Anonymous user attempts to update `leaderPins` or `teamEmails` on `/workspaces/pukhraj-team` -> `PERMISSION_DENIED`.
12. **Unbounded Array Injection**: Update workspace with `leaders` array containing `105` items (`> 100`) or `teamEmails` exceeding `50` items -> `PERMISSION_DENIED`.
