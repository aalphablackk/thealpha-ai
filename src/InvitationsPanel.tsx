import { useEffect, useState } from "react";
import type { Backend } from "./firebase";
import { createInvitation, listInvitations, revokeInvitation, type Invitation } from "./modelClient";

export default function InvitationsPanel({backend}:{backend:Backend|null}) {
  const [rows,setRows]=useState<Invitation[]>([]);
  const [label,setLabel]=useState("");
  const [link,setLink]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");
  const [confirmId,setConfirmId]=useState("");
  const refresh=async()=>setRows(await listInvitations(backend));
  useEffect(()=>{void refresh().catch((e:Error)=>setError(e.message));},[backend]);

  async function create() {
    setBusy(true);setError("");setMessage("");setLink("");
    try {
      const invitation=await createInvitation(backend,label);
      // Fragments are not transmitted in HTTP requests or referrer headers.
      setLink(location.origin+"/#invite="+invitation.token);
      setLabel("");
      setMessage("Link created. Copy it now; it cannot be retrieved later.");
      await refresh();
    } catch(e){setError((e as Error).message);}
    finally{setBusy(false);}
  }
  async function revoke(id:string) {
    setBusy(true);setError("");setMessage("");
    try {
      await revokeInvitation(backend,id);
      setMessage("Invitation revoked. The account can no longer use this grant.");
      setConfirmId("");setLink("");await refresh();
    } catch(e){setError((e as Error).message);}
    finally{setBusy(false);}
  }
  return <div className="settings-card invitation-panel">
    <h4>Invite someone</h4>
    <p>Share a single-use link with someone you trust. They sign in, confirm their account and receive free AI access until you revoke it. Each link expires in 24 hours if unused.</p>
    <p>Up to 10 active invitations/accounts. Invited users have up to 10 requests per day; everyone shares a total of 30 requests per UTC day. Paid OpenAI and administrator settings stay private.</p>
    <label>Invitation label<input value={label} maxLength={80} placeholder="e.g. My second account" onChange={e=>setLabel(e.target.value)}/></label>
    <button type="button" className="primary" disabled={busy||!label.trim()} onClick={()=>void create()}>Create invitation link</button>
    {link && <div className="invitation-link">
      <label>One-time link<input aria-label="Invitation link" readOnly value={link} onFocus={e=>e.target.select()}/></label>
      <button className="secondary" type="button" onClick={async()=>{try{await navigator.clipboard.writeText(link);setMessage("Link copied.");}catch{setMessage("Select and copy the link manually.");}}}>Copy link</button>
      <small>Anyone with this link could redeem it once. Share it privately.</small>
    </div>}
    {message && <p role="status">{message}</p>}
    {error && <p role="alert">{error}</p>}
    <h4>Invitations and access</h4>
    <button type="button" className="link" disabled={busy} onClick={()=>void refresh().catch((e:Error)=>setError(e.message))}>Refresh invitations</button>
    {!rows.length && <p>No invitations yet.</p>}
    {rows.map(row=>{
      const state=row.revoked_at?"Revoked":row.redeemed?"Redeemed · active":row.expires_at<=Date.now()?"Expired":"Waiting for redemption";
      return <article className="invitation-record" key={row.id}>
        <div><strong>{row.label}</strong><small>{state}</small>{row.redeemed_uid && <small title={row.redeemed_uid}>Account UID: {row.redeemed_uid}</small>}<small>{row.redeemed_at?"Redeemed "+new Date(row.redeemed_at).toLocaleString():"Expires "+new Date(row.expires_at).toLocaleString()}</small></div>
        {!row.revoked_at&&(row.redeemed||row.expires_at>Date.now())&&(confirmId===row.id?
          <div><button className="secondary" type="button" disabled={busy} onClick={()=>void revoke(row.id)}>Confirm revoke</button><button className="link" type="button" onClick={()=>setConfirmId("")}>Cancel</button></div>:
          <button className="secondary" type="button" disabled={busy} onClick={()=>setConfirmId(row.id)}>Revoke</button>)}
      </article>;
    })}
  </div>;
}
