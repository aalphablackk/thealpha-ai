import { createRoot } from "react-dom/client";
import { useEffect, useState } from "react";
import AssistantSettings from "../src/AssistantSettings";
import InvitationsPanel from "../src/InvitationsPanel";
import { getModelAccess, getProviders, getProviderDiagnostics, type ModelRole } from "../src/modelClient";
import type { Backend } from "../src/firebase";
import "../src/style.css";

const backend={auth:{currentUser:{getIdToken:async()=>"a.b.c"}}} as unknown as Backend;
function Fixture(){
  const [role,setRole]=useState<ModelRole>("none");
  const [providers,setProviders]=useState("Checking provider access");
  const [diagnostics,setDiagnostics]=useState("Checking diagnostics");
  useEffect(()=>{
    void getModelAccess(backend).then(setRole);
    void getProviders(backend).then(result=>setProviders(result.map(p=>p.id).join(", ")||"None")).catch(()=>setProviders("Provider access denied"));
    void getProviderDiagnostics(backend).then(result=>setDiagnostics(result?"Diagnostics allowed":"Diagnostics unavailable")).catch(()=>setDiagnostics("Diagnostics denied"));
  },[]);
  return <AssistantSettings onClose={()=>{}} modelName="Test AI" privateMode={false} panels={{
    models:<><p>Provider settings</p><p aria-label="Provider access">{providers}</p><p aria-label="Diagnostics access">{diagnostics}</p></>,voice:null,privacy:null,memory:null,tools:null,history:null,
    invitations:role==="owner"?<InvitationsPanel backend={backend}/>:undefined
  }}/>;
}
createRoot(document.getElementById("root")!).render(<Fixture/>);
