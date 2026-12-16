# Security Specification — PUKHRAJ Team Multi-Tenant Firestore Rules

## 1. Data Invariants

1. **Verified Auth & Strict Multi-Tenant Parent/Child Workspace Isolation**:
   - Unauthenticated requests (`request.auth == null`), anonymous sessions (`isAnonymous == true` or `sign_in_provider == 'anonymous'`), and unverified emails (`email_verified == false` or empty email) have zero read/write access across all collections.
   - Root workspaces (`/workspaces/{workspaceId}`) MUST satisfy `workspaceId == request.auth.uid`.
   - Child workspaces (`/workspaces/{childWorkspaceId}`) MUST correspond to an `active` `/subMasterAccounts/{childWorkspaceId}` document:
     - If `designatedEmail != ''`: ONLY the verified user whose lowercase email matches `designatedEmail` can read/write that child workspace. Even the `parentOwnerId` gets `PERMISSION_DENIED` (zero cross-access).
     - If `designatedEmail == ''`: ONLY `parentOwnerId == request.auth.uid` can read/write that child workspace, and every document in that child workspace MUST carry `workspaceId == childWorkspaceId` (`!= parentUid`), preventing any bleed with the parent workspace.
   - Zero global admin overrides exist: Child Master users have zero access to the parent workspace or sibling child workspaces.
2. **Dual Identity & Parent Master Gate**:
   - Every root/child workspace document and every subcollection document (`prospects`, `dailyLogs`, `trainingRecords`, `memberAttendance`) MUST carry both `ownerId == request.auth.uid` and `workspaceId == workspaceId`.
   - Subcollection reads (when existing/listed for `trainingRecords`), creates, updates, and deletes verify parent workspace ownership (`exists` & `get` check on `/workspaces/{workspaceId}`).
   - Instant revocation: setting `status == 'revoked'` on `/subMasterAccounts/{childId}` immediately blocks all reads and writes on `/workspaces/{childId}/**`.
3. **Master Leader Email Approval Gate (`isApprovedEmail()`) & Shared Master Workspace Binding**:
   - Every verified Google user (except the bootstrapped Master Admin `mosampukhraj@gmail.com`) MUST have an existing `/emailApprovals/{emailKey}` document where `emailKey == toEmailDocId(request.auth.token.email)`, `data.email == request.auth.token.email.lower()`, and `data.status == 'approved'` before ANY read or write is permitted on `/workspaces/**` or `/subMasterAccounts/**`.
   - New authenticating users may only create their own `/emailApprovals/{emailKey}` record with `status == 'pending'`, `requesterUid == request.auth.uid`, `reviewedByEmail == ''`, and `masterWorkspaceId == ''`. Self-approval and cross-user reads/lists on `/emailApprovals` are strictly rejected (`PERMISSION_DENIED`).
   - Only `isMasterAdmin()` (`mosampukhraj@gmail.com` with `email_verified == true`) can list `/emailApprovals`, approve/reject requests, pre-approve specific emails, set `masterWorkspaceId == request.auth.uid` (when granting Master workspace sync) or `''` (when restricting to Child Master only), or revoke approval.
   - An approved user whose `/emailApprovals/{emailKey}.masterWorkspaceId == masterId` (and whose target workspace is a parent workspace, not a child workspace) can immediately read and sync data under `/workspaces/{masterId}/...`, while remaining completely blocked from all other workspaces.
4. **Secure List Queries (Rule-Enforced)**:
   - Every `allow list` rule explicitly enforces `(isTenantOwner(workspaceId) || isApprovedWorkspaceMember(workspaceId)) && existing().workspaceId == workspaceId` (and `existing().ownerId == request.auth.uid` when not an approved shared member, and on `/subMasterAccounts`, `parentOwnerId == request.auth.uid` or active `designatedEmail == request.auth.token.email.lower()`, and on `/emailApprovals`, `isMasterAdmin()`) without delegating filtering to the client.
5. **Strict Schema & No Ghost Fields**:
   - Every create and update passes `isValidEmailApproval`, `isValidSubMasterAccount`, `isValidWorkspace`, `isValidProspectRecord`, `isValidDailyLogRecord`, `isValidTrainingRecordDoc`, or `isValidMemberAttendanceRecord` with `hasAll` / `hasOnly` allowlists and bounded string/list/number constraints.
   - `isValidTrainingRecordDoc` enforces `trainingHistory` as a bounded list (`<= 200`) whose first and last entries strictly contain `trainingName` and `completedAt` (plus optional bounded `date` and `trainerName`) with no shadow keys.
6. **Immutable Ownership & Server-Enforced Timestamps**:
   - `ownerId`, `workspaceId`, `parentWorkspaceId`, `workspaceType`, `parentOwnerId`, `designatedEmail`, `id`, `traineeName`, `emailKey`, `email`, `requesterUid`, and `createdAt` are immutable after creation.
   - `createdAt == request.time` on create; `updatedAt == request.time` on create and update.

## 2. The "Dirty Dozen" Adversarial Test Payloads

1. **Unauthenticated Read/Write**: Read `/workspaces/user_a/prospects/p_1` with `auth: null` -> `PERMISSION_DENIED`.
2. **Unverified Email Spoof**: Write as `{ uid: "user_a", email: "user_a@example.com", email_verified: false }` -> `PERMISSION_DENIED`.
3. **Cross-Tenant Read**: User B (`uid: "user_b"`) reads User A's `/workspaces/user_a/prospects/p_1` -> `PERMISSION_DENIED`.
4. **Cross-Tenant List Scraping**: User B runs `list` on `/workspaces/user_a/prospects` -> `PERMISSION_DENIED`.
5. **Legacy Central Workspace Bypass Attempt**: Any user tries to create or read `/workspaces/pukhraj-team` -> `PERMISSION_DENIED`.
6. **Shadow / Ghost Field Injection**: User creates prospect with extra field `{ isVerifiedAdmin: true }` -> `PERMISSION_DENIED`.
7. **ID Poisoning**: Write to `/workspaces/user_b/prospects/bad$id!!` or 200-char ID -> `PERMISSION_DENIED`.
8. **Resource Exhaustion (1MB String)**: Create prospect with `note` of 5,000 characters (`> 1000`) -> `PERMISSION_DENIED`.
9. **Client Timestamp Forgery**: Create prospect with client-supplied `createdAt: Timestamp(2020-01-01)` instead of `request.time` -> `PERMISSION_DENIED`.
10. **Immutable Owner/Workspace Tampering on Update**: Update prospect changing `ownerId` or `workspaceId` -> `PERMISSION_DENIED`.
11. **Missing Tenant Fields on Create**: Create subcollection document omitting `workspaceId` or setting `workspaceId != request.auth.uid` -> `PERMISSION_DENIED`.
12. **Unbounded Array Injection**: Update workspace with `leaders` array containing `105` items (`> 100`) -> `PERMISSION_DENIED`.
13. **Training Record Cross-Workspace & Tail Poisoning**: Anonymous user or non-owner attempts to read/create/update `/workspaces/user_a/trainingRecords/tr_01`, or owner appends malformed object at the end of `trainingHistory` -> `PERMISSION_DENIED`.
14. **Child Master Cross-Access to Parent Workspace**: Designated Child Master (`child@example.com`, `uid_child`) attempts to read/list/write `/workspaces/parent_uid/prospects` or `/workspaces/parent_uid/trainingRecords` -> `PERMISSION_DENIED`.
15. **Parent Master Cross-Access into Email-Designated Child Workspace**: Parent Admin (`parent@example.com`, `parent_uid`) attempts to read/list/write `/workspaces/sub_child_1/prospects` when `designatedEmail` is `"child@example.com"` -> `PERMISSION_DENIED`.
16. **Revoked Child Master Access Attempt**: Child Master whose `/subMasterAccounts/sub_child_1.status == 'revoked'` attempts to read/write `/workspaces/sub_child_1/dailyLogs/d_1` -> `PERMISSION_DENIED`.
17. **Unapproved Pending User Workspace Sync Attempt**: Newly signed-in verified user with `status == 'pending'` attempts to create `/workspaces/{uid}` or write `/workspaces/{uid}/prospects/p_1` -> `PERMISSION_DENIED`.
18. **Self-Approval Escalation on `/emailApprovals`**: Non-admin user attempts to create `/emailApprovals/{myEmailKey}` with `status: 'approved'` or update their existing pending doc to `'approved'` -> `PERMISSION_DENIED`.
19. **Cross-User PII Scraping on `/emailApprovals`**: Non-admin user attempts to `get` another user's `/emailApprovals/{otherEmailKey}` or `list` `/emailApprovals` -> `PERMISSION_DENIED`.
20. **Unverified Master Admin Email Spoof**: User with `{ email: 'mosampukhraj@gmail.com', email_verified: false }` attempts to list `/emailApprovals` or approve a request -> `PERMISSION_DENIED`.

