# Security Summary

This audit and refactoring hardened authentication, Firestore authorization, draft cleanup, and Google Workspace synchronization for `pukhraj-team` while preserving all features and Light Yellow UI design:

- **Eliminated Anonymous Access & Auto-Fallback**: Removed Firebase Anonymous Authentication (`signInAnonymously`) from `src/services/firebaseAuth.ts`. `initAuth` now signs out any leftover anonymous session immediately and enforces `isVerifiedGoogleUser(user)` (`!user.isAnonymous && user.emailVerified && Boolean(user.email)`).
- **Strict Role-Based Access Control (RBAC)**:
  - `firestore.rules` enforces `isVerifiedUser()` (`request.auth.token.email_verified == true`) and workspace ownership/membership (`isWorkspaceOwner` / `isAuthorizedTeamMember`) with global default-deny (`allow read, write: if false`).
  - Subcollection `delete` permissions (`prospects`, `dailyLogs`, `trainingRecords`, `memberAttendance`) are strictly gated to `isWorkspaceOwner(workspaceId)` (Bootstrapped Admin `mosampukhraj@gmail.com` for `pukhraj-team`, or personal workspace owner for `request.auth.uid`).
  - Tier 2 verified collaborators listed in `authorizedMembers` cannot alter `leaderPins`, `teamEmails`, `ownerId`, or delete shared records.
  - Added Admin-only email access management UI in `src/components/MasterPage.tsx` wired to `authorizeTeamMember` / `revokeTeamMember` in `src/services/firestoreSync.ts`.
- **In-Memory OAuth Token Isolation**: Google Workspace OAuth access tokens (`cachedAccessToken` in `src/services/firebaseAuth.ts`) remain strictly in memory and are never written to `localStorage` or `sessionStorage`.
- **Draft & Dead Asset Cleanup**: Deleted `DRAFT_firestore.rules`, duplicate oversized root `favicon.ico` (727 KB), unused `public/assets/aistudio/*` legacy files, and unused `src/components/GoogleSheetsBar.tsx`. Replaced `public/favicon.ico` with a lightweight 1.9 KB icon and configured standalone PWA icons and offline caching.
- **Sync Race & Conflict Prevention**: Serialized Google Sheets writes/pulls via `enqueueSheetOperation`, guarded network calls with `AbortController` timeouts (`fetchWithTimeout` / `fetchDrive`), added `1000ms` debounced Firestore writes with `visibilitychange` background flushes, and implemented timestamp-based conflict resolution (`mergeSheetPullIntoState` in `src/utils/syncMerge.ts`) so older Google Sheet rows never overwrite newer local/Firestore edits.
- **Transitive Dependency Audit**: `bun audit` identified transitive advisories inside `firebase` / `eslint` toolchains (`@grpc/grpc-js@1.9.16`, `minimatch@11.0.9`, `websocket-driver@0.8.2`) with zero custom backend secrets or eval/injection exposure in application source.

## PoC Verification

1. **Unauthenticated / Anonymous Access Attempt Blocked**:
   - **Vector**: A visitor loads the app without Google Sign-In or holds a cached Firebase anonymous session (`user.isAnonymous === true`) and attempts to read or write `workspaces/pukhraj-team/prospects`.
   - **Verified Control**:
     - Client gate: `src/services/firebaseAuth.ts` (`initAuth`, lines 77–99) rejects `user.isAnonymous`, clears any in-memory token, calls `auth.signOut()`, and emits `null`. `src/services/firestoreSync.ts` (`assertVerifiedUser`, lines 200–204) throws before issuing Firestore calls if `!user || user.isAnonymous || !user.emailVerified`.
     - Server rules gate: `firestore.rules` (`isVerifiedUser`, lines 26–32) requires `'email_verified' in request.auth.token && request.auth.token.email_verified == true`. Both unauthenticated and anonymous tokens receive `PERMISSION_DENIED`.
2. **Unauthorized Email Escalation & Collaborator Delete Attempt Blocked**:
   - **Vector**: A verified Google user who is NOT `mosampukhraj@gmail.com` and not registered in `workspaces/pukhraj-team/authorizedMembers` attempts to read `pukhraj-team`, or a Tier 2 authorized collaborator attempts to delete a prospect doc or edit `leaderPins`.
   - **Verified Control**:
     - Client routing & guard: `src/services/firestoreSync.ts` (`resolveWorkspaceContext`, lines 206–261) isolates non-listed users into their personal `user.uid` workspace, and `deleteProspectDoc` / `deleteDailyLogDoc` / `deleteTrainingDoc` / `deleteMemberAttendanceDoc` enforce `workspaceId === CENTRAL_WORKSPACE_ID && !isAdmin -> throw Error('ADMIN_DELETE_ONLY')`.
     - Server rules gate: `firestore.rules` restricts `authorizedMembers` writes and subcollection `delete` rules (lines 423–449, 490, 531, 567, 606) to `isWorkspaceOwner(workspaceId)` and restricts Tier 2 workspace `update` (lines 398–408) via `affectedKeys().hasOnly(...)` excluding `leaderPins` and `teamEmails`.
3. **Stale Google Sheet Pull Overwriting Newer Local/Firestore Edits Prevented**:
   - **Vector**: User updates a prospect's `stage` or `note` locally/in Firestore, then clicks "Load Sheet" on an older Google Sheet snapshot (`Settings!lastSyncedAt` older than local `editedAt`).
   - **Verified Control**: `src/utils/syncMerge.ts` (`mergeProspectsByTimestamp`, lines 81–172) compares `getProspectTimestampMs(existing)` against `effectiveRemoteTs` (`getProspectTimestampMs(remote) || remoteBatchMs`); whenever `localTs > effectiveRemoteTs`, the remote overwrite is skipped and `keptLocalCount` is incremented and surfaced to the user in `src/hooks/useWorkspaceSync.ts`.
