import { useState } from "react";
import { LOCAL_FILE_HELP, type LocalFiles, type LocalCommand } from "./localFiles";

export default function LocalFilesPanel({files, update, disconnect, disabled}: {
  files: LocalFiles;
  update: () => void;
  disconnect: () => void;
  disabled: boolean;
}) {
  const [path, setPath] = useState("");
  const [result, setResult] = useState("");
  const [busy, setBusy] = useState(false);
  async function run(action: () => Promise<string>) {
    setBusy(true);
    setResult("");
    try { setResult(await action()); }
    catch (error) { setResult(error instanceof Error ? error.message : "Local folder request failed."); }
    finally { setBusy(false); update(); }
  }
  const query = (command: LocalCommand) => run(() => files.run(command));
  return <details className="memory-settings">
    <summary>Local files ({files.active() ? "connected" : "not connected"})</summary>
    <small>Read-only access to one folder you choose. Files remain on this machine. Do not choose a folder containing sensitive information.</small>
    {!files.supported() ? <p>Use Chrome or Edge on HTTPS or localhost to connect a folder.</p> :
      <button type="button" disabled={disabled || busy || files.active()} onClick={() => void run(async () => {
        await files.pair(); return "Folder connected for this session.";
      })}>Choose local folder</button>}
    {files.active() && <>
      <strong>Connected: {files.name()}</strong>
      <button type="button" disabled={disabled || busy} onClick={() => void query({kind:"list"})}>List text files</button>
      <label>Filename or relative path<input value={path} onChange={e => setPath(e.target.value)}
        disabled={disabled || busy} placeholder="src/README.md"/></label>
      <button type="button" disabled={disabled || busy || !path.trim()} onClick={() => void query({kind:"find",value:path.trim()})}>Find files</button>
      <button type="button" disabled={disabled || busy || !path.trim()} onClick={() => void query({kind:"read",value:path.trim()})}>Preview file</button>
      <button type="button" disabled={busy} className="link" onClick={() => {
        disconnect(); setResult(""); setPath(""); update();
      }}>Disconnect folder</button>
    </>}
    {result && <pre className="local-file-result" style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",maxHeight:"20rem",overflow:"auto"}} tabIndex={0}>{result}</pre>}
    <small>{LOCAL_FILE_HELP}</small>
  </details>;
}
