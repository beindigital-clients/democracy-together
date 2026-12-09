'use client';

import { useState, type FormEvent } from 'react';
import { useMutation, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { api } from '@convex/_generated/api';
import type { Id } from '@convex/_generated/dataModel';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { FormError, TextField } from '@/components/ui/field';
import { SelectField } from '@/components/ui/choice-fields';
import { ScrollableRegion } from '@/components/ui/scrollable-region';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useActionFeedback } from '@/components/admin/action-feedback';
import {
  cloudAdminErrorCode,
  cloudAdminErrorMessage,
} from '@/lib/cloud/admin-errors';
import {
  CLOUD_ROLES,
  CLOUD_ROLE_LABELS,
  cloudRoleLabel,
  type CloudRole,
} from '@/lib/cloud/journal-labels';
import { formatDay, formatMoment } from '@/components/admin/cloud/format';

type Guest = FunctionReturnType<typeof api.cloudAdmin.listGuests>[number];

const ROLE_OPTIONS = CLOUD_ROLES.map((role) => ({
  value: role,
  label: CLOUD_ROLE_LABELS[role],
}));

const TH =
  'py-2 pe-4 text-start font-mono text-[11px] font-normal uppercase tracking-[0.1em] text-muted';

function isCloudRole(value: string): value is CloudRole {
  return (CLOUD_ROLES as readonly string[]).includes(value);
}

// ---------------------------------------------------------------------------
// ADD A GUEST

function AddGuestForm() {
  const add = useMutation(api.cloudAdmin.addGuest);
  const notify = useActionFeedback();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<CloudRole>('reader');
  const [error, setError] = useState<string | null>(null);
  // Which control the refusal is about, so it is the one marked invalid.
  const [fieldError, setFieldError] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const address = email.trim();
    if (address === '') {
      setFieldError(true);
      setError('Saisissez l’adresse e-mail de l’invité.');
      return;
    }
    setBusy(true);
    setError(null);
    setFieldError(false);
    try {
      await add({ email: address, role });
      notify(
        `${address} est ajouté comme ${cloudRoleLabel(role).toLowerCase()}.`,
      );
      setEmail('');
    } catch (err) {
      const code = cloudAdminErrorCode(err);
      setFieldError(code === 'INVALID_EMAIL' || code === 'ALREADY_GUEST');
      setError(cloudAdminErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="mt-4">
      <div className="flex flex-wrap items-start gap-3">
        <TextField
          label="Adresse e-mail"
          type="email"
          autoComplete="off"
          inputMode="email"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            setError(null);
            setFieldError(false);
          }}
          error={fieldError ? error : undefined}
          className="min-w-0 flex-1 basis-64"
        />
        <SelectField
          label="Rôle"
          value={role}
          onValueChange={(v) => {
            if (isCloudRole(v)) setRole(v);
          }}
          options={ROLE_OPTIONS}
          className="basis-48"
        />
        <Button type="submit" disabled={busy} className="mt-[1.65rem]">
          {busy ? 'Ajout…' : 'Ajouter à la liste'}
        </Button>
      </div>
      {/* A refusal that does not concern the address (rights, network). */}
      {!fieldError ? <FormError className="mt-2">{error}</FormError> : null}
    </form>
  );
}

// ---------------------------------------------------------------------------
// ACTIVE GUESTS

function RoleCell({ guest }: { guest: Guest }) {
  const setRole = useMutation(api.cloudAdmin.setGuestRole);
  const notify = useActionFeedback();
  const [busy, setBusy] = useState(false);
  // INT-107: choosing a role only PREPARES the change; it is applied once
  // confirmed, like the removal of a guest.
  const [draft, setDraft] = useState<CloudRole | null>(null);

  function choose(next: string) {
    if (!isCloudRole(next) || next === guest.role) return;
    setDraft(next);
  }

  async function apply() {
    if (draft === null) return;
    const next = draft;
    setBusy(true);
    try {
      await setRole({ guestId: guest._id, role: next });
      notify(`${guest.email} : rôle « ${cloudRoleLabel(next)} ».`);
    } catch (err) {
      notify(cloudAdminErrorMessage(err), 'error');
    } finally {
      setBusy(false);
      setDraft(null);
    }
  }

  return (
    <>
      <Select value={guest.role} disabled={busy} onValueChange={choose}>
        <SelectTrigger size="sm" aria-label={`Rôle de ${guest.email}`}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {ROLE_OPTIONS.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
      <ConfirmDialog
        open={draft !== null}
        title={`Passer ${guest.email} au rôle « ${draft ? cloudRoleLabel(draft) : ''} » ?`}
        description={
          draft === 'manager'
            ? 'Un gestionnaire peut supprimer, déplacer et renommer n’importe quel document de l’espace cloud.'
            : `Rôle actuel : ${cloudRoleLabel(guest.role)}.`
        }
        confirmLabel="Changer le rôle"
        cancelLabel="Annuler"
        pending={busy}
        onConfirm={apply}
        onCancel={() => setDraft(null)}
      />
    </>
  );
}

const ACTIVE_CAPTION = 'Invités de l’espace cloud';

function ActiveGuests({
  guests,
  onRemove,
}: {
  guests: Guest[];
  onRemove: (guest: Guest) => void;
}) {
  if (guests.length === 0) {
    return (
      <p className="mt-4 text-ink-soft">
        Aucun invité pour l’instant. Ajoutez une première adresse ci-dessus.
      </p>
    );
  }
  return (
    <ScrollableRegion label={ACTIVE_CAPTION} className="mt-4">
      <table className="w-full min-w-[720px] text-sm">
        <caption className="sr-only">{ACTIVE_CAPTION}</caption>
        <thead>
          <tr className="border-b border-line">
            <th scope="col" className={TH}>
              Adresse
            </th>
            <th scope="col" className={TH}>
              Rôle
            </th>
            <th scope="col" className={TH}>
              Ajouté le
            </th>
            <th scope="col" className={TH}>
              Dernière connexion
            </th>
            <th scope="col" className={TH}>
              Statut
            </th>
            <th scope="col" className={TH}>
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {guests.map((g) => (
            <tr key={g._id} className="border-b border-line align-middle">
              <th
                scope="row"
                className="py-3 pe-4 text-start font-normal text-ink break-all"
              >
                {g.email}
              </th>
              <td className="py-3 pe-4">
                <RoleCell guest={g} />
              </td>
              <td className="py-3 pe-4 whitespace-nowrap text-ink-soft">
                {formatDay(g.addedAt)}
              </td>
              <td className="py-3 pe-4 whitespace-nowrap text-ink-soft">
                {g.lastSignInAt !== undefined
                  ? formatMoment(g.lastSignInAt)
                  : '—'}
              </td>
              <td className="py-3 pe-4">
                {g.lastSignInAt !== undefined ? (
                  <Badge variant="good" size="sm">
                    Déjà connecté
                  </Badge>
                ) : (
                  <Badge variant="default" size="sm">
                    Jamais connecté
                  </Badge>
                )}
              </td>
              <td className="py-3 text-end">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label={`Retirer ${g.email}`}
                  onClick={() => onRemove(g)}
                >
                  Retirer
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollableRegion>
  );
}

// ---------------------------------------------------------------------------
// REMOVED GUESTS — muted, read-only. Adding the same address again reopens it.

const REMOVED_CAPTION = 'Invités retirés de l’espace cloud';

function RemovedGuests({ guests }: { guests: Guest[] }) {
  if (guests.length === 0) return null;
  return (
    <section
      aria-labelledby="cloud-removed-title"
      className="mt-8 rounded-md border border-line bg-surface-2/50 p-4"
    >
      <h3
        id="cloud-removed-title"
        className="font-display text-lg text-ink-soft"
      >
        Invités retirés ({guests.length})
      </h3>
      <p className="mt-1 max-w-[68ch] text-sm text-muted">
        Ces personnes n’ont plus accès. Leurs lignes du journal sont conservées.
        Pour les inviter de nouveau, ajoutez la même adresse ci-dessus.
      </p>
      <ScrollableRegion label={REMOVED_CAPTION} className="mt-3">
        <table className="w-full min-w-[480px] text-sm text-muted">
          <caption className="sr-only">{REMOVED_CAPTION}</caption>
          <thead>
            <tr className="border-b border-line">
              <th scope="col" className={TH}>
                Adresse
              </th>
              <th scope="col" className={TH}>
                Dernier rôle
              </th>
              <th scope="col" className={TH}>
                Retiré le
              </th>
            </tr>
          </thead>
          <tbody>
            {guests.map((g) => (
              <tr key={g._id} className="border-b border-line">
                <th
                  scope="row"
                  className="py-2 pe-4 text-start font-normal break-all"
                >
                  {g.email}
                </th>
                <td className="py-2 pe-4">{cloudRoleLabel(g.role)}</td>
                <td className="py-2 whitespace-nowrap">
                  {g.removedAt !== undefined ? formatDay(g.removedAt) : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollableRegion>
    </section>
  );
}

// ---------------------------------------------------------------------------

export function CloudGuests() {
  const guests = useQuery(api.cloudAdmin.listGuests);
  const remove = useMutation(api.cloudAdmin.removeGuest);
  const notify = useActionFeedback();
  // The dialog lives HERE, not in a row: a removed guest leaves the active
  // table the moment the mutation lands, and would take the dialog with it.
  const [removing, setRemoving] = useState<{
    id: Id<'cloudGuests'>;
    email: string;
  } | null>(null);
  const [pending, setPending] = useState(false);

  async function confirmRemoval() {
    if (!removing) return;
    setPending(true);
    try {
      await remove({ guestId: removing.id });
      notify(
        `${removing.email} est retiré de la liste. Ses sessions sont terminées.`,
      );
    } catch (err) {
      notify(cloudAdminErrorMessage(err), 'error');
    } finally {
      setPending(false);
      setRemoving(null);
    }
  }

  const active = guests?.filter((g) => g.removedAt === undefined) ?? [];
  const removed = guests?.filter((g) => g.removedAt !== undefined) ?? [];

  return (
    <section aria-labelledby="cloud-guests-title" className="mt-8">
      <h2 id="cloud-guests-title" className="font-display text-xl">
        Invités
      </h2>
      <p className="mt-2 max-w-[68ch] text-ink-soft">
        Ajouter ou retirer une adresse est la seule façon d’ouvrir ou de fermer
        l’accès à l’espace cloud.
      </p>

      <AddGuestForm />

      {guests === undefined ? (
        <p role="status" className="mt-6 text-ink-soft">
          Chargement…
        </p>
      ) : (
        <>
          <p role="status" className="mt-6 text-sm text-ink-soft">
            {active.length === 1
              ? '1 invité a accès.'
              : `${active.length} invités ont accès.`}
          </p>
          <ActiveGuests
            guests={active}
            onRemove={(g) => setRemoving({ id: g._id, email: g.email })}
          />
          <RemovedGuests guests={removed} />
        </>
      )}

      <ConfirmDialog
        open={removing !== null}
        title={`Retirer ${removing?.email ?? ''} de la liste ?`}
        description="Ses sessions en cours se terminent immédiatement, et il ne pourra plus demander de code. Les lignes du journal qui le concernent sont conservées."
        confirmLabel="Retirer l’invité"
        cancelLabel="Annuler"
        destructive
        pending={pending}
        onConfirm={confirmRemoval}
        onCancel={() => setRemoving(null)}
      />
    </section>
  );
}
