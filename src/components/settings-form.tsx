"use client";

import { useState } from "react";
import type { HygieneSettings } from "@/types/domain";

export function SettingsForm({ initial }: { initial: HygieneSettings }) {
  const [settings, setSettings] = useState(initial);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function save() {
    setPending(true);
    const response = await fetch("/api/settings", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(settings),
    });
    const body = await response.json();
    setPending(false);
    if (!response.ok) {
      setMessage(body.error?.message ?? "Could not save settings");
      return;
    }
    setSettings(body.settings);
    setMessage("Saved. Environment safety flags still override the dashboard.");
  }

  return (
    <form className="card" onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <section className="form-section">
        <h2>Review rules</h2>
        <div className="form-grid">
          <label>Stale after days
            <input type="number" value={settings.staleAfterDays} onChange={(event) => setSettings({ ...settings, staleAfterDays: Number(event.target.value) })} />
          </label>
          <label>Auto-execute minimum confidence
            <input type="number" step="0.01" min="0" max="1" value={settings.autoExecuteMinConfidence} onChange={(event) => setSettings({ ...settings, autoExecuteMinConfidence: Number(event.target.value) })} />
          </label>
          <label>Approval expiry days
            <input type="number" value={settings.approvalExpiryDays} onChange={(event) => setSettings({ ...settings, approvalExpiryDays: Number(event.target.value) })} />
          </label>
          <label>Default owner id
            <input value={settings.defaultOwnerId ?? ""} onChange={(event) => setSettings({ ...settings, defaultOwnerId: event.target.value || null })} />
          </label>
          <label>Contact required fields
            <input value={settings.requiredFields.contact.join(", ")} onChange={(event) => setSettings({ ...settings, requiredFields: { ...settings.requiredFields, contact: event.target.value.split(",").map((item) => item.trim()).filter(Boolean) } })} />
          </label>
          <label>Company required fields
            <input value={settings.requiredFields.company.join(", ")} onChange={(event) => setSettings({ ...settings, requiredFields: { ...settings.requiredFields, company: event.target.value.split(",").map((item) => item.trim()).filter(Boolean) } })} />
          </label>
        </div>
      </section>
      <section className="form-section">
        <h2>Notifications</h2>
        <div className="form-grid">
          <label>Email recipients
            <input value={settings.emailRecipients.join(", ")} onChange={(event) => setSettings({ ...settings, emailRecipients: event.target.value.split(",").map((item) => item.trim()).filter(Boolean) })} />
          </label>
          <label>Slack approver user ids
            <input value={settings.slackApproverUserIds.join(", ")} onChange={(event) => setSettings({ ...settings, slackApproverUserIds: event.target.value.split(",").map((item) => item.trim()).filter(Boolean) })} />
          </label>
        </div>
      </section>
      <section className="form-section">
        <h2>Email branding</h2>
        <div className="form-grid">
          <label>Sender name
            <input value={settings.branding.senderName} onChange={(event) => setSettings({ ...settings, branding: { ...settings.branding, senderName: event.target.value } })} />
          </label>
          <label>Brand color
            <input value={settings.branding.brandColor} onChange={(event) => setSettings({ ...settings, branding: { ...settings.branding, brandColor: event.target.value } })} />
          </label>
          <label>Logo URL
            <input value={settings.branding.logoUrl} onChange={(event) => setSettings({ ...settings, branding: { ...settings.branding, logoUrl: event.target.value } })} />
          </label>
          <label>Reply-to
            <input value={settings.branding.replyTo} onChange={(event) => setSettings({ ...settings, branding: { ...settings.branding, replyTo: event.target.value } })} />
          </label>
        </div>
        <label style={{ marginTop: 12 }}>Footer
          <textarea rows={3} value={settings.branding.footerText} onChange={(event) => setSettings({ ...settings, branding: { ...settings.branding, footerText: event.target.value } })} />
        </label>
      </section>
      <p className="help">Dry-run is {settings.dryRun ? "on" : "off"}. Kill switch is {settings.killSwitch ? "on" : "off"}. Merges are {settings.allowMerge ? "enabled" : "disabled"}.</p>
      <div className="form-actions">
        <button className="btn" type="submit" disabled={pending}>{pending ? "Saving…" : "Save settings"}</button>
        {message ? <p role="status">{message}</p> : null}
      </div>
    </form>
  );
}
