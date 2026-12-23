import { useState } from "react";
import { browserDestination, type CompanionClient, type BrowserPreview } from "./browserCompanion";

export default function BrowserCompanionPanel({ client, current, update, disabled, requestApproval }: {
  client: CompanionClient;
  current: BrowserPreview | null;
  update: (state: BrowserPreview | null) => void;
  disabled: boolean;
  requestApproval: (action: "open" | "preview" | "takeover", detail: string) => Promise<boolean>;
}) {
  const [code, setCode] = useState("");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const working = disabled || busy;
  async function run(action: () => Promise<BrowserPreview | null>) {
    setBusy(true); setNotice("");
    try { update(await action()); }
    catch (error) { setNotice(error instanceof Error ? error.message : "Companion action failed."); }
    finally { setBusy(false); }
  }
  return <details className="memory-settings">
    <summary>Browser companion ({client.active() ? "paired" : "not paired"})</summary>
    <small>Optional isolated browser on this computer. No remote browser control, automatic account actions, downloads, or capture after manual takeover.</small>
    {!client.active() ? <>
      <label>Temporary pairing code<input aria-label="Companion pairing code" type="password" autoComplete="off"
        value={code} onChange={e => setCode(e.target.value)} disabled={working}/>
      </label>
      <button type="button" disabled={working || !code} onClick={() => {
        const value = code.trim(); setCode(""); void run(() => client.pair(value));
      }}>Pair companion</button>
      <small>Start the companion in your own terminal with a public hostname allowlist. Enter its code here, never in chat.</small>
    </> : <>
      <label>HTTPS website<input aria-label="Companion website" type="url" placeholder="https://github.com/"
        value={url} onChange={e => setUrl(e.target.value)} disabled={working}/></label>
      <button type="button" disabled={working || !url || current?.state === "manual"} onClick={() => void run(async () => {
        const destination = browserDestination(url.trim());
        return await requestApproval("open", destination) ? client.open(destination) : current;
      })}>Open in companion</button>
      <button type="button" disabled={working} className="link" onClick={() => void run(() => client.status())}>Check browser status</button>
      {current?.state === "open" && <>
        <strong>{current.title || "Page opened"}</strong>
        <small>{current.url}</small>
        <small>Verified {new Date(current.checkedAt).toLocaleTimeString()}</small>
        <button type="button" disabled={working} className="link" onClick={() => void run(async () =>
          await requestApproval("preview", current.url) ? client.preview() : current)}>Show private preview</button>
        <button type="button" disabled={working} onClick={() => void run(async () =>
          await requestApproval("takeover", current.url) ? client.takeover() : current)}>Take control manually</button>
        {current.jpeg && <img className="companion-preview" src={"data:image/jpeg;base64," + current.jpeg} alt="Private screenshot from the isolated companion"/>}
      </>}
      {current?.state === "manual" && <small>You control the separate browser window. Preview and automatic navigation stay disabled until you close it.</small>}
      <button type="button" disabled={busy} className="link" onClick={() => void run(() => client.close())}>Close browser window</button>
      <button type="button" disabled={busy} className="link" onClick={() => void run(async () => {
        try { await client.disconnect(); } finally { update(null); }
        return null;
      })}>Disconnect</button>
    </>}
    {busy && <small role="status">Working with local browser…</small>}
    {notice && <small role="status">{notice}</small>}
  </details>;
}
