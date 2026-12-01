import http from 'node:http';
import request from 'supertest';
import { getApp, prisma, loginClient } from './helpers.js';
import { seedDatabase } from '../src/seed.js';
import { DEFAULT_DOCUMENT_ACCESS_POLICY } from '../src/modules/documents/policy.js';

interface RecordedCall {
  method: string;
  url: string;
  contentType?: string;
  rawBuf: Buffer;
}

describe('Enterprise Files RBAC Matrix, Folder Blueprints, Self-Upload & Cloud Encryption', () => {
  const app = getApp();
  let mockServer: http.Server;
  let mockBaseUrl = '';
  const calls: RecordedCall[] = [];
  const remoteFiles = new Map<string, { buffer: Buffer; mimeType: string; size: number }>();

  beforeAll(async () => {
    await seedDatabase(prisma);

    mockServer = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        const rawBuf = Buffer.concat(chunks);
        const url = req.url || '/';
        calls.push({
          method: req.method || 'GET',
          url,
          contentType: String(req.headers['content-type'] || ''),
          rawBuf,
        });

        if (url.includes('/oauth2/v2.0/token')) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ access_token: 'mock-rbac-token', expires_in: 3600 }));
          return;
        }
        if (req.method === 'GET' && url.includes('/sites/') && !url.includes('/drive')) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ id: 'sp-site-rbac-001' }));
          return;
        }
        if (req.method === 'GET' && url.endsWith('/drives')) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              value: [
                { id: 'drive-org', name: 'OrgDocuments' },
                { id: 'drive-emp', name: 'EmployeeRecords' },
                { id: 'drive-restricted', name: 'RestrictedVault' },
              ],
            }),
          );
          return;
        }
        if (req.method === 'GET' && url.includes('/sites/') && url.endsWith('/drive')) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ id: 'drive-default' }));
          return;
        }
        if (req.method === 'GET' && url.includes('/root:/') && !url.endsWith(':/content')) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ id: 'sp-folder-existing', name: 'Folder' }));
          return;
        }
        if (req.method === 'POST' && url.endsWith('/children')) {
          res.writeHead(201, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ id: `sp-folder-${Date.now()}` }));
          return;
        }
        if (req.method === 'PUT' && url.endsWith(':/content')) {
          const itemId = `sp-rbac-item-${remoteFiles.size + 1}`;
          remoteFiles.set(itemId, {
            buffer: rawBuf,
            mimeType: String(req.headers['content-type'] || 'application/octet-stream'),
            size: rawBuf.length,
          });
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ id: itemId, eTag: `"etag-${itemId}"`, size: rawBuf.length }));
          return;
        }
        if (req.method === 'GET' && url.includes('/items/')) {
          const match = url.match(/\/items\/([^/?]+)/);
          const itemId = match ? decodeURIComponent(match[1]) : '';
          const stored = remoteFiles.get(itemId);
          if (!stored) {
            res.writeHead(404, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: { code: 'itemNotFound' } }));
            return;
          }
          if (url.includes('/content')) {
            res.writeHead(200, { 'Content-Type': stored.mimeType });
            res.end(stored.buffer);
            return;
          }
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ id: itemId, size: stored.size, eTag: `"etag-${itemId}"`, file: { hashes: {} } }));
          return;
        }
        if (req.method === 'PATCH' && url.includes('/items/')) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ id: 'moved-item', eTag: '"etag-moved"' }));
          return;
        }
        if (req.method === 'DELETE' && url.includes('/items/')) {
          res.writeHead(204);
          res.end();
          return;
        }
        if (req.method === 'POST' && url.endsWith('/sendMail')) {
          res.writeHead(202, { 'request-id': `msg-${Date.now()}` });
          res.end();
          return;
        }
        res.writeHead(404);
        res.end();
      });
    });

    await new Promise<void>((resolve) => {
      mockServer.listen(0, '127.0.0.1', () => {
        const addr = mockServer.address() as any;
        mockBaseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await prisma.integrationConfig.deleteMany({ where: { provider: 'MICROSOFT_365' } }).catch(() => {});
    await prisma.policyConfiguration.deleteMany({ where: { code: 'DOCUMENT_ACCESS_POLICY' } }).catch(() => {});
    if (mockServer) {
      await new Promise<void>((resolve) => mockServer.close(() => resolve()));
    }
  });

  it('enforces Separation of Duties: ict_admin & operations_director cannot see or access HR/employee/medical/HR_ONLY files', async () => {
    const hr = await loginClient(app, 'hr.lead@ndakalaadvisory.co.ke');
    const itAdmin = await loginClient(app, 'ict.admin@ndakalaadvisory.co.ke');
    const opsDir = await loginClient(app, 'operations.director@ndakalaadvisory.co.ke');
    const emp = await loginClient(app, 'employee.one@ndakalaadvisory.co.ke');
    const manager = await loginClient(app, 'line.manager@ndakalaadvisory.co.ke');

    const empRow = await prisma.employee.findFirst({ where: { workEmail: 'employee.one@ndakalaadvisory.co.ke' } });
    expect(empRow).toBeDefined();

    // Backfill standardized per-employee folders
    const bf = await hr.agent
      .post('/api/v1/files/folders/backfill-employees')
      .set('x-csrf-token', hr.csrfToken);
    expect(bf.status).toBe(200);
    expect(bf.body.data.employeesProcessed).toBeGreaterThanOrEqual(1);

    // HR uploads an HR_ONLY file onto employee.one
    const hrOnlyUp = await hr.agent
      .post('/api/v1/files/organization')
      .set('x-csrf-token', hr.csrfToken)
      .send({
        fileName: 'HR_Internal_Background_Check.pdf',
        mimeType: 'application/pdf',
        category: 'EMPLOYEE',
        securityClassification: 'RESTRICTED',
        visibility: 'HR_ONLY',
        employeeId: empRow!.id,
        fileBase64: Buffer.from('%PDF-1.4 confidential hr only note').toString('base64'),
      });
    expect(hrOnlyUp.status).toBe(201);
    const hrOnlyDocId = hrOnlyUp.body.data.id;

    // HR uploads a RESTRICTED organization file
    const restrictedOrgUp = await hr.agent
      .post('/api/v1/files/organization')
      .set('x-csrf-token', hr.csrfToken)
      .send({
        fileName: 'Executive_Compensation_Board_Memo.pdf',
        mimeType: 'application/pdf',
        category: 'ORGANISATION',
        securityClassification: 'RESTRICTED',
        shareScope: 'ROLE',
        sharedRoleKeys: ['managing_partner', 'head_of_hr'],
        fileBase64: Buffer.from('%PDF-1.4 board restricted memo').toString('base64'),
      });
    expect(restrictedOrgUp.status).toBe(201);
    const restrictedOrgDocId = restrictedOrgUp.body.data.id;

    // 1. ict_admin MUST NOT see any employee files or access HR_ONLY / RESTRICTED docs
    const itEmpList = await itAdmin.agent.get('/api/v1/files?tab=employee');
    // ict_admin may not even hold documents.view (403) OR if granted, must see 0 employee docs
    if (itEmpList.status === 200) {
      expect(itEmpList.body.data.length).toBe(0);
    } else {
      expect(itEmpList.status).toBe(403);
    }

    const itHrOnlyTok = await itAdmin.agent
      .post(`/api/v1/files/${hrOnlyDocId}/token`)
      .set('x-csrf-token', itAdmin.csrfToken);
    expect(itHrOnlyTok.status).toBe(403);

    const itRestrictedTok = await itAdmin.agent
      .post(`/api/v1/files/${restrictedOrgDocId}/token`)
      .set('x-csrf-token', itAdmin.csrfToken);
    expect(itRestrictedTok.status).toBe(403);

    // 2. operations_director has documents.view + documents.download, but NO HR sensitive/medical permission
    const opsEmpList = await opsDir.agent.get('/api/v1/files?tab=employee');
    expect(opsEmpList.status).toBe(200);
    expect(opsEmpList.body.data.some((d: any) => d.id === hrOnlyDocId)).toBe(false);

    const opsHrOnlyTok = await opsDir.agent
      .post(`/api/v1/files/${hrOnlyDocId}/token`)
      .set('x-csrf-token', opsDir.csrfToken);
    expect(opsHrOnlyTok.status).toBe(403);

    const opsRestrictedTok = await opsDir.agent
      .post(`/api/v1/files/${restrictedOrgDocId}/token`)
      .set('x-csrf-token', opsDir.csrfToken);
    expect(opsRestrictedTok.status).toBe(403);

    // 3. Employee themselves MUST NOT see or access an HR_ONLY file attached to their own profile
    const empList = await emp.agent.get('/api/v1/files?tab=employee');
    expect(empList.status).toBe(200);
    expect(empList.body.data.some((d: any) => d.id === hrOnlyDocId)).toBe(false);

    const empLegacyList = await emp.agent.get('/api/v1/documents');
    expect(empLegacyList.status).toBe(200);
    expect(empLegacyList.body.data.some((d: any) => d.id === hrOnlyDocId)).toBe(false);
    expect(empLegacyList.body.data.some((d: any) => d.id === restrictedOrgDocId)).toBe(false);

    const empHrOnlyTok = await emp.agent
      .post(`/api/v1/files/${hrOnlyDocId}/token`)
      .set('x-csrf-token', emp.csrfToken);
    expect(empHrOnlyTok.status).toBe(403);

    // 4. Line manager MUST NOT see HR_ONLY file
    const mgrHrOnlyTok = await manager.agent
      .post(`/api/v1/files/${hrOnlyDocId}/token`)
      .set('x-csrf-token', manager.csrfToken);
    expect(mgrHrOnlyTok.status).toBe(403);

    // 5. Head of HR CAN access HR_ONLY & RESTRICTED docs
    const hrTok = await hr.agent
      .post(`/api/v1/files/${hrOnlyDocId}/token`)
      .set('x-csrf-token', hr.csrfToken);
    expect(hrTok.status).toBe(200);
  });

  it('prevents template PDF compilation IDOR across employees', async () => {
    const emp = await loginClient(app, 'employee.one@ndakalaadvisory.co.ke');
    const otherEmp = await prisma.employee.findFirst({
      where: { workEmail: { not: 'employee.one@ndakalaadvisory.co.ke' }, isActive: true },
    });
    expect(otherEmp).toBeDefined();

    const tplRes = await emp.agent.get('/api/v1/files/templates');
    expect(tplRes.status).toBe(200);
    const tpl = tplRes.body.data[0];
    expect(tpl).toBeDefined();

    const idorAttempt = await emp.agent
      .post(`/api/v1/files/templates/${tpl.id}/generate-pdf`)
      .set('x-csrf-token', emp.csrfToken)
      .send({
        formValues: { documentTitle: 'Unauthorized Letter' },
        employeeId: otherEmp!.id,
      });
    expect(idorAttempt.status).toBe(403);
  });

  it('supports employee self-upload, medical self-access, line-manager scoping, HR verification, self-delete rules, and session-bound token enforcement', async () => {
    const emp = await loginClient(app, 'employee.one@ndakalaadvisory.co.ke');
    const manager = await loginClient(app, 'line.manager@ndakalaadvisory.co.ke');
    const hr = await loginClient(app, 'hr.lead@ndakalaadvisory.co.ke');
    const opsDir = await loginClient(app, 'operations.director@ndakalaadvisory.co.ke');

    // Ensure line.manager is manager of employee.one
    const empRow = await prisma.employee.findFirst({ where: { workEmail: 'employee.one@ndakalaadvisory.co.ke' } });
    const mgrRow = await prisma.employee.findFirst({ where: { workEmail: 'line.manager@ndakalaadvisory.co.ke' } });
    if (empRow && mgrRow && empRow.managerId !== mgrRow.id) {
      await prisma.employee.update({ where: { id: empRow.id }, data: { managerId: mgrRow.id } });
    }

    // Employee fetches their accessible employee folders
    const myFoldersRes = await emp.agent.get('/api/v1/files/folders?scope=EMPLOYEE');
    expect(myFoldersRes.status).toBe(200);
    const myFolders: any[] = myFoldersRes.body.data;

    // Must NOT see 05 - HR Internal & Disciplinary (HR_ONLY)
    expect(myFolders.some((f) => f.name.includes('HR Internal'))).toBe(false);

    const idFolder = myFolders.find((f) => f.name.includes('Personal & Statutory IDs'));
    const qualFolder = myFolders.find((f) => f.name.includes('Qualifications & Training'));
    const medFolder = myFolders.find((f) => f.name.includes('Medical & Leave Evidence'));
    const contractsFolder = myFolders.find((f) => f.name.includes('Contracts & Onboarding'));
    expect(idFolder).toBeDefined();
    expect(qualFolder).toBeDefined();
    expect(medFolder).toBeDefined();
    expect(contractsFolder).toBeDefined();

    // 1. Employee CANNOT self-upload into 01 - Contracts & Onboarding (allowEmployeeSelfUpload = false)
    const blockedSelfUp = await emp.agent
      .post('/api/v1/files/me/upload')
      .set('x-csrf-token', emp.csrfToken)
      .send({
        fileName: 'Fake_Contract.pdf',
        mimeType: 'application/pdf',
        folderId: contractsFolder.id,
        fileBase64: Buffer.from('%PDF-1.4 fake').toString('base64'),
      });
    expect(blockedSelfUp.status).toBe(403);

    // 2. Employee self-uploads into 02 - Personal & Statutory IDs -> PENDING -> can self-delete while PENDING
    const idUp = await emp.agent
      .post('/api/v1/files/me/upload')
      .set('x-csrf-token', emp.csrfToken)
      .send({
        fileName: 'KRA_PIN_Draft.pdf',
        mimeType: 'application/pdf',
        folderId: idFolder.id,
        description: 'My KRA PIN',
        fileBase64: Buffer.from('%PDF-1.4 kra pin').toString('base64'),
      });
    expect(idUp.status).toBe(201);
    expect(idUp.body.data.verificationStatus).toBe('PENDING');

    const delPending = await emp.agent
      .delete(`/api/v1/files/me/${idUp.body.data.id}`)
      .set('x-csrf-token', emp.csrfToken);
    expect(delPending.status).toBe(200);

    // 3. Employee self-uploads into 03 - Qualifications & Training (HR_EMPLOYEE_MANAGER) -> Line Manager CAN view!
    const qualUp = await emp.agent
      .post('/api/v1/files/me/upload')
      .set('x-csrf-token', emp.csrfToken)
      .send({
        fileName: 'CPA_Certificate_2026.pdf',
        mimeType: 'application/pdf',
        folderId: qualFolder.id,
        fileBase64: Buffer.from('%PDF-1.4 cpa certificate').toString('base64'),
      });
    expect(qualUp.status).toBe(201);

    const mgrQualTok = await manager.agent
      .post(`/api/v1/files/${qualUp.body.data.id}/token`)
      .set('x-csrf-token', manager.csrfToken);
    expect(mgrQualTok.status).toBe(200);

    // 4. Employee self-uploads into 04 - Medical & Leave Evidence (MEDICAL_RESTRICTED) -> Employee CAN view own medical note, Manager CANNOT!
    const medText = '%PDF-1.4 private medical certificate 2026';
    const medUp = await emp.agent
      .post('/api/v1/files/me/upload')
      .set('x-csrf-token', emp.csrfToken)
      .send({
        fileName: 'Sick_Note_2026.pdf',
        mimeType: 'application/pdf',
        folderId: medFolder.id,
        fileBase64: Buffer.from(medText).toString('base64'),
      });
    expect(medUp.status).toBe(201);
    expect(medUp.body.data.visibility).toBe('MEDICAL_RESTRICTED');
    expect(medUp.body.data.verificationStatus).toBe('PENDING');

    const empMedTok = await emp.agent
      .post(`/api/v1/files/${medUp.body.data.id}/token`)
      .set('x-csrf-token', emp.csrfToken);
    expect(empMedTok.status).toBe(200);

    // Employee streams their own medical certificate successfully
    const empMedInline = await emp.agent.get(empMedTok.body.data.inlineUrl);
    expect(empMedInline.status).toBe(200);
    expect(Buffer.from(empMedInline.body).toString('utf8')).toBe(medText);

    // Unauthenticated replay of the valid signed inline & download URLs MUST fail 403!
    const unauthInline = await request(app).get(empMedTok.body.data.inlineUrl);
    expect(unauthInline.status).toBe(403);
    const unauthDl = await request(app).get(empMedTok.body.data.downloadUrl);
    expect(unauthDl.status).toBe(403);

    // Cross-user replay (opsDir using employee's signed URL) MUST fail 403!
    const replayDl = await opsDir.agent.get(empMedTok.body.data.downloadUrl);
    expect(replayDl.status).toBe(403);

    // Line manager CANNOT view direct report's MEDICAL_RESTRICTED file
    const mgrMedTok = await manager.agent
      .post(`/api/v1/files/${medUp.body.data.id}/token`)
      .set('x-csrf-token', manager.csrfToken);
    expect(mgrMedTok.status).toBe(403);

    // 5. HR verifies the employee's medical upload -> employee can NO LONGER delete it
    const verifyRes = await hr.agent
      .patch(`/api/v1/files/employee-documents/${medUp.body.data.employeeDocumentId}/verify`)
      .set('x-csrf-token', hr.csrfToken)
      .send({ decision: 'VERIFIED', notes: 'Verified by HR' });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.verificationStatus).toBe('VERIFIED');

    const delAfterVerify = await emp.agent
      .delete(`/api/v1/files/me/${medUp.body.data.id}`)
      .set('x-csrf-token', emp.csrfToken);
    expect(delAfterVerify.status).toBe(403);
  });

  it('encrypts RESTRICTED files in cloud (NDKENC01), decrypts cleanly after Cold Archive, propagates Move/Delete, and supports dynamic Policy updates', async () => {
    const itAdmin = await loginClient(app, 'ict.admin@ndakalaadvisory.co.ke');
    const hr = await loginClient(app, 'hr.lead@ndakalaadvisory.co.ke');
    const partner = await loginClient(app, 'managing.partner@ndakalaadvisory.co.ke');

    // Configure M365 pointing to mock Graph
    const cfgRes = await itAdmin.agent
      .put('/api/v1/integrations/configs/MICROSOFT_365')
      .set('x-csrf-token', itAdmin.csrfToken)
      .send({
        status: 'ACTIVE',
        isEnabled: true,
        configPayload: {
          tenantId: 'mock-tenant',
          clientId: 'mock-client',
          clientSecret: 'mock-secret',
          sharepointSiteUrl: 'https://ndakalaadvisory.sharepoint.com/sites/NdakalaPeopleHR',
          senderMailbox: 'noreply@ndakalaadvisory.co.ke',
          appBaseUrl: 'https://ndakalahr.duckdns.org',
          loginBaseUrl: mockBaseUrl,
          graphBaseUrl: mockBaseUrl,
        },
      });
    expect(cfgRes.status).toBe(200);

    // Update policy dynamically: configure dedicated SharePoint library names + add a 6th blueprint folder
    const customBlueprint = [
      ...DEFAULT_DOCUMENT_ACCESS_POLICY.employeeFolderBlueprint,
      {
        slug: 'tax-benefits-2026',
        name: '06 - Tax & Benefits',
        defaultVisibility: 'CONFIDENTIAL',
        defaultClassification: 'CONFIDENTIAL',
        allowEmployeeSelfUpload: true,
        defaultDocumentType: 'TAX',
        description: 'Custom policy-driven folder added without code changes.',
      },
    ];
    const polRes = await partner.agent
      .put('/api/v1/files/policy')
      .set('x-csrf-token', partner.csrfToken)
      .send({
        encryptRestrictedInCloud: true,
        sharepointLibraries: {
          org: 'OrgDocuments',
          employee: 'EmployeeRecords',
          restricted: 'RestrictedVault',
        },
        employeeFolderBlueprint: customBlueprint,
      });
    expect(polRes.status).toBe(200);
    expect(polRes.body.data.employeeFolderBlueprint.length).toBe(6);

    // Backfill provisions the new custom 6th folder dynamically!
    const bf2 = await hr.agent
      .post('/api/v1/files/folders/backfill-employees')
      .set('x-csrf-token', hr.csrfToken);
    expect(bf2.status).toBe(200);
    const customFolderExists = await prisma.documentFolder.findFirst({
      where: { name: '06 - Tax & Benefits' },
    });
    expect(customFolderExists).toBeDefined();

    // Upload a RESTRICTED file -> MUST upload NDKENC01 ciphertext to SharePoint RestrictedVault drive!
    const secretPayload = '%PDF-1.4 TOP SECRET MEDICAL & RESTRICTED VAULT PAYLOAD';
    const upRes = await hr.agent
      .post('/api/v1/files/organization')
      .set('x-csrf-token', hr.csrfToken)
      .send({
        fileName: 'Vault_Encrypted_Test.pdf',
        mimeType: 'application/pdf',
        category: 'ORGANISATION',
        securityClassification: 'RESTRICTED',
        fileBase64: Buffer.from(secretPayload, 'utf8').toString('base64'),
      });
    expect(upRes.status).toBe(201);
    expect(upRes.body.data.sharepointSynced).toBe(true);
    expect(upRes.body.data.cloudEncrypted).toBe(true);

    const docId = upRes.body.data.id;
    const dbRec = await prisma.documentRecord.findUnique({ where: { id: docId } });
    expect(dbRec?.cloudEncrypted).toBe(true);
    expect(dbRec?.sharepointDriveId).toBe('drive-restricted');

    // Inspect bytes uploaded to mock Graph -> MUST be NDKENC01 ciphertext, NOT plaintext!
    const remoteItem = remoteFiles.get(dbRec!.sharepointItemId!);
    expect(remoteItem).toBeDefined();
    expect(remoteItem!.buffer.subarray(0, 8).toString('ascii')).toBe('NDKENC01');
    expect(remoteItem!.buffer.toString('utf8')).not.toContain('TOP SECRET MEDICAL');

    // Backdate and run Cold Archive -> verifies encrypted cloudFileSizeBytes and purges local copy!
    const oldDate = new Date();
    oldDate.setMonth(oldDate.getMonth() - 8);
    await prisma.documentRecord.update({
      where: { id: docId },
      data: { lastAccessedAt: oldDate, createdAt: oldDate },
    });

    const coldRes = await itAdmin.agent
      .post('/api/v1/files/cold-archive/run')
      .set('x-csrf-token', itAdmin.csrfToken)
      .send({ overrideMonths: 6, force: true });
    expect(coldRes.status).toBe(200);
    expect(coldRes.body.data.archivedDocumentIds).toContain(docId);

    // Stream inline after cold archive -> MUST transparently decrypt NDKENC01 ciphertext back to original plaintext!
    const tokRes = await hr.agent
      .post(`/api/v1/files/${docId}/token`)
      .set('x-csrf-token', hr.csrfToken);
    expect(tokRes.status).toBe(200);

    const inlineRes = await hr.agent.get(tokRes.body.data.inlineUrl);
    expect(inlineRes.status).toBe(200);
    expect(Buffer.from(inlineRes.body).toString('utf8')).toBe(secretPayload);

    // Bulk MOVE & DELETE propagate to mock Graph
    const targetFolder = await prisma.documentFolder.findFirst({ where: { scope: 'ORG' } });
    const moveRes = await hr.agent
      .post('/api/v1/files/bulk')
      .set('x-csrf-token', hr.csrfToken)
      .send({ action: 'MOVE', documentIds: [docId], targetFolderId: targetFolder?.id || null });
    expect(moveRes.status).toBe(200);
    expect(calls.some((c) => c.method === 'PATCH' && c.url.includes(`/items/${dbRec!.sharepointItemId}`))).toBe(true);

    const delRes = await hr.agent
      .post('/api/v1/files/bulk')
      .set('x-csrf-token', hr.csrfToken)
      .send({ action: 'DELETE', documentIds: [docId] });
    expect(delRes.status).toBe(200);
    expect(calls.some((c) => c.method === 'DELETE' && c.url.includes(`/items/${dbRec!.sharepointItemId}`))).toBe(true);
  });
});
