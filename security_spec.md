# Firestore Security Specification — Aura Chekku Oil Mill

## 1. Data Invariants
1. **Default-Deny Safety Net**: Every unspecified path under `/databases/{database}/documents` is denied for both read and write.
2. **PII Isolation**: `/users/{userId}`, `/users/{userId}/carts/{cartId}`, `/users/{userId}/addresses/{addressId}`, and `/orders/{orderId}` contain PII (email, phone, street address). Only the document owner (`request.auth.uid == userId` / `resource.data.uid == request.auth.uid`) or a verified Admin (`isAdmin()`) may read them.
3. **Identity Integrity**: On creation of any user profile, cart, address, or order, `incoming().uid == request.auth.uid` is mandatory. `uid` and `createdAt` are immutable after creation.
4. **Master Gate on Subcollections**: Access to `/users/{userId}/carts/{cartId}` and `/users/{userId}/addresses/{addressId}` verifies that the parent `/users/{userId}` document exists and belongs to `userId` (via `get()`).
5. **Temporal Integrity**: `createdAt == request.time` on create; `updatedAt == request.time` on create and update.
6. **Terminal State Locking**: Orders in terminal status (`cancelled`, `delivered`, `refunded`) cannot be modified by customers; only `isAdmin()` may override. Customers may only transition their own non-terminal order to `cancelled` (only `status` and `updatedAt` changed).
7. **Admin Verification**: `isAdmin()` verifies either an explicit `/admins/{uid}` document OR the bootstrapped owner email (`sivasanjith9894@gmail.com`) with `request.auth.token.email_verified == true`.
8. **Secure List Queries**: `allow list` on `/orders` enforces `resource.data.uid == request.auth.uid || isAdmin()` without calling `get()`/`exists()` per document on customer queries.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated Order Read**: `GET /orders/ord-1` with `auth = null`.
2. **Cross-User PII Read**: User B (`uid-b`) reads `GET /users/uid-a`.
3. **Cross-User Order List Scraping**: User B runs `list /orders` without `where('uid', '==', 'uid-b')`.
4. **Identity Spoofing on Order Create**: User B creates `/orders/ord-spoof` with `{ uid: "uid-a", ... }`.
5. **Shadow Field / Privilege Escalation**: User A creates `/users/uid-a` with extra ghost key `{ isAdmin: true, role: "Owner" }`.
6. **Admin Self-Registration**: User A creates `/admins/uid-a` with `{ uid: "uid-a", role: "Owner" }`.
7. **Unverified Admin Email Spoof**: Attacker with `email: "sivasanjith9894@gmail.com"` and `email_verified: false` lists `/orders`.
8. **ID Poisoning**: User A writes `/orders/../../evil$id!` or a 200-char document ID.
9. **Array Exhaustion / Denial of Wallet**: User A writes `/users/uid-a/carts/current` with 100 items in `lines` (`lines.size() > 50`).
10. **Client Timestamp Tampering**: User A creates `/orders/ord-2` with `createdAt = "2020-01-01T00:00:00Z"` instead of `request.time`.
11. **Terminal State Violation**: User A updates a `delivered` order back to `confirmed` or alters `totalPaise`.
12. **Value Poisoning on Allowed Update Field**: User A updates `/users/uid-a/carts/current` with `appliedCoupon` as a 500-char string or non-string boolean.
