import { useState } from "react";
import { Trash2 } from "lucide-react";
import ConfirmDialog from "./ConfirmDialog";

export type Lead = {
  id: string;
  name: string;
  email: string;
  interest: string | null;
  created_at: string;
};

export default function LeadList({
  leads,
  remove,
}: {
  leads: Lead[];
  remove: (lead: Lead) => Promise<void>;
}) {
  const [target, setTarget] = useState<Lead>();
  const [busy, setBusy] = useState(false);
  if (!leads.length)
    return (
      <p className="empty-inbox">
        No leads yet. They appear here when a visitor chooses “Get updates” in
        the chat.
      </p>
    );
  return (
    <div className="lead-list">
      {target && (
        <ConfirmDialog
          title="Delete lead?"
          description={`Permanently delete the contact details of ${target.name}? This cannot be undone.`}
          destructive
          busy={busy}
          confirmLabel="Delete lead"
          onCancel={() => setTarget(undefined)}
          onConfirm={async () => {
            setBusy(true);
            await remove(target);
            setBusy(false);
            setTarget(undefined);
          }}
        />
      )}
      <table>
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">Email</th>
            <th scope="col">Interested in</th>
            <th scope="col">Added</th>
            <th scope="col">
              <span className="lead-list__hidden">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {leads.map((lead) => (
            <tr key={lead.id}>
              <td data-label="Name">{lead.name}</td>
              <td data-label="Email">
                <a href={"mailto:" + lead.email}>{lead.email}</a>
              </td>
              <td data-label="Interested in">{lead.interest || "Not given"}</td>
              <td data-label="Added">
                {new Date(lead.created_at).toLocaleString()}
              </td>
              <td>
                <button
                  className="ticket-delete"
                  onClick={() => setTarget(lead)}
                  aria-label={"Delete lead " + lead.name}
                >
                  <Trash2 size={15} aria-hidden="true" />
                  Delete
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
