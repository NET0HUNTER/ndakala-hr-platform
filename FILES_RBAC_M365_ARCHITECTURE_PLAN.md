# Enterprise File RBAC, Per-Employee Folders & Microsoft 365 (OneDrive / SharePoint) Architecture Plan

## 1. Executive Summary & Current-State Audit

This document records the code-level security and architecture audit of the Ndakala HR Platform's document management subsystem (`src/modules/documents/`, `src/modules/employees/access.ts`, `src/modules/leave/routes.ts`, `src/modules/m365/`, and `frontend/src/views/FilesView.jsx`) and defines the production-grade, policy-driven implementation plan with verifiable deliverables.

### 1.1 How File Access Currently Works
- **Local Vault (`secure_storage/`)**: Uploads are encrypted at rest with **AES-256-GCM** (`NDKENC01` envelope, 12-byte IV, 16-byte auth tag) via `src/core/storage/storage.ts`.
- **Cloud Dual-Write (`src/modules/m365/client.ts`)**:
  - **Current Mode (`DELEGATED_ONEDRIVE`)**: Uses an OAuth2 refresh token for the connected Microsoft account (`/me/drive`) to upload files to OneDrive.
  - **Production Mode (`APP_ONLY_CLIENT_CREDENTIALS`)**: Switches automatically to Entra ID `client_credentials` (`/sites/{host}:{path}/drive`) when `delegatedRefreshToken` is removed and a SharePoint Online Site URL is configured.
- **Cold Storage Archival (`src/modules/m365/archivalJob.ts`)**: After `coldArchiveMonths` (default 6) without access or when archived, verifies remote existence + byte size/SHA-256 and checks `PrivacyLegalHold` before purging the local copy; future reads stream transparently from OneDrive/SharePoint.
- **Signed Streaming**: Previews and downloads use 5-minute HMAC-signed tokens (`/api/v1/files/:id/inline` and `/api/v1/documents/download`) so direct SharePoint/OneDrive URLs are never exposed.

### 1.2 Audited Gaps & Security Findings

| # | Severity | Finding | Code Location |
|---|---|---|---|
| **G1** | **Critical** | **Blanket `isHrOrAdmin()` role-name bypass**: Hardcodes `ict_admin` and `operations_director`, allowing IT admins to view/download all `EMPLOYEE`, `HR_ONLY`, `MEDICAL_RESTRICTED`, and `RESTRICTED` documents in Files Hub despite lacking `employees.view_sensitive` / `employees.view_medical`. | `src/modules/documents/service.ts` (`isHrOrAdmin`, `assertCanAccessDocument`) |
| **G2** | **High** | **Unscoped Legacy Listing (`GET /api/v1/documents`)**: Requires only `documents.view` (held by all roles) and returns metadata for every active `DocumentRecord` across the organization with zero RBAC filtering. | `src/modules/documents/routes.ts` (`GET /documents`) |
| **G3** | **High** | **Template PDF Generator IDOR (`POST /api/v1/files/templates/:id/generate-pdf`)**: Requires only `documents.view` and accepts any `body.employeeId`, letting any employee compile a `CONFIDENTIAL` PDF containing another employee's details. | `src/modules/documents/routes.ts`, `service.ts` |
| **G4** | **High** | **Disconnected Visibility Engines**: `EmployeeDocument.visibility` (`HR_ONLY`, `MEDICAL_RESTRICTED`, `HR_EMPLOYEE_MANAGER`) is enforced in `employees/access.ts` but ignored in `documents/service.ts` — employees could read `HR_ONLY` docs via Files Hub, were blocked from viewing their own `RESTRICTED` medical leave notes, and line managers couldn't see `HR_EMPLOYEE_MANAGER` docs in Files Hub. | `src/modules/documents/service.ts` (`assertCanAccessDocument`, `listUnifiedFiles`) |
| **G5** | **High** | **Unauthenticated Signed Token Replay**: `GET /documents/download` and `GET /files/:id/inline` did not require an active session, and `verifySignedDownloadToken()` skipped actor validation when `req.auth?.userId` was undefined; `/employees/:id/documents/:docId/token` omitted `auth.userId` binding. | `src/core/storage/storage.ts`, `src/modules/documents/routes.ts`, `src/modules/employees/routes.ts` |
| **G6** | **Medium** | **No Per-Employee Folders in Portal DB & No Employee Self-Upload Workflow**: Employees had no structured personal folders (`Contracts`, `Statutory IDs`, `Qualifications`, `Medical`, `HR Internal`) in `DocumentFolder`, could not self-upload documents with HR verification in Files Hub, and `GET /files/folders` leaked raw counts across unauthorized docs. | `prisma/schema.prisma`, `src/modules/documents/routes.ts`, `frontend/src/views/FilesView.jsx` |
| **G7** | **Medium** | **Cloud Sync & Direct M365 Admin Exposure Gaps**: Plaintext was uploaded to cloud even for `RESTRICTED`/`MEDICAL`/`ER` tiers (readable directly by OneDrive account owners / M365 Global Admins); `onedriveRootFolder` was ignored; `POST /leave/evidence` skipped dual-write; bulk `MOVE`/`DELETE`/`COPY` did not propagate to OneDrive/SharePoint. | `src/modules/m365/client.ts`, `src/modules/documents/service.ts`, `src/modules/leave/routes.ts` |

---

## 2. Target Enterprise Architecture (Policy-Driven, Non-Hardcoded)

### 2.1 Zero-Hardcoded Policy Engine (`src/modules/documents/policy.ts`)
- Access decisions are evaluated by a single authoritative engine `evaluateDocumentAccess(db, auth, doc, policy)` using **permissions + configurable policy rules** stored in PostgreSQL (`PolicyConfiguration` code `DOCUMENT_ACCESS_POLICY`), never hardcoded role-name bypasses.
- **Separation of Duties**:
  - **Platform/IT Admin (`integrations.manage`)**: Configures M365 connectors, runs archival/reconciliation jobs, and manages users — **zero access** to HR/Employee/Medical/ER file contents unless explicitly granted HR document permissions.
  - **HR & Executive Custodians**: Governed strictly by granular permissions (`documents.upload`, `documents.manage`, `employees.update`, `employees.view_sensitive`, `employees.view_medical`, `er.case.handle`).
  - **Line Managers**: Scoped automatically via `resolveEmployeeAccess()` reporting-line checks (`HR_EMPLOYEE_MANAGER` visibility only).
  - **Employees (Self)**: Always allowed to view/download their own eligible files (including their own `MEDICAL_RESTRICTED` uploads), strictly denied `HR_ONLY` internal records and all other employees' files.

### 2.2 Configurable Folder Blueprints (`src/modules/documents/folderBlueprint.ts`)
- Every employee gets an auto-provisioned virtual folder tree in PostgreSQL (`DocumentFolder.ownerEmployeeId`) driven by the configurable `employeeFolderBlueprint` policy array (so HR/Admins can add or adjust folders and rules dynamically without code edits):
  1. `01 - Contracts & Onboarding` (`visibility: HR_AND_EMPLOYEE`, `classification: CONFIDENTIAL`, `allowEmployeeSelfUpload: false`)
  2. `02 - Personal & Statutory IDs` (`visibility: CONFIDENTIAL`, `classification: CONFIDENTIAL`, `allowEmployeeSelfUpload: true`)
  3. `03 - Qualifications & Training` (`visibility: HR_EMPLOYEE_MANAGER`, `classification: INTERNAL`, `allowEmployeeSelfUpload: true`)
  4. `04 - Medical & Leave Evidence` (`visibility: MEDICAL_RESTRICTED`, `classification: RESTRICTED`, `allowEmployeeSelfUpload: true`)
  5. `05 - HR Internal & Disciplinary` (`visibility: HR_ONLY`, `classification: RESTRICTED`, `allowEmployeeSelfUpload: false`)
- Folder ACL fields on `DocumentFolder` (`ownerEmployeeId`, `defaultVisibility`, `defaultClassification`, `allowedRoleKeysJson`, `allowEmployeeSelfUpload`, `cloudLibraryKey`) allow per-folder visibility inheritance and self-upload eligibility without hardcoding.

### 2.3 Employee Self-Service Upload & HR Verification Flow
- **`POST /api/v1/files/me/upload`**: Authenticated employees upload into their own `allowEmployeeSelfUpload = true` subfolders. Creates `DocumentRecord` + `EmployeeDocument` (`verificationStatus: PENDING`, inheriting folder visibility/classification), encrypts locally (`AES-256-GCM`), immediately dual-writes to OneDrive/SharePoint, and notifies `head_of_hr`.
- **`PATCH /api/v1/files/employee-documents/:empDocId/verify`**: HR reviewers (`employees.update` or `documents.manage`) approve (`VERIFIED`) or request re-upload (`REJECTED` with reason), recording `verifiedById`, `verifiedAt`, and an immutable audit entry.
- Employees can delete/replace their own unverified `PENDING` uploads (unless a `PrivacyLegalHold` applies); once `VERIFIED`, documents are immutable for employees.

### 2.4 OneDrive Today → Headless SharePoint Online Tomorrow
- **Consistent Cloud Paths**:
  - In `DELEGATED_ONEDRIVE` mode, prefix paths with configurable `policy.cloudRootFolder` (default `NdakalaHR`) so HR files stay neatly isolated inside the OneDrive account (`NdakalaHR/01-Organization-Files/...`, `NdakalaHR/02-Employee-Files/<EmployeeNumber>/<Subfolder>/...`, `NdakalaHR/04-Restricted-HR-Vault/...`).
  - In `APP_ONLY_CLIENT_CREDENTIALS` SharePoint Online mode, map logical library keys (`OrgDocuments`, `EmployeeRecords`, `RestrictedVault`) cleanly via configurable `sharepointLibraries` (falling back to the site's default drive if separate libraries are not configured).
- **Zero-Exposure Cloud Encryption for Sensitive Tiers**:
  - Controlled by `policy.encryptRestrictedInCloud` (default `true`): any document with `RESTRICTED` classification, `MEDICAL_RESTRICTED` / `HR_ONLY` visibility, or `ER_EVIDENCE` / `MEDICAL` / `PRIVACY_DSR` category is uploaded to OneDrive/SharePoint as its **AES-256-GCM ciphertext envelope (`NDKENC01`)** with `cloudEncrypted = true` and `cloudSizeBytes` tracked accurately for cold-archive verification. Even a OneDrive owner or M365 Global Admin opening the cloud folder directly sees only opaque encrypted bytes; authorized portal downloads decrypt transparently in `readDocumentStreamBuffer()`.
- **Full Cloud Lifecycle Parity**:
  - `POST /api/v1/leave/evidence` immediately dual-writes into the employee's `04 - Medical & Leave Evidence` folder.
  - `bulkFilesAction()` propagates `MOVE` (Graph `PATCH /items/{id}`), `COPY`, `ARCHIVE`, and `DELETE` (Graph `DELETE /items/{id}`) to OneDrive/SharePoint cleanly while preserving resilience if Graph is temporarily unreachable.

---

## 3. Deliverables Checklist

> **Discipline Rule**: Check off `[x]` ONLY after the deliverable is implemented, compiled, and verified by automated tests or live execution.

### Schema & Policy Configuration
- [x] **D1**: Add additive, backward-compatible columns to `DocumentFolder` (`ownerEmployeeId`, `defaultVisibility`, `defaultClassification`, `allowedRoleKeysJson`, `allowEmployeeSelfUpload`, `cloudLibraryKey`) and `DocumentRecord` (`cloudEncrypted`, `cloudFileSizeBytes`, `cloudChecksumSha256`) in both `prisma/schema.prisma` and `prisma/schema.postgresql.prisma`.
- [x] **D2**: Create configurable, policy-driven access engine `src/modules/documents/policy.ts` (`getDocumentAccessPolicy`, `saveDocumentAccessPolicy`, `evaluateDocumentAccess`, `canViewFolder`) with zero hardcoded admin bypasses, plus `GET/PUT /api/v1/files/policy` endpoints for authorized administrators.
- [x] **D3**: Create configurable folder blueprint service `src/modules/documents/folderBlueprint.ts` (`ensureEmployeeFolderTree`, `backfillAllEmployeeFolders`) hooked into new employee creation (`src/modules/employees/service.ts`) and idempotent startup/sync.

### RBAC & Token Security Hardening
- [x] **D4**: Refactor `src/modules/documents/service.ts` (`assertCanAccessDocument`, `listUnifiedFiles`, `bulkFilesAction`, `generateTemplatePdf`) to use `evaluateDocumentAccess()` exclusively — closing G1 (`ict_admin`/`operations_director` bypass), G2 (`GET /documents` metadata leak), G3 (template PDF IDOR), and G4 (`EmployeeDocument.visibility` enforcement + self-medical access + line-manager `HR_EMPLOYEE_MANAGER` visibility).
- [x] **D5**: Harden signed download & inline preview tokens (`src/core/storage/storage.ts`, `src/modules/documents/routes.ts`, `src/modules/employees/routes.ts`): bind `auth.userId` everywhere, require active session matching token `actorUserId` on `/documents/download` and `/files/:id/inline`, and enforce `canDownload` separately from `canView`.
- [x] **D6**: Scope `GET /api/v1/files/folders` by caller permissions/ownership and compute `documentCount` strictly from visible documents.

### Self-Uploads & Verification Workflow
- [x] **D7**: Add `POST /api/v1/files/me/upload` (self-service employee uploads into permitted personal folders), `DELETE /api/v1/files/me/:docId` (delete own `PENDING` unheld upload), and `PATCH /api/v1/files/employee-documents/:empDocId/verify` (HR verification `VERIFIED` / `REJECTED`).
- [x] **D8**: Update `POST /api/v1/leave/evidence` (`src/modules/leave/routes.ts`) to link uploaded leave evidence into the employee's `04 - Medical & Leave Evidence` folder and immediately dual-write to OneDrive/SharePoint.

### Cloud (OneDrive & SharePoint) Encryption & Lifecycle Parity
- [x] **D9**: Upgrade `src/modules/m365/client.ts` & `src/modules/m365/archivalJob.ts`:
  - Apply `onedriveRootFolder` prefix in `DELEGATED_ONEDRIVE` mode and support configurable SharePoint named document libraries (`sharepointLibraries`).
  - Encrypt `RESTRICTED`/`MEDICAL_RESTRICTED`/`HR_ONLY`/`ER_EVIDENCE` uploads before cloud dual-write when `policy.encryptRestrictedInCloud` is enabled, transparently decrypt on `SHAREPOINT_ARCHIVE` stream, and verify encrypted byte size/SHA-256 in `archivalJob.ts`.
  - Add `moveSharePointFile()` and `deleteSharePointFile()` and wire them into `bulkFilesAction()` (`MOVE`, `COPY`, `DELETE`).

### Frontend UI & Automated Verification
- [x] **D10**: Upgrade `frontend/src/views/FilesView.jsx` to support:
  - Per-employee folder browser (`Employee Files` grouped/filterable by employee subfolders),
  - Employee **"Upload My Document"** modal (scoped strictly to `allowEmployeeSelfUpload` folders with verification status badges `PENDING` / `VERIFIED` / `REJECTED`),
  - HR **Verify / Reject** inline actions on pending employee uploads,
  - Clean RBAC-aligned toolbar visibility (hiding HR/Admin controls from `ict_admin` and non-HR roles).
- [x] **D11**: Add comprehensive Vitest RBAC & cloud encryption matrix suite `tests/files_rbac_matrix.test.ts` and verify both `tests/files_m365_integration.test.ts` and `tests/files_rbac_matrix.test.ts` pass 100%.
- [x] **D12**: Deploy to production VPS (`ndakala_hr-app` on `https://ndakalahr.duckdns.org/`), backfill per-employee folders in PostgreSQL (`ndakala_hr-db`), verify live 3-role + `ict_admin` RBAC, self-upload, HR verification, and OneDrive sync via `/browser`, and mark all verified deliverables `[x]`.

---

## 4. Verification Record (2026-11-25)
- **TypeScript + Frontend Build**: `npx prisma generate && npm run build && npm run build:frontend` succeeded cleanly inside Docker builder stage.
- **Automated Vitest Suites**: **9/9 tests passed** (`tests/files_rbac_matrix.test.ts` 4/4, `tests/files_m365_integration.test.ts` 5/5) covering Separation of Duties (`ict_admin`, `operations_director`), `GET /api/v1/documents` scoping, template IDOR blocking, employee self-upload/self-delete/HR verification, medical self-access vs. manager denial, session-bound token replay rejection, cloud `NDKENC01` encryption + cold archive round-trip decryption, cloud `MOVE`/`DELETE` propagation, and runtime `PUT /api/v1/files/policy` blueprint extensibility.
- **Production Deployment & Backfill**: Deployed `ndakala_hr-app` on `https://ndakalahr.duckdns.org/` (`/api/v1/ready` -> `READY`), synced PostgreSQL schema (`ndakala_hr-db`), backfilled **66 standardized folders** across **11 active employees** (preserving `NDA-2026-0005` Amina Ochieng and all accounts).
- **Live Browser Verification**:
  - `ict_admin` (`info@sabilabs.co.ke`): Denied `documents.view` (`403`), **0** employee files visible, **0** HR/upload buttons rendered.
  - `employee` (`sabilabske@outlook.com`): Saw 4 personal blueprint folders (`01`–`04`, with `05 - HR Internal & Disciplinary` hidden), uploaded `sample_kra_pin_2026.pdf` into `02 - Personal & Statutory IDs` (`201`, `Pending HR Verification`, `M365 Synced`), verified inline PDF preview (`200 OK`).
  - `head_of_hr` (`sabilabs@zohomail.com`): Viewed Sabi Labs' pending upload in `Employee Files`, clicked **Verify** (`200 OK`), confirmed status transitioned to **`Verified`** with **`M365 Synced`** badge.
