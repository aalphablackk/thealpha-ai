import { createRoot } from "react-dom/client";
import { useEffect, useState } from "react";
import AssistantSettings from "../src/AssistantSettings";
import InvitationsPanel from "../src/InvitationsPanel";
import { getModelAccess, type ModelRole } from "../src/modelClient";
import type { Backend } from "../src/firebase";
import "../src/style.css";

const backend={auth:{currentUser:{getIdToken:async()=>"a.b.c"}}} as unknown as Backend;
function Fixture(){
  const [role,setRole]=useState<ModelRole>("none");
  useEffect(()=>{void getModelAccess(backend).then(setRole);},[]);
  return <AssistantSettings onClose={()=>{}} modelName="Test AI" privateMode={false} panels={{
    models:<p>Provider settings</p>,voice:null,privacy:null,memory:null,tools:null,history:null,
    invitations:role==="owner"?<InvitationsPanel backend={backend}/>:undefined
  }}/>;
}
createRoot(document.getElementById("root")!).render(<Fixture/>);
