'use client';

import { CloudGuests } from '@/components/admin/cloud/cloud-guests';
import { CloudJournal } from '@/components/admin/cloud/cloud-journal';
import { CloudShareLink } from '@/components/admin/cloud/cloud-share-link';

// BACK OFFICE OF THE CLOUD SPACE (GLOSSARY.md) — site administrators only.
//
// The role gate is the back-office shell's, read from the same table as the
// navigation (`/admin/cloud` sits in the administrators' group), and the
// Convex functions in convex/cloudAdmin.ts check the `admin` role again: a
// cloud guest, manager included, never reaches this screen or those calls.
//
// The cloud space is French-only for now (client decision), so the copy is
// written in the components and not in `messages/*.json`; only the navigation
// label (`admin.cloud`) follows the catalogs, like every other back-office
// entry.
export default function AdminCloudPage() {
  return (
    <div>
      <h1 className="font-display text-3xl">Espace cloud</h1>
      <p className="mt-2 max-w-[68ch] text-ink-soft">
        L’espace privé où l’équipe et ses partenaires échangent des documents.
        Vous gérez ici qui peut y entrer et ce qui s’y est passé.
      </p>

      <CloudShareLink />
      <CloudGuests />
      <CloudJournal />
    </div>
  );
}
