import { Inbox, type LucideIcon } from "lucide-react";

export function EmptyState({ icon: Icon = Inbox, title, body, action }: {
  icon?: LucideIcon; title: string; body?: string; action?: React.ReactNode;
}) {
  return (
    <section className="empty-state">
      <Icon aria-hidden="true" />
      <h2>{title}</h2>
      {body && <p>{body}</p>}
      {action}
    </section>
  );
}
