# DubSync KA — Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **PII Isolation**: `/users/{userId}` contains `email` and account quota data; only `isOwner(userId)` or `isAdmin()` may read it. Non-owners cannot `get` or `list` other users' profiles.
2. **Master Gate (Relational Sync)**: Subcollections `/users/{userId}/projects/{projectId}` and `/users/{userId}/channels/{channelId}` require the parent `/users/{userId}` document to exist and belong to the authenticated owner (or admin).
3. **Zero Privilege Escalation**: A non-admin user can NEVER create a profile with `role: 'admin'` or `plan: 'pro' | 'agency'`, nor update `role` or `plan`. Admin status is verified via `email_verified == true` + bootstrapped owner email or trusted `/admins/{uid}` document.
4. **Immutable Ownership & Timestamps**: `uid`, `ownerId`, `userId`, and `createdAt` are immutable after creation; `createdAt` and `updatedAt` must equal `request.time`.
5. **Terminal State Locking**: Once a `planRequests/{requestId}` document reaches `'approved'` or `'rejected'`, non-admins cannot modify it.
6. **Bounded Payloads**: Every string enforces `.size() <= maxLength`; `segments` is bounded to `<= 400` maps; `speakerChannels` is bounded to `1..4` maps; every single-doc ID matches `^[a-zA-Z0-9_\-]+$` (`<= 128` chars).

## 2. The "Dirty Dozen" Attack Payloads (Expected: PERMISSION_DENIED)
1. **Self-Admin Escalation on Create**: Non-admin creates `/users/{uid}` with `{ role: "admin", plan: "agency", ... }`.
2. **Role/Plan Tampering on Update**: Regular user updates `/users/{uid}` changing `plan` from `"free"` to `"pro"` or `role` to `"admin"`.
3. **Shadow Ghost Field Injection**: User updates `/users/{uid}` adding `{ isVerifiedVip: true }` outside `hasOnly`.
4. **PII Scraping (`get` & `list`)**: Authenticated user A calls `get(/users/userB)` or `list(/users)`.
5. **Email Spoofing Attack**: Unverified token (`email_verified: false`) claims admin email `investingeorgia2021@gmail.com`.
6. **Orphaned Subcollection Write**: User creates `/users/{uid}/projects/proj1` when `/users/{uid}` does not exist.
7. **Owner Spoofing in Project**: User A creates `/users/userA/projects/proj1` with `ownerId: "userB"`.
8. **ID Poisoning**: User writes `/users/{uid}/projects/../../evil$id` or 200-char ID failing `isValidId`.
9. **Array Resource Exhaustion**: User creates project with `speakerChannels: []` or 50 speaker channels or non-map element `[123]`.
10. **Client Timestamp Forgery**: User submits `createdAt: Timestamp(2020-01-01)` instead of `serverTimestamp()` (`request.time`).
11. **Terminal State Bypass**: User modifies a `planRequests/{id}` document whose status is already `'rejected'` back to `'pending'`.
12. **Blanket List Query Abuse**: Non-admin executes `list(/planRequests)` without `where('userId', '==', uid)` or writes to `/platformConfig/public`.
