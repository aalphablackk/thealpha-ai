const {JSDOM}=await import(process.env.ALPHA_JSDOM_MODULE || 'jsdom');
import assert from 'node:assert/strict';
import fs from 'node:fs';
const dir=process.env.ALPHA_UI_BUILD_DIR || 'dist-smoke';
const html=fs.readFileSync(dir+'/index.html','utf8');
const script=html.match(/src="([^"]+\.js)"/)[1];
const dom=new JSDOM(html,{url:'http://localhost:5173/',runScripts:'outside-only',pretendToBeVisual:true});
const w=dom.window;
const requests=[],recognitions=[],spoken=[];
w.localStorage.setItem("career.demo",JSON.stringify({
  profile:{roles:"Engineer",skills:"Typescript",regions:"",avoid:"",remoteOnly:false,morning:"",evening:"",zone:"UTC"},
  next:0,latest:null,previous:null,error:null,
}));
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(f,label,timeout=3500){let end=Date.now()+timeout; while(Date.now()<end){let x=f();if(x)return x;await wait(20);}throw Error("Timed out: "+label+"\n"+w.document.body.innerText?.slice(0,1000));}
function button(label){return [...w.document.querySelectorAll('button')].find(b=>b.textContent.trim()===label || b.getAttribute('aria-label')===label);}
function click(label){let el=button(label);assert.ok(el,label);el.click();}
w.confirm=w.alert=w.prompt=()=>{assert.fail("Browser-native popup invoked");};w.matchMedia=()=>({matches:false,addListener(){},removeListener(){}});w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=()=>{};
w.HTMLDialogElement.prototype.close=function(){this.removeAttribute("open")};w.HTMLDialogElement.prototype.showModal=function(){this.setAttribute("open","")};
w.HTMLCanvasElement.prototype.getContext=()=>new Proxy({createRadialGradient:()=>({addColorStop(){}})},{get:(target,p)=>target[p]||(()=>{})});
w.TextEncoder=TextEncoder;w.TextDecoder=TextDecoder;w.ReadableStream=ReadableStream;w.Headers=Headers;w.Request=Request;w.Response=Response;w.AbortSignal=AbortSignal;w.AbortController=AbortController;
class Recognition {
  processLocally=false;
  static async available(){return 'available';}
  start(){recognitions.push(this);}
  stop(){this.onend?.();}
  abort(){this.onend?.();}
  hear(text,final=true){let result=Object.assign([{transcript:text}],{isFinal:final});this.onresult?.({results:[result]});}
}
w.SpeechRecognition=Recognition;
w.SpeechSynthesisUtterance=class{constructor(text){this.text=text;}};
w.speechSynthesis={speak(u){spoken.push(u);},cancel(){}};
let stall=false;
w.fetch=async(url,init={})=>{
  url=String(url);
  if(url.includes('/__/firebase/init.json'))throw Error('Firebase unavailable in test');
  if(url==='/__alpha/model/providers')return Response.json([{id:'groq',name:'Groq',model:'test-model'},{id:'gemini',name:'Gemini',model:'test-model-two'}]);
  if(url==='/__alpha/model/chat'){
    const body=JSON.parse(init.body);requests.push(body);
    if(stall) return new Response(new ReadableStream({start(c){c.enqueue(new TextEncoder().encode('data: {"choices":[{"delta":{"content":"partial output"}}]}\n'));},cancel(){}}));
    return new Response('data: {"choices":[{"delta":{"content":"Mocked "}}]}\ndata: {"choices":[{"delta":{"content":"response"}}]}\ndata: [DONE]\n');
  }
  return new Response(null,{status:404});
};
const js=fs.readFileSync(dir+script,'utf8').replaceAll('import.meta.resolve','false').replaceAll('import.meta.url',JSON.stringify('http://localhost:5173'+script));
w.eval(js);
await until(()=>button('Explore local demo'),'demo');
click('Explore local demo');
await until(()=>button('AI model settings'),'chat');
assert.equal(recognitions.length,0);
click('AI model settings');
const select=await until(()=>w.document.querySelector('[aria-label="Cloud provider"]')?.options.length>1 && w.document.querySelector('[aria-label="Cloud provider"]'),'providers');
const confirmation=()=>w.document.querySelector("dialog.confirmation-dialog[open]");
const confirmButton=label=>[...confirmation().querySelectorAll("button")].find(b=>b.textContent===label);
async function closeConfirmation(){await until(()=>!confirmation(),"confirmation closes");}
function chooseGroq(){select.focus();select.value="groq";select.dispatchEvent(new w.Event("change",{bubbles:true}));}
chooseGroq();
await until(()=>confirmation(),"provider confirmation");
assert.equal(w.document.activeElement,confirmButton("Cancel"));
assert.ok(confirmation().getAttribute("aria-labelledby"));
assert.ok(confirmation().getAttribute("aria-describedby"));
confirmation().dispatchEvent(new w.KeyboardEvent("keydown",{key:"Tab",bubbles:true,cancelable:true}));
assert.equal(w.document.activeElement,confirmButton("Connect provider"));
confirmation().dispatchEvent(new w.KeyboardEvent("keydown",{key:"Tab",shiftKey:true,bubbles:true,cancelable:true}));
assert.equal(w.document.activeElement,confirmButton("Cancel"));
confirmButton("Cancel").click();
await closeConfirmation();
await until(()=>w.document.activeElement===select,"provider trigger focus restored");
assert.equal(select.value,"");assert.equal(requests.length,0);
chooseGroq();await until(()=>confirmation(),"provider confirmation reopened");
confirmButton("Connect provider").click();
await until(()=>button('AI model settings') && !w.document.querySelector('[aria-label="Cloud provider"]'),'provider selection');
const input=()=>w.document.querySelector('[aria-label="Ask Alpha"]');
function type(text){const el=input();const setter=Object.getOwnPropertyDescriptor(w.HTMLTextAreaElement.prototype,'value').set;setter.call(el,text);el.dispatchEvent(new w.Event('input',{bubbles:true}));}
type('Explain banana trees');
await until(()=>button('Send')&&!button('Send').disabled,'send input');
click('Send');
await until(()=>w.document.body.textContent.includes('Mocked response'),'stream completes');
assert.equal(requests.length,1);assert.equal(requests[0].provider,'groq');
await until(()=>input().value==='','draft clears');
type('Explain mango trees');await until(()=>!button('Send').disabled,'send again');
stall=true;click('Send');
await until(()=>w.document.body.textContent.includes('partial output'),'partial stream');
click('Stop reply');
await until(()=>w.document.body.textContent.includes('Reply cancelled'),'cancelled');
assert.ok(!w.document.body.textContent.includes('partial output'));
assert.equal(input().value,'Explain mango trees');stall=false;
type('');await until(()=>input().value==='','clear draft');
click('Start voice call');
await until(()=>recognitions.length===1,'first automatic listen');
recognitions[0].hear('show tasks');
await until(()=>spoken.length===1,'first auto reply',5000);
spoken[0].onend();
await until(()=>recognitions.length===2,'second automatic listen');
click('Mute microphone');
await until(()=>button('Resume microphone'),'mute');
await wait(500);assert.equal(recognitions.length,2);
click('Resume microphone');await until(()=>recognitions.length===3,'resume');
recognitions[2].hear('hello how are you');
await until(()=>spoken.length===2,'second speech',5000);
click('Interrupt and speak');
await until(()=>recognitions.length===4,'interrupt and listen');
spoken[1].onend();await wait(420);assert.equal(recognitions.length,4);
click('End call');await until(()=>button('Start voice call'),'end call');
click('Enable wake phrase');await until(()=>recognitions.length===5,'local wake');
assert.equal(recognitions[4].processLocally,true);
recognitions[4].hear('not a wake phrase');await wait(100);assert.equal(recognitions.length,5);
recognitions[4].hear('Hi, TheAlpha');
await until(()=>recognitions.length===6,'wake starts real call');
assert.equal(recognitions[5].processLocally,true);
click('End call');
await wait(500);assert.equal(recognitions.length,6);
assert.ok(!requests.some(r=>r.messages.some(m=>m.content.includes('not a wake phrase'))));
// Clear history is destructive only after explicit approval. Escape and Cancel
// preserve the completed turns and restore keyboard focus to the trigger.
const chatKey="alpha.demo.chat.v1";
const initial=w.localStorage.getItem(chatKey);
assert.ok(initial && JSON.parse(initial).length>=3);
click("Clear conversation");await until(()=>confirmation(),"clear confirmation");
confirmation().dispatchEvent(new w.KeyboardEvent("keydown",{key:"Escape",bubbles:true,cancelable:true}));
await closeConfirmation();assert.equal(w.localStorage.getItem(chatKey),initial);
await until(()=>w.document.activeElement===button("Clear conversation"),"clear trigger focus restored");
click("Clear conversation");await until(()=>confirmation(),"clear confirmation reopened");
confirmButton("Cancel").click();await closeConfirmation();assert.equal(w.localStorage.getItem(chatKey),initial);
click("Clear conversation");await until(()=>confirmation(),"clear confirmation approved");
confirmButton("Clear history").click();await until(()=>w.localStorage.getItem(chatKey)===null,"history cleared");

// Editor deletion requires explicit approval and a cancel does not remove a record.
click("Workspaces");await until(()=>button("Daily Dashboard"),"workspace menu");
click("Daily Dashboard");await until(()=>button("Edit Plan the project release"),"daily records");
click("Edit Plan the project release");await until(()=>button("Delete"),"record editor");
click("Delete");await until(()=>confirmation(),"delete confirmation");
confirmButton("Cancel").click();await closeConfirmation();assert.ok(button("Delete"));
click("Delete");await until(()=>confirmation(),"delete confirmation reopened");
confirmButton("Delete record").click();await until(()=>!button("Edit Plan the project release"),"record deleted");

// Career removal opens the same in-app dialog; cancel preserves its saved profile.
click("Career Hub");await until(()=>button("Edit preferences"),"career profile");
click("Edit preferences");await until(()=>button("Remove search"),"career form");
const careerBefore=w.localStorage.getItem("career.demo");
click("Remove search");await until(()=>confirmation(),"career remove confirmation");
confirmButton("Cancel").click();await closeConfirmation();assert.equal(w.localStorage.getItem("career.demo"),careerBefore);
click("Remove search");await until(()=>confirmation(),"career remove confirmed");
confirmButton("Remove search").click();await until(()=>w.localStorage.getItem("career.demo")===null,"career profile removed");
console.log('PASS demo entry, provider/modal cancel + confirm, keyboard focus, streamed completion/cancellation, automatic followups, mute/resume, interrupted playback, local-only wake, chat clear, record deletion and career removal confirmations; mocked providers and microphone/audio.');
w.close();
