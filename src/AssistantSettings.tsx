import { useId, useState, type ReactNode } from "react";
import { AudioLines, BrainCircuit, ChevronLeft, Database, Link2, MessageSquare, ShieldCheck, Users } from "lucide-react";

const categories = [
  { id: "models", title: "AI & models", description: "Choose your provider, routing and local AI.", icon: BrainCircuit },
  { id: "voice", title: "Voice & audio", description: "Replies, speaking voice and microphone settings.", icon: AudioLines },
  { id: "privacy", title: "Privacy", description: "Decide what stays on-device and what may use the cloud.", icon: ShieldCheck },
  { id: "memory", title: "Memory", description: "View, manage or delete the facts you choose to save.", icon: Database },
  { id: "tools", title: "Connected tools", description: "Manage public research, local files and the optional browser companion.", icon: Link2 },
  { id: "invitations", title: "Invitations", description: "Invite trusted accounts and manage cloud AI access.", icon: Users },
  { id: "history", title: "Chat history", description: "Manage your conversation history.", icon: MessageSquare },
] as const;

export type SettingsCategory = typeof categories[number]["id"];

export default function AssistantSettings({
  panels, onClose, modelName, privateMode,
}: {
  panels: Omit<Record<SettingsCategory, ReactNode>, "invitations"> & {invitations?: ReactNode};
  onClose: () => void;
  modelName: string;
  privateMode: boolean;
}) {
  const [active, setActive] = useState<SettingsCategory>("models");
  const visibleCategories = categories.filter(category=>category.id!=="invitations" || !!panels.invitations);
  const prefix = useId();
  const tabId = (id: SettingsCategory) => prefix + "-tab-" + id;
  const panelId = (id: SettingsCategory) => prefix + "-panel-" + id;
  return (
    <section className="setup assistant-settings" aria-label="Assistant settings">
      <div className="settings-header">
        <div>
          <div className="settings-eyebrow">Your assistant</div>
          <h2>Settings</h2>
          <p className="settings-subtitle">Make Alpha work the way you want.</p>
        </div>
        <button className="secondary settings-back" type="button" onClick={onClose}>
          <ChevronLeft aria-hidden="true" /> Back to chat
        </button>
      </div>
      <div className="settings-overview" aria-label="Current assistant configuration">
        <span><span className="settings-dot" /> {privateMode ? "Private mode · on-device only" : modelName}</span>
        <span className="settings-muted">Changes apply as you make them</span>
      </div>
      <div className="settings-layout">
        <nav className="settings-nav" role="tablist" aria-label="Settings categories">
          {visibleCategories.map(({id,title,icon:Icon}, index) =>
            <button key={id} type="button" role="tab" id={tabId(id)}
              aria-selected={active === id} aria-controls={panelId(id)}
              tabIndex={active === id ? 0 : -1}
              onClick={() => setActive(id)}
              onKeyDown={event => {
                const offset = event.key === "ArrowDown" || event.key === "ArrowRight" ? 1 :
                  event.key === "ArrowUp" || event.key === "ArrowLeft" ? -1 : 0;
                const target = event.key === "Home" ? 0 : event.key === "End" ? visibleCategories.length - 1 :
                  offset ? (index + offset + visibleCategories.length) % visibleCategories.length : -1;
                if (target < 0) return;
                event.preventDefault();
                const next = visibleCategories[target].id;
                setActive(next);
                document.getElementById(tabId(next))?.focus();
              }}>
              <Icon aria-hidden="true" /> <span>{title}</span>
            </button>
          )}
        </nav>
        <div className="settings-panels">
          {visibleCategories.map(({id,title,description}) =>
            <section key={id} id={panelId(id)} role="tabpanel" aria-labelledby={tabId(id)}
              className="settings-panel" hidden={active !== id} tabIndex={active === id ? 0 : -1}>
              <header className="settings-section-heading">
                <h3>{title}</h3>
                <p>{description}</p>
              </header>
              {panels[id]}
            </section>
          )}
        </div>
      </div>
    </section>
  );
}
