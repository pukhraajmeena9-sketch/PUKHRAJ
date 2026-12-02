/**
 * Payload-First Security TDD specification for PUKHRAJ Team Firestore Rules.
 * Covers the 12 Dirty Dozen adversarial payloads defined in security_spec.md.
 */

export interface SecurityTestCase {
  id: number;
  name: string;
  collectionPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  auth: {
    uid: string;
    email?: string;
    email_verified?: boolean;
  } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: SecurityTestCase[] = [
  {
    id: 1,
    name: 'Unauthenticated read blocked',
    collectionPath: '/workspaces/pukhraj-team/prospects/p_1',
    operation: 'get',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified email spoof blocked',
    collectionPath: '/workspaces/pukhraj-team/prospects/p_1',
    operation: 'create',
    auth: { uid: 'attacker', email: 'mosampukhraj@gmail.com', email_verified: false },
    payload: { id: 'p_1', ownerId: 'attacker' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Cross-tenant single doc read blocked',
    collectionPath: '/workspaces/user_a/prospects/p_1',
    operation: 'get',
    auth: { uid: 'user_b', email: 'b@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Cross-tenant list scraping blocked',
    collectionPath: '/workspaces/user_a/prospects',
    operation: 'list',
    auth: { uid: 'user_b', email: 'b@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Unauthorized self-promotion in authorizedMembers blocked',
    collectionPath: '/workspaces/pukhraj-team/authorizedMembers/b_example_com',
    operation: 'create',
    auth: { uid: 'user_b', email: 'b@example.com', email_verified: true },
    payload: { email: 'b@example.com', label: 'Attacker', addedByUid: 'user_b' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Shadow ghost field injection blocked',
    collectionPath: '/workspaces/user_b/prospects/p_3',
    operation: 'create',
    auth: { uid: 'user_b', email: 'b@example.com', email_verified: true },
    payload: { id: 'p_3', ownerId: 'user_b', isVerifiedAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Invalid document ID blocked',
    collectionPath: '/workspaces/user_b/prospects/bad$id!!',
    operation: 'create',
    auth: { uid: 'user_b', email: 'b@example.com', email_verified: true },
    payload: { id: 'bad$id!!', ownerId: 'user_b' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Oversized string payload blocked',
    collectionPath: '/workspaces/user_b/prospects/p_4',
    operation: 'create',
    auth: { uid: 'user_b', email: 'b@example.com', email_verified: true },
    payload: { id: 'p_4', ownerId: 'user_b', note: 'x'.repeat(2000) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Client timestamp forgery blocked',
    collectionPath: '/workspaces/user_b/prospects/p_5',
    operation: 'create',
    auth: { uid: 'user_b', email: 'b@example.com', email_verified: true },
    payload: { id: 'p_5', ownerId: 'user_b', createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Immutable ownerId mutation on update blocked',
    collectionPath: '/workspaces/user_b/prospects/p_6',
    operation: 'update',
    auth: { uid: 'user_b', email: 'b@example.com', email_verified: true },
    payload: { ownerId: 'user_c' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Tier 2 collaborator modifying admin teamEmails or ownerId blocked',
    collectionPath: '/workspaces/pukhraj-team',
    operation: 'update',
    auth: { uid: 'member_1', email: 'member@example.com', email_verified: true },
    payload: { ownerId: 'member_1', teamEmails: ['attacker@example.com'] },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Unbounded leaders or teamEmails array blocked',
    collectionPath: '/workspaces/user_b',
    operation: 'update',
    auth: { uid: 'user_b', email: 'b@example.com', email_verified: true },
    payload: { leaders: Array.from({ length: 105 }, (_, i) => `L${i}`) },
    expected: 'PERMISSION_DENIED',
  },
];
